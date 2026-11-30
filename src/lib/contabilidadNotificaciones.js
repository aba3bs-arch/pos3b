import { mostrarNotificacionDispositivo, puedeRecibirNotificacionesDispositivo, intervaloMonitorNotificacionesMs } from './notificacionesDispositivo.js';
import { dispararPushRemoto } from './webPush.js';

export const AVISO_FALTA_NOTIF =
  'Faltan notificaciones de contabilidad. Ejecuta supabase/fix_vales_prestamos_aprobaciones.sql';

export const EVENTO_NOTIFICACIONES = 'pos-notificaciones-refresh';
export const EVENTO_NOTIFICACION_DISPOSITIVO = 'pos-notificacion-dispositivo';

export function emitirRefreshNotificaciones() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(EVENTO_NOTIFICACIONES));
  }
}

function faltaTabla(error) {
  const msg = String(error?.message || error || '').toLowerCase();
  return error?.code === '42P01' || msg.includes('contabilidad_notificaciones');
}

export async function crearNotificacion(supabase, row, opts = {}) {
  if (!supabase) return { ok: true, id: null };
  const areaBuzon = row.area_buzon ? String(row.area_buzon).toLowerCase() : null;
  const silenciosoLocal = Boolean(opts.silenciosoLocal);
  const skipPush = Boolean(opts.skipPush);
  const payload = {
    sucursal_id: row.sucursal_id || 'MAIN',
    tipo: row.tipo,
    ref_tabla: row.ref_tabla,
    ref_id: row.ref_id,
    titulo: row.titulo,
    mensaje: row.mensaje || null,
    estado: 'pendiente',
    leida: false,
  };
  if (areaBuzon) payload.area_buzon = areaBuzon;

  let { data, error } = await supabase.from('contabilidad_notificaciones').insert([payload]).select('id').single();
  // Columna area_buzon aún no migrada: reintentar sin ella.
  if (error && areaBuzon && /area_buzon|schema cache|column/i.test(String(error.message || ''))) {
    delete payload.area_buzon;
    ({ data, error } = await supabase.from('contabilidad_notificaciones').insert([payload]).select('id').single());
  }
  if (error && faltaTabla(error)) return { ok: true, id: null, aviso: AVISO_FALTA_NOTIF };
  if (error) return { ok: false, error: error.message };
  emitirRefreshNotificaciones();
  let push = null;
  if (data?.id) {
    // silenciosoLocal: no OS/banner en la máquina que crea (p. ej. alarma asalto en caja).
    if (!silenciosoLocal) {
      void mostrarNotificacionDispositivo({
        id: data.id,
        titulo: payload.titulo,
        mensaje: payload.mensaje,
      });
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(EVENTO_NOTIFICACION_DISPOSITIVO, { detail: { ...payload, id: data.id } }));
      }
    }
    // Push remoto (admin/gerente; asalto también indirectos MAIN).
    if (!skipPush) {
      const pushOpts = {
        id: data.id,
        titulo: payload.titulo,
        mensaje: payload.mensaje,
        tipo: payload.tipo,
        usuarioIds: opts.usuarioIds || null,
        modo: opts.modoPush || (payload.tipo === 'asalto_en_proceso' ? 'asalto' : null),
        excluirDispositivoId: opts.excluirDispositivoId || null,
      };
      if (opts.awaitPush) {
        push = await dispararPushRemoto(supabase, pushOpts);
      } else {
        void dispararPushRemoto(supabase, pushOpts);
      }
    }
  }
  return { ok: true, id: data?.id, push };
}

/** Columnas usadas por overlays / badge / push (evita SELECT * en polling frecuente). */
const COLS_NOTIF_PENDIENTES =
  'id,sucursal_id,tipo,ref_tabla,ref_id,titulo,mensaje,estado,leida,created_at,area_buzon';
const COLS_NOTIF_PENDIENTES_SIN_AREA =
  'id,sucursal_id,tipo,ref_tabla,ref_id,titulo,mensaje,estado,leida,created_at';

export async function listarNotificacionesPendientes(supabase, opts = {}) {
  if (!supabase) return { data: [], error: null };
  const { sucursal, tipos, limit = 50, todasTiendas = false } = opts;
  const build = (cols) => {
    let q = supabase
      .from('contabilidad_notificaciones')
      .select(cols)
      .eq('estado', 'pendiente')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (sucursal && !todasTiendas) q = q.eq('sucursal_id', sucursal);
    if (tipos?.length) q = q.in('tipo', tipos);
    return q;
  };
  let { data, error } = await build(COLS_NOTIF_PENDIENTES);
  if (error && /area_buzon|schema cache|column/i.test(String(error.message || ''))) {
    ({ data, error } = await build(COLS_NOTIF_PENDIENTES_SIN_AREA));
  }
  if (error && faltaTabla(error)) return { data: [], aviso: AVISO_FALTA_NOTIF };
  if (error) return { data: [], error: error.message };
  return { data: data || [] };
}

export async function contarNotificacionesPendientes(supabase, opts = {}) {
  const res = await listarNotificacionesPendientes(supabase, { ...opts, limit: 200 });
  return { count: (res.data || []).length, data: res.data, aviso: res.aviso };
}

export async function marcarNotificacionAtendida(supabase, refTabla, refId, atendidaPor) {
  if (!supabase || !refId) return { ok: true };
  const { error } = await supabase
    .from('contabilidad_notificaciones')
    .update({
      estado: 'atendida',
      leida: true,
      atendida_por: atendidaPor || null,
      atendida_at: new Date().toISOString(),
    })
    .eq('ref_tabla', refTabla)
    .eq('ref_id', refId)
    .eq('estado', 'pendiente');
  if (error && !faltaTabla(error)) return { ok: false, error: error.message };
  emitirRefreshNotificaciones();
  return { ok: true };
}

export async function marcarNotificacionAtendidaPorId(supabase, id, atendidaPor) {
  if (!supabase || !id) return { ok: true };
  const { error } = await supabase
    .from('contabilidad_notificaciones')
    .update({
      estado: 'atendida',
      leida: true,
      atendida_por: atendidaPor || null,
      atendida_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('estado', 'pendiente');
  if (error && !faltaTabla(error)) return { ok: false, error: error.message };
  emitirRefreshNotificaciones();
  return { ok: true };
}

export async function listarHistorialNotificaciones(supabase, opts = {}) {
  if (!supabase) return { data: [], error: null };
  const { sucursal, todasTiendas = false, limit = 80, tipos } = opts;
  let q = supabase
    .from('contabilidad_notificaciones')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (sucursal && !todasTiendas) q = q.eq('sucursal_id', sucursal);
  if (tipos?.length) q = q.in('tipo', tipos);
  const { data, error } = await q;
  if (error && faltaTabla(error)) return { data: [], aviso: AVISO_FALTA_NOTIF };
  if (error) return { data: [], error: error.message };
  return { data: data || [] };
}

export function agruparNotificacionesPorSucursal(notifs) {
  const map = new Map();
  for (const n of notifs || []) {
    const k = n.sucursal_id || 'MAIN';
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(n);
  }
  return map;
}

export const TIPOS_NOTIF = {
  VALE_PENDIENTE: 'vale_pendiente_admin',
  PRESTAMO_ADMIN: 'prestamo_pendiente_admin',
  PRESTAMO_SOCIO: 'prestamo_pendiente_socio',
  PRESTAMO_VISTO_BUENO: 'prestamo_visto_bueno',
  PRESTAMO_ABB_FJBB: 'prestamo_abb_fjbb',
  PRESTAMO_TESORERO: 'prestamo_tesorero',
  PRESTAMO_INTERAREA: 'prestamo_interarea',
  PRESTAMO_SUCURSAL: 'prestamo_sucursal',
  INCIDENCIA: 'incidencia_tienda',
  CONSUMO_CORTE: 'consumo_corte_pendiente',
  CONSUMO_LIMITE: 'consumo_limite_excedido',
  RECOLECCION_POST_LIQ: 'recoleccion_post_liquidacion',
  RECOLECCION_CORTE_IE: 'recoleccion_corte_pendiente_ie',
  RECOLECCION_REPARTIDOR: 'recoleccion_repartidor',
  INVERSION_OFICINA: 'inversion_oficina_proveedor',
  RIF_ABIERTO: 'rif_abierto',
  RIF_LIQUIDADO: 'rif_liquidado',
  RIF_VENCIDO: 'rif_vencido',
  GASTO_EVIDENCIA: 'gasto_evidencia_pendiente',
  CT_SOLICITUD: 'ct_solicitud',
  CT_ACEPTADA: 'ct_aceptada',
  CT_RECHAZADA: 'ct_rechazada',
  CT_CANCELADA: 'ct_cancelada',
  CT_HOLD: 'ct_hold',
  CT_EVALUACION_ALERTA: 'ct_evaluacion_alerta',
  CONTRATACION: 'contratacion_aspirante',
  ASALTO: 'asalto_en_proceso',
  FONDO_SERVICIO_PIN: 'fondo_servicio_pin',
  RUTA_CANCELACION_PIN: 'ruta_cancelacion_pin',
  EXTENSION_TURNO_PIN: 'extension_turno_pin',
  RUTA_CXC_COBRO_PIN: 'ruta_cxc_cobro_pin',
};

/** Alertas CT que el cajero debe ver flotantes hasta atenderlas. */
export const TIPOS_ALERTA_CT_CAJERO = [
  TIPOS_NOTIF.CT_RECHAZADA,
  TIPOS_NOTIF.CT_ACEPTADA,
  TIPOS_NOTIF.CT_EVALUACION_ALERTA,
];

/** Cobro de servicios (Fondo) pendiente de PIN del cajero en caja. */
export const TIPOS_ALERTA_FONDO_CAJERO = [
  TIPOS_NOTIF.FONDO_SERVICIO_PIN,
];

/** Cancelación/devolución de venta en ruta · PIN admin. */
export const TIPOS_ALERTA_CANCELACION_RUTA = [
  TIPOS_NOTIF.RUTA_CANCELACION_PIN,
];

/** Solicitud de más tiempo / fuera de horario · PIN admin + horas. */
export const TIPOS_ALERTA_EXTENSION_TURNO = [
  TIPOS_NOTIF.EXTENSION_TURNO_PIN,
];

/** Cajero pide cobrar crédito de Venta en Ruta · PIN del vendedor. */
export const TIPOS_ALERTA_COBRO_RUTA = [
  TIPOS_NOTIF.RUTA_CXC_COBRO_PIN,
];

export function esAlertaCtCajero(n) {
  return TIPOS_ALERTA_CT_CAJERO.includes(String(n?.tipo || ''));
}

/** Solo reportes del formulario de Incidencias (no recolecciones, cortes ni vales). */
export function esNotificacionFormularioIncidencia(n) {
  return String(n?.tipo || '') === TIPOS_NOTIF.INCIDENCIA;
}

export function etiquetaTipoNotificacion(tipo) {
  switch (tipo) {
    case TIPOS_NOTIF.VALE_PENDIENTE:
      return 'Vale pendiente';
    case TIPOS_NOTIF.PRESTAMO_ADMIN:
      return 'Préstamo pendiente';
    case TIPOS_NOTIF.PRESTAMO_SOCIO:
      return 'Préstamo (socio)';
    case TIPOS_NOTIF.PRESTAMO_VISTO_BUENO:
      return 'Préstamo · visto bueno';
    case TIPOS_NOTIF.PRESTAMO_ABB_FJBB:
      return 'Préstamo · ABB / FJBB';
    case TIPOS_NOTIF.PRESTAMO_TESORERO:
      return 'Fondo de préstamos · JLBB';
    case TIPOS_NOTIF.PRESTAMO_INTERAREA:
      return 'Préstamo entre áreas';
    case TIPOS_NOTIF.PRESTAMO_SUCURSAL:
      return 'Préstamo entre sucursales';
    case TIPOS_NOTIF.INCIDENCIA:
      return 'Incidencia';
    case TIPOS_NOTIF.CONSUMO_CORTE:
      return 'Consumo en corte';
    case TIPOS_NOTIF.CONSUMO_LIMITE:
      return 'Consumo no aprobado';
    case TIPOS_NOTIF.RECOLECCION_POST_LIQ:
      return 'Cobro post-liquidación';
    case TIPOS_NOTIF.RECOLECCION_CORTE_IE:
      return 'Recolección a IE pendiente';
    case TIPOS_NOTIF.RECOLECCION_REPARTIDOR:
      return 'Recolección (repartidor)';
    case TIPOS_NOTIF.INVERSION_OFICINA:
      return 'Inversión a recuperar';
    case TIPOS_NOTIF.RIF_ABIERTO:
      return 'RIF abierto';
    case TIPOS_NOTIF.RIF_LIQUIDADO:
      return 'RIF liquidado';
    case TIPOS_NOTIF.RIF_VENCIDO:
      return 'RIF vencido → corte';
    case TIPOS_NOTIF.GASTO_EVIDENCIA:
      return 'Gasto pendiente de aprobación';
    case TIPOS_NOTIF.CT_SOLICITUD:
      return 'Solicitud CT';
    case TIPOS_NOTIF.CT_ACEPTADA:
      return 'CT aceptó cobertura';
    case TIPOS_NOTIF.CT_RECHAZADA:
      return 'CT rechazó cobertura';
    case TIPOS_NOTIF.CT_CANCELADA:
      return 'Solicitud CT cancelada';
    case TIPOS_NOTIF.CT_HOLD:
      return 'CT en hold';
    case TIPOS_NOTIF.CT_EVALUACION_ALERTA:
      return 'Alerta evaluación CT';
    case TIPOS_NOTIF.CONTRATACION:
      return 'Postulación / contratación';
    case TIPOS_NOTIF.ASALTO:
      return 'ASALTO EN PROCESO';
    case TIPOS_NOTIF.FONDO_SERVICIO_PIN:
      return 'Cobro servicio · aprobar PIN';
    case TIPOS_NOTIF.RUTA_CANCELACION_PIN:
      return 'Cancelar venta ruta · PIN admin';
    case TIPOS_NOTIF.EXTENSION_TURNO_PIN:
      return 'Más tiempo · aprobar PIN';
    case TIPOS_NOTIF.RUTA_CXC_COBRO_PIN:
      return 'Cobro crédito ruta · aprobar PIN';
    default:
      return tipo || 'Notificación';
  }
}

/**
 * Revisa pendientes cada intervalo y muestra alerta nativa en el dispositivo (admin/gerente).
 * Funciona aunque Realtime de Supabase no esté activo.
 */
export function iniciarMonitorNotificacionesDispositivo(supabase, opts = {}) {
  const {
    rol,
    user,
    sucursal,
    veTodasTiendas = true,
    intervaloMs = intervaloMonitorNotificacionesMs(),
    onClickNotificacion,
  } = opts;
  const sujeto = user || { rol };
  if (!supabase || !puedeRecibirNotificacionesDispositivo(sujeto)) return () => {};

  const idsBaselined = new Set();
  let baselineListo = false;

  const procesar = async () => {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    const res = await listarNotificacionesPendientes(supabase, {
      sucursal: veTodasTiendas ? undefined : sucursal,
      todasTiendas: veTodasTiendas,
      tipos: opts.tipos,
      limit: 50,
    });
    const lista = res.data || [];

    if (!baselineListo) {
      for (const n of lista) idsBaselined.add(String(n.id));
      baselineListo = true;
      return;
    }

    for (const n of lista) {
      const id = String(n.id);
      if (idsBaselined.has(id)) continue;
      const mostrada = await mostrarNotificacionDispositivo({
        id: n.id,
        titulo: n.titulo,
        mensaje: n.mensaje,
        onClick: () => onClickNotificacion?.(n),
      });
      if (mostrada) idsBaselined.add(id);
    }
  };

  procesar();
  const iv = setInterval(procesar, intervaloMs);
  const onEvt = () => {
    procesar();
  };
  window.addEventListener(EVENTO_NOTIFICACIONES, onEvt);

  return () => {
    clearInterval(iv);
    window.removeEventListener(EVENTO_NOTIFICACIONES, onEvt);
  };
}
