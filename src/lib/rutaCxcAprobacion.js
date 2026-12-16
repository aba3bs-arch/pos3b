/**
 * Créditos por pagar con aprobación del vendedor de ruta.
 *
 * El cajero solicita el cobro; el vendedor que venderá/recolectará ese crédito lo aprueba
 * con su PIN. Solo entonces se ejecuta el pago atómico (gasto de Abarrotes + efectivo en
 * tránsito + abono). Hasta la aprobación no se registra nada.
 */

import { normalizarCodigoTienda, etiquetaTienda } from '../constants/sucursales.js';
import { esCargoPendienteCxc, pagarCreditosRutaConPin, repartirMontoEntreCargos } from './rutaCxc.js';
import { esRolRepartidor } from './roles.js';
import { resolverRepartidorId } from './rutaTransito.js';
import { verificarPinVendedorSesionRuta } from './ventaEnRuta.js';

export const AVISO_FALTA_APROBACIONES =
  'Falta la tabla de aprobaciones de cobro. En Supabase → SQL Editor ejecuta supabase/fix_ruta_cxc_aprobaciones.sql. No se registró ningún cobro.';

export const ESTADOS_SOLICITUD_ABIERTA = ['pendiente', 'aprobada'];

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export function faltaTablaAprobaciones(error) {
  const msg = String(error?.message || error || '').toLowerCase();
  return error?.code === '42P01' || error?.code === 'PGRST205' || msg.includes('ruta_cxc_aprobaciones');
}

/** `rt:abc` y `abc` son la misma persona. */
export function normalizarAliasVendedor(valor) {
  return String(valor ?? '').trim().replace(/^rt:/i, '').trim().toLowerCase();
}

export function aliasesDeVendedor(...valores) {
  return [...new Set(valores.flat().map(normalizarAliasVendedor).filter(Boolean))];
}

export function aliasesDeSesion(sesion = {}) {
  return aliasesDeVendedor(sesion.id, sesion.usuario_id, sesion.repartidor_id, sesion.aliases || []);
}

export function solicitudEsDelVendedor(solicitud, aliasesSesion = []) {
  const mios = new Set(aliasesSesion.map(normalizarAliasVendedor));
  return (solicitud?.vendedor_aliases || []).some((a) => mios.has(normalizarAliasVendedor(a)));
}

/** Pendiente de aprobar, o aprobada pero cuyo pago aún no se confirmó (reintento seguro). */
export function solicitudRequiereAccion(s) {
  return s?.estado === 'pendiente' || (s?.estado === 'aprobada' && !s?.aplicada_at);
}

/**
 * Reparte las partes (cargo + monto) entre vendedores. Pura.
 * @param {Array<{cargo, monto, parcial}>} partes
 * @param {Map<string, {ref, nombre, aliases}>} vendedorPorCargo
 */
export function agruparPartesPorVendedor(partes, vendedorPorCargo) {
  const grupos = new Map();
  for (const p of partes) {
    const v = vendedorPorCargo.get(String(p.cargo.id));
    if (!v) {
      const folio = p.cargo.folio_venta || p.cargo.venta_id || p.cargo.id;
      return {
        ok: false,
        error: `No se identificó al vendedor del folio ${folio}. `
          + 'Revisa Panel RT → Recolectores y que el camión esté asignado en Venta en Ruta → Camiones.',
      };
    }
    if (!grupos.has(v.ref)) grupos.set(v.ref, { ...v, partes: [] });
    grupos.get(v.ref).partes.push(p);
  }
  return {
    ok: true,
    grupos: [...grupos.values()].map((g) => ({
      ref: g.ref, nombre: g.nombre, aliases: g.aliases, partes: g.partes,
      movimientoIds: g.partes.map((p) => String(p.cargo.id)),
      monto: round2(g.partes.reduce((s, p) => s + p.monto, 0)),
      totalFolios: round2(g.partes.reduce((s, p) => s + (Number(p.cargo.monto) || 0), 0)),
      parcial: g.partes.some((p) => p.parcial),
      folios: g.partes.map((p) => p.cargo.folio_venta || p.cargo.venta_id || String(p.cargo.id)),
    })),
  };
}

export const esCreditoDeRecoleccion = (cargo) => String(cargo?.carga_id || '').startsWith('rec:');

/**
 * Normaliza `movimiento_ids` de una solicitud (jsonb / array / un solo id).
 * Varios folios juntos deben llegar completos al pago atómico.
 */
export function idsMovimientoDeSolicitud(solicitud) {
  const raw = solicitud?.movimiento_ids ?? solicitud?.movimientoIds;
  if (Array.isArray(raw)) return [...new Set(raw.map(String).filter(Boolean))];
  if (raw == null || raw === '') return [];
  if (typeof raw === 'string') {
    const t = raw.trim();
    if (t.startsWith('[')) {
      try {
        const parsed = JSON.parse(t);
        if (Array.isArray(parsed)) return [...new Set(parsed.map(String).filter(Boolean))];
      } catch {
        /* texto suelto */
      }
    }
    return t ? [t] : [];
  }
  return [String(raw)].filter(Boolean);
}

const REF_TABLA_APROB = 'ruta_cxc_aprobaciones';

function normNombrePersona(s) {
  return String(s || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

/**
 * Ids para Web Push: aliases de la solicitud + usuario POS del vendedor.
 * La suscripción guarda usuarios.id; las cargas a menudo solo traen repartidores.id
 * (Panel RT / recolector). Resolvemos el UUID vía camión asignado y por nombre.
 */
export async function idsPushDestinatariosVendedor(supabase, { aliases = [], nombre = '' } = {}) {
  const ids = new Set(aliasesDeVendedor(aliases));
  const addId = (v) => {
    const n = normalizarAliasVendedor(v);
    if (n) ids.add(n);
  };
  if (!supabase) return [...ids];
  try {
    const aliasLista = [...ids];
    // Camión activo: repartidor_id (Panel RT) → usuario_id del POS suscrito al push.
    // Matching en JS (normalizado): en BD a veces viene REP_Luis vs rep_luis y el .in() falla.
    if (aliasLista.length) {
      const aliasSet = new Set(aliasLista);
      const { data: camiones } = await supabase
        .from('ruta_camiones')
        .select('usuario_id, repartidor_id')
        .eq('activo', true)
        .limit(200);
      for (const c of camiones || []) {
        const rid = normalizarAliasVendedor(c?.repartidor_id);
        const uid = normalizarAliasVendedor(c?.usuario_id);
        if ((rid && aliasSet.has(rid)) || (uid && aliasSet.has(uid))) {
          if (c?.usuario_id) addId(c.usuario_id);
          if (c?.repartidor_id) addId(c.repartidor_id);
        }
      }
    }

    const { data } = await supabase
      .from('usuarios')
      .select('id, nombre, rol, activo')
      .eq('activo', true)
      .limit(500);
    const nom = normNombrePersona(nombre);
    for (const u of data || []) {
      const uid = String(u.id || '');
      if (!uid) continue;
      const uidNorm = normalizarAliasVendedor(uid);
      // Ya viene en aliases (vendedor_id de la carga = UUID POS).
      if (ids.has(uidNorm)) {
        addId(uid);
        continue;
      }
      // Enlace por nombre: Repartidor o cualquier usuario (recolector con otro rol/plantilla).
      if (nom && normNombrePersona(u.nombre) === nom) {
        if (esRolRepartidor(u.rol) || aliasLista.some((a) => a.startsWith('rep_'))) addId(uid);
      }
    }
  } catch {
    /* el cobro no depende del push */
  }
  return [...ids];
}

/** Aviso local + Web Push al celular del vendedor (app cerrada). No bloquea el cobro. */
export async function avisarSolicitudCobroVendedor(supabase, solicitud) {
  if (!supabase || !solicitud?.id) return { ok: false };
  try {
    const { crearNotificacion, TIPOS_NOTIF } = await import('./contabilidadNotificaciones.js');
    const usuarioIds = await idsPushDestinatariosVendedor(supabase, {
      aliases: solicitud.vendedor_aliases,
      nombre: solicitud.vendedor_nombre,
    });
    const monto = Number(solicitud.monto) || 0;
    const tienda = solicitud.tienda || etiquetaTienda(solicitud.sucursal_id) || solicitud.sucursal_id || '';
    return await crearNotificacion(supabase, {
      sucursal_id: solicitud.sucursal_id || 'MAIN',
      tipo: TIPOS_NOTIF.RUTA_CXC_COBRO_PIN,
      ref_tabla: REF_TABLA_APROB,
      ref_id: solicitud.id,
      titulo: `Aprobar cobro de crédito · $${monto.toFixed(2)}`,
      mensaje:
        `${solicitud.cajero_nombre || 'Cajero'} quiere cobrar ${tienda}`
        + ` · $${monto.toFixed(2)}. Abre el POS e ingresa tu PIN de vendedor.`,
    }, {
      silenciosoLocal: true,
      usuarioIds: usuarioIds.length ? usuarioIds : null,
      awaitPush: false,
    });
  } catch (e) {
    return { ok: false, error: e?.message || String(e) };
  }
}

async function cerrarAvisoCobro(supabase, solicitudId, quien) {
  try {
    const { marcarNotificacionAtendida } = await import('./contabilidadNotificaciones.js');
    await marcarNotificacionAtendida(supabase, REF_TABLA_APROB, solicitudId, quien || null);
  } catch {
    /* ignore */
  }
}

const esUuid = (s) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(s || ''));

async function leerPorIds(supabase, tabla, ids, columnas = '*') {
  const unicos = [...new Set(ids.filter(Boolean).map(String))];
  const filas = [];
  for (let i = 0; i < unicos.length; i += 100) {
    const { data, error } = await supabase.from(tabla).select(columnas).in('id', unicos.slice(i, i + 100));
    if (error) throw error;
    filas.push(...(data || []));
  }
  return filas;
}

/** Solo ids que PostgREST puede comparar contra `ruta_cargas.id` / `ruta_ventas.id` (uuid). */
function idsUuidValidos(valores) {
  return [...new Set((valores || []).map((v) => String(v || '').trim()).filter(esUuid))];
}

/** Vendedor responsable de cada cargo, con la misma regla que usa el pago atómico. */
export async function resolverVendedoresDeCargos(supabase, cargos, { resolverRepartidor = resolverRepartidorId } = {}) {
  // Filtrar UUIDs: un carga_id basura en el .in() tumba TODO el cobro (error 22P02).
  const cargas = await leerPorIds(
    supabase,
    'ruta_cargas',
    idsUuidValidos((cargos || []).map((c) => c.carga_id)),
    'id,vendedor_id,vendedor_nombre',
  );
  const porCarga = new Map(cargas.map((c) => [String(c.id), c]));
  const ventasIds = idsUuidValidos((cargos || []).map((c) => c.venta_id));
  const ventas = ventasIds.length
    ? await leerPorIds(supabase, 'ruta_ventas', ventasIds, 'id,vendedor_nombre,carga_id')
    : [];
  const porVenta = new Map(ventas.map((v) => [String(v.id), v]));
  const cache = new Map();
  const porCargo = new Map();
  for (const cargo of cargos) {
    const carga = porCarga.get(String(cargo.carga_id || ''));
    const venta = cargo.venta_id ? porVenta.get(String(cargo.venta_id)) : null;
    const vendedorId = carga?.vendedor_id || null;
    const nombre = carga?.vendedor_nombre || venta?.vendedor_nombre || cargo.usuario_nombre || '';
    if (!vendedorId && !nombre) continue;
    const llave = `${vendedorId || ''}|${nombre}`;
    if (!cache.has(llave)) cache.set(llave, await resolverRepartidor(supabase, vendedorId, nombre));
    const rep = cache.get(llave);
    if (!rep?.ok) continue;
    const aliases = aliasesDeVendedor(vendedorId, rep.id, esUuid(vendedorId) ? vendedorId : null);
    porCargo.set(String(cargo.id), {
      ref: normalizarAliasVendedor(rep.id),
      nombre: carga?.vendedor_nombre || venta?.vendedor_nombre || nombre || rep.id,
      aliases,
    });
  }
  return porCargo;
}

/**
 * El cajero pide cobrar. Crea una solicitud por vendedor y NO registra ningún pago.
 * Devuelve `{ ok: true, modo: 'directo' }` cuando son créditos de Recolecciones (sin vendedor de ruta).
 */
export async function solicitarCobroCreditos(supabase, {
  movimientoIds, monto, sucursal, cajeroUser,
} = {}, {
  resolverVendedores = resolverVendedoresDeCargos,
  ahora = new Date(),
  avisar = avisarSolicitudCobroVendedor,
} = {}) {
  if (!supabase) return { ok: false, error: 'Sin conexión.' };
  const ids = [...new Set((movimientoIds || []).map(String).filter(Boolean))];
  if (!ids.length) return { ok: false, error: 'Selecciona al menos un crédito.' };
  const suc = normalizarCodigoTienda(sucursal);
  if (!suc) return { ok: false, error: 'Falta la sucursal.' };
  const cajeroNombre = String(cajeroUser?.nombre || '').trim();
  if (!cajeroNombre) return { ok: false, error: 'Falta el cajero.' };

  try {
    const cargos = await leerPorIds(supabase, 'ruta_cxc_movimientos', ids);
    if (cargos.length !== ids.length || !cargos.every(esCargoPendienteCxc)) {
      return { ok: false, error: 'Un crédito ya fue pagado o cambió. Actualiza la consulta.' };
    }
    if (cargos.some((c) => c.cliente_tipo === 'sucursal' && normalizarCodigoTienda(c.cliente_id) !== suc)) {
      return { ok: false, error: 'Los créditos no pertenecen a la sucursal seleccionada.' };
    }
    const deRecoleccion = cargos.filter(esCreditoDeRecoleccion);
    if (deRecoleccion.length && deRecoleccion.length !== cargos.length) {
      return { ok: false, error: 'Cobra por separado los créditos de Recolecciones y los de Venta en Ruta.' };
    }

    // Valida y reparte el monto fijo (folio exacto o FIFO con remanente) antes de
    // pedir PIN o de cobrar directo en Recolecciones.
    const reparto = repartirMontoEntreCargos(cargos, monto);
    if (!reparto.ok) return reparto;
    const idsAplicar = reparto.partes.map((p) => String(p.cargo.id));

    if (deRecoleccion.length === cargos.length) {
      return {
        ok: true,
        modo: 'directo',
        movimientoIds: idsAplicar,
        monto: reparto.montoAplicado,
        parcial: reparto.partes.some((p) => p.parcial),
        modoReparto: reparto.modo,
      };
    }

    const vendedorPorCargo = await resolverVendedores(supabase, reparto.partes.map((p) => p.cargo));
    const agrupado = agruparPartesPorVendedor(reparto.partes, vendedorPorCargo);
    if (!agrupado.ok) return agrupado;

    const abiertas = await listarSolicitudesAbiertasSucursal(supabase, suc);
    const enUso = new Set(abiertas.flatMap((s) => idsMovimientoDeSolicitud(s)));
    const choque = agrupado.grupos.flatMap((g) => g.movimientoIds).find((id) => enUso.has(String(id)));
    if (choque) {
      return { ok: false, error: 'Ya hay una solicitud de cobro esperando aprobación para alguno de esos folios. Espera la respuesta del vendedor o cancélala.' };
    }

    const filas = agrupado.grupos.map((g) => ({
      sucursal_id: suc,
      tienda: etiquetaTienda(suc) || suc,
      // jsonb array explícito: varios folios del mismo vendedor en una sola solicitud.
      movimiento_ids: [...g.movimientoIds],
      folios: [...g.folios],
      monto: g.monto,
      total_folios: g.totalFolios,
      parcial: g.parcial,
      cajero_id: cajeroUser?.id ? String(cajeroUser.id) : null,
      cajero_nombre: cajeroNombre,
      vendedor_ref: g.ref,
      vendedor_nombre: g.nombre,
      vendedor_aliases: g.aliases,
      estado: 'pendiente',
      created_at: ahora.toISOString(),
    }));
    const { data, error } = await supabase.from('ruta_cxc_aprobaciones').insert(filas).select('*');
    if (error) throw error;
    const solicitudes = data || [];
    for (const s of solicitudes) {
      try {
        await avisar(supabase, s);
      } catch {
        /* la solicitud ya quedó; el overlay sigue haciendo polling */
      }
    }
    return { ok: true, modo: 'aprobacion', solicitudes };
  } catch (e) {
    if (faltaTablaAprobaciones(e)) return { ok: false, faltaTabla: true, error: AVISO_FALTA_APROBACIONES };
    return { ok: false, error: `No se pudo enviar la solicitud: ${e?.message || e}` };
  }
}

async function listarSolicitudesAbiertasSucursal(supabase, sucursal) {
  const { data, error } = await supabase.from('ruta_cxc_aprobaciones').select('*')
    .eq('sucursal_id', sucursal).in('estado', ESTADOS_SOLICITUD_ABIERTA).is('aplicada_at', null)
    .order('created_at', { ascending: false }).limit(200);
  if (error) throw error;
  return (data || []).filter(solicitudRequiereAccion);
}

/** Solicitudes que esperan al vendedor (por sus identificadores). */
export async function listarSolicitudesDeVendedor(supabase, aliases = []) {
  const lista = aliasesDeVendedor(aliases);
  if (!supabase || !lista.length) return { ok: true, data: [] };
  // Solo las que aún piden PIN. Las ya aplicadas siguen en estado «aprobada» y, si
  // entran en el límite, tapan el cobro nuevo (el teléfono no muestra el aviso).
  const { data, error } = await supabase.from('ruta_cxc_aprobaciones').select('*')
    .overlaps('vendedor_aliases', lista).in('estado', ESTADOS_SOLICITUD_ABIERTA)
    .is('aplicada_at', null)
    .order('created_at', { ascending: true }).limit(50);
  if (error) {
    if (faltaTablaAprobaciones(error)) return { ok: false, faltaTabla: true, data: [], error: AVISO_FALTA_APROBACIONES };
    return { ok: false, data: [], error: error.message };
  }
  return { ok: true, data: (data || []).filter(solicitudRequiereAccion) };
}

/** Solicitudes recientes de una tienda, para el cajero. */
export async function listarSolicitudesCajero(supabase, { sucursal, dias = 3, ahora = new Date() } = {}) {
  if (!supabase) return { ok: true, data: [] };
  const suc = normalizarCodigoTienda(sucursal);
  const desde = new Date(ahora.getTime() - dias * 86400000).toISOString();
  let q = supabase.from('ruta_cxc_aprobaciones').select('*').gte('created_at', desde)
    .order('created_at', { ascending: false }).limit(60);
  if (suc && suc !== 'MAIN') q = q.eq('sucursal_id', suc);
  const { data, error } = await q;
  if (error) {
    if (faltaTablaAprobaciones(error)) return { ok: false, faltaTabla: true, data: [], error: AVISO_FALTA_APROBACIONES };
    return { ok: false, data: [], error: error.message };
  }
  return { ok: true, data: data || [] };
}

export async function cancelarSolicitudCobro(supabase, { solicitudId, cajeroNombre = null } = {}) {
  const { data, error } = await supabase.from('ruta_cxc_aprobaciones').update({
    estado: 'cancelada', resuelta_por: cajeroNombre, resuelta_at: new Date().toISOString(), motivo: 'Cancelada por el cajero',
  }).eq('id', solicitudId).eq('estado', 'pendiente').select('id');
  if (error) return { ok: false, error: error.message };
  if (!data?.length) return { ok: false, error: 'La solicitud ya fue respondida.' };
  await cerrarAvisoCobro(supabase, solicitudId, cajeroNombre);
  return { ok: true };
}

async function validarVendedor(supabase, solicitud, { pin, sesion }, verificarPin) {
  const r = await verificarPin(supabase, { pin, vendedorId: sesion?.id, sucursal: sesion?.sucursal_id || solicitud.sucursal_id });
  if (!r.ok) return r;
  const aliases = aliasesDeSesion({ ...sesion, ...r.user, aliases: sesion?.aliases });
  if (!solicitudEsDelVendedor(solicitud, aliases)) {
    return { ok: false, error: 'Esta solicitud es de otro vendedor.' };
  }
  return { ok: true, user: r.user };
}

async function leerSolicitud(supabase, id) {
  const { data, error } = await supabase.from('ruta_cxc_aprobaciones').select('*').eq('id', id).maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!data) return { ok: false, error: 'La solicitud ya no existe.' };
  return { ok: true, solicitud: data };
}

/**
 * El vendedor aprueba con su PIN y se ejecuta el pago atómico.
 * El pago usa `pago_id` como identificador de solicitud, así que reintentar nunca cobra dos veces.
 */
export async function aprobarSolicitudCobro(supabase, { solicitudId, pin, sesion } = {}, {
  verificarPin = verificarPinVendedorSesionRuta, pagar = pagarCreditosRutaConPin,
} = {}) {
  if (!supabase) return { ok: false, error: 'Sin conexión.' };
  const leida = await leerSolicitud(supabase, solicitudId);
  if (!leida.ok) return leida;
  const { solicitud } = leida;
  if (!solicitudRequiereAccion(solicitud)) {
    return { ok: false, error: `La solicitud ya está ${solicitud.estado}.` };
  }
  const val = await validarVendedor(supabase, solicitud, { pin, sesion }, verificarPin);
  if (!val.ok) return val;

  let reclamada = solicitud.estado === 'aprobada';
  if (!reclamada) {
    const { data, error } = await supabase.from('ruta_cxc_aprobaciones').update({
      estado: 'aprobada', resuelta_por: val.user?.nombre || sesion?.nombre || null, resuelta_at: new Date().toISOString(),
    }).eq('id', solicitud.id).eq('estado', 'pendiente').select('id');
    if (error) return { ok: false, error: error.message };
    reclamada = Boolean(data?.length);
  }
  if (!reclamada) return { ok: false, error: 'La solicitud ya fue respondida.' };

  const movimientoIds = idsMovimientoDeSolicitud(solicitud);
  if (!movimientoIds.length) {
    await supabase.from('ruta_cxc_aprobaciones').update({ estado: 'pendiente', resuelta_por: null, resuelta_at: null })
      .eq('id', solicitud.id).eq('estado', 'aprobada').is('aplicada_at', null);
    return { ok: false, error: 'La solicitud no trae folios para cobrar. Cancélala y vuelve a solicitar el cobro.' };
  }

  let pago;
  try {
    pago = await pagar(supabase, {
      movimientoIds,
      sucursal: solicitud.sucursal_id,
      cajeroUser: { id: solicitud.cajero_id, nombre: solicitud.cajero_nombre },
      montoPagar: Number(solicitud.monto),
      // pago_id es el id idempotente; si falta (filas viejas), usar el id de la solicitud.
      solicitudId: solicitud.pago_id || solicitud.id,
    });
  } catch (e) {
    pago = { ok: false, error: e?.message || String(e) };
  }
  if (!pago?.ok) {
    await supabase.from('ruta_cxc_aprobaciones').update({ estado: 'pendiente', resuelta_por: null, resuelta_at: null })
      .eq('id', solicitud.id).eq('estado', 'aprobada').is('aplicada_at', null);
    return { ok: false, error: pago?.error || 'No se pudo registrar el pago.' };
  }
  const { error: eFin } = await supabase.from('ruta_cxc_aprobaciones').update({
    aplicada_at: new Date().toISOString(), resultado: pago,
  }).eq('id', solicitud.id);
  await cerrarAvisoCobro(supabase, solicitud.id, val.user?.nombre || sesion?.nombre);
  return { ok: true, pago, aviso: eFin ? 'El pago se registró, pero no se pudo actualizar el estado de la solicitud.' : null };
}

export async function rechazarSolicitudCobro(supabase, { solicitudId, pin, sesion, motivo = '' } = {}, {
  verificarPin = verificarPinVendedorSesionRuta,
} = {}) {
  if (!supabase) return { ok: false, error: 'Sin conexión.' };
  const leida = await leerSolicitud(supabase, solicitudId);
  if (!leida.ok) return leida;
  if (leida.solicitud.estado !== 'pendiente') return { ok: false, error: `La solicitud ya está ${leida.solicitud.estado}.` };
  const val = await validarVendedor(supabase, leida.solicitud, { pin, sesion }, verificarPin);
  if (!val.ok) return val;
  const { data, error } = await supabase.from('ruta_cxc_aprobaciones').update({
    estado: 'rechazada', motivo: String(motivo || '').trim() || null,
    resuelta_por: val.user?.nombre || sesion?.nombre || null, resuelta_at: new Date().toISOString(),
  }).eq('id', solicitudId).eq('estado', 'pendiente').select('id');
  if (error) return { ok: false, error: error.message };
  if (!data?.length) return { ok: false, error: 'La solicitud ya fue respondida.' };
  await cerrarAvisoCobro(supabase, solicitudId, val.user?.nombre || sesion?.nombre);
  return { ok: true };
}
