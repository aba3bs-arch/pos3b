import {
  ALMACEN_CENTRAL,
  esAlmacenCentral,
  esCentralAdmin,
  listarSucursalesOperativas,
  normalizarCodigoTienda,
} from '../constants/sucursales.js';
import { nombreCoincidePatrones, puedeEliminarRechazarRcVirtual } from './contabilidadConstants.js';
import { normalizarRol } from './roles.js';
import { nombreTurnoLegible, turnoActual } from './turnos.js';
import { esUsuarioCubreTurno } from './cubreTurno.js';

export const AREAS_PAGARE = ['virtual', 'garage', 'abarrotes'];

/**
 * MAIN no opera pagarés.
 * CEDIS sí: se gestionan en RC/VentaRuta (no en corte de tienda).
 * Tiendas de venta: sí (alerta en corte + Vales).
 */
export function sucursalPermitePagare(codigo) {
  const c = normalizarCodigoTienda(codigo);
  if (!c) return false;
  if (esCentralAdmin(c)) return false;
  return true;
}

/** Tiendas de venta + CEDIS (sin MAIN). */
export function listarSucursalesParaPagare() {
  const ops = listarSucursalesOperativas();
  if (ops.includes(ALMACEN_CENTRAL)) return ops;
  return [...ops, ALMACEN_CENTRAL];
}

/** Pagaré de CEDIS → se atiende en RC/VentaRuta. */
export function esPagareCedis(p) {
  return esAlmacenCentral(p?.sucursal_id);
}

/** Activo para la pestaña Pagaré de RC/VentaRuta. */
export function pagareActivoRcRuta(p) {
  if (!esPagareCedis(p)) return false;
  const est = String(p?.estado || '').toLowerCase();
  if (est === 'cancelado' || est === 'recolectado') return false;
  return (
    pagareEstaAbierto(p)
    || pagarePendienteRecoleccion(p)
    || pagarePendienteCajero(p)
    || pagareEnTransito(p)
  );
}

export const ETIQUETA_AREA_PAGARE = {
  virtual: 'Virtual',
  garage: 'Garage',
  abarrotes: 'Abarrotes',
};

export const ETIQUETA_ESTADO_PAGARE = {
  abierto: 'Abierto',
  parcial: 'Parcial (abonado)',
  por_recolectar: 'Por recolectar → RC Virtual',
  en_transito: 'En tránsito (recolectado)',
  recolectado: 'Recibido en central',
  liquidado: 'Liquidado',
  cancelado: 'Cancelado',
};

/** Acreedor fijo en ticket y alerta. */
export const ACREEDOR_PAGARE_LAS_3B = 'las 3b';

export const AVISO_FALTA_PAGARES =
  'Falta o está desactualizada la tabla pagares. En Supabase → SQL Editor pega TODO supabase/fix_pagares.sql y pulsa Run (no pide contraseña ni parámetros; incluye area_acreedora, encargado_nombre, rc_recolectado_* y RLS).';

/** Quién puede pulsar Recolectar en Vales → Pagaré (por nombre, no solo rol). */
export const RECOLECTORES_PAGARE = [
  {
    id: 'luis-enrique',
    etiqueta: 'Luis Enrique Osuna Mada',
    patrones: [
      'luis enrique osuna mada',
      'luis enrique mada osuna',
      'luis enrique mada',
      'luis enrique osuna',
      'luis enrique',
    ],
  },
  { id: 'amr', etiqueta: 'AMR', patrones: ['amr', 'andres', 'andrés', 'marrero'] },
  { id: 'abb', etiqueta: 'ABB', patrones: ['abb', 'antonio'] },
  { id: 'jlbb', etiqueta: 'JLBB', patrones: ['jlbb', 'jose luis', 'josé luis'] },
  { id: 'fbbb', etiqueta: 'FBBB', patrones: ['fbbb', 'fjbb', 'francisco'] },
];

const ESTADOS_PENDIENTE_CAJERO = new Set(['abierto', 'parcial']);
const ESTADOS_PENDIENTE_RECOLECCION = new Set(['por_recolectar']);

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function faltaTablaPagares(error) {
  const msg = String(error?.message || error || '').toLowerCase();
  if (msg.includes('area_acreedora') || msg.includes('encargado_nombre')) return true;
  return (
    msg.includes('pagares')
    && (msg.includes('does not exist')
      || msg.includes('schema cache')
      || msg.includes('could not find the table')
      || msg.includes('could not find the')
      || msg.includes('permission denied')
      || msg.includes('row-level security'))
  );
}

/**
 * Texto legal del pagaré.
 * Acreedor fijo: «las 3b» + (quién generó el pagaré).
 * @param {number} monto
 * @param {{ sucursal?: string, encargado?: string, encargado_nombre?: string, creado_por?: string, generado_por?: string }} [opts]
 */
export function textoPagare(monto, opts = {}) {
  const m = round2(monto);
  const suc = String(opts.sucursal || opts.sucursal_id || '').trim().toUpperCase() || '________';
  const enc = String(opts.encargado || opts.encargado_nombre || '').trim();
  const quien = enc || '_________________';
  const genero = String(opts.creado_por || opts.generado_por || opts.nombreActor || '').trim()
    || '_________________';
  return (
    `Yo, ${quien} (encargado), sucursal ${suc}, debo y pagaré a ${ACREEDOR_PAGARE_LAS_3B} (${genero}) `
    + `la cantidad de $${m.toFixed(2)} al ser liquidado el pagaré. `
    + 'Si se llegara a perder esta cantidad, será descontada en nómina del responsable.'
  );
}

/** Etiqueta corta para UI/alerta: «las 3b (Nombre)». */
export function etiquetaPagarALas3b(pagareOrNombre = null) {
  const nombre = typeof pagareOrNombre === 'string'
    ? pagareOrNombre
    : (pagareOrNombre?.creado_por || pagareOrNombre?.generado_por || '');
  const n = String(nombre || '').trim();
  return n ? `${ACREEDOR_PAGARE_LAS_3B} (${n})` : ACREEDOR_PAGARE_LAS_3B;
}

export function normalizarAreaPagare(area) {
  const a = String(area || '').trim().toLowerCase();
  if (a === 'virtual' || a === 'garage' || a === 'abarrotes') return a;
  return null;
}

export function etiquetaEstadoPagare(estadoOrPagare, pagareMaybe = null) {
  const pagare = (pagareMaybe && typeof pagareMaybe === 'object')
    ? pagareMaybe
    : (estadoOrPagare && typeof estadoOrPagare === 'object' ? estadoOrPagare : null);
  const e = String(
    (pagare ? pagare.estado : estadoOrPagare) || '',
  ).toLowerCase();
  // liquidado con rc_monto = aún por recolectar
  if (e === 'liquidado' && pagare && pagarePendienteRecoleccion(pagare)) {
    return ETIQUETA_ESTADO_PAGARE.por_recolectar;
  }
  if (ETIQUETA_ESTADO_PAGARE[e]) return ETIQUETA_ESTADO_PAGARE[e];
  if (typeof estadoOrPagare === 'string') return estadoOrPagare || '—';
  return e || '—';
}

/** Admin, gerente o repartidor (recolector) generan el pagaré + ticket. */
export function puedeGenerarPagare(rol) {
  const r = normalizarRol(rol);
  return r === 'Administrador' || r === 'Gerente' || r === 'Repartidor';
}

/** Cajero / admin / gerente abonan o liquidan (sin ticket). Cubre turno: no. */
export function puedeAbonarLiquidarPagare(rol, user = null) {
  if (esUsuarioCubreTurno(user)) return false;
  const r = normalizarRol(rol ?? user?.rol ?? user?.role);
  return r === 'Administrador' || r === 'Gerente' || r === 'Cajero';
}

/** Luis Enrique, AMR, ABB, JLBB, FBBB (FJBB). */
export function puedeRecolectarPagare(userOrNombre) {
  const nombre = typeof userOrNombre === 'string'
    ? userOrNombre
    : (userOrNombre?.nombre || userOrNombre?.name || '');
  if (!nombre) return false;
  return RECOLECTORES_PAGARE.some((r) => nombreCoincidePatrones(nombre, r.patrones));
}

/** Solo rol Administrador: Eliminar o Rechazar pagaré. Con solo nombre (sin rol) se usa AMR / ABB / JLBB / FJBB. */
export function puedeEliminarPagare(userOrNombre) {
  if (userOrNombre && typeof userOrNombre === 'object') {
    return normalizarRol(userOrNombre.rol ?? userOrNombre.role) === 'Administrador';
  }
  return puedeEliminarRechazarRcVirtual(userOrNombre);
}

/** AMR / ABB / JLBB / FJBB: reciben pagarés en tránsito en RC Virtual. */
export function puedeRecibirPagare(userOrNombre) {
  return puedeEliminarRechazarRcVirtual(userOrNombre);
}


export function saldoPagare(p) {
  if (!p) return 0;
  if (p.saldo != null && p.saldo !== '') return round2(p.saldo);
  return round2(p.monto);
}

export function montoPendienteRecoleccion(p) {
  if (!p) return 0;
  const rc = Number(p.rc_monto);
  if (Number.isFinite(rc) && rc > 0.001) return round2(rc);
  const saldo = saldoPagare(p);
  if (saldo > 0.001) return saldo;
  // Solo si ya está marcado para recolección (rc_monto o por_recolectar con abono/monto).
  const est = String(p.estado || '').toLowerCase();
  if (est === 'por_recolectar' || est === 'en_transito' || est === 'recolectado') {
    const abono = Number(p.abono);
    if (Number.isFinite(abono) && abono > 0.001) return round2(abono);
    return round2(p.monto);
  }
  return 0;
}

/** Nombre del recolector (en tránsito). Compat: filas viejas usaban rc_recibido_por. */
export function nombreRecolectorPagare(p) {
  if (!p) return '';
  return String(p.rc_recolectado_por || p.rc_recibido_por || '').trim();
}

/** Abierto para cajero (abonar / liquidar). */
export function pagarePendienteCajero(p) {
  if (!p) return false;
  const est = String(p.estado || '').toLowerCase();
  if (!ESTADOS_PENDIENTE_CAJERO.has(est)) return false;
  return saldoPagare(p) > 0.001;
}

/**
 * Ya liquidado por cajero; espera Recolectar → RC Virtual.
 * Solo `por_recolectar` (o liquidado legado CON rc_monto del flujo Liquidar).
 * Los «liquidado» viejos por abono a $0 sin rc_monto quedan cerrados (historial).
 */
export function pagarePendienteRecoleccion(p) {
  if (!p) return false;
  if (nombreRecolectorPagare(p)) return false;
  const est = String(p.estado || '').toLowerCase();
  if (est === 'en_transito' || est === 'recolectado' || est === 'cancelado') return false;
  if (ESTADOS_PENDIENTE_RECOLECCION.has(est)) {
    return montoPendienteRecoleccion(p) > 0.001;
  }
  // Compat estrecha: liquidado con rc_monto (Liquidar antiguo / patch parcial).
  if (est === 'liquidado') {
    const rc = Number(p.rc_monto);
    return Number.isFinite(rc) && rc > 0.001;
  }
  return false;
}

/** Recolectado por calle; espera recepción en central (ABB/JLBB/FJBB/AMR). */
export function pagareEnTransito(p) {
  if (!p) return false;
  return String(p.estado || '').toLowerCase() === 'en_transito';
}

/** Ya recibido en central (cerrado en RC). */
export function pagareRecibidoCentral(p) {
  if (!p) return false;
  return String(p.estado || '').toLowerCase() === 'recolectado';
}

export function pagareEstaAbierto(p) {
  if (!p) return false;
  const est = String(p.estado || '').toLowerCase();
  if (ESTADOS_PENDIENTE_CAJERO.has(est)) return saldoPagare(p) > 0.001;
  if (ESTADOS_PENDIENTE_RECOLECCION.has(est)) return montoPendienteRecoleccion(p) > 0.001;
  return saldoPagare(p) > 0.001 && !['liquidado', 'recolectado', 'cancelado', 'en_transito'].includes(est);
}

function folioPagare() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const r = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `PAG-${y}${m}${day}-${r}`;
}

/**
 * Lista pagarés (más recientes primero).
 * @param {{ area?: string, sucursal?: string, soloAbiertos?: boolean, soloPorRecolectar?: boolean, limit?: number }} [opts]
 */
export async function listarPagares(supabase, opts = {}) {
  if (!supabase) return { ok: false, error: 'Sin conexión.', data: [] };
  const limit = Math.min(Math.max(Number(opts.limit) || 200, 1), 500);
  const incluirArchivados = Boolean(opts.incluirArchivados);
  let q = supabase.from('pagares').select('*').order('created_at', { ascending: false }).limit(limit);
  const area = normalizarAreaPagare(opts.area);
  if (area) q = q.eq('area', area);
  if (opts.sucursal) q = q.eq('sucursal_id', normalizarCodigoTienda(opts.sucursal));
  if (opts.soloPorRecolectar) q = q.in('estado', ['por_recolectar', 'liquidado']);
  else if (opts.soloAbiertos) q = q.in('estado', ['abierto', 'parcial', 'por_recolectar', 'liquidado']);
  if (!incluirArchivados) q = q.is('archived_at', null);
  let { data, error } = await q;
  if (error && String(error.message || '').toLowerCase().includes('archived_at') && !incluirArchivados) {
    q = supabase.from('pagares').select('*').order('created_at', { ascending: false }).limit(limit);
    if (area) q = q.eq('area', area);
    if (opts.sucursal) q = q.eq('sucursal_id', normalizarCodigoTienda(opts.sucursal));
    if (opts.soloPorRecolectar) q = q.in('estado', ['por_recolectar', 'liquidado']);
    else if (opts.soloAbiertos) q = q.in('estado', ['abierto', 'parcial', 'por_recolectar', 'liquidado']);
    ({ data, error } = await q);
  }
  if (error) {
    if (faltaTablaPagares(error)) return { ok: false, error: AVISO_FALTA_PAGARES, data: [], faltaTabla: true };
    return { ok: false, error: error.message, data: [] };
  }
  let rows = data || [];
  if (opts.soloAbiertos) rows = rows.filter((p) => pagareEstaAbierto(p) || pagarePendienteRecoleccion(p));
  if (opts.soloPorRecolectar) rows = rows.filter(pagarePendienteRecoleccion);
  return { ok: true, data: rows };
}

/** Pagarés abiertos del área/sucursal del corte. */
export async function listarPagaresAbiertosParaCorte(supabase, { sucursal, modulo } = {}) {
  const area = normalizarAreaPagare(modulo);
  if (!supabase || !sucursal || !area) return { ok: true, data: [] };
  // CEDIS/MAIN no usan alerta de corte: CEDIS se ve en RC/VentaRuta.
  if (esCentralAdmin(sucursal) || esAlmacenCentral(sucursal)) return { ok: true, data: [] };
  return listarPagares(supabase, { area, sucursal, soloAbiertos: true, limit: 50 });
}

/** Pagarés de CEDIS para la pestaña Pagaré de RC/VentaRuta. */
export async function listarPagaresCedisParaRcRuta(supabase, { limit = 100 } = {}) {
  if (!supabase) return { ok: false, error: 'Sin conexión.', data: [] };
  const res = await listarPagares(supabase, {
    sucursal: ALMACEN_CENTRAL,
    limit,
    incluirArchivados: false,
  });
  if (!res.ok) return res;
  return { ok: true, data: (res.data || []).filter(pagareActivoRcRuta) };
}

/**
 * Genera pagaré (folio + tickets en el caller).
 */
export async function registrarPagare(supabase, payload = {}, opts = {}) {
  if (!supabase) return { ok: false, error: 'Sin conexión.' };
  if (!puedeGenerarPagare(opts.rolActor ?? opts.user?.rol)) {
    return { ok: false, error: 'Solo administrador, gerente o recolector pueden generar un pagaré.' };
  }
  const area = normalizarAreaPagare(payload.area || payload.modulo);
  if (!area) return { ok: false, error: 'Área deudora inválida (virtual, garage o abarrotes).' };
  const area_acreedora = normalizarAreaPagare(
    payload.area_acreedora || payload.pagar_a || payload.acreedor,
  );
  if (!area_acreedora) return { ok: false, error: 'Área acreedora inválida (virtual, garage o abarrotes).' };
  if (area_acreedora === area) {
    return { ok: false, error: 'Quien debe y a quién se paga deben ser áreas distintas.' };
  }
  const sucursal_id = normalizarCodigoTienda(payload.sucursal_id || payload.sucursal);
  if (!sucursal_id) return { ok: false, error: 'Sucursal requerida.' };
  if (!sucursalPermitePagare(sucursal_id)) {
    return {
      ok: false,
      error: 'No se realizan pagarés en MAIN. Usa una tienda de venta o CEDIS (aparece en RC/VentaRuta).',
    };
  }
  const monto = round2(payload.monto);
  if (!(monto > 0.001)) return { ok: false, error: 'Monto del pagaré inválido.' };

  const cajero_nombre = String(payload.cajero_nombre || opts.user?.nombre || '').trim() || null;
  const cajero_id = payload.cajero_id || opts.user?.id || null;
  const turno_nombre = String(
    payload.turno_nombre
      || nombreTurnoLegible(turnoActual())
      || '',
  ).trim() || null;
  const encargado_nombre = String(payload.encargado_nombre || payload.encargado || '').trim() || null;
  const creado_por = opts.nombreActor || opts.user?.nombre || null;
  const texto = String(payload.texto || '').trim() || textoPagare(monto, {
    sucursal: sucursal_id,
    encargado_nombre,
    creado_por,
  });
  const folio = String(payload.folio || '').trim() || folioPagare();

  const row = {
    folio,
    area,
    area_acreedora,
    sucursal_id,
    monto,
    saldo: monto,
    abono: 0,
    estado: 'abierto',
    cajero_nombre,
    cajero_id: cajero_id ? String(cajero_id) : null,
    turno_nombre,
    encargado_nombre,
    texto,
    creado_por,
    creado_por_rol: normalizarRol(opts.rolActor ?? opts.user?.rol) || null,
    notas: payload.notas || null,
  };

  const { data, error } = await supabase.from('pagares').insert([row]).select('*').single();
  if (error) {
    if (faltaTablaPagares(error)) return { ok: false, error: AVISO_FALTA_PAGARES, faltaTabla: true };
    return { ok: false, error: error.message };
  }
  return { ok: true, pagare: data, mensaje: `Pagaré ${folio} · ${sucursal_id} · $${monto.toFixed(2)} registrado.` };
}

/**
 * Abono parcial: pregunta monto y descuenta del saldo.
 * Si el abono deja saldo en 0, queda «por recolectar» (mismo flujo que Liquidar).
 */
export async function abonarPagare(supabase, pagare, montoAbono, opts = {}) {
  if (!supabase || !pagare?.id) return { ok: false, error: 'Pagaré inválido.' };
  if (esUsuarioCubreTurno(opts.user)) {
    return { ok: false, error: 'Cubre turno no puede abonar. Solo el cajero en su sesión.' };
  }
  if (!puedeAbonarLiquidarPagare(opts.rolActor ?? opts.user?.rol, opts.user)) {
    return { ok: false, error: 'Solo administrador, gerente o cajero pueden abonar un pagaré.' };
  }
  if (!pagarePendienteCajero(pagare)) {
    return { ok: false, error: 'Este pagaré ya no admite abonos (está por recolectar o cerrado).' };
  }
  const saldo = saldoPagare(pagare);
  const monto = round2(montoAbono);
  if (!(monto > 0.001)) return { ok: false, error: 'Monto inválido.' };
  if (monto > saldo + 0.001) {
    return { ok: false, error: `El abono ($${monto.toFixed(2)}) supera el saldo ($${saldo.toFixed(2)}).` };
  }

  const nuevoSaldo = round2(Math.max(0, saldo - monto));
  const nuevoAbono = round2((Number(pagare.abono) || 0) + monto);
  const cerrado = nuevoSaldo < 0.001;
  const ahora = new Date().toISOString();
  const patch = {
    saldo: nuevoSaldo,
    abono: nuevoAbono,
    estado: cerrado ? 'por_recolectar' : 'parcial',
  };
  if (cerrado) {
    // Dinero ya en caja: pendiente de Recolectar → RC Virtual (todas las sucursales).
    patch.rc_monto = round2(nuevoAbono > 0.001 ? nuevoAbono : Number(pagare.monto) || monto);
    patch.liquidado_por = opts.nombreActor || opts.user?.nombre || null;
    patch.liquidado_at = ahora;
  }

  const { data, error } = await supabase.from('pagares').update(patch).eq('id', pagare.id).select('*').single();
  if (error) {
    if (faltaTablaPagares(error)) return { ok: false, error: AVISO_FALTA_PAGARES, faltaTabla: true };
    return { ok: false, error: error.message };
  }
  return {
    ok: true,
    pagare: data,
    saldo: nuevoSaldo,
    mensaje: cerrado
      ? (
        `Pagaré cerrado por abonos ($${patch.rc_monto.toFixed(2)}). `
        + 'Queda pendiente de recolección → RC Virtual · Pagaré.'
      )
      : `Abono de $${monto.toFixed(2)} registrado. Saldo restante: $${nuevoSaldo.toFixed(2)}.`,
  };
}

/**
 * Liquidar: el cajero ya tiene el total pendiente.
 * Queda solo para recolección y aparece en RC Virtual → Pagaré.
 */
export async function liquidarPagare(supabase, pagare, opts = {}) {
  if (!supabase || !pagare?.id) return { ok: false, error: 'Pagaré inválido.' };
  if (esUsuarioCubreTurno(opts.user)) {
    return { ok: false, error: 'Cubre turno no puede liquidar. Solo el cajero en su sesión.' };
  }
  if (!puedeAbonarLiquidarPagare(opts.rolActor ?? opts.user?.rol, opts.user)) {
    return { ok: false, error: 'Solo administrador, gerente o cajero pueden liquidar un pagaré.' };
  }
  if (!pagarePendienteCajero(pagare)) {
    return { ok: false, error: 'Este pagaré no está pendiente de liquidar.' };
  }
  const saldo = saldoPagare(pagare);
  if (!(saldo > 0.001)) return { ok: false, error: 'El pagaré ya no tiene saldo.' };

  const ahora = new Date().toISOString();
  const patch = {
    estado: 'por_recolectar',
    saldo,
    rc_monto: saldo,
    liquidado_por: opts.nombreActor || opts.user?.nombre || null,
    liquidado_at: ahora,
  };

  const { data, error } = await supabase.from('pagares').update(patch).eq('id', pagare.id).select('*').single();
  if (error) {
    if (faltaTablaPagares(error)) return { ok: false, error: AVISO_FALTA_PAGARES, faltaTabla: true };
    return { ok: false, error: error.message };
  }
  return {
    ok: true,
    pagare: data,
    saldo,
    mensaje: (
      `Pagaré ${pagare.folio || ''} liquidado por $${saldo.toFixed(2)}. `
      + 'Queda pendiente de recolección → RC Virtual · Pagaré.'
    ).trim(),
  };
}

/**
 * Recolectar en Vales → Pagaré. Solo Luis Enrique / AMR / ABB / JLBB / FBBB.
 * Queda «en tránsito» a nombre del recolector en RC Virtual → Pagaré.
 */
export async function recolectarPagare(supabase, pagare, opts = {}) {
  if (!supabase || !pagare?.id) return { ok: false, error: 'Pagaré inválido.' };
  const nombre = opts.nombreActor || opts.user?.nombre || '';
  if (!puedeRecolectarPagare(opts.user || nombre)) {
    return {
      ok: false,
      error: 'Solo Luis Enrique Osuna Mada, AMR, ABB, JLBB o FBBB pueden recolectar pagarés.',
    };
  }
  if (!pagarePendienteRecoleccion(pagare)) {
    return {
      ok: false,
      error: 'Solo se recolectan pagarés ya liquidados por el cajero (estado «Por recolectar»).',
    };
  }
  const monto = montoPendienteRecoleccion(pagare);
  const ahora = new Date().toISOString();
  const patch = {
    estado: 'en_transito',
    saldo: 0,
    rc_monto: monto,
    rc_recolectado_por: nombre || null,
    rc_recolectado_at: ahora,
    // Compat filas/UI viejas que leían rc_recibido_por como recolector
    rc_recibido_por: nombre || null,
    rc_recibido_at: ahora,
  };

  let { data, error } = await supabase.from('pagares').update(patch).eq('id', pagare.id).select('*').single();
  // Columna rc_recolectado_* aún no migrada
  if (
    error
    && /rc_recolectado_por|rc_recolectado_at|schema cache|column/i.test(String(error.message || ''))
  ) {
    const { rc_recolectado_por, rc_recolectado_at, ...sinNuevas } = patch;
    ({ data, error } = await supabase.from('pagares').update(sinNuevas).eq('id', pagare.id).select('*').single());
  }
  if (error) {
    if (faltaTablaPagares(error)) return { ok: false, error: AVISO_FALTA_PAGARES, faltaTabla: true };
    return { ok: false, error: error.message };
  }
  return {
    ok: true,
    pagare: data,
    monto,
    mensaje: (
      `Pagaré ${pagare.folio || ''} recolectado · $${monto.toFixed(2)} · ${etiquetaTiendaSegura(pagare.sucursal_id)} `
      + `por ${nombre || '—'}. Queda en tránsito en RC Virtual → Pagaré hasta que AMR/ABB/JLBB/FJBB lo reciban.`
    ).trim(),
  };
}

/**
 * Recibir en central un pagaré en tránsito (AMR / ABB / JLBB / FJBB).
 * Pasa de «en tránsito» → «recolectado» (recibido).
 */
export async function recibirPagare(supabase, pagare, opts = {}) {
  if (!supabase || !pagare?.id) return { ok: false, error: 'Pagaré inválido.' };
  const nombre = opts.nombreActor || opts.user?.nombre || '';
  if (!puedeRecibirPagare(opts.user || nombre)) {
    return {
      ok: false,
      error: 'Solo AMR, ABB, JLBB o FJBB pueden recibir pagarés en tránsito.',
    };
  }
  if (!pagareEnTransito(pagare)) {
    return {
      ok: false,
      error: 'Solo se reciben pagarés en estado «En tránsito».',
    };
  }
  const monto = montoPendienteRecoleccion(pagare);
  const ahora = new Date().toISOString();
  const patch = {
    estado: 'recolectado',
    saldo: 0,
    rc_monto: monto,
    rc_recibido_por: nombre || null,
    rc_recibido_at: ahora,
  };
  // Conservar recolector si ya estaba
  if (!pagare.rc_recolectado_por && pagare.rc_recibido_por) {
    patch.rc_recolectado_por = pagare.rc_recibido_por;
    patch.rc_recolectado_at = pagare.rc_recibido_at || ahora;
  }

  let { data, error } = await supabase.from('pagares').update(patch).eq('id', pagare.id).select('*').single();
  if (
    error
    && /rc_recolectado_por|rc_recolectado_at|schema cache|column/i.test(String(error.message || ''))
  ) {
    const { rc_recolectado_por, rc_recolectado_at, ...sinNuevas } = patch;
    ({ data, error } = await supabase.from('pagares').update(sinNuevas).eq('id', pagare.id).select('*').single());
  }
  if (error) {
    if (faltaTablaPagares(error)) return { ok: false, error: AVISO_FALTA_PAGARES, faltaTabla: true };
    return { ok: false, error: error.message };
  }
  return {
    ok: true,
    pagare: data,
    monto,
    mensaje: (
      `Pagaré ${pagare.folio || ''} recibido en central · $${monto.toFixed(2)} `
      + `por ${nombre || '—'}.`
    ).trim(),
  };
}

function etiquetaTiendaSegura(codigo) {
  return String(codigo || '').trim() || '—';
}

/**
 * Compat: marca pagarés abiertos como por_recolectar (flujo antiguo al recibir en RC).
 * Preferir liquidarPagare (cajero) + recolectarPagare (autorizados).
 */
export async function registrarPagaresEnRcVirtual(supabase, { area, items, adminNombre } = {}) {
  if (!supabase) return { ok: false, error: 'Sin conexión.', data: [] };
  const areaNorm = normalizarAreaPagare(area) || 'virtual';
  const list = Array.isArray(items) ? items : [];
  const ahora = new Date().toISOString();
  const out = [];

  let pagares = list;
  if (!pagares.length) {
    const res = await listarPagares(supabase, { area: areaNorm, soloAbiertos: true, limit: 100 });
    if (!res.ok) return res;
    pagares = (res.data || []).filter(pagarePendienteCajero);
  }

  for (const p of pagares) {
    if (!p?.id || !pagarePendienteCajero(p)) continue;
    const monto = saldoPagare(p);
    const { data, error } = await supabase
      .from('pagares')
      .update({
        estado: 'por_recolectar',
        saldo: monto,
        rc_monto: monto,
        liquidado_por: adminNombre || p.liquidado_por || null,
        liquidado_at: ahora,
      })
      .eq('id', p.id)
      .select('*')
      .single();
    if (!error && data) out.push(data);
  }
  return { ok: true, data: out };
}

/**
 * Eliminar / rechazar pagaré (solo administradores).
 * Cancela abiertos, parciales, por recolectar o ya recolectados (salen de RC Virtual).
 */
export async function cancelarPagare(supabase, pagare, opts = {}) {
  if (!supabase || !pagare?.id) return { ok: false, error: 'Pagaré inválido.' };
  const nombre = opts.nombreActor || opts.user?.nombre || '';
  if (!puedeEliminarPagare(opts.user || nombre)) {
    return {
      ok: false,
      error: 'Solo administradores pueden eliminar o rechazar pagarés.',
    };
  }
  const est = String(pagare.estado || '').toLowerCase();
  if (est === 'cancelado') {
    return { ok: false, error: 'Ese pagaré ya está cancelado.' };
  }
  const ahora = new Date().toISOString();
  const notaLinea = `Cancelado/rechazado por ${nombre || '—'} · ${ahora.slice(0, 16)}`;
  const notasPrev = String(pagare.notas || '').trim();
  const patch = {
    estado: 'cancelado',
    saldo: 0,
    rc_monto: 0,
    notas: notasPrev ? `${notasPrev}\n${notaLinea}` : notaLinea,
  };
  const { data, error } = await supabase.from('pagares').update(patch).eq('id', pagare.id).select('*').single();
  if (error) {
    if (faltaTablaPagares(error)) return { ok: false, error: AVISO_FALTA_PAGARES, faltaTabla: true };
    return { ok: false, error: error.message };
  }
  return {
    ok: true,
    pagare: data,
    mensaje: `Pagaré ${pagare.folio || ''} eliminado/rechazado por ${nombre || '—'}.`,
  };
}

