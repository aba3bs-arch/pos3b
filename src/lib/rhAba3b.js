import { etiquetaTienda, listarSucursalesOperativas, normalizarCodigoTienda } from '../constants/sucursales.js';
import { esAdministradorPrincipal, nombreEsAdminPrincipal, verificarAdminPrincipal } from './adminPrincipal.js';
import { verificarPinAdministradorGlobal } from './autorizacionTurnoFueraHorario.js';
import { nombresMismaPersona, resolverTipoEmpleado, puedeAgregarEmpleadoTienda } from './empleadosVisibles.js';
import { detectarConflictoAltaUsuario } from './usuariosDuplicados.js';
import { armarExtrasDesdeForm } from './rhIneOcr.js';
import { normalizarRol } from './roles.js';
import { pinEsCubreTurnoDeSucursal } from './cubreTurnoSync.js';
import {
  AVISO_FALTA_FOTOS_CHECADOR,
  errorFaltaColumnaFotosChecador,
  normalizarFotosChecador,
} from './fotosChecador.js';

export const AVISO_FALTA_RH_ABA3B =
  'Ejecuta en Supabase: supabase/fix_rh_aba3b.sql para el módulo RH ABA3B.';

export const TIPOS_EMPLEADO_RH = [
  { id: 'tienda', label: 'Empleado de tienda' },
  { id: 'cubre_turno', label: 'Cubre turnos' },
  { id: 'indirecto', label: 'Empleado indirecto (MAIN)' },
  { id: 'administrador', label: 'Administrador' },
];

export const MOTIVOS_BAJA_RH = [
  'Renuncia voluntaria',
  'Despido',
  'Abandono de empleo',
  'Fin de contrato / temporal',
  'Fin de cubre turno',
  'Jubilación',
  'Fallecimiento',
  'Otro',
];

export const PUESTOS_RH = [
  'Cajero',
  'Auxiliar de piso',
  'Encargado de tienda',
  'Supervisor',
  'Repartidor / Recolector',
  'Cubre turnos',
  'Administrativo',
  'Contabilidad',
  'Almacén',
  'Indirecto MAIN',
  'Administrador',
  'Otro',
];

function esErrorTablaRh(error) {
  const msg = String(error?.message || '');
  return (
    error?.code === '42P01'
    || (msg.includes('relation') && msg.includes('rh_'))
    || (msg.toLowerCase().includes('schema cache') && msg.includes('rh_'))
  );
}

function errorCheckTipoEmpleado(error) {
  const msg = String(error?.message || '').toLowerCase();
  return error?.code === '23514' && msg.includes('tipo_empleado');
}

/** Inserta expediente. Si la base aún no acepta tipo administrador, lo guarda como indirecto con rol Administrador. */
async function insertarRhEmpleado(supabase, row) {
  const res = await supabase.from('rh_empleados').insert([row]).select('*').single();
  if (!res.error) return { data: res.data, error: null };
  if (row.tipo_empleado === 'administrador' && errorCheckTipoEmpleado(res.error)) {
    const retry = await supabase.from('rh_empleados').insert([{
      ...row,
      tipo_empleado: 'indirecto',
      rol_sistema: 'Administrador',
      sucursal_id: 'MAIN',
      puesto: row.puesto || 'Administrador',
    }]).select('*').single();
    if (!retry.error) return { data: retry.data, error: null };
    return { data: null, error: retry.error };
  }
  return { data: null, error: res.error };
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function hoyYmd() {
  return new Date().toISOString().slice(0, 10);
}

export function etiquetaTipoEmpleadoRh(tipo) {
  return TIPOS_EMPLEADO_RH.find((t) => t.id === tipo)?.label || tipo || '—';
}

export function etiquetaEstadoRh(estado) {
  if (estado === 'baja') return 'Inactivo (baja)';
  if (estado === 'activo') return 'Activo';
  return estado || '—';
}

export function nombreCompletoRh(row) {
  if (row?.nombre_completo) return String(row.nombre_completo).trim();
  return [row?.nombre, row?.apellidos].filter(Boolean).join(' ').trim() || 'Sin nombre';
}

/** Baja no recontratable: el reingreso exige PUN del administrador principal (AMR). */
export function requierePinAdminPrincipalParaAlta(emp) {
  if (!emp) return false;
  return emp.estado === 'baja' && emp.recontratable === false;
}

export function usuarioCoincideConEmpleadoRh(usuario, emp) {
  if (!usuario || !emp) return false;
  if (emp.usuario_id && String(usuario.id) === String(emp.usuario_id)) return true;
  const nomRh = nombreCompletoRh(emp);
  return nombresMismaPersona(usuario.nombre, nomRh) || nombresMismaPersona(usuario.nombre, emp.nombre);
}

/** Expediente de administrador: pestaña propia, no nómina de tienda. */
export function esExpedienteAdministrador(emp) {
  if (!emp) return false;
  const tipo = String(emp.tipo_empleado || '').trim().toLowerCase();
  if (tipo === 'administrador' || tipo === 'admin') return true;
  return normalizarRol(emp.rol_sistema) === 'Administrador';
}

/**
 * Un expediente de empleado no se reutiliza para un administrador, ni al revés,
 * salvo que ya esté ligado por usuario_id.
 */
export function expedienteRhCompatibleConUsuario(usuario, emp) {
  if (!usuario || !emp) return false;
  if (emp.usuario_id && String(emp.usuario_id) === String(usuario.id)) return true;
  const usuarioEsAdmin = normalizarRol(usuario.rol) === 'Administrador';
  return usuarioEsAdmin === esExpedienteAdministrador(emp);
}

/** Cubre turno: sin usuario POS ni nómina (se paga como gasto CUBRE TURNO). */
export function esExpedienteCubreTurno(emp) {
  return normalizarTipo(emp?.tipo_empleado) === 'cubre_turno';
}

/** Extras de un expediente que pasa a Cubre Turno por reingreso/edición, conservando los demás datos. */
export function extrasParaCubreTurno(prev = {}, form = {}) {
  const base = prev && typeof prev === 'object' ? prev : {};
  const lista = Array.isArray(form.ct_sucursales)
    ? [...new Set(form.ct_sucursales.map((x) => String(x || '').trim().toUpperCase()).filter(Boolean))]
    : [];
  return {
    ...base,
    ct_sucursales: lista.length ? lista : (Array.isArray(base.ct_sucursales) && base.ct_sucursales.length ? base.ct_sucursales : null),
    ct_solo_dia: form.ct_solo_dia != null ? Boolean(form.ct_solo_dia) : Boolean(base.ct_solo_dia),
    ct_dias: Array.isArray(base.ct_dias) ? base.ct_dias : null,
    ct_disponibilidad: base.ct_disponibilidad || 'disponible',
    sin_nomina: true,
    pago_via: 'gasto_cubre_turno',
  };
}

function armarNombreCompleto(patch = {}) {
  if (patch.nombre_completo) return String(patch.nombre_completo).trim();
  return [patch.nombre, patch.apellidos].filter(Boolean).join(' ').trim();
}

function normalizarTipo(tipo, sucursalId) {
  const t = String(tipo || 'tienda').toLowerCase();
  if (t === 'administrador' || t === 'admin' || t === 'administradores') return 'administrador';
  if (t === 'cubre_turno' || t === 'cubre' || t === 'cubreturno') return 'cubre_turno';
  if (t === 'indirecto' || t === 'main') return 'indirecto';
  return 'tienda';
}

function sucursalParaTipo(tipo, sucursalId) {
  if (tipo === 'indirecto' || tipo === 'administrador') return 'MAIN';
  return String(sucursalId || '').trim().toUpperCase() || null;
}

export function puedeGestionarRh(user) {
  const r = normalizarRol(user?.rol);
  return r === 'Administrador' || r === 'Gerente';
}

function errorMencionaActivo(error) {
  return String(error?.message || '').toLowerCase().includes('activo');
}

/**
 * Elige expediente RH entre coincidencias.
 * En reingreso (usuario inactivo) prioriza la baja para no “perder” el expediente.
 */
export function elegirExpedienteRhDeHits(hits = [], { preferirBaja = false } = {}) {
  const list = Array.isArray(hits) ? hits.filter(Boolean) : [];
  if (!list.length) return null;
  if (preferirBaja) {
    const baja = list.find((e) => e.estado === 'baja');
    if (baja) return baja;
  }
  return list.find((e) => e.estado === 'activo') || list[0];
}

export async function buscarExpedienteRhDeUsuario(supabase, usuario, { preferirBaja = false } = {}) {
  if (!supabase || !usuario?.id) return { ok: true, empleado: null };
  const pedirBaja = preferirBaja || usuario.activo === false;
  const { data: byIdRows, error: eId } = await supabase
    .from('rh_empleados')
    .select('*')
    .eq('usuario_id', usuario.id)
    .limit(5);
  if (eId) {
    if (esErrorTablaRh(eId)) return { ok: false, error: AVISO_FALTA_RH_ABA3B, empleado: null };
    return { ok: false, error: eId.message, empleado: null };
  }
  if (byIdRows?.length) {
    return { ok: true, empleado: elegirExpedienteRhDeHits(byIdRows, { preferirBaja: pedirBaja }) };
  }

  const { data: list, error: eList } = await supabase
    .from('rh_empleados')
    .select('*')
    .order('updated_at', { ascending: false })
    .limit(500);
  if (eList) {
    if (esErrorTablaRh(eList)) return { ok: false, error: AVISO_FALTA_RH_ABA3B, empleado: null };
    return { ok: false, error: eList.message, empleado: null };
  }
  const hits = (list || []).filter((e) => usuarioCoincideConEmpleadoRh(usuario, e));
  if (hits.length === 0) return { ok: true, empleado: null };
  return { ok: true, empleado: elegirExpedienteRhDeHits(hits, { preferirBaja: pedirBaja }) };
}

export async function consultarRestriccionReingresoRh(supabase, usuario) {
  // Reingreso: preferir expediente en baja ligado al usuario (aunque exista otro activo homónimo).
  const res = await buscarExpedienteRhDeUsuario(supabase, usuario, { preferirBaja: true });
  if (!res.ok) {
    if (res.error === AVISO_FALTA_RH_ABA3B) {
      return { ok: true, requierePinPrincipal: false, empleado: null };
    }
    return { ok: false, error: res.error, requierePinPrincipal: false, empleado: null };
  }
  return {
    ok: true,
    requierePinPrincipal: requierePinAdminPrincipalParaAlta(res.empleado),
    empleado: res.empleado,
  };
}

async function listarUsuariosPosParaMatch(supabase) {
  const intentos = [
    'id, nombre, pin, activo, sucursal_id, rol, tipo_empleado, dispositivo_id, dispositivo_id_2',
    'id, nombre, pin, activo, sucursal_id, rol, tipo_empleado',
    'id, nombre, activo, sucursal_id, rol, tipo_empleado',
  ];
  for (const cols of intentos) {
    const { data, error } = await supabase.from('usuarios').select(cols);
    if (!error) return { ok: true, usuarios: data || [] };
    if (!String(error.message || '').includes('column')) {
      return { ok: false, error: error.message, usuarios: [] };
    }
  }
  return { ok: false, error: 'No se pudieron leer usuarios.', usuarios: [] };
}

/**
 * Activa o desactiva el usuario POS ligado (por id o por nombre).
 * Así la baja de RH deja de verse en nómina, turnos y Usuarios.
 */
async function sincronizarUsuarioPosActivo(supabase, emp, activo) {
  if (!supabase || !emp) return { ok: true, ids: [] };
  // Cubre turno no tiene usuario POS ni nómina: nunca se reactiva un usuario por su expediente.
  if (activo && esExpedienteCubreTurno(emp)) return { ok: true, ids: [], omitido: true };
  const list = await listarUsuariosPosParaMatch(supabase);
  if (!list.ok) return { ok: false, error: list.error, ids: [] };

  const ids = idsUsuariosLigadosARh(emp, list.usuarios);
  if (ids.length === 0) return { ok: true, ids: [] };

  const { error } = await supabase.from('usuarios').update({ activo }).in('id', ids);
  if (error) {
    if (errorMencionaActivo(error)) {
      return { ok: true, ids: [], aviso: 'Ejecuta supabase/fix_usuarios_activo.sql para ocultar bajas en POS.' };
    }
    return { ok: false, error: error.message, ids: [] };
  }

  if (!emp.usuario_id && ids.length === 1) {
    await supabase.from('rh_empleados').update({ usuario_id: ids[0] }).eq('id', emp.id);
  }
  return { ok: true, ids };
}

function idsUsuariosLigadosARh(emp, usuarios) {
  const ids = [];
  const seen = new Set();
  const push = (id) => {
    const k = String(id || '');
    if (!k || seen.has(k)) return;
    seen.add(k);
    ids.push(k);
  };
  const lista = usuarios || [];
  const soloAdmin = esExpedienteAdministrador(emp);
  if (emp?.usuario_id) {
    const ligado = lista.find((u) => String(u.id) === String(emp.usuario_id));
    if (!soloAdmin || !ligado || normalizarRol(ligado.rol) === 'Administrador') {
      push(emp.usuario_id);
    }
  }
  for (const u of lista) {
    if (soloAdmin && normalizarRol(u.rol) !== 'Administrador') continue;
    if (usuarioCoincideConEmpleadoRh(u, emp)) push(u.id);
  }
  return ids;
}

async function sincronizarUsuarioPosSucursal(supabase, emp, sucursal_id) {
  if (!supabase || !emp) return { ok: true, ids: [] };
  const list = await listarUsuariosPosParaMatch(supabase);
  if (!list.ok) return { ok: false, error: list.error, ids: [] };
  const ids = idsUsuariosLigadosARh(emp, list.usuarios);
  if (ids.length === 0) return { ok: true, ids: [] };
  if (esExpedienteAdministrador(emp)) {
    const { error } = await supabase
      .from('usuarios')
      .update({ sucursal_id: 'MAIN', tipo_empleado: 'indirecto', rol: 'Administrador' })
      .in('id', ids);
    if (error) return { ok: false, error: error.message, ids: [] };
    return { ok: true, ids };
  }
  const tipo = emp.tipo_empleado === 'indirecto' ? 'indirecto' : 'tienda';
  const { error } = await supabase
    .from('usuarios')
    .update({ sucursal_id, tipo_empleado: tipo })
    .in('id', ids);
  if (error) {
    if (error.code === '23505') {
      return { ok: false, error: `PIN duplicado en ${etiquetaTienda(sucursal_id)}. Cambia el PIN en Usuarios antes de moverlo.`, ids: [] };
    }
    return { ok: false, error: error.message, ids: [] };
  }
  return { ok: true, ids };
}

/**
 * Mueve a un empleado de tienda a otra sucursal (POS + expediente RH).
 * Indirectos / MAIN no aplican. Máx. 2 empleados de tienda activos por sucursal.
 */
export async function cambiarTiendaEmpleadoPosYRh(supabase, usuario, sucursalNueva, { user } = {}) {
  if (!puedeGestionarRh(user)) {
    return { ok: false, error: 'Solo administrador o gerente pueden cambiar de tienda a un empleado.' };
  }
  if (!supabase || !usuario?.id) return { ok: false, error: 'Usuario inválido.' };
  if (resolverTipoEmpleado(usuario) === 'indirecto') {
    return {
      ok: false,
      error: 'Los indirectos / MAIN no se asignan a una tienda (aparecen en todas). Cambia el tipo a «De tienda» si debe quedar en una sucursal.',
    };
  }
  const suc = normalizarCodigoTienda(sucursalNueva);
  if (!suc || suc === 'MAIN') {
    return { ok: false, error: 'Elige una sucursal operativa (no MAIN). Para MAIN usa tipo Indirecto.' };
  }
  const origen = normalizarCodigoTienda(usuario.sucursal_id) || '';
  if (origen === suc) {
    return { ok: false, error: `${usuario.nombre || 'El empleado'} ya está en ${etiquetaTienda(suc)}.` };
  }

  const list = await listarUsuariosPosParaMatch(supabase);
  if (!list.ok) return { ok: false, error: list.error };
  if (usuario.activo !== false && normalizarRol(usuario.rol) !== 'Administrador') {
    const cupo = puedeAgregarEmpleadoTienda(list.usuarios, suc, { excluirId: usuario.id });
    if (!cupo.ok) return cupo;
  }

  const pin = String(usuario.pin || '').trim();
  if (pin) {
    const pinDup = (list.usuarios || []).some((u) => (
      String(u.id) !== String(usuario.id)
      && u.activo !== false
      && String(u.pin || '') === pin
      && normalizarCodigoTienda(u.sucursal_id) === suc
    ));
    if (pinDup) {
      return { ok: false, error: `El PIN ya lo usa otro empleado en ${etiquetaTienda(suc)}. Cambia el PIN antes de moverlo.` };
    }
    const cubre = await pinEsCubreTurnoDeSucursal(supabase, pin, suc);
    if (cubre.coincide) {
      return { ok: false, error: `Ese PIN es el de cubre turno de ${etiquetaTienda(suc)}. Cambia el PIN antes de moverlo.` };
    }
  }

  const { error } = await supabase
    .from('usuarios')
    .update({ sucursal_id: suc, tipo_empleado: 'tienda' })
    .eq('id', usuario.id);
  if (error) {
    if (error.code === '23505' || String(error.message || '').includes('duplicate')) {
      return { ok: false, error: `PIN duplicado en ${etiquetaTienda(suc)}. Cambia el PIN antes de moverlo.` };
    }
    if (String(error.message || '').includes('sucursal_id')) {
      return { ok: false, error: 'Ejecuta supabase/fix_usuarios_sucursal.sql en Supabase.' };
    }
    return { ok: false, error: error.message };
  }

  const rh = await buscarExpedienteRhDeUsuario(supabase, { ...usuario, sucursal_id: suc });
  if (rh.ok && rh.empleado && rh.empleado.tipo_empleado !== 'indirecto') {
    await supabase
      .from('rh_empleados')
      .update({ sucursal_id: suc, updated_at: new Date().toISOString() })
      .eq('id', rh.empleado.id);
    await registrarMovimiento(supabase, {
      empleadoId: rh.empleado.id,
      tipo: 'edicion',
      titulo: 'Cambio de sucursal',
      detalle: `${etiquetaTienda(origen || '—')} → ${etiquetaTienda(suc)}`,
      payload: { origen, destino: suc, usuario_id: usuario.id },
      actor: user,
    });
  } else if (rh.error === AVISO_FALTA_RH_ABA3B) {
    /* POS ya quedó actualizado */
  }

  return {
    ok: true,
    sucursal_id: suc,
    teniaDispositivo: !!(usuario.dispositivo_id || usuario.dispositivo_id_2),
    mensaje: `${usuario.nombre} pasó de ${etiquetaTienda(origen || '—')} a ${etiquetaTienda(suc)}. Su PIN ahora vale en esa tienda.`,
  };
}

/** Cambia sucursal desde un expediente RH (actualiza POS si hay usuario ligado). */
export async function cambiarTiendaDesdeRh(supabase, empleadoRh, sucursalNueva, { user } = {}) {
  if (!empleadoRh) return { ok: false, error: 'Empleado inválido.' };
  if (esExpedienteAdministrador(empleadoRh)) {
    return {
      ok: false,
      error: 'Los administradores no se asignan a una tienda. Su expediente queda en la pestaña Administradores.',
    };
  }
  const suc = normalizarCodigoTienda(sucursalNueva);
  const list = await listarUsuariosPosParaMatch(supabase);
  if (!list.ok) return { ok: false, error: list.error };
  const usuario = (list.usuarios || []).find((u) => usuarioCoincideConEmpleadoRh(u, empleadoRh))
    || (empleadoRh.usuario_id
      ? (list.usuarios || []).find((u) => String(u.id) === String(empleadoRh.usuario_id))
      : null);
  if (usuario) {
    return cambiarTiendaEmpleadoPosYRh(supabase, usuario, suc, { user });
  }
  if (!puedeGestionarRh(user)) {
    return { ok: false, error: 'Solo administrador o gerente pueden cambiar de tienda.' };
  }
  if (empleadoRh.tipo_empleado === 'indirecto') {
    return { ok: false, error: 'Los indirectos quedan en MAIN (todas las sucursales).' };
  }
  if (!suc || suc === 'MAIN') {
    return { ok: false, error: 'Elige una sucursal operativa (no MAIN).' };
  }
  const origen = normalizarCodigoTienda(empleadoRh.sucursal_id) || '';
  if (origen === suc) {
    return { ok: false, error: `${nombreCompletoRh(empleadoRh)} ya está en ${etiquetaTienda(suc)}.` };
  }
  const { error } = await supabase
    .from('rh_empleados')
    .update({ sucursal_id: suc, updated_at: new Date().toISOString() })
    .eq('id', empleadoRh.id);
  if (error) return { ok: false, error: error.message };
  await registrarMovimiento(supabase, {
    empleadoId: empleadoRh.id,
    tipo: 'edicion',
    titulo: 'Cambio de sucursal',
    detalle: `${etiquetaTienda(origen || '—')} → ${etiquetaTienda(suc)} (solo RH; sin usuario POS)`,
    payload: { origen, destino: suc },
    actor: user,
  });
  return {
    ok: true,
    sucursal_id: suc,
    mensaje: `${nombreCompletoRh(empleadoRh)} quedó en ${etiquetaTienda(suc)} en RH. Si debe entrar al POS, asígnalo también en Usuarios.`,
  };
}

function partirNombreUsuario(nombreCompleto) {
  const nombre = String(nombreCompleto || '').trim();
  const partes = nombre.split(/\s+/).filter(Boolean);
  if (partes.length <= 1) return { nombre: nombre || 'Sin nombre', apellidos: null };
  return { nombre: partes[0], apellidos: partes.slice(1).join(' ') };
}

export async function asegurarExpedienteRhDesdeUsuario(supabase, usuario, { user, estadoInicial = 'activo' } = {}) {
  if (!supabase || !usuario?.id) return { ok: false, error: 'Usuario inválido.', empleado: null };
  const prev = await buscarExpedienteRhDeUsuario(supabase, usuario);
  if (!prev.ok) return prev;
  if (prev.empleado && expedienteRhCompatibleConUsuario(usuario, prev.empleado)) {
    if (!prev.empleado.usuario_id) {
      await supabase.from('rh_empleados').update({ usuario_id: usuario.id }).eq('id', prev.empleado.id);
      return { ok: true, empleado: { ...prev.empleado, usuario_id: usuario.id }, creado: false };
    }
    return { ok: true, empleado: prev.empleado, creado: false };
  }

  const { nombre, apellidos } = partirNombreUsuario(usuario.nombre);
  const usuarioEsAdmin = normalizarRol(usuario.rol) === 'Administrador';
  const tipoPos = resolverTipoEmpleado(usuario);
  const tipo = usuarioEsAdmin ? 'administrador' : (tipoPos === 'indirecto' ? 'indirecto' : 'tienda');
  const sucursal_id = sucursalParaTipo(tipo, usuario.sucursal_id);
  const row = {
    usuario_id: usuario.id,
    nombre,
    apellidos,
    nombre_completo: String(usuario.nombre || '').trim() || nombre,
    tipo_empleado: tipo,
    estado: estadoInicial === 'baja' ? 'baja' : 'activo',
    sucursal_id,
    puesto: usuarioEsAdmin ? 'Administrador' : null,
    rol_sistema: usuarioEsAdmin ? 'Administrador' : (String(usuario.rol || '').trim() || null),
    fecha_alta: hoyYmd(),
    recontratable: true,
    documentos: {},
    extras: {},
    created_by: user?.nombre || null,
    updated_at: new Date().toISOString(),
  };

  const ins = await insertarRhEmpleado(supabase, row);
  if (ins.error) {
    if (esErrorTablaRh(ins.error)) return { ok: false, error: AVISO_FALTA_RH_ABA3B, empleado: null };
    return { ok: false, error: ins.error.message, empleado: null };
  }
  const data = ins.data;
  const folio = `RH-${String(data.id).replace(/-/g, '').slice(0, 8).toUpperCase()}`;
  await supabase.from('rh_empleados').update({ folio }).eq('id', data.id);
  await registrarMovimiento(supabase, {
    empleadoId: data.id,
    tipo: estadoInicial === 'baja' ? 'baja' : 'alta',
    titulo: estadoInicial === 'baja' ? 'Baja desde Usuarios (expediente creado)' : 'Alta ligada a usuario POS',
    detalle: `${esExpedienteAdministrador(data) ? 'Administrador' : etiquetaTipoEmpleadoRh(data.tipo_empleado || tipo)} · ${sucursal_id ? etiquetaTienda(data.sucursal_id || sucursal_id) : '—'}`,
    payload: { origen: 'usuarios', usuario_id: usuario.id },
    actor: user,
  });
  return { ok: true, empleado: { ...data, folio }, creado: true };
}

/** Administradores activos que todavía no tienen expediente en RH. */
export function administradoresSinExpedienteRh(usuarios = [], expedientes = []) {
  return (usuarios || []).filter((u) => {
    if (!u?.id || u.activo === false) return false;
    if (normalizarRol(u.rol) !== 'Administrador') return false;
    return !(expedientes || []).some(
      (e) => usuarioCoincideConEmpleadoRh(u, e) && expedienteRhCompatibleConUsuario(u, e),
    );
  });
}

/** Crea en RH el expediente de cada administrador activo que aún no lo tenga. */
export async function sincronizarAdministradoresRh(supabase, { user } = {}) {
  if (!supabase) return { ok: true, creados: 0, errores: [] };
  let usr = await supabase.from('usuarios').select('id, nombre, rol, sucursal_id, tipo_empleado, activo').eq('rol', 'Administrador');
  if (usr.error && errorMencionaActivo(usr.error)) {
    usr = await supabase.from('usuarios').select('id, nombre, rol, sucursal_id, tipo_empleado').eq('rol', 'Administrador');
  }
  if (usr.error) return { ok: false, creados: 0, errores: [usr.error.message] };
  const exp = await supabase.from('rh_empleados').select('*').limit(2000);
  if (exp.error) {
    if (esErrorTablaRh(exp.error)) return { ok: false, creados: 0, errores: [AVISO_FALTA_RH_ABA3B] };
    return { ok: false, creados: 0, errores: [exp.error.message] };
  }
  const faltan = administradoresSinExpedienteRh(usr.data || [], exp.data || []);
  let creados = 0;
  const errores = [];
  for (const admin of faltan) {
    // eslint-disable-next-line no-await-in-loop
    const r = await asegurarExpedienteRhDesdeUsuario(supabase, admin, { user });
    if (!r.ok) errores.push(`${admin.nombre}: ${r.error}`);
    else if (r.creado) creados += 1;
  }
  return { ok: errores.length === 0, creados, errores };
}

async function registrarMovimiento(supabase, {
  empleadoId,
  tipo,
  titulo,
  detalle,
  payload,
  actor,
}) {
  const row = {
    empleado_id: empleadoId,
    tipo,
    titulo: titulo || tipo,
    detalle: detalle || null,
    payload: payload || {},
    actor_id: actor?.id || null,
    actor_nombre: actor?.nombre || null,
  };
  const { error } = await supabase.from('rh_movimientos').insert([row]);
  if (error && esErrorTablaRh(error)) return { ok: false, error: AVISO_FALTA_RH_ABA3B };
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function listarEmpleadosRh(supabase, opts = {}) {
  if (!supabase) return { data: [], error: null };
  const estado = opts.estado || null;
  const tipo = opts.tipo || null;
  const q = String(opts.q || '').trim().toLowerCase();
  let query = supabase
    .from('rh_empleados')
    .select('*')
    .order('nombre_completo', { ascending: true })
    .limit(opts.limit || 500);
  if (estado) query = query.eq('estado', estado);
  if (tipo) query = query.eq('tipo_empleado', tipo);
  if (opts.sucursal) query = query.eq('sucursal_id', String(opts.sucursal).toUpperCase());
  const { data, error } = await query;
  if (error) {
    if (esErrorTablaRh(error)) return { data: [], error: AVISO_FALTA_RH_ABA3B };
    return { data: [], error: error.message };
  }
  let list = data || [];
  if (q) {
    list = list.filter((e) => {
      const blob = [
        e.nombre_completo, e.nombre, e.apellidos, e.curp, e.rfc, e.nss,
        e.telefono, e.email, e.folio, e.puesto, e.sucursal_id,
      ].join(' ').toLowerCase();
      return blob.includes(q);
    });
  }
  return { data: list, error: null };
}

export async function obtenerEmpleadoRh(supabase, id) {
  if (!supabase || !id) return { ok: false, error: 'Empleado inválido.' };
  const { data, error } = await supabase.from('rh_empleados').select('*').eq('id', id).maybeSingle();
  if (error) {
    if (esErrorTablaRh(error)) return { ok: false, error: AVISO_FALTA_RH_ABA3B };
    return { ok: false, error: error.message };
  }
  if (!data) return { ok: false, error: 'Empleado no encontrado.' };
  return { ok: true, empleado: data };
}

export async function listarHistorialRh(supabase, empleadoId, limit = 100) {
  if (!supabase || !empleadoId) return { data: [], error: null };
  const { data, error } = await supabase
    .from('rh_movimientos')
    .select('*')
    .eq('empleado_id', empleadoId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) {
    if (esErrorTablaRh(error)) return { data: [], error: AVISO_FALTA_RH_ABA3B };
    return { data: [], error: error.message };
  }
  return { data: data || [], error: null };
}

/**
 * Lista administradores para aprobación unánime de recontratación.
 * Incluye admins dados de baja (activo=false) para que el creador de la app
 * pueda aprobar aunque ya no labore en la empresa.
 */
export async function listarAdminsParaRecontratacion(supabase) {
  if (!supabase) return { ok: false, error: 'Sin conexión.', admins: [] };
  let consulta = await supabase
    .from('usuarios')
    .select('id, nombre, rol, activo, sucursal_id, es_admin_principal')
    .order('nombre', { ascending: true });
  if (consulta.error && String(consulta.error.message || '').toLowerCase().includes('es_admin_principal')) {
    consulta = await supabase
      .from('usuarios')
      .select('id, nombre, rol, activo, sucursal_id')
      .order('nombre', { ascending: true });
  }
  const { data, error } = consulta;
  if (error) return { ok: false, error: error.message, admins: [] };

  const hayCuentaOculta = (data || []).some((u) => u.es_admin_principal === true);
  const admins = (data || [])
    .filter((u) => normalizarRol(u.rol) === 'Administrador' && u.es_admin_principal !== true)
    .map((u) => ({
      id: u.id,
      nombre: u.nombre,
      activo: u.activo !== false,
      esPrincipal: !hayCuentaOculta && nombreEsAdminPrincipal(u.nombre),
      sucursal_id: u.sucursal_id,
    }));

  // La cuenta oculta no se lista con nombre. Solo queda el espacio para su PUN.
  if (hayCuentaOculta || !admins.some((a) => a.esPrincipal)) {
    admins.unshift({
      id: null,
      nombre: 'Administrador principal',
      activo: true,
      esPrincipal: true,
      sucursal_id: 'MAIN',
      virtual: true,
      oculto: true,
    });
  }

  // Principal primero, luego activos, luego bajas.
  admins.sort((a, b) => {
    if (a.esPrincipal !== b.esPrincipal) return a.esPrincipal ? -1 : 1;
    if (a.activo !== b.activo) return a.activo ? -1 : 1;
    return String(a.nombre).localeCompare(String(b.nombre), 'es');
  });

  return { ok: true, admins };
}

/**
 * Crea o reactiva el usuario POS ligado a un expediente RH.
 * Sin esto el empleado no aparece en Usuarios ni en nómina.
 * Cubre turnos: no crea ficha individual (usan PIN de cubre).
 */
/**
 * Liga el expediente al administrador que ya entra al POS (mismo nombre o mismo PIN).
 * No cambia su PIN. Si no existe, crea un usuario con rol Administrador en MAIN.
 */
async function vincularOCrearUsuarioAdministrador(supabase, emp, { pin } = {}) {
  if (!supabase || !emp?.id) return { ok: false, error: 'Empleado inválido.' };
  const nombre = nombreCompletoRh(emp);
  const pinNorm = String(pin || '').trim();
  const list = await listarUsuariosPosParaMatch(supabase);
  if (!list.ok) return { ok: false, error: list.error };
  const usuarios = list.usuarios || [];
  const adminsActivos = usuarios.filter((u) => normalizarRol(u.rol) === 'Administrador' && u.activo !== false);

  const porId = emp.usuario_id
    ? adminsActivos.find((u) => String(u.id) === String(emp.usuario_id))
    : null;
  const porNombre = adminsActivos.filter((u) => nombresMismaPersona(u.nombre, nombre));
  let destino = porId || null;
  if (!destino) {
    if (porNombre.length > 1) {
      const sample = porNombre.slice(0, 3).map((u) => u.nombre).join(', ');
      return {
        ok: false,
        error: `Hay varios administradores activos con ese nombre (${sample}). Deja uno solo en Usuarios y vuelve a ligar el expediente.`,
      };
    }
    if (porNombre.length === 1) destino = porNombre[0];
  }

  const ligar = async (usuario, mensaje) => {
    await supabase.from('rh_empleados').update({
      usuario_id: usuario.id,
      rol_sistema: 'Administrador',
      updated_at: new Date().toISOString(),
    }).eq('id', emp.id);
    return {
      ok: true,
      usuario,
      creado: false,
      vinculado: true,
      mensaje,
    };
  };

  if (destino) {
    return ligar(
      destino,
      `${nombre} quedó en la pestaña Administradores, ligado a su usuario de Usuarios. El PIN con el que ya entra no cambió. No entra a nómina de tienda.`,
    );
  }

  if (pinNorm) {
    const pinOcupado = usuarios.find((u) => u.activo !== false && String(u.pin || '').trim() === pinNorm);
    if (pinOcupado) {
      if (normalizarRol(pinOcupado.rol) === 'Administrador') {
        return ligar(
          pinOcupado,
          `${nombre} se ligó al administrador que ya usa ese PIN (${pinOcupado.nombre}). No se creó otro acceso.`,
        );
      }
      return { ok: false, error: `Ese PIN ya lo usa ${pinOcupado.nombre}. Elige otro para el administrador.` };
    }
  } else {
    return {
      ok: false,
      error: 'No hay un administrador con ese nombre en Usuarios. Indica un PIN para crear su acceso.',
    };
  }

  const payload = {
    nombre,
    pin: pinNorm,
    rol: 'Administrador',
    tipo_empleado: 'indirecto',
    sucursal_id: 'MAIN',
    nomina_pagador: 'abarrotes',
    activo: true,
  };
  const { data, error } = await supabase.from('usuarios').insert([payload]).select('*').single();
  if (error) {
    if (error.code === '23505' || String(error.message).includes('duplicate')) {
      return { ok: false, error: `Ya existe un usuario con PIN ${pinNorm}. Elige otro PIN.` };
    }
    if (String(error.message).includes('activo')) {
      return { ok: false, error: 'Ejecuta supabase/fix_usuarios_activo.sql en Supabase.' };
    }
    return { ok: false, error: error.message };
  }
  await supabase.from('rh_empleados').update({
    usuario_id: data.id,
    rol_sistema: 'Administrador',
    updated_at: new Date().toISOString(),
  }).eq('id', emp.id);
  return {
    ok: true,
    usuario: data,
    creado: true,
    mensaje: `${nombre} dado de alta como administrador. Entra al POS con su PIN y queda en la pestaña Administradores. No entra a nómina de tienda.`,
  };
}

export async function crearOVincularUsuarioPosDesdeRh(supabase, emp, {
  pin,
  rol,
  nomina_pagador = 'abarrotes',
  user,
} = {}) {
  if (!supabase || !emp?.id) return { ok: false, error: 'Empleado inválido.' };
  const tipoRh = normalizarTipo(emp.tipo_empleado, emp.sucursal_id);
  if (tipoRh === 'administrador' || esExpedienteAdministrador(emp)) {
    return vincularOCrearUsuarioAdministrador(supabase, emp, { pin, user });
  }
  if (tipoRh === 'cubre_turno') {
    return {
      ok: true,
      omitido: true,
      mensaje: 'Cubre turnos no crea usuario POS individual (usa el PIN de cubre de la tienda).',
    };
  }

  const pinNorm = String(pin || '').trim();
  if (!pinNorm) {
    return { ok: false, error: 'Indica el PIN de acceso al POS (obligatorio para aparecer en Usuarios y nómina).' };
  }

  const tipoPos = tipoRh === 'indirecto' ? 'indirecto' : 'tienda';
  const sucursal_id = sucursalParaTipo(tipoPos, emp.sucursal_id);
  if (tipoPos === 'tienda' && !sucursal_id) {
    return { ok: false, error: 'Indica la sucursal del empleado.' };
  }

  const nombre = nombreCompletoRh(emp);
  const rolNorm = normalizarRol(rol || emp.rol_sistema || 'Cajero') || 'Cajero';

  const list = await listarUsuariosPosParaMatch(supabase);
  if (!list.ok) return { ok: false, error: list.error };

  if (emp.usuario_id) {
    const payload = {
      nombre,
      pin: pinNorm,
      rol: rolNorm,
      tipo_empleado: tipoPos,
      sucursal_id,
      nomina_pagador: nomina_pagador || 'abarrotes',
      activo: true,
    };
    const cubre = await pinEsCubreTurnoDeSucursal(supabase, pinNorm, sucursal_id);
    if (cubre.coincide) {
      return {
        ok: false,
        error: `Ese PIN es el de cubre turno de ${etiquetaTienda(sucursal_id)}. Elige otro PIN.`,
      };
    }
    const { error } = await supabase.from('usuarios').update(payload).eq('id', emp.usuario_id);
    if (error) {
      if (error.code === '23505' || String(error.message).includes('duplicate')) {
        return { ok: false, error: `Ya existe un usuario con PIN ${pinNorm} en ${etiquetaTienda(sucursal_id)}.` };
      }
      return { ok: false, error: error.message };
    }
    return {
      ok: true,
      usuario: { id: emp.usuario_id, ...payload },
      creado: false,
      mensaje: `${nombre} ya tiene acceso POS activo. Aparece en Usuarios y nómina.`,
    };
  }

  const conflicto = detectarConflictoAltaUsuario(list.usuarios, {
    nombre,
    sucursal_id,
    tipo_empleado: tipoPos,
  });
  if (!conflicto.ok && conflicto.tipo === 'activo') {
    const match = conflicto.matches?.[0];
    if (match?.id) {
      await supabase.from('rh_empleados').update({ usuario_id: match.id, updated_at: new Date().toISOString() }).eq('id', emp.id);
      await supabase.from('usuarios').update({
        activo: true,
        nombre,
        tipo_empleado: tipoPos,
        sucursal_id,
        rol: rolNorm,
      }).eq('id', match.id);
      return {
        ok: true,
        usuario: match,
        creado: false,
        vinculado: true,
        mensaje: `${nombre} vinculado al usuario POS existente. Ya aparece en Usuarios y nómina.`,
      };
    }
    return { ok: false, error: conflicto.error };
  }

  if (!conflicto.ok && conflicto.tipo === 'baja' && conflicto.matches?.[0]) {
    const baja = conflicto.matches[0];
    const cubre = await pinEsCubreTurnoDeSucursal(supabase, pinNorm, sucursal_id);
    if (cubre.coincide) {
      return {
        ok: false,
        error: `Ese PIN es el de cubre turno de ${etiquetaTienda(sucursal_id)}. Elige otro PIN.`,
      };
    }
    const { error } = await supabase.from('usuarios').update({
      nombre,
      pin: pinNorm,
      rol: rolNorm,
      tipo_empleado: tipoPos,
      sucursal_id,
      nomina_pagador: nomina_pagador || 'abarrotes',
      activo: true,
    }).eq('id', baja.id);
    if (error) {
      if (error.code === '23505' || String(error.message).includes('duplicate')) {
        return { ok: false, error: `Ya existe un usuario con PIN ${pinNorm} en ${etiquetaTienda(sucursal_id)}.` };
      }
      return { ok: false, error: error.message };
    }
    await supabase.from('rh_empleados').update({ usuario_id: baja.id, updated_at: new Date().toISOString() }).eq('id', emp.id);
    return {
      ok: true,
      usuario: { ...baja, activo: true, pin: pinNorm },
      creado: false,
      reactivado: true,
      mensaje: `${nombre} reactivada en POS. Ya aparece en Usuarios y nómina.`,
    };
  }

  if (tipoPos === 'tienda' && rolNorm !== 'Administrador') {
    const cupo = puedeAgregarEmpleadoTienda(list.usuarios, sucursal_id);
    if (!cupo.ok) return { ok: false, error: cupo.error };
  }

  const cubre = await pinEsCubreTurnoDeSucursal(supabase, pinNorm, sucursal_id);
  if (cubre.coincide) {
    return {
      ok: false,
      error: `Ese PIN es el de cubre turno de ${etiquetaTienda(sucursal_id)}. Elige otro PIN.`,
    };
  }

  const payload = {
    nombre,
    pin: pinNorm,
    rol: rolNorm,
    tipo_empleado: tipoPos,
    sucursal_id,
    nomina_pagador: nomina_pagador || 'abarrotes',
    activo: true,
  };
  const { data, error } = await supabase.from('usuarios').insert([payload]).select('*').single();
  if (error) {
    if (error.code === '23505' || String(error.message).includes('duplicate')) {
      return { ok: false, error: `Ya existe un usuario con PIN ${pinNorm} en ${etiquetaTienda(sucursal_id)}.` };
    }
    if (String(error.message).includes('activo')) {
      return { ok: false, error: 'Ejecuta supabase/fix_usuarios_activo.sql en Supabase.' };
    }
    return { ok: false, error: error.message };
  }

  await supabase.from('rh_empleados').update({
    usuario_id: data.id,
    updated_at: new Date().toISOString(),
  }).eq('id', emp.id);

  await registrarMovimiento(supabase, {
    empleadoId: emp.id,
    tipo: 'alta',
    titulo: 'Acceso POS creado desde RH',
    detalle: `Usuario POS · ${etiquetaTienda(sucursal_id)} · rol ${rolNorm}`,
    payload: { usuario_id: data.id, sucursal_id, rol: rolNorm },
    actor: user,
  });

  return {
    ok: true,
    usuario: data,
    creado: true,
    mensaje: `${nombre} dado de alta en POS. Ya aparece en Usuarios y nómina.`,
  };
}

/** Copia las fotos de rostro del aspirante a usuarios.fotos_checador (reloj checador). */
export async function copiarFotosChecadorAUsuario(supabase, usuarioId, fotosChecador) {
  const fotos = normalizarFotosChecador(fotosChecador);
  if (!supabase || !usuarioId || !fotos.length) return { copiadas: false };
  const { error } = await supabase.from('usuarios').update({ fotos_checador: fotos }).eq('id', usuarioId);
  if (error) {
    return {
      copiadas: false,
      error: errorFaltaColumnaFotosChecador(error) ? AVISO_FALTA_FOTOS_CHECADOR : error.message,
    };
  }
  return { copiadas: true };
}

export async function altaEmpleadoRh(supabase, form = {}, { user } = {}) {
  if (!puedeGestionarRh(user)) {
    return { ok: false, error: 'Solo administrador o gerente pueden dar de alta.' };
  }
  if (!supabase) return { ok: false, error: 'Sin conexión.' };
  const nombre = String(form.nombre || '').trim();
  if (!nombre) return { ok: false, error: 'Indica el nombre.' };
  const tipo = normalizarTipo(form.tipo_empleado, form.sucursal_id);
  let sucursal_id = sucursalParaTipo(tipo, form.sucursal_id);
  if (tipo === 'tienda' && !sucursal_id) {
    return { ok: false, error: 'Indica la sucursal del empleado de tienda.' };
  }
  if (tipo === 'tienda' && !listarSucursalesOperativas().includes(sucursal_id) && sucursal_id !== 'MAIN') {
    // permitir cualquier código operativo o MAIN
  }
  if (tipo === 'cubre_turno' && !sucursal_id) {
    // Pool multi-tienda: si no eligen base, usa la primera habilitada o FUSION.
    const lista = Array.isArray(form.ct_sucursales) ? form.ct_sucursales.filter(Boolean) : [];
    if (!lista.length) {
      return { ok: false, error: 'Indica en qué sucursales puede cubrir el CT (al menos una).' };
    }
    sucursal_id = String(lista[0] || 'FUSION').toUpperCase();
  }

  const nombre_completo = armarNombreCompleto({ ...form, nombre }) || nombre;
  const pinAlta = String(form.pin || form.pin_acceso || '').trim();
  if (tipo !== 'cubre_turno' && tipo !== 'administrador' && !pinAlta) {
    return {
      ok: false,
      error: 'Indica el PIN de acceso al POS. Sin PIN no aparece en Usuarios ni en nómina.',
    };
  }

  // Evitar doble expediente activo misma persona/tienda (y alta nueva si ya hay baja → reingreso).
  {
    const { data: rhExistentes, error: eRh } = await supabase
      .from('rh_empleados')
      .select('id, nombre, apellidos, nombre_completo, estado, sucursal_id, tipo_empleado, rol_sistema')
      .limit(500);
    if (!eRh && Array.isArray(rhExistentes)) {
      const mismaPersona = (e) => (
        nombresMismaPersona(nombre_completo, nombreCompletoRh(e))
        || nombresMismaPersona(nombre, e.nombre)
      );
      if (tipo === 'administrador') {
        const hits = rhExistentes.filter(mismaPersona);
        const adminActivo = hits.find((e) => e.estado === 'activo' && esExpedienteAdministrador(e));
        if (adminActivo) {
          return {
            ok: false,
            error: `Ya hay un expediente de administrador activo: ${nombreCompletoRh(adminActivo)}. Está en la pestaña Administradores.`,
          };
        }
        const adminBaja = hits.find((e) => e.estado === 'baja' && esExpedienteAdministrador(e));
        if (adminBaja) {
          return {
            ok: false,
            error: `${nombreCompletoRh(adminBaja)} ya está en Administradores (baja). Usa Reingresar alta en esa pestaña.`,
          };
        }
        const otroActivo = hits.find((e) => e.estado === 'activo' && !esExpedienteAdministrador(e));
        if (otroActivo) {
          return {
            ok: false,
            error: `${nombreCompletoRh(otroActivo)} ya es ${etiquetaTipoEmpleadoRh(otroActivo.tipo_empleado)}. No lo des de alta otra vez como administrador.`,
          };
        }
      } else {
        const ambitoNuevo = tipo === 'indirecto' ? 'MAIN' : sucursal_id;
        const mismoAmbito = (e) => {
          const t = normalizarTipo(e.tipo_empleado, e.sucursal_id);
          if (t === 'administrador' || esExpedienteAdministrador(e)) return false;
          const amb = t === 'indirecto' ? 'MAIN' : String(e.sucursal_id || '').toUpperCase();
          return amb === String(ambitoNuevo || '').toUpperCase();
        };
        const hits = rhExistentes.filter((e) => mismoAmbito(e) && mismaPersona(e));
        const activo = hits.find((e) => e.estado === 'activo');
        if (activo) {
          return {
            ok: false,
            error:
              `Ya existe un expediente activo de ${nombreCompletoRh(activo)} en `
              + `${etiquetaTienda(ambitoNuevo)}. No crees otro: edita ese o usa Reingreso si estaba de baja.`,
          };
        }
        const baja = hits.find((e) => e.estado === 'baja');
        if (baja) {
          return {
            ok: false,
            error:
              `${nombreCompletoRh(baja)} ya tiene expediente (baja). Usa Reingreso en RH ABA3B o Usuarios; no crees un segundo alta.`,
          };
        }
      }
    }
  }

  if (tipo !== 'administrador') {
    const listPos = await listarUsuariosPosParaMatch(supabase);
    if (listPos.ok) {
      const conflicto = detectarConflictoAltaUsuario(
        listPos.usuarios,
        { nombre: nombre_completo, sucursal_id, tipo_empleado: tipo === 'cubre_turno' ? 'tienda' : tipo },
      );
      // Un CT no usa usuario POS: una baja previa con ese nombre (p. ej. ex cajero) no lo bloquea.
      const bajaPrevia = tipo === 'cubre_turno' && conflicto.tipo === 'baja';
      if (!conflicto.ok && !bajaPrevia) {
        return { ok: false, error: conflicto.error };
      }
    }
  }

  const row = {
    nombre,
    apellidos: String(form.apellidos || '').trim() || null,
    nombre_completo,
    tipo_empleado: tipo,
    estado: 'activo',
    sucursal_id,
    puesto: String(form.puesto || '').trim() || null,
    rol_sistema: String(form.rol_sistema || '').trim() || null,
    fecha_nacimiento: form.fecha_nacimiento || null,
    curp: String(form.curp || '').trim().toUpperCase() || null,
    rfc: String(form.rfc || '').trim().toUpperCase() || null,
    nss: String(form.nss || '').trim() || null,
    telefono: String(form.telefono || '').trim() || null,
    telefono_emergencia: String(form.telefono_emergencia || '').trim() || null,
    contacto_emergencia: String(form.contacto_emergencia || '').trim() || null,
    email: String(form.email || '').trim() || null,
    direccion: String(form.direccion || '').trim() || null,
    colonia: String(form.colonia || '').trim() || null,
    ciudad: String(form.ciudad || '').trim() || null,
    estado_mx: String(form.estado_mx || '').trim() || null,
    cp: String(form.cp || '').trim() || null,
    banco: String(form.banco || '').trim() || null,
    clabe: String(form.clabe || '').trim() || null,
    salario_diario: form.salario_diario != null && form.salario_diario !== ''
      ? round2(form.salario_diario)
      : null,
    fecha_alta: form.fecha_alta || hoyYmd(),
    recontratable: true,
    documentos: form.documentos && typeof form.documentos === 'object' ? form.documentos : {},
    extras: armarExtrasDesdeForm(form, form.extras),
    created_by: user?.nombre || null,
    updated_at: new Date().toISOString(),
  };

  if (tipo === 'administrador') {
    row.tipo_empleado = 'administrador';
    row.rol_sistema = 'Administrador';
    row.puesto = row.puesto || 'Administrador';
    row.sucursal_id = 'MAIN';
  }

  const ins = await insertarRhEmpleado(supabase, row);
  if (ins.error) {
    if (esErrorTablaRh(ins.error)) return { ok: false, error: AVISO_FALTA_RH_ABA3B };
    return { ok: false, error: ins.error.message };
  }
  const data = ins.data;

  const folio = `RH-${String(data.id).replace(/-/g, '').slice(0, 8).toUpperCase()}`;
  await supabase.from('rh_empleados').update({ folio }).eq('id', data.id);

  await registrarMovimiento(supabase, {
    empleadoId: data.id,
    tipo: 'alta',
    titulo: 'Alta de empleado',
    detalle: `${etiquetaTipoEmpleadoRh(tipo)} · ${sucursal_id ? etiquetaTienda(sucursal_id) : '—'} · ingreso ${row.fecha_alta}`,
    payload: { tipo, sucursal_id, puesto: row.puesto },
    actor: user,
  });

  const empConFolio = { ...data, folio };
  let extraPos = '';
  let extraCt = '';
  if (tipo !== 'cubre_turno') {
    const pos = await crearOVincularUsuarioPosDesdeRh(supabase, empConFolio, {
      pin: pinAlta,
      rol: form.rol_sistema || row.rol_sistema || 'Cajero',
      nomina_pagador: form.nomina_pagador || 'abarrotes',
      user,
    });
    if (!pos.ok) {
      return {
        ok: false,
        error:
          `Expediente RH creado (${folio}), pero no se pudo crear el acceso POS: ${pos.error}. `
          + 'Abre el perfil del empleado y pulsa «Crear acceso POS» con un PIN.',
        empleado: empConFolio,
        folio,
      };
    }
    if (pos.usuario?.id) {
      empConFolio.usuario_id = pos.usuario.id;
    }
    extraPos = tipo === 'administrador'
      ? (pos.mensaje ? ` ${pos.mensaje}` : ' Queda en la pestaña Administradores.')
      : (pos.omitido ? '' : ' Ya aparece en Usuarios y nómina.');
    if (pos.usuario?.id) {
      const fotos = await copiarFotosChecadorAUsuario(
        supabase,
        pos.usuario.id,
        form.fotos_checador || data.extras?.fotos_checador,
      );
      if (fotos.copiadas) extraPos += ' Sus fotos de rostro quedaron en Usuarios para el checador.';
      else if (fotos.error) extraPos += ` (Fotos checador: ${fotos.error})`;
    }
    // Typo en nombre (Geovani/giovani): unificar si quedó otra ficha activa.
    if (pos.usuario?.id && !pos.omitido) {
      try {
        const { consolidarDuplicadosTrasAltaOReingreso } = await import('./usuariosDuplicados.js');
        const cons = await consolidarDuplicadosTrasAltaOReingreso(supabase, {
          conservarId: pos.usuario.id,
          user,
        });
        if (cons.desactivados?.length) {
          extraPos += ` Se unificó ${cons.desactivados.length} ficha(s) duplicada(s).`;
        }
      } catch {
        /* no bloquear alta */
      }
    }
  } else {
    // CT: sin usuario POS ni nómina. PIN = el universal de Configuración.
    // Nombre → catálogo gastos CUBRE TURNO; se notifica el PIN a usar.
    try {
      const { postAltaCubreTurno } = await import('./cubreTurnoAlta.js');
      const extrasCt = row.extras && typeof row.extras === 'object' ? row.extras : {};
      const post = await postAltaCubreTurno(supabase, empConFolio, extrasCt);
      if (post.ok) extraCt = ` ${post.mensaje}`;
      else if (post.error) extraCt = ` (Gasto/PIN: ${post.error})`;
    } catch (err) {
      extraCt = ` (Aviso CT: ${err?.message || 'revisar gastos/PIN'})`;
    }
  }

  return {
    ok: true,
    empleado: empConFolio,
    mensaje: (
      tipo === 'cubre_turno'
        ? `Alta CT · ${nombre_completo} (sin nómina).${extraCt}`
        : tipo === 'administrador'
          ? `Administrador registrado · ${nombre_completo}.${extraPos}`
          : `Alta registrada · ${nombre_completo}.${extraPos}`
    ),
  };
}

export async function editarEmpleadoRh(supabase, empleadoId, patch = {}, { user } = {}) {
  if (!puedeGestionarRh(user)) {
    return { ok: false, error: 'Solo administrador o gerente pueden editar.' };
  }
  if (!supabase || !empleadoId) return { ok: false, error: 'Empleado inválido.' };
  const prev = await obtenerEmpleadoRh(supabase, empleadoId);
  if (!prev.ok) return prev;

  const tipo = patch.tipo_empleado != null
    ? normalizarTipo(patch.tipo_empleado)
    : prev.empleado.tipo_empleado;
  const sucursal_id = patch.sucursal_id != null || patch.tipo_empleado != null
    ? sucursalParaTipo(tipo, patch.sucursal_id ?? prev.empleado.sucursal_id)
    : prev.empleado.sucursal_id;

  const upd = {
    updated_at: new Date().toISOString(),
  };
  const campos = [
    'nombre', 'apellidos', 'puesto', 'rol_sistema', 'fecha_nacimiento',
    'curp', 'rfc', 'nss', 'telefono', 'telefono_emergencia', 'contacto_emergencia',
    'email', 'direccion', 'colonia', 'ciudad', 'estado_mx', 'cp', 'banco', 'clabe',
    'fecha_alta', 'recontratable', 'motivo_no_recontratable',
  ];
  for (const c of campos) {
    if (patch[c] !== undefined) {
      if (typeof patch[c] === 'string') upd[c] = patch[c].trim() || null;
      else upd[c] = patch[c];
    }
  }
  if (patch.tipo_empleado != null) upd.tipo_empleado = tipo;
  if (patch.sucursal_id != null || patch.tipo_empleado != null) upd.sucursal_id = sucursal_id;
  if (tipo === 'administrador' || esExpedienteAdministrador({ ...prev.empleado, ...upd, tipo_empleado: tipo })) {
    upd.tipo_empleado = tipo === 'administrador' || String(prev.empleado.tipo_empleado || '') === 'administrador'
      ? 'administrador'
      : (upd.tipo_empleado || prev.empleado.tipo_empleado);
    upd.rol_sistema = 'Administrador';
    upd.puesto = upd.puesto || prev.empleado.puesto || 'Administrador';
    upd.sucursal_id = 'MAIN';
  }
  const sucursalCambio = upd.sucursal_id != null
    && String(upd.sucursal_id || '') !== String(prev.empleado.sucursal_id || '');
  if (patch.salario_diario !== undefined) {
    upd.salario_diario = patch.salario_diario === '' || patch.salario_diario == null
      ? null
      : round2(patch.salario_diario);
  }
  if (patch.curp != null) upd.curp = String(patch.curp).trim().toUpperCase() || null;
  if (patch.rfc != null) upd.rfc = String(patch.rfc).trim().toUpperCase() || null;
  if (patch.nombre != null || patch.apellidos != null || patch.nombre_completo != null) {
    // El formulario de edición reenvía el expediente completo, con el nombre_completo
    // anterior. Si vienen nombre o apellidos, se recalcula desde ellos.
    const editaPartes = patch.nombre != null || patch.apellidos != null;
    const nombreFinal = String((patch.nombre ?? prev.empleado.nombre) || '').trim();
    const apellidosFinal = String((patch.apellidos ?? prev.empleado.apellidos) || '').trim();
    if (patch.nombre != null && !nombreFinal) return { ok: false, error: 'Indica el nombre.' };
    upd.nombre_completo = editaPartes && nombreFinal
      ? [nombreFinal, apellidosFinal].filter(Boolean).join(' ').replace(/\s+/g, ' ')
      : armarNombreCompleto({
        nombre: nombreFinal,
        apellidos: apellidosFinal,
        nombre_completo: patch.nombre_completo,
      });
  }
  if (patch.recontratable === true) upd.motivo_no_recontratable = null;
  if (patch.recontratable === false && !String(patch.motivo_no_recontratable || prev.empleado.motivo_no_recontratable || '').trim()) {
    return { ok: false, error: 'Indica el motivo por el que no es recontratable.' };
  }

  const docsTouched = ['doc_ine', 'doc_comprobante', 'doc_acta', 'doc_csf', 'doc_contrato', 'doc_foto', 'notas', 'ine_foto', 'ct_sucursales', 'ct_solo_dia', 'ct_dias', 'tipo_empleado']
    .some((k) => patch[k] !== undefined);
  if (docsTouched || patch.extras != null) {
    upd.extras = armarExtrasDesdeForm(
      { ...patch, tipo_empleado: tipo },
      prev.empleado.extras || {},
    );
  }

  let { data, error } = await supabase
    .from('rh_empleados')
    .update(upd)
    .eq('id', empleadoId)
    .select('*')
    .single();
  if (error && upd.tipo_empleado === 'administrador' && errorCheckTipoEmpleado(error)) {
    const retry = await supabase
      .from('rh_empleados')
      .update({ ...upd, tipo_empleado: 'indirecto', rol_sistema: 'Administrador', sucursal_id: 'MAIN' })
      .eq('id', empleadoId)
      .select('*')
      .single();
    data = retry.data;
    error = retry.error;
  }
  if (error) return { ok: false, error: error.message };

  await registrarMovimiento(supabase, {
    empleadoId,
    tipo: 'edicion',
    titulo: sucursalCambio ? 'Cambio de sucursal' : 'Actualización de expediente',
    detalle: sucursalCambio
      ? `${etiquetaTienda(prev.empleado.sucursal_id || '—')} → ${etiquetaTienda(data.sucursal_id)}`
      : 'Se actualizaron datos del perfil / personales.',
    payload: { campos: Object.keys(upd) },
    actor: user,
  });

  let extraPos = '';
  // El usuario POS conserva su nombre: en este guardado se busca con el anterior.
  const nombreCambio = nombreCompletoRh(data) !== nombreCompletoRh(prev.empleado);
  const empParaSync = nombreCambio
    ? { ...data, nombre: prev.empleado.nombre, apellidos: prev.empleado.apellidos, nombre_completo: prev.empleado.nombre_completo }
    : data;
  const pasoACubreTurno = esExpedienteCubreTurno(data)
    && !esExpedienteCubreTurno(prev.empleado)
    && data.estado === 'activo';
  if (pasoACubreTurno) {
    const sync = await sincronizarUsuarioPosActivo(supabase, empParaSync, false);
    if (!sync.ok) extraPos = ` POS: ${sync.error}`;
    else if ((sync.ids || []).length) extraPos = ' Su acceso POS anterior quedó inactivo (Cubre Turno no entra a Usuarios ni nómina).';
  }
  if (esExpedienteAdministrador(data) && data.usuario_id) {
    const { error: ePos } = await supabase.from('usuarios').update({
      rol: 'Administrador',
      tipo_empleado: 'indirecto',
      sucursal_id: 'MAIN',
    }).eq('id', data.usuario_id);
    if (ePos) extraPos = ` POS: ${ePos.message}`;
    else if (!esExpedienteAdministrador(prev.empleado)) {
      extraPos = ' Su acceso quedó como Administrador. No entra a nómina de tienda.';
    }
  } else if (sucursalCambio && data.tipo_empleado !== 'indirecto' && data.tipo_empleado !== 'cubre_turno' && !esExpedienteAdministrador(data)) {
    const sync = await sincronizarUsuarioPosSucursal(supabase, empParaSync, data.sucursal_id);
    if (!sync.ok) extraPos = ` POS: ${sync.error}`;
    else if ((sync.ids || []).length) extraPos = ' También se actualizó en Usuarios / POS.';
  }

  // Si es CT y cambió el nombre, asegurar subcategoría de gasto.
  if (data.tipo_empleado === 'cubre_turno' && upd.nombre_completo) {
    try {
      const { sincronizarNombreCtSolicitudes } = await import('./cubreSolicitudes.js');
      const sync = await sincronizarNombreCtSolicitudes(supabase, data.id, upd.nombre_completo);
      if (!sync.ok && !sync.faltaTabla) {
        extraPos += ` No se actualizó el nombre en sus solicitudes CT: ${sync.error}`;
      } else if (sync.enCurso) {
        extraPos += ' En el turno en curso, la caja y el reloj checador siguen usando el nombre anterior para no separar sus marcajes.';
      }
    } catch (e) {
      extraPos += ` No se actualizó el nombre en sus solicitudes CT: ${e?.message || e}`;
    }
    try {
      const { asegurarCategoriaGastoCt } = await import('./cubreTurnoAlta.js');
      await asegurarCategoriaGastoCt(supabase, data.nombre_completo || data.nombre);
    } catch {
      /* best-effort */
    }
  }

  return { ok: true, empleado: data, mensaje: `Expediente actualizado.${extraPos}` };
}

export async function darDeBajaEmpleadoRh(supabase, empleadoId, opts = {}, { user } = {}) {
  if (!puedeGestionarRh(user)) {
    return { ok: false, error: 'Solo administrador o gerente pueden dar de baja.' };
  }
  if (!supabase || !empleadoId) return { ok: false, error: 'Empleado inválido.' };
  const prev = await obtenerEmpleadoRh(supabase, empleadoId);
  if (!prev.ok) return prev;
  if (prev.empleado.estado === 'baja') return { ok: false, error: 'Ya está dado de baja.' };

  const motivo = String(opts.motivo_baja || '').trim();
  if (!motivo) return { ok: false, error: 'Indica el motivo de baja.' };
  const recontratable = opts.recontratable !== false;
  const motivoNo = String(opts.motivo_no_recontratable || '').trim();
  if (!recontratable && !motivoNo) {
    return { ok: false, error: 'Si no es recontratable, indica el motivo.' };
  }

  const upd = {
    estado: 'baja',
    fecha_baja: opts.fecha_baja || hoyYmd(),
    motivo_baja: motivo,
    notas_baja: String(opts.notas_baja || '').trim() || null,
    recontratable,
    motivo_no_recontratable: recontratable ? null : motivoNo,
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from('rh_empleados')
    .update(upd)
    .eq('id', empleadoId)
    .select('*')
    .single();
  if (error) return { ok: false, error: error.message };

  const sync = await sincronizarUsuarioPosActivo(supabase, data, false);

  await registrarMovimiento(supabase, {
    empleadoId,
    tipo: 'baja',
    titulo: 'Baja de empleado',
    detalle: `${motivo}${recontratable ? ' · recontratable' : ' · NO recontratable'}`,
    payload: { ...upd, usuarios_desactivados: sync.ids || [] },
    actor: user,
  });

  const extraPos = (sync.ids || []).length
    ? ' Dejó de aparecer en nómina, empleados por turno y Usuarios.'
    : ' Expediente en RH actualizado. Si aún aparece en nómina, ejecuta supabase/fix_usuarios_activo.sql.';

  return {
    ok: true,
    empleado: data,
    avisoPos: sync.aviso || null,
    mensaje: (recontratable
      ? 'Baja registrada. Queda como ex-empleado recontratable.'
      : 'Baja registrada. NO recontratable: reingreso solo con PUN del administrador principal.')
      + extraPos,
  };
}

export async function agregarNotaRh(supabase, empleadoId, texto, { user } = {}) {
  if (!puedeGestionarRh(user)) return { ok: false, error: 'Sin permiso.' };
  const detalle = String(texto || '').trim();
  if (!detalle) return { ok: false, error: 'Escribe la nota.' };
  const mov = await registrarMovimiento(supabase, {
    empleadoId,
    tipo: 'nota',
    titulo: 'Nota en expediente',
    detalle,
    actor: user,
  });
  if (!mov.ok) return mov;
  return { ok: true, mensaje: 'Nota agregada al historial.' };
}

/**
 * Baja desde el módulo Usuarios: oculta el PIN/POS y registra la baja en RH ABA3B.
 */
export async function darDeBajaUsuarioPosYRh(supabase, usuario, opts = {}, { user } = {}) {
  if (!supabase || !usuario?.id) return { ok: false, error: 'Usuario inválido.' };
  if (usuario.es_admin_principal === true || esAdministradorPrincipal(usuario)) {
    return { ok: false, error: 'El administrador principal no se puede dar de baja.' };
  }
  const motivo = String(opts.motivo_baja || '').trim();
  if (!motivo) return { ok: false, error: 'Indica el motivo de baja.' };
  const recontratable = opts.recontratable !== false;
  const motivoNo = String(opts.motivo_no_recontratable || '').trim();
  if (!recontratable && !motivoNo) {
    return { ok: false, error: 'Si no es recontratable, indica el motivo.' };
  }

  const { error } = await supabase.from('usuarios').update({ activo: false }).eq('id', usuario.id);
  if (error) {
    if (errorMencionaActivo(error)) {
      return { ok: false, error: 'Ejecuta supabase/fix_usuarios_activo.sql en Supabase para habilitar bajas.' };
    }
    return { ok: false, error: error.message };
  }

  const ens = await asegurarExpedienteRhDesdeUsuario(supabase, usuario, { user, estadoInicial: 'baja' });
  if (!ens.ok) {
    if (ens.error === AVISO_FALTA_RH_ABA3B) {
      return {
        ok: true,
        mensaje: `${usuario.nombre} quedó dado de baja en Usuarios (ya no aparece en nómina ni turnos). Ejecuta supabase/fix_rh_aba3b.sql para reflejarlo en RH ABA3B.`,
      };
    }
    return {
      ok: true,
      mensaje: `${usuario.nombre} quedó dado de baja en Usuarios. RH: ${ens.error}`,
    };
  }

  if (
    esExpedienteAdministrador(ens.empleado)
    && normalizarRol(usuario.rol) !== 'Administrador'
    && String(ens.empleado.usuario_id || '') !== String(usuario.id)
  ) {
    return {
      ok: true,
      mensaje: `${usuario.nombre} quedó dado de baja en Usuarios. El expediente de administrador en RH no se modificó.`,
    };
  }

  if (ens.empleado.estado === 'baja' && !ens.creado) {
    return {
      ok: true,
      empleado: ens.empleado,
      mensaje: `${usuario.nombre} quedó dado de baja. Ya no aparece en nómina, empleados por turno ni Usuarios.`,
    };
  }

  if (ens.creado && ens.empleado.estado === 'baja') {
    const recontratable = opts.recontratable !== false;
    const upd = {
      estado: 'baja',
      fecha_baja: opts.fecha_baja || hoyYmd(),
      motivo_baja: String(opts.motivo_baja || '').trim() || 'Baja desde Usuarios',
      notas_baja: String(opts.notas_baja || '').trim() || null,
      recontratable,
      motivo_no_recontratable: recontratable ? null : (String(opts.motivo_no_recontratable || '').trim() || null),
      updated_at: new Date().toISOString(),
    };
    if (!recontratable && !upd.motivo_no_recontratable) {
      return { ok: false, error: 'Si no es recontratable, indica el motivo.' };
    }
    await supabase.from('rh_empleados').update(upd).eq('id', ens.empleado.id);
    return {
      ok: true,
      empleado: { ...ens.empleado, ...upd },
      mensaje: recontratable
        ? `${usuario.nombre} dado de baja. Expediente en RH ABA3B (recontratable).`
        : `${usuario.nombre} dado de baja y marcado NO recontratable. Reingreso solo con PUN del administrador principal.`,
    };
  }

  const baja = await darDeBajaEmpleadoRh(supabase, ens.empleado.id, opts, { user });
  if (!baja.ok) {
    return {
      ok: true,
      mensaje: `${usuario.nombre} quedó inactivo en Usuarios. RH: ${baja.error}`,
    };
  }
  return baja;
}

/**
 * Reactiva usuario POS y deja el expediente en RH ABA3B → Activos.
 * Si no hay expediente, lo crea. Si está de baja, recontrata (no solo activa el PIN).
 */
export async function reactivarUsuarioPosYRh(supabase, usuario, { pinAdminPrincipal, form } = {}, { user } = {}) {
  if (!supabase || !usuario?.id) return { ok: false, error: 'Usuario inválido.' };

  const rest = await consultarRestriccionReingresoRh(supabase, usuario);
  if (!rest.ok) return rest;

  let emp = rest.empleado;

  // Sin expediente RH: crear/vincular (antes solo se activaba el PIN → no salía en Activos).
  if (!emp) {
    const ens = await asegurarExpedienteRhDesdeUsuario(
      supabase,
      { ...usuario, activo: true },
      { user, estadoInicial: 'activo' },
    );
    if (!ens.ok) {
      const { error } = await supabase.from('usuarios').update({ activo: true }).eq('id', usuario.id);
      if (error) {
        if (errorMencionaActivo(error)) {
          return { ok: false, error: 'Ejecuta supabase/fix_usuarios_activo.sql en Supabase.' };
        }
        return { ok: false, error: error.message };
      }
      return {
        ok: true,
        mensaje:
          `${usuario.nombre} reactivado en Usuarios, pero no quedó en RH ABA3B → Activos: ${ens.error}`,
        avisoRh: ens.error,
      };
    }
    emp = ens.empleado;
  }

  // Cubre turno activo: no tiene usuario POS; reactivar el viejo lo metería a Usuarios y nómina.
  if (emp.estado === 'activo' && esExpedienteCubreTurno(emp)) {
    return {
      ok: false,
      error:
        `${nombreCompletoRh(emp) || usuario.nombre} está activo como Cubre Turno (sin usuario POS ni nómina). `
        + 'No se reactiva en Usuarios. Si volverá como empleado de tienda, primero cambia su tipo en RH ABA3B.',
    };
  }

  // Expediente en baja → recontratación (pasa a Activos). Exige PIN si no recontratable.
  if (emp.estado === 'baja') {
    if (requierePinAdminPrincipalParaAlta(emp)) {
      const pin = String(pinAdminPrincipal || '').trim();
      if (!pin) {
        return {
          ok: false,
          error: 'Este empleado no es recontratable. Se necesita el PUN del administrador principal.',
          requierePinPrincipal: true,
          empleado: emp,
        };
      }
      return recontratarEmpleadoRh(supabase, emp.id, form || {}, {
        user,
        pinAdminPrincipal: pin,
      });
    }
    return recontratarEmpleadoRh(supabase, emp.id, form || {}, { user });
  }

  // Ya activo en RH: reactivar PIN/POS y alinear sucursal.
  const { error } = await supabase.from('usuarios').update({ activo: true }).eq('id', usuario.id);
  if (error) {
    if (errorMencionaActivo(error)) {
      return { ok: false, error: 'Ejecuta supabase/fix_usuarios_activo.sql en Supabase.' };
    }
    return { ok: false, error: error.message };
  }

  if (!emp.usuario_id) {
    await supabase
      .from('rh_empleados')
      .update({ usuario_id: usuario.id, updated_at: new Date().toISOString() })
      .eq('id', emp.id);
    emp = { ...emp, usuario_id: usuario.id };
  }

  await sincronizarUsuarioPosActivo(supabase, emp, true);

  if (form?.sucursal_id) {
    const suc = sucursalParaTipo(
      form.tipo_empleado || resolverTipoEmpleado(usuario),
      form.sucursal_id,
    );
    if (suc) {
      await sincronizarUsuarioPosSucursal(
        supabase,
        { ...emp, tipo_empleado: form.tipo_empleado || emp.tipo_empleado },
        suc,
      );
      if (String(emp.sucursal_id || '') !== String(suc)) {
        await supabase
          .from('rh_empleados')
          .update({
            sucursal_id: suc,
            tipo_empleado: form.tipo_empleado === 'indirecto' ? 'indirecto' : (emp.tipo_empleado || 'tienda'),
            updated_at: new Date().toISOString(),
          })
          .eq('id', emp.id);
      }
    }
  }

  let extraDup = '';
  try {
    const { consolidarDuplicadosTrasAltaOReingreso } = await import('./usuariosDuplicados.js');
    const cons = await consolidarDuplicadosTrasAltaOReingreso(supabase, {
      conservarId: usuario.id,
      user,
    });
    if (cons.desactivados?.length) {
      extraDup = ` Se unificó ${cons.desactivados.length} ficha(s) duplicada(s) en Usuarios.`;
    }
  } catch {
    /* no bloquear reingreso */
  }

  // Defensa: el expediente debe seguir en Activos tras consolidar duplicados.
  const { data: checkRh } = await supabase
    .from('rh_empleados')
    .select('id, estado')
    .eq('id', emp.id)
    .maybeSingle();
  if (checkRh && checkRh.estado !== 'activo') {
    await supabase
      .from('rh_empleados')
      .update({
        estado: 'activo',
        fecha_baja: null,
        motivo_baja: null,
        notas_baja: null,
        recontratable: true,
        usuario_id: emp.usuario_id || usuario.id,
        updated_at: new Date().toISOString(),
      })
      .eq('id', emp.id);
  }

  return {
    ok: true,
    empleado: emp,
    mensaje: (form?.sucursal_id
      ? `${usuario.nombre} reactivado en ${etiquetaTienda(form.sucursal_id)}.`
      : `${usuario.nombre} reactivado.`)
      + ' Ya aparece en RH ABA3B → Activos.'
      + extraDup,
  };
}

/**
 * Recontratación. Si no es recontratable, exige PUN del administrador principal.
 */
export async function recontratarEmpleadoRh(supabase, empleadoId, form = {}, { user, pinAdminPrincipal } = {}) {
  if (!puedeGestionarRh(user)) {
    return { ok: false, error: 'Solo administrador o gerente pueden recontratar.' };
  }
  const prev = await obtenerEmpleadoRh(supabase, empleadoId);
  if (!prev.ok) return prev;
  const emp = prev.empleado;
  if (emp.estado !== 'baja') return { ok: false, error: 'El empleado no está de baja.' };
  if (!emp.recontratable) {
    const pin = String(pinAdminPrincipal || '').trim();
    if (!pin) {
      return {
        ok: false,
        error: 'No es recontratable. Captura el PUN del administrador principal para dar de alta.',
        requierePinPrincipal: true,
      };
    }
    const principal = await verificarAdminPrincipal(supabase, pin);
    if (!principal.ok) return { ...principal, requierePinPrincipal: true };
    form = { ...form, autorizadoPorAdminPrincipal: principal.user?.nombre || 'AMR' };
  }
  return aplicarRecontratacion(supabase, emp, form, user);
}

/**
 * Reingreso como Cubre Turno: el usuario POS de la baja anterior (p. ej. cajero) debe quedar
 * inactivo. No entra a Usuarios ni a nómina; se registra como CT (gasto CUBRE TURNO + PIN).
 */
async function completarReingresoComoCubreTurno(supabase, { emp, data, upd, form, user }) {
  const sync = await sincronizarUsuarioPosActivo(supabase, data, false);

  let extraCt = '';
  try {
    const { postAltaCubreTurno } = await import('./cubreTurnoAlta.js');
    const extrasCt = data.extras && typeof data.extras === 'object' ? data.extras : {};
    const post = await postAltaCubreTurno(supabase, data, extrasCt);
    if (post.ok) extraCt = ` ${post.mensaje}`;
    else if (post.error) extraCt = ` (Gasto/PIN: ${post.error})`;
  } catch (err) {
    extraCt = ` (Aviso CT: ${err?.message || 'revisar gastos/PIN'})`;
  }

  try {
    await supabase
      .from('rh_recontratacion_solicitudes')
      .update({ estatus: 'cancelada' })
      .eq('empleado_id', emp.id)
      .eq('estatus', 'pendiente');
  } catch {
    /* tabla opcional */
  }

  const extraAuth = form.autorizadoPorAdminPrincipal
    ? ` · autorizado por ${form.autorizadoPorAdminPrincipal}`
    : '';
  await registrarMovimiento(supabase, {
    empleadoId: emp.id,
    tipo: 'recontratacion',
    titulo: 'Recontratación como Cubre Turno',
    detalle: `Reingreso ${upd.fecha_alta} · Cubre turnos · sin usuario POS ni nómina${extraAuth}`,
    payload: { ...upd, usuarios_desactivados: sync.ids || [] },
    actor: user,
  });

  return {
    ok: true,
    empleado: { ...data, estado: 'activo' },
    avisoPos: sync.aviso || null,
    mensaje:
      `${nombreCompletoRh(data) || 'Empleado'} reingresó como Cubre Turno (sin nómina ni Usuarios).`
      + `${(sync.ids || []).length ? ' Su acceso POS anterior quedó inactivo.' : ''}${extraCt}`,
  };
}

async function aplicarRecontratacion(supabase, emp, form, user) {
  const tipo = form.tipo_empleado != null
    ? normalizarTipo(form.tipo_empleado)
    : emp.tipo_empleado;
  const sucursal_id = sucursalParaTipo(
    tipo,
    form.sucursal_id != null ? form.sucursal_id : emp.sucursal_id,
  );
  const upd = {
    estado: 'activo',
    tipo_empleado: tipo,
    sucursal_id,
    fecha_alta: form.fecha_alta || hoyYmd(),
    fecha_baja: null,
    motivo_baja: null,
    notas_baja: null,
    recontratable: true,
    motivo_no_recontratable: null,
    puesto: form.puesto != null ? String(form.puesto).trim() || null : emp.puesto,
    updated_at: new Date().toISOString(),
  };
  if (form.salario_diario != null && form.salario_diario !== '') {
    upd.salario_diario = round2(form.salario_diario);
  }
  const reingresoComoCt = tipo === 'cubre_turno';
  if (reingresoComoCt) {
    upd.extras = extrasParaCubreTurno(emp.extras, form);
    if (!upd.puesto) upd.puesto = 'Cubre turnos';
  }

  const { data, error } = await supabase
    .from('rh_empleados')
    .update(upd)
    .eq('id', emp.id)
    .select('*')
    .single();
  if (error) return { ok: false, error: error.message };

  if (reingresoComoCt) return completarReingresoComoCubreTurno(supabase, { emp, data, upd, form, user });

  const syncAct = await sincronizarUsuarioPosActivo(supabase, data, true);

  let extraPos = '';
  // Reingreso a otra tienda: actualizar también usuarios.sucursal_id (antes solo RH).
  if (data.tipo_empleado !== 'cubre_turno') {
    const syncSuc = await sincronizarUsuarioPosSucursal(supabase, data, sucursal_id);
    if (!syncSuc.ok) {
      extraPos = ` Aviso POS: ${syncSuc.error}`;
    } else if ((syncSuc.ids || []).length) {
      extraPos = ` POS actualizado a ${etiquetaTienda(sucursal_id)}.`;
    }
  }

  // Vincular usuario POS si faltaba (para que Activos y Usuarios queden alineados).
  const preferId = data.usuario_id || (syncAct?.ids || [])[0] || null;
  if (!data.usuario_id && preferId) {
    await supabase
      .from('rh_empleados')
      .update({ usuario_id: preferId, updated_at: new Date().toISOString() })
      .eq('id', emp.id);
    data.usuario_id = preferId;
  }

  // Si por typo (Geovani/giovani) quedaron 2 activos, dejar una sola ficha.
  try {
    const { consolidarDuplicadosTrasAltaOReingreso } = await import('./usuariosDuplicados.js');
    const cons = await consolidarDuplicadosTrasAltaOReingreso(supabase, {
      conservarId: preferId,
      user,
    });
    if (cons.desactivados?.length) {
      extraPos += ` Se unificó ${cons.desactivados.length} ficha(s) duplicada(s) en Usuarios.`;
    }
  } catch {
    /* no bloquear reingreso */
  }

  // Defensa: consolidar no debe devolver este expediente a Inactivos.
  const { data: checkRh } = await supabase
    .from('rh_empleados')
    .select('id, estado, usuario_id')
    .eq('id', emp.id)
    .maybeSingle();
  if (checkRh && checkRh.estado !== 'activo') {
    await supabase
      .from('rh_empleados')
      .update({
        ...upd,
        usuario_id: checkRh.usuario_id || data.usuario_id || preferId || null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', emp.id);
    data.estado = 'activo';
  }

  try {
    await supabase
      .from('rh_recontratacion_solicitudes')
      .update({ estatus: 'cancelada' })
      .eq('empleado_id', emp.id)
      .eq('estatus', 'pendiente');
  } catch {
    /* tabla opcional */
  }

  const extraAuth = form.autorizadoPorAdminPrincipal
    ? ` · autorizado por ${form.autorizadoPorAdminPrincipal}`
    : '';

  await registrarMovimiento(supabase, {
    empleadoId: emp.id,
    tipo: 'recontratacion',
    titulo: 'Recontratación',
    detalle: `Reingreso ${upd.fecha_alta} · ${etiquetaTipoEmpleadoRh(tipo)} · ${sucursal_id ? etiquetaTienda(sucursal_id) : '—'}${extraAuth}`,
    payload: { ...upd },
    actor: user,
  });

  return {
    ok: true,
    empleado: { ...data, estado: 'activo' },
    mensaje: tipo === 'administrador' || esExpedienteAdministrador(data)
      ? `${nombreCompletoRh(data) || 'Administrador'} volvió a estar activo. Queda en la pestaña Administradores. Su PIN entra de nuevo y no pasa a nómina de tienda.${extraPos}`
      : (
        `Empleado recontratado y activo en ${etiquetaTienda(sucursal_id) || 'su sucursal'}. `
        + `Ya aparece en RH ABA3B → Activos, nómina, turnos y Usuarios.${extraPos}`
      ),
  };
}

/**
 * Inicia solicitud de recontratación para NO recontratables.
 * Requiere PIN de cada administrador (incl. bajas) + admin principal.
 */
export async function iniciarSolicitudRecontratacionRh(supabase, empleadoId, { motivo, user, form } = {}) {
  if (!puedeGestionarRh(user)) {
    return { ok: false, error: 'Solo administrador o gerente pueden solicitar recontratación.' };
  }
  const prev = await obtenerEmpleadoRh(supabase, empleadoId);
  if (!prev.ok) return prev;
  const emp = prev.empleado;
  if (emp.estado !== 'baja') return { ok: false, error: 'El empleado no está de baja.' };
  if (emp.recontratable) {
    return { ok: false, error: 'Es recontratable: usa recontratación directa.' };
  }

  // Cancelar pendientes previas
  await supabase
    .from('rh_recontratacion_solicitudes')
    .update({ estatus: 'cancelada' })
    .eq('empleado_id', empleadoId)
    .eq('estatus', 'pendiente');

  const adminsRes = await listarAdminsParaRecontratacion(supabase);
  if (!adminsRes.ok) return adminsRes;

  const { data, error } = await supabase
    .from('rh_recontratacion_solicitudes')
    .insert([{
      empleado_id: empleadoId,
      estatus: 'pendiente',
      motivo: String(motivo || '').trim() || 'Recontratación excepcional (no recontratable)',
      solicitado_por: user?.nombre || null,
      requiere_admin_principal: true,
      payload: {
        form: form || {},
        admins_requeridos: adminsRes.admins.map((a) => ({
          id: a.id,
          nombre: a.nombre,
          esPrincipal: a.esPrincipal,
          activo: a.activo,
        })),
      },
    }])
    .select('*')
    .single();
  if (error) {
    if (esErrorTablaRh(error)) return { ok: false, error: AVISO_FALTA_RH_ABA3B };
    return { ok: false, error: error.message };
  }

  await registrarMovimiento(supabase, {
    empleadoId,
    tipo: 'recontratacion',
    titulo: 'Solicitud de recontratación (no recontratable)',
    detalle: `Pendiente de PIN de ${adminsRes.admins.length} administrador(es), incluido el admin principal.`,
    payload: { solicitud_id: data.id },
    actor: user,
  });

  return {
    ok: true,
    solicitud: data,
    admins: adminsRes.admins,
    mensaje: 'Solicitud creada. Recaba el PIN de cada administrador.',
  };
}

export async function obtenerSolicitudRecontratacionPendiente(supabase, empleadoId) {
  if (!supabase || !empleadoId) return { ok: true, solicitud: null, pins: [] };
  const { data, error } = await supabase
    .from('rh_recontratacion_solicitudes')
    .select('*')
    .eq('empleado_id', empleadoId)
    .eq('estatus', 'pendiente')
    .order('solicitado_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) {
    if (esErrorTablaRh(error)) return { ok: false, error: AVISO_FALTA_RH_ABA3B };
    return { ok: false, error: error.message };
  }
  if (!data) return { ok: true, solicitud: null, pins: [] };
  const { data: pins } = await supabase
    .from('rh_recontratacion_pins')
    .select('*')
    .eq('solicitud_id', data.id)
    .order('aprobado_at', { ascending: true });
  return { ok: true, solicitud: data, pins: pins || [] };
}

/**
 * Registra un PIN de administrador hacia una solicitud pendiente.
 * Si el admin es el principal, valida con verificarAdminPrincipal.
 * Cuando todos firmaron (y el principal sí), aplica la recontratación.
 */
export async function aprobarPinRecontratacionRh(supabase, solicitudId, pin, { user } = {}) {
  if (!puedeGestionarRh(user)) {
    return { ok: false, error: 'Sin permiso.' };
  }
  if (!supabase || !solicitudId) return { ok: false, error: 'Solicitud inválida.' };
  const p = String(pin || '').trim();
  if (!p) return { ok: false, error: 'Indica el PIN.' };

  const { data: sol, error: eSol } = await supabase
    .from('rh_recontratacion_solicitudes')
    .select('*')
    .eq('id', solicitudId)
    .maybeSingle();
  if (eSol) return { ok: false, error: eSol.message };
  if (!sol || sol.estatus !== 'pendiente') {
    return { ok: false, error: 'No hay solicitud pendiente.' };
  }

  const adminsRes = await listarAdminsParaRecontratacion(supabase);
  if (!adminsRes.ok) return adminsRes;
  const requeridos = adminsRes.admins;

  // Validar PIN: global (incluye admins de baja) o admin principal
  let adminAuth = await verificarPinAdministradorGlobal(supabase, p);
  let esPrincipal = false;
  if (adminAuth.ok) {
    esPrincipal = esAdministradorPrincipal(adminAuth.user);
  } else {
    // Reintento estricto como admin principal (por si el nombre virtual no está en usuarios)
    const principal = await verificarAdminPrincipal(supabase, p);
    if (!principal.ok) {
      return { ok: false, error: adminAuth.error || principal.error || 'PIN incorrecto.' };
    }
    adminAuth = principal;
    esPrincipal = true;
  }

  const nombreAdmin = String(adminAuth.user?.nombre || adminAuth.nombre || '').trim();
  if (!nombreAdmin) return { ok: false, error: 'No se identificó al administrador.' };

  // Debe ser uno de los requeridos (por id o por ser principal)
  const match = requeridos.find((a) => {
    if (a.id && adminAuth.user?.id && String(a.id) === String(adminAuth.user.id)) return true;
    if (a.esPrincipal && esPrincipal) return true;
    const na = String(a.nombre || '').toLowerCase();
    const nb = nombreAdmin.toLowerCase();
    return na && nb && (na === nb || na.includes(nb) || nb.includes(na.split('(')[0].trim()));
  });
  if (!match && !esPrincipal) {
    return { ok: false, error: 'Ese administrador no está en la lista de aprobación requerida.' };
  }

  const claveNombre = (match?.esPrincipal || esPrincipal)
    ? (requeridos.find((a) => a.esPrincipal)?.nombre || nombreAdmin)
    : (match?.nombre || nombreAdmin);

  const { error: ePin } = await supabase.from('rh_recontratacion_pins').upsert([{
    solicitud_id: solicitudId,
    admin_usuario_id: adminAuth.user?.id || match?.id || null,
    admin_nombre: claveNombre,
    es_admin_principal: Boolean(match?.esPrincipal || esPrincipal),
    pin_ok: true,
    aprobado_at: new Date().toISOString(),
  }], { onConflict: 'solicitud_id,admin_nombre' });
  if (ePin) return { ok: false, error: ePin.message };

  await registrarMovimiento(supabase, {
    empleadoId: sol.empleado_id,
    tipo: 'aprobacion_pin',
    titulo: 'PIN de recontratación',
    detalle: `Aprobó: ${claveNombre}${esPrincipal ? ' (admin principal)' : ''}`,
    payload: { solicitud_id: solicitudId, admin: claveNombre, esPrincipal },
    actor: user,
  });

  const { data: pins } = await supabase
    .from('rh_recontratacion_pins')
    .select('*')
    .eq('solicitud_id', solicitudId);

  const firmados = new Set((pins || []).map((x) => String(x.admin_nombre).toLowerCase()));
  const principalFirmado = (pins || []).some((x) => x.es_admin_principal);
  const faltan = requeridos.filter((a) => {
    if (a.esPrincipal) return !principalFirmado;
    return ![...firmados].some((f) => {
      const an = String(a.nombre).toLowerCase();
      return f === an || f.includes(an) || an.includes(f);
    });
  });

  if (faltan.length > 0 || !principalFirmado) {
    return {
      ok: true,
      pendiente: true,
      pins: pins || [],
      faltan,
      mensaje: `PIN registrado (${claveNombre}). Faltan ${faltan.length} aprobación(es)`
        + (!principalFirmado ? ' · aún falta el admin principal' : '') + '.',
    };
  }

  // Todos firmaron → recontratar
  const empRes = await obtenerEmpleadoRh(supabase, sol.empleado_id);
  if (!empRes.ok) return empRes;
  const form = sol.payload?.form || {};
  const applied = await aplicarRecontratacion(supabase, empRes.empleado, form, user);
  if (!applied.ok) return applied;

  await supabase
    .from('rh_recontratacion_solicitudes')
    .update({
      estatus: 'aprobada',
      completada_at: new Date().toISOString(),
    })
    .eq('id', solicitudId);

  return {
    ok: true,
    pendiente: false,
    completada: true,
    empleado: applied.empleado,
    pins: pins || [],
    mensaje: 'Todos los administradores (incluido el principal) aprobaron. Empleado recontratado.',
  };
}

export function resumenProgresoRecontratacion(admins = [], pins = []) {
  const firmados = pins || [];
  const principalOk = firmados.some((p) => p.es_admin_principal);
  const items = (admins || []).map((a) => {
    const ok = a.esPrincipal
      ? principalOk
      : firmados.some((p) => {
        const an = String(a.nombre).toLowerCase();
        const pn = String(p.admin_nombre).toLowerCase();
        return pn === an || pn.includes(an) || an.includes(pn);
      });
    return { ...a, aprobado: ok };
  });
  const total = items.length;
  const listos = items.filter((i) => i.aprobado).length;
  return { items, total, listos, completo: total > 0 && listos >= total && principalOk };
}
