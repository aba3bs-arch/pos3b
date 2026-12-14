import { etiquetaTienda } from '../constants/sucursales.js';
import {
  esAbb,
  esFjbb,
  esAprobadorRecoleccionIe,
  nombreCoincidePatrones,
  normalizarNombreMatch,
  puedeEliminarRechazarRcVirtual,
  recoleccionAprobadaParaIe,
} from './contabilidadConstants.js';
import { fmtMonto } from './controlEfectivo.js';
import {
  datosImpresionDesdeHistorial,
  imprimirCorteContabilidad,
} from './impresionCorteContabilidad.js';
import {
  etiquetaCuentaRt,
  resolverOCrearCuentaRt,
  transferirEntreCuentasRt,
} from './rtCuentas.js';
import { normalizarRol, tienePrivilegiosCompletos } from './roles.js';

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/** Alias histórico AMR / Andrés / Marrero (misma persona). */
export function esUsuarioAmr(nombre) {
  return nombreCoincidePatrones(nombre, ['amr', 'andres', 'andrés', 'marrero']);
}

/**
 * Quién puede «Generar gasto» sobre una recolección en RC Virtual / Garage / Abarrotes:
 * administrador (incl. principal), gerente, AMR / Andrés.
 */
export function puedeGenerarGastoRecoleccionRcVirtual(userOrNombre) {
  if (userOrNombre == null || userOrNombre === '') return false;
  if (typeof userOrNombre === 'string') {
    return esUsuarioAmr(userOrNombre);
  }
  if (tienePrivilegiosCompletos(userOrNombre)) return true;
  if (esUsuarioAmr(userOrNombre.nombre)) return true;
  return normalizarRol(userOrNombre.rol) === 'Gerente';
}

export const AVISO_SOLO_ADMIN_GERENTE_GASTO_RC =
  'Solo el administrador, el administrador principal o un gerente pueden generar gastos sobre recolecciones.';

export const AVISO_FALTA_R_VIRTUAL =
  'Ejecuta en Supabase: supabase/fix_r_virtual_custodia.sql para RC Virtual.';

export const ETIQUETAS_RECOLECTOR_R_VIRTUAL = [
  { etiqueta: 'ABB', patrones: ['abb', 'antonio'] },
  { etiqueta: 'FJBB', patrones: ['fjbb', 'francisco'] },
  { etiqueta: 'JLBB', patrones: ['jlbb', 'jose luis', 'josé luis'] },
  { etiqueta: 'AMR', patrones: ['amr', 'andres', 'andrés'] },
  { etiqueta: 'Luis Enrique Ozuna', patrones: ['luis enrique'] },
];

export function esErrorTablaRVirtual(error) {
  const msg = String(error?.message || '');
  return (
    error?.code === '42P01'
    || (msg.includes('relation') && msg.includes('r_virtual_custodia'))
    || (msg.toLowerCase().includes('schema cache') && msg.includes('r_virtual_custodia'))
  );
}

/** Lo que recolecta la cuenta «Administrador principal» se carga a AMR (Andrés Marrero). */
export function nombreRecolectorRVirtual(nombre) {
  const raw = String(nombre || '').trim();
  if (normalizarNombreMatch(raw) === 'administrador principal') return 'AMR';
  return raw;
}

export function etiquetaRecolectorRVirtual(nombre) {
  const raw = nombreRecolectorRVirtual(nombre);
  if (!raw) return 'Sin nombre';
  const hit = ETIQUETAS_RECOLECTOR_R_VIRTUAL.find((e) => nombreCoincidePatrones(raw, e.patrones));
  return hit?.etiqueta || raw;
}

export function claveRecolectorRVirtual(nombre) {
  return normalizarNombreMatch(etiquetaRecolectorRVirtual(nombre)) || 'sin-nombre';
}

const MODULOS_R_VIRTUAL = new Set(['virtual', 'garage', 'abarrotes']);

export function normalizarAreaRc(area) {
  const a = String(area || '').toLowerCase();
  if (a === 'garage') return 'garage';
  if (a === 'abarrotes') return 'abarrotes';
  return 'virtual';
}

/** Destino final de custodia: ABB (Virtual/Garage) o FJBB (Abarrotes → IE ABARROTES / CEDIS). */
export function esDestinoFinalRc(nombre, area = 'virtual') {
  const areaNorm = normalizarAreaRc(area);
  if (areaNorm === 'abarrotes') return esFjbb(nombre);
  return esAbb(nombre);
}

export function etiquetaDestinoFinalRc(area = 'virtual') {
  return normalizarAreaRc(area) === 'abarrotes' ? 'FJBB' : 'ABB';
}

export function etiquetaModuloRc(area = 'virtual') {
  const a = normalizarAreaRc(area);
  if (a === 'garage') return 'RC Garage';
  if (a === 'abarrotes') return 'RC Abarrotes';
  return 'RC Virtual';
}

export function etiquetaIeRc(area = 'virtual') {
  return normalizarAreaRc(area) === 'abarrotes' ? 'IE ABARROTES' : 'IE VIRTUAL';
}

export function esRecoleccionTemporalGarage(row) {
  const mod = String(row?.modulo || '').toLowerCase();
  if (mod !== 'garage') return false;
  const tipo = String(row?.detalle?.tipo_cierre || '').toLowerCase();
  if (tipo === 'recoleccion_temporal') return true;
  return row?.detalle?.maquinas_en_cero === false;
}

function esFilaRecoleccionCorte(row) {
  const tipo = String(row?.detalle?.tipo_cierre || '').toLowerCase();
  if (tipo === 'recoleccion' || tipo === 'recoleccion_temporal') return true;
  return String(row?.turno || '').toUpperCase().includes('RECOLEC');
}

/**
 * Virtual / Abarrotes: solo definitivas de AMR / Luis Enrique (ABB/FJBB/JLBB van directo a IE).
 * Garage: definitivas y temporales de cualquier recolector (registro de qué y quién).
 */
export function esCierreRecoleccionRc(row, area = 'virtual') {
  const areaNorm = normalizarAreaRc(area);
  const mod = String(row?.modulo || '').toLowerCase();
  if (mod !== areaNorm) return false;
  if (row?.detalle?.r_virtual_estado) return false;
  if (!esFilaRecoleccionCorte(row)) return false;
  if (areaNorm === 'garage') return true;
  if (esAprobadorRecoleccionIe(row?.usuario_nombre)) return false;
  if (String(row?.detalle?.tipo_cierre || '').toLowerCase() === 'recoleccion_temporal') return false;
  return true;
}

const TZ_RC = 'America/Hermosillo';

/** YYYY-MM-DD en hora Nogales. */
export function ymdNogalesDesdeIso(iso) {
  if (!iso) return '';
  const d = iso instanceof Date ? iso : new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ_RC,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d);
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  return y && m && day ? `${y}-${m}-${day}` : String(iso).slice(0, 10);
}

/** Agosto 2026: mes ya cerrado en IE; no se vuelve a listar en RC Garage. */
export function esRecoleccionGarageDeAgosto(row) {
  const ymd = ymdNogalesDesdeIso(row?.created_at);
  return ymd >= '2026-08-01' && ymd <= '2026-08-31';
}

/** Ya está en el libro IE VIRTUAL (aprobada o legado sin campo). Las temporales no cuentan. */
export function esRecoleccionYaEnIeVirtual(row) {
  if (esRecoleccionTemporalGarage(row)) return false;
  return recoleccionAprobadaParaIe(row);
}

/**
 * Garage: no listar en la bandeja si es de agosto 2026 o si ya está en IE VIRTUAL.
 */
export function omitirRecoleccionBandejaGarage(row) {
  if (String(row?.modulo || '').toLowerCase() !== 'garage') return false;
  if (esRecoleccionGarageDeAgosto(row)) return true;
  if (esRecoleccionYaEnIeVirtual(row)) return true;
  return false;
}

export function esPendienteBandejaRc(row, area = 'virtual') {
  if (!esCierreRecoleccionRc(row, area)) return false;
  if (normalizarAreaRc(area) === 'garage' && omitirRecoleccionBandejaGarage(row)) return false;
  return true;
}

function montoCorteRecoleccion(row) {
  const d = row?.detalle || {};
  return Number(d.recoleccion_efectivo ?? d.recoleccion ?? d.recoleccion_turno ?? 0) || 0;
}

function etiquetaTipoCorte(row) {
  const mod = String(row?.modulo || '').toLowerCase();
  if (mod === 'garage') {
    return esRecoleccionTemporalGarage(row)
      ? 'Recolección Garage (temporal)'
      : 'Recolección Garage';
  }
  if (mod === 'abarrotes') return 'Recolección Abarrotes';
  return 'Recolección Virtual';
}

export function areaCustodiaRc(row) {
  const tipo = String(row?.tipo_item || '').toLowerCase();
  const det = String(row?.detalle || '').toLowerCase();
  if (tipo.includes('abarrotes') || det.includes('abarrotes') || det.includes('modulo:abarrotes')) {
    return 'abarrotes';
  }
  if (tipo.includes('garage') || det.includes('garage') || det.includes('modulo:garage')) {
    return 'garage';
  }
  return 'virtual';
}

export function custodiaEsDeArea(row, area = 'virtual') {
  return areaCustodiaRc(row) === normalizarAreaRc(area);
}

function claveItem(origen, origenId) {
  return `${origen}:${origenId}`;
}

async function listarCustodia(supabase) {
  const { data, error } = await supabase
    .from('r_virtual_custodia')
    .select('*')
    .order('recibido_at', { ascending: false })
    .limit(800);
  if (error) throw error;
  return data || [];
}

async function listarRecoleccionesCorteRVirtual(supabase, area = 'virtual') {
  const areaNorm = normalizarAreaRc(area);
  const { data, error } = await supabase
    .from('cortes_contabilidad_cierres')
    .select('id, sucursal_id, folio, usuario_nombre, created_at, detalle, modulo, turno')
    .eq('modulo', areaNorm)
    .eq('turno', 'RECOLECCION')
    .order('created_at', { ascending: false })
    .limit(500);
  if (error) throw error;
  return (data || []).filter((row) => esPendienteBandejaRc(row, areaNorm));
}

function gastosRcDesdeDetalle(detalle = {}) {
  const list = Array.isArray(detalle?.gastos) ? detalle.gastos : [];
  return list
    .map((g, i) => ({
      id: g.id != null ? String(g.id) : `g-${i}`,
      monto: round2(g.monto),
      comentario: String(g.comentario || '').trim(),
      categoria: String(g.categoria || '').trim(),
      usuario: String(g.usuario_nombre || g.solicitado_por || '').trim(),
      origenRc: g.origen_rc_virtual === true
        || String(g.subcategoria || '').toUpperCase() === 'RC VIRTUAL'
        || String(g.subcategoria || '').toUpperCase() === 'RC ABARROTES'
        || String(g.comentario || '').includes('RC Virtual')
        || String(g.comentario || '').includes('RC Abarrotes'),
    }))
    .filter((g) => g.monto > 0);
}

export function itemBandejaDesdeCorte(row) {
  const nombre = nombreRecolectorRVirtual(row.usuario_nombre || 'Recolector');
  const monto = montoCorteRecoleccion(row);
  const d = row.detalle || {};
  const gastosRc = gastosRcDesdeDetalle(d);
  const gastosRcTotal = round2(gastosRc.reduce((a, g) => a + g.monto, 0));
  const temporal = esRecoleccionTemporalGarage(row);
  const aprobadoIe = !temporal && recoleccionAprobadaParaIe(row);
  const aprobadorIe = esAprobadorRecoleccionIe(nombre);
  return {
    origen: 'corte',
    origenId: String(row.id),
    recolectorNombre: nombre,
    recolectorClave: claveRecolectorRVirtual(nombre),
    recolectorEtiqueta: etiquetaRecolectorRVirtual(nombre),
    monto,
    sucursal: etiquetaTienda(row.sucursal_id) || row.sucursal_id || '',
    folio: row.folio || '',
    tipoItem: etiquetaTipoCorte(row),
    modulo: String(row.modulo || '').toLowerCase() || 'virtual',
    estatusOrigen: 'En Tránsito',
    fecha: row.created_at,
    detalle: temporal
      ? 'modulo:garage · temporal'
      : (String(row.modulo || '').toLowerCase() === 'garage'
        ? 'modulo:garage'
        : (String(row.modulo || '').toLowerCase() === 'abarrotes' ? 'modulo:abarrotes' : '')),
    receivable: monto > 0 && !aprobadorIe,
    deuda: false,
    temporal,
    gastosRc,
    gastosRcTotal,
    aprobadoIe,
    estadoAprobacionIe: String(d.estado_aprobacion || '').toLowerCase() || (aprobadoIe ? 'aprobado' : ''),
  };
}

function itemDesdeCorte(row) {
  return itemBandejaDesdeCorte(row);
}

function agruparPorRecolector(items) {
  const map = new Map();
  for (const it of items) {
    const key = it.recolectorClave;
    if (!map.has(key)) {
      map.set(key, {
        clave: key,
        etiqueta: it.recolectorEtiqueta,
        nombre: it.recolectorNombre,
        items: [],
        totalTransito: 0,
        totalDeuda: 0,
        totalRecibir: 0,
      });
    }
    const g = map.get(key);
    g.items.push(it);
    if (it.deuda) g.totalDeuda += it.monto;
    else g.totalTransito += it.monto;
    if (it.receivable) g.totalRecibir += it.monto;
  }
  return [...map.values()]
    .map((g) => ({
      ...g,
      totalTransito: Math.round(g.totalTransito * 100) / 100,
      totalDeuda: Math.round(g.totalDeuda * 100) / 100,
      totalRecibir: Math.round(g.totalRecibir * 100) / 100,
    }))
    .sort((a, b) => a.etiqueta.localeCompare(b.etiqueta, 'es'));
}

function agruparCustodiaPorAdmin(rows) {
  const map = new Map();
  for (const r of rows || []) {
    const nombre = r.recibido_por || 'Admin';
    const key = claveRecolectorRVirtual(nombre);
    if (!map.has(key)) {
      map.set(key, {
        clave: key,
        etiqueta: etiquetaRecolectorRVirtual(nombre),
        nombre,
        cuentaId: r.recibido_cuenta_id || '',
        items: [],
        total: 0,
      });
    }
    const g = map.get(key);
    g.items.push(r);
    g.total += Number(r.monto || 0);
    if (!g.cuentaId && r.recibido_cuenta_id) g.cuentaId = r.recibido_cuenta_id;
  }
  return [...map.values()]
    .map((g) => ({ ...g, total: Math.round(g.total * 100) / 100 }))
    .sort((a, b) => a.etiqueta.localeCompare(b.etiqueta, 'es'));
}

/**
 * Bandeja RC Virtual, RC Garage o RC Abarrotes.
 * Virtual / Abarrotes: AMR / Luis Enrique (ABB/FJBB/JLBB van directo a IE).
 * Garage: pendientes (no agosto 2026, no ya en IE VIRTUAL) con recolector y monto.
 * Lo ya recibido en custodia no aparece.
 */
export async function listarBandejaRVirtual(supabase, { area = 'virtual' } = {}) {
  if (!supabase) return { recolectores: [], porEntregarAbb: [], error: null };
  const areaNorm = normalizarAreaRc(area);
  try {
    const [cortes, custodia] = await Promise.all([
      listarRecoleccionesCorteRVirtual(supabase, areaNorm),
      listarCustodia(supabase),
    ]);
    const yaRecibidos = new Set((custodia || []).map((c) => claveItem(c.origen, c.origen_id)));
    const pendientes = [];
    for (const row of cortes) {
      const it = itemDesdeCorte(row);
      // Mostrar aunque el efectivo ya se gastó (gastos RC), para poder liquidar → IE.
      if (!(it.monto > 0) && !(it.gastosRcTotal > 0)) continue;
      if (yaRecibidos.has(claveItem(it.origen, it.origenId))) continue;
      if (it.modulo === 'garage' && (it.aprobadoIe || esRecoleccionGarageDeAgosto(row))) continue;
      pendientes.push(it);
    }
    const porEntregarAbb = agruparCustodiaPorAdmin(
      (custodia || []).filter((c) => c.estatus === 'recibido' && custodiaEsDeArea(c, areaNorm)),
    );
    return {
      recolectores: agruparPorRecolector(pendientes),
      porEntregarAbb,
      area: areaNorm,
      error: null,
    };
  } catch (e) {
    if (esErrorTablaRVirtual(e)) {
      return { recolectores: [], porEntregarAbb: [], area: areaNorm, error: AVISO_FALTA_R_VIRTUAL };
    }
    return { recolectores: [], porEntregarAbb: [], area: areaNorm, error: e.message || String(e) };
  }
}

async function insertarCustodia(supabase, rows) {
  if (!rows.length) return { ok: true };
  const { error } = await supabase.from('r_virtual_custodia').insert(rows);
  if (error) {
    if (esErrorTablaRVirtual(error)) return { ok: false, error: AVISO_FALTA_R_VIRTUAL };
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

async function marcarCorteRecibido(supabase, origenId, patch) {
  const { data: row, error: errGet } = await supabase
    .from('cortes_contabilidad_cierres')
    .select('detalle')
    .eq('id', origenId)
    .maybeSingle();
  if (errGet || !row) return;
  const detalle = { ...(row.detalle || {}), ...patch };
  await supabase.from('cortes_contabilidad_cierres').update({ detalle }).eq('id', origenId);
}

/**
 * El admin recibe recolecciones de cortes Virtual, Garage o Abarrotes y las carga a su cuenta.
 * Destino final: ABB (Virtual/Garage) o FJBB (Abarrotes → CEDIS / IE ABARROTES).
 * Si quien recibe es el destino final, quedan entregadas; en Abarrotes además se liquidan a IE.
 * Recolectores ABB/FJBB/JLBB no se acreditan de nuevo (solo registro en bandeja Garage).
 */
export async function recibirRecoleccionesRVirtual(supabase, { recolectorClave, adminNombre, items } = {}) {
  if (!supabase) return { ok: false, error: 'Sin conexión.' };
  const admin = String(adminNombre || '').trim();
  if (!admin) return { ok: false, error: 'No se identificó al admin que recibe.' };

  const probe = await supabase.from('r_virtual_custodia').select('id').limit(1);
  if (probe.error && esErrorTablaRVirtual(probe.error)) {
    return { ok: false, error: AVISO_FALTA_R_VIRTUAL };
  }

  const receivable = (items || []).filter(
    (it) => it.receivable
      && it.origen === 'corte'
      && it.recolectorClave === recolectorClave
      && Number(it.monto || 0) > 0
      && !esAprobadorRecoleccionIe(it.recolectorNombre),
  );
  if (!receivable.length) {
    return {
      ok: false,
      error: 'No hay recolecciones pendientes de recibir.',
    };
  }

  const areaNorm = normalizarAreaRc(receivable[0]?.modulo);
  const destinoLbl = etiquetaDestinoFinalRc(areaNorm);
  // Confirmar en nube que siguen pendientes de recibir en esa área.
  const ids = receivable.map((it) => it.origenId);
  const { data: rowsNube, error: errNube } = await supabase
    .from('cortes_contabilidad_cierres')
    .select('id, modulo, detalle, turno')
    .in('id', ids);
  if (errNube) return { ok: false, error: errNube.message };
  const vivosMap = new Map((rowsNube || []).map((r) => [String(r.id), r]));
  const cortes = receivable.filter((it) => {
    const row = vivosMap.get(String(it.origenId));
    return row && esCierreRecoleccionRc(row, it.modulo || areaNorm);
  });
  if (!cortes.length) {
    return {
      ok: false,
      error: areaNorm === 'garage'
        ? 'Esas recolecciones de Garage ya se recibieron o no están pendientes.'
        : areaNorm === 'abarrotes'
          ? 'Esas recolecciones de Abarrotes ya se recibieron o no están pendientes.'
          : 'Esas recolecciones ya se recibieron o no son de Virtual/Garage/Abarrotes.',
    };
  }

  const cuenta = await resolverOCrearCuentaRt(supabase, admin);
  if (!cuenta.ok) return cuenta;

  const grupoId = crypto.randomUUID();
  const ahora = new Date().toISOString();
  const esDestinoFinal = esDestinoFinalRc(admin, areaNorm);
  const estatus = esDestinoFinal ? 'entregado_abb' : 'recibido';
  const etiquetaDestino = etiquetaRecolectorRVirtual(admin);
  const moduloRcLbl = etiquetaModuloRc(areaNorm);

  const acreditados = [];
  for (const it of cortes) {
    const cred = await resolverOCrearCuentaRt(supabase, admin);
    if (!cred.ok) return cred;
    const { acreditarLiquidacionCuentaRt } = await import('./rtCuentas.js');
    const res = await acreditarLiquidacionCuentaRt(supabase, {
      cuentaId: cred.cuentaId,
      movimientoIds: [it.origenId],
      montoTotal: it.monto,
      usuarioNombre: admin,
      repartidorNombre: it.recolectorNombre,
      notas: `${moduloRcLbl} · ${it.tipoItem || 'recolección'} ${it.folio || it.origenId}`,
    });
    if (!res.ok) return res;
    acreditados.push({ ...it, montoAcreditado: it.monto });
    await marcarCorteRecibido(supabase, it.origenId, {
      r_virtual_estado: estatus,
      r_virtual_recibido_por: admin,
      r_virtual_recibido_at: ahora,
      r_virtual_cuenta_id: cuenta.cuentaId,
      ...(esDestinoFinal ? { r_virtual_entregado_a: etiquetaDestino, r_virtual_entregado_at: ahora } : {}),
    });
  }

  const filas = acreditados
    .filter((it) => Number(it.montoAcreditado) > 0)
    .map((it) => ({
      origen: it.origen,
      origen_id: it.origenId,
      recolector_nombre: it.recolectorNombre,
      recolector_clave: it.recolectorClave,
      monto: Math.round((Number(it.montoAcreditado ?? it.monto) || 0) * 100) / 100,
      sucursal: it.sucursal || null,
      folio: it.folio || null,
      tipo_item: it.tipoItem || null,
      detalle: it.detalle
        || (it.modulo === 'garage'
          ? 'modulo:garage'
          : (it.modulo === 'abarrotes' ? 'modulo:abarrotes' : null)),
      grupo_id: grupoId,
      estatus,
      recibido_por: admin,
      recibido_cuenta_id: cuenta.cuentaId,
      recibido_at: ahora,
      entregado_a: esDestinoFinal ? etiquetaDestino : null,
      entregado_at: esDestinoFinal ? ahora : null,
    }));

  const ins = await insertarCustodia(supabase, filas);
  if (!ins.ok) return ins;

  // FJBB recibe Abarrotes → liquidar a IE ABARROTES (cuenta CEDIS / Francisco).
  let liquidadasIe = 0;
  if (esDestinoFinal && areaNorm === 'abarrotes') {
    for (const it of acreditados) {
      const liq = await liquidarRecoleccionRcVirtual(supabase, {
        origenId: it.origenId,
        adminNombre: admin,
      });
      if (liq.ok && (liq.pasoIe || liq.yaEstabaEnIe || liq.yaLiquidada)) liquidadasIe += 1;
    }
  }

  const total = filas.reduce((a, r) => a + Number(r.monto || 0), 0);
  return {
    ok: true,
    count: filas.length,
    total: Math.round(total * 100) / 100,
    cuentaId: cuenta.cuentaId,
    entregadoAbb: esDestinoFinal,
    destinoFinal: destinoLbl,
    liquidadasIe,
    area: areaNorm,
  };
}

/**
 * Destino final toma lo que le entregó otro admin: marca «entregado a: ABB|FJBB»
 * y descuenta esas recolecciones de la cuenta de quien entrega.
 * En Abarrotes (FJBB) además liquida las recolecciones a IE ABARROTES.
 */
export async function entregarCustodiaAAbb(supabase, { recibidoPor, abbNombre, area } = {}) {
  if (!supabase) return { ok: false, error: 'Sin conexión.' };
  const destino = String(abbNombre || '').trim();
  const areaNorm = area ? normalizarAreaRc(area) : 'virtual';
  const destinoLbl = etiquetaDestinoFinalRc(areaNorm);
  if (!esDestinoFinalRc(destino, areaNorm)) {
    return {
      ok: false,
      error: areaNorm === 'abarrotes'
        ? 'Solo FJBB puede recibir estas entregas de Abarrotes.'
        : 'Solo ABB puede recibir estas entregas.',
    };
  }

  const etiquetaEntrega = etiquetaRecolectorRVirtual(destino);
  const clave = claveRecolectorRVirtual(recibidoPor);
  const { data, error } = await supabase
    .from('r_virtual_custodia')
    .select('*')
    .eq('estatus', 'recibido');
  if (error) {
    if (esErrorTablaRVirtual(error)) return { ok: false, error: AVISO_FALTA_R_VIRTUAL };
    return { ok: false, error: error.message };
  }

  const filas = (data || []).filter((r) => {
    if (claveRecolectorRVirtual(r.recibido_por) !== clave) return false;
    if (areaNorm && !custodiaEsDeArea(r, areaNorm)) return false;
    return true;
  });
  if (!filas.length) return { ok: false, error: 'No hay recolecciones pendientes de ese admin.' };

  const total = Math.round(filas.reduce((a, r) => a + Number(r.monto || 0), 0) * 100) / 100;
  const cuentaOrigen = filas.find((r) => r.recibido_cuenta_id)?.recibido_cuenta_id;
  if (!cuentaOrigen) return { ok: false, error: 'No se encontró la cuenta de quien entrega.' };

  const cuentaDestino = await resolverOCrearCuentaRt(supabase, destino);
  if (!cuentaDestino.ok) return cuentaDestino;

  if (cuentaOrigen !== cuentaDestino.cuentaId && total > 0) {
    const trans = await transferirEntreCuentasRt(supabase, {
      desdeId: cuentaOrigen,
      haciaId: cuentaDestino.cuentaId,
      monto: total,
      usuarioNombre: destino,
      notas: `${etiquetaModuloRc(areaNorm)} · entregado a: ${etiquetaEntrega} · de ${recibidoPor}`,
    });
    if (!trans.ok) return trans;
  }

  const ahora = new Date().toISOString();
  const ids = filas.map((r) => r.id);
  const { error: errUp } = await supabase
    .from('r_virtual_custodia')
    .update({
      estatus: 'entregado_abb',
      entregado_a: etiquetaEntrega,
      entregado_at: ahora,
    })
    .in('id', ids);
  if (errUp) return { ok: false, error: errUp.message };

  let liquidadasIe = 0;
  if (areaNorm === 'abarrotes') {
    for (const r of filas) {
      if (r.origen !== 'corte' || !r.origen_id) continue;
      const liq = await liquidarRecoleccionRcVirtual(supabase, {
        origenId: r.origen_id,
        adminNombre: destino,
      });
      if (liq.ok && (liq.pasoIe || liq.yaEstabaEnIe || liq.yaLiquidada)) liquidadasIe += 1;
    }
  }

  return {
    ok: true,
    count: ids.length,
    total,
    entregadoA: etiquetaEntrega,
    destinoFinal: destinoLbl,
    liquidadasIe,
    cuentaOrigen: etiquetaCuentaRt(cuentaOrigen),
    cuentaAbb: etiquetaCuentaRt(cuentaDestino.cuentaId),
  };
}

/**
 * Abre el ticket de una recolección Virtual/Garage/Abarrotes (ver + imprimir).
 * `origenId` = id en cortes_contabilidad_cierres.
 */
export async function imprimirTicketRcVirtual(supabase, { origenId, origen = 'corte' } = {}) {
  if (!supabase) return { ok: false, error: 'Sin conexión.' };
  const id = String(origenId || '').trim();
  if (!id) return { ok: false, error: 'No se identificó la recolección.' };
  if (origen && origen !== 'corte') {
    return { ok: false, error: 'Solo hay ticket para recolecciones de corte Virtual/Garage/Abarrotes.' };
  }

  const { data, error } = await supabase
    .from('cortes_contabilidad_cierres')
    .select('id, sucursal_id, folio, usuario_nombre, created_at, detalle, modulo, turno, ventas, caja_actual')
    .eq('id', id)
    .maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!data) return { ok: false, error: 'No se encontró el ticket de esa recolección.' };

  const modulo = String(data.modulo || 'virtual').toLowerCase();
  if (!MODULOS_R_VIRTUAL.has(modulo)) {
    return { ok: false, error: 'Esa recolección no es de Virtual/Garage/Abarrotes.' };
  }

  const payload = datosImpresionDesdeHistorial(data, modulo);
  const r = imprimirCorteContabilidad(payload);
  if (r && r.ok === false) return r;
  return { ok: true };
}

/**
 * Liquida / borra una recolección de la bandeja RC:
 * - Si aún no pasó a IE, la aprueba y libera egresos/ingresos pendientes.
 * - Si ya estaba aprobada, no duplica (solo marca liquidada).
 * - Sale de la bandeja (r_virtual_estado = liquidado).
 * Virtual/Garage → IE VIRTUAL; Abarrotes → IE ABARROTES.
 */
export async function liquidarRecoleccionRcVirtual(supabase, { origenId, adminNombre } = {}) {
  if (!supabase) return { ok: false, error: 'Sin conexión.' };
  const id = String(origenId || '').trim();
  if (!id) return { ok: false, error: 'No se identificó la recolección.' };
  const actor = String(adminNombre || '').trim() || null;

  const { data: row, error: errGet } = await supabase
    .from('cortes_contabilidad_cierres')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (errGet) return { ok: false, error: errGet.message };
  if (!row) return { ok: false, error: 'Recolección no encontrada.' };

  const mod = String(row.modulo || '').toLowerCase();
  if (!MODULOS_R_VIRTUAL.has(mod)) {
    return { ok: false, error: 'Esa recolección no es de Virtual/Garage/Abarrotes.' };
  }
  if (String(row?.detalle?.r_virtual_estado || '') === 'liquidado') {
    return { ok: true, yaLiquidada: true, origenId: id, monto: montoCorteRecoleccion(row) };
  }

  const temporal = esRecoleccionTemporalGarage(row);
  const yaAprobada = !temporal && recoleccionAprobadaParaIe(row);
  const ahora = new Date().toISOString();
  let detalle = { ...(row.detalle || {}) };
  const pasoIe = !temporal && !yaAprobada;

  if (pasoIe) {
    detalle = {
      ...detalle,
      estado_aprobacion: 'aprobado',
      aprobado_por: actor,
      aprobado_at: ahora,
    };
  }

  detalle = {
    ...detalle,
    r_virtual_estado: 'liquidado',
    r_virtual_liquidado_por: actor,
    r_virtual_liquidado_at: ahora,
  };

  const { data: updated, error: errUp } = await supabase
    .from('cortes_contabilidad_cierres')
    .update({ detalle })
    .eq('id', id)
    .select('*')
    .single();
  if (errUp) return { ok: false, error: errUp.message };

  let egresosLiberados = 0;
  try {
    const { liberarGastosCorteAIeTrasRecoleccion } = await import('./contVirtualEgresos.js');
    const lib = await liberarGastosCorteAIeTrasRecoleccion(supabase, updated);
    egresosLiberados = Number(lib?.count) || 0;
  } catch {
    /* no bloquear liquidación */
  }

  try {
    const { marcarNotificacionAtendida } = await import('./contabilidadNotificaciones.js');
    await marcarNotificacionAtendida(supabase, 'cortes_contabilidad_cierres', id, actor);
  } catch {
    /* ignore */
  }

  return {
    ok: true,
    origenId: id,
    monto: montoCorteRecoleccion(updated),
    pasoIe,
    yaEstabaEnIe: yaAprobada,
    temporal,
    egresosLiberados,
    area: normalizarAreaRc(mod),
  };
}

/**
 * Eliminar / rechazar recolección en RC Virtual (AMR, ABB, JLBB, FJBB).
 * Sale de la bandeja sin registrar ingresos en IE VIRTUAL.
 */
export async function eliminarRecoleccionRcVirtual(supabase, { origenId, adminNombre } = {}) {
  if (!supabase) return { ok: false, error: 'Sin conexión.' };
  if (!puedeEliminarRechazarRcVirtual(adminNombre)) {
    return { ok: false, error: 'Solo AMR, ABB, JLBB o FJBB pueden eliminar o rechazar recolecciones.' };
  }
  const id = String(origenId || '').trim();
  if (!id) return { ok: false, error: 'No se identificó la recolección.' };
  const actor = String(adminNombre || '').trim() || null;

  const { data: row, error: errGet } = await supabase
    .from('cortes_contabilidad_cierres')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (errGet) return { ok: false, error: errGet.message };
  if (!row) return { ok: false, error: 'Recolección no encontrada.' };

  const mod = String(row.modulo || '').toLowerCase();
  if (!MODULOS_R_VIRTUAL.has(mod)) {
    return { ok: false, error: 'Esa recolección no es de Virtual/Garage/Abarrotes.' };
  }
  const est = String(row?.detalle?.r_virtual_estado || '');
  if (est === 'eliminado' || est === 'rechazado') {
    return { ok: true, yaEliminada: true, origenId: id };
  }

  const ahora = new Date().toISOString();
  const detalle = {
    ...(row.detalle || {}),
    estado_aprobacion: 'rechazado',
    aprobado_por: actor,
    aprobado_at: ahora,
    r_virtual_estado: 'eliminado',
    r_virtual_eliminado_por: actor,
    r_virtual_eliminado_at: ahora,
  };

  const { error: errUp } = await supabase
    .from('cortes_contabilidad_cierres')
    .update({ detalle })
    .eq('id', id);
  if (errUp) return { ok: false, error: errUp.message };

  try {
    const { marcarNotificacionAtendida } = await import('./contabilidadNotificaciones.js');
    await marcarNotificacionAtendida(supabase, 'cortes_contabilidad_cierres', id, actor);
  } catch {
    /* ignore */
  }

  return { ok: true, origenId: id, monto: montoCorteRecoleccion(row) };
}

/**
 * Genera un gasto descontándolo del efectivo de una recolección pendiente en RC.
 * Admin / admin principal / gerente (y AMR). El bruto para IE (efectivo + gastos) se mantiene.
 */
export async function generarGastoRecoleccionRcVirtual(supabase, {
  origenId,
  monto,
  descripcion,
  usuarioNombre,
  user = null,
} = {}) {
  if (!supabase) return { ok: false, error: 'Sin conexión.' };
  const actor = user && typeof user === 'object'
    ? user
    : { nombre: usuarioNombre, rol: null };
  if (!puedeGenerarGastoRecoleccionRcVirtual(actor)) {
    return { ok: false, error: AVISO_SOLO_ADMIN_GERENTE_GASTO_RC };
  }
  const id = String(origenId || '').trim();
  if (!id) return { ok: false, error: 'Indica la recolección.' };
  const m = round2(monto);
  if (!(m > 0)) return { ok: false, error: 'Indica un monto mayor a cero.' };
  const desc = String(descripcion || '').trim();
  if (!desc) return { ok: false, error: 'Describe el gasto.' };
  const nombreActor = String(usuarioNombre || actor.nombre || '').trim() || 'Admin';

  const { data: row, error: errGet } = await supabase
    .from('cortes_contabilidad_cierres')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (errGet) return { ok: false, error: errGet.message };
  if (!row) return { ok: false, error: 'Recolección no encontrada.' };

  const mod = String(row.modulo || '').toLowerCase();
  if (!MODULOS_R_VIRTUAL.has(mod)) {
    return { ok: false, error: 'Solo se pueden generar gastos sobre recolecciones Virtual/Garage/Abarrotes.' };
  }
  if (row?.detalle?.r_virtual_estado === 'liquidado') {
    return { ok: false, error: 'Esa recolección ya fue liquidada.' };
  }

  const d = row.detalle && typeof row.detalle === 'object' ? { ...row.detalle } : {};
  const efectivoPrev = round2(d.recoleccion_efectivo ?? d.recoleccion ?? d.recoleccion_turno ?? 0);
  if (m > efectivoPrev + 0.001) {
    return {
      ok: false,
      error: `El gasto (${fmtMonto(m)}) supera el efectivo de la recolección (${fmtMonto(efectivoPrev)}).`,
    };
  }

  const rcLbl = etiquetaModuloRc(mod);
  const comentario = `${desc} · ${rcLbl} · ${row.folio || id}`;
  const { data: gastoRow, error: errGasto } = await supabase
    .from('cortes_contabilidad_gastos')
    .insert([
      {
        sucursal_id: row.sucursal_id || 'MAIN',
        modulo: mod,
        categoria: 'GASTOS OPERATIVOS',
        subcategoria: mod === 'abarrotes' ? 'RC ABARROTES' : 'RC VIRTUAL',
        comentario,
        monto: m,
        usuario_nombre: nombreActor,
        cerrado: true,
        estado_aprobacion: 'aprobado',
        solicitado_por: nombreActor,
        aprobado_por: nombreActor,
        aprobado_at: new Date().toISOString(),
      },
    ])
    .select('*')
    .single();
  if (errGasto) {
    if (errGasto.code === '42P01') {
      return { ok: false, error: 'Ejecuta supabase/fix_cortes_contabilidad.sql en Supabase.' };
    }
    return { ok: false, error: errGasto.message };
  }

  const efectivo = round2(efectivoPrev - m);
  const gastosPrev = Array.isArray(d.gastos) ? [...d.gastos] : [];
  const idsPrev = Array.isArray(d.gastos_ids) ? d.gastos_ids.map(String) : [];
  const gastoEmb = {
    id: gastoRow.id,
    categoria: gastoRow.categoria,
    subcategoria: gastoRow.subcategoria,
    comentario: gastoRow.comentario,
    monto: m,
    usuario_nombre: gastoRow.usuario_nombre,
    solicitado_por: gastoRow.solicitado_por,
    origen_rc_virtual: true,
    created_at: gastoRow.created_at,
  };
  gastosPrev.push(gastoEmb);
  if (!idsPrev.includes(String(gastoRow.id))) idsPrev.push(String(gastoRow.id));
  const gastosTotal = round2(
    gastosPrev.reduce((a, g) => a + (Number(g.monto) || 0), 0),
  );

  const detalle = {
    ...d,
    recoleccion: efectivo,
    recoleccion_turno: efectivo,
    recoleccion_efectivo: efectivo,
    gastos: gastosPrev,
    gastos_ids: idsPrev,
    gastos_total: gastosTotal,
    recoleccion_contabilidad: round2(efectivo + gastosTotal),
    formula_recoleccion_ie: 'efectivo_mas_gastos',
    gastos_deducidos_en_ie: true,
  };

  const { error: errUp } = await supabase
    .from('cortes_contabilidad_cierres')
    .update({ detalle })
    .eq('id', id);
  if (errUp) {
    await supabase.from('cortes_contabilidad_gastos').delete().eq('id', gastoRow.id);
    return { ok: false, error: errUp.message };
  }

  // Si ya estaba en IE, intentar registrar egreso de libro (CUBRE/TAXIS u omitidos no aplican;
  // el unificado lo tomará por gastos_ids liberados).
  if (recoleccionAprobadaParaIe({ ...row, detalle })) {
    try {
      const { liberarGastosCorteAIeTrasRecoleccion } = await import('./contVirtualEgresos.js');
      await liberarGastosCorteAIeTrasRecoleccion(supabase, { ...row, detalle });
    } catch {
      /* ignore */
    }
  }

  return {
    ok: true,
    origenId: id,
    monto: m,
    efectivoRestante: efectivo,
    gastoId: gastoRow.id,
    gasto: gastoEmb,
  };
}

/**
 * Recibe un préstamo entre áreas directo a RC Virtual (cuenta RT + custodia).
 * No pasa por la bandeja de cortes pendientes: queda rastreable como custodia.
 */
export async function recibirPrestamoInterareaRcVirtual(supabase, {
  prestamo,
  monto,
  adminNombre,
  recolectorNombre,
} = {}) {
  if (!supabase) return { ok: false, error: 'Sin conexión.' };
  if (!prestamo?.id) return { ok: false, error: 'Préstamo inválido.' };
  const admin = String(adminNombre || '').trim();
  if (!admin) return { ok: false, error: 'No se identificó quién recolecta hacia RC Virtual.' };

  const m = round2(monto);
  if (!(m > 0)) return { ok: false, error: 'Monto inválido.' };

  const probe = await supabase.from('r_virtual_custodia').select('id').limit(1);
  if (probe.error && esErrorTablaRVirtual(probe.error)) {
    return { ok: false, error: AVISO_FALTA_R_VIRTUAL };
  }

  const cuenta = await resolverOCrearCuentaRt(supabase, admin);
  if (!cuenta.ok) return cuenta;

  const origenLbl = String(prestamo.origen || '').toLowerCase() || 'origen';
  const destinoLbl = String(prestamo.destino || '').toLowerCase() || 'destino';
  const folio = `PIA-${String(prestamo.id).replace(/-/g, '').slice(0, 8).toUpperCase()}`;
  const origenId = crypto.randomUUID();
  const grupoId = crypto.randomUUID();
  const ahora = new Date().toISOString();
  const esDestinoFinal = esAbb(admin);
  const estatus = esDestinoFinal ? 'entregado_abb' : 'recibido';
  const etiquetaAbb = etiquetaRecolectorRVirtual(admin);
  const quienTrajo = nombreRecolectorRVirtual(recolectorNombre || prestamo.colectado_por || admin) || admin;

  const { acreditarLiquidacionCuentaRt } = await import('./rtCuentas.js');
  const cred = await acreditarLiquidacionCuentaRt(supabase, {
    cuentaId: cuenta.cuentaId,
    movimientoIds: [origenId],
    montoTotal: m,
    usuarioNombre: admin,
    repartidorNombre: quienTrajo,
    notas: `RC Virtual · Préstamo área ${folio} · ${origenLbl}→${destinoLbl}`,
  });
  if (!cred.ok) return cred;

  const fila = {
    origen: 'prestamo_interarea',
    origen_id: origenId,
    recolector_nombre: quienTrajo,
    recolector_clave: claveRecolectorRVirtual(quienTrajo),
    monto: m,
    sucursal: etiquetaTienda(prestamo.sucursal_id) || prestamo.sucursal_id || null,
    folio,
    tipo_item: 'Préstamo entre áreas',
    detalle: `Préstamo ${origenLbl}→${destinoLbl} · id:${prestamo.id}`,
    grupo_id: grupoId,
    estatus,
    recibido_por: admin,
    recibido_cuenta_id: cuenta.cuentaId,
    recibido_at: ahora,
    entregado_a: esDestinoFinal ? etiquetaAbb : null,
    entregado_at: esDestinoFinal ? ahora : null,
  };

  const ins = await insertarCustodia(supabase, [fila]);
  if (!ins.ok) {
    // Si el check de origen aún no incluye prestamo_interarea, avisar el fix SQL.
    if (/origen|check|prestamo_interarea/i.test(String(ins.error || ''))) {
      return {
        ok: false,
        error: `${ins.error} Ejecuta supabase/fix_prestamos_interarea_rc_virtual.sql.`,
      };
    }
    return ins;
  }

  return {
    ok: true,
    origenId,
    monto: m,
    folio,
    cuentaId: cuenta.cuentaId,
    entregadoAbb: esDestinoFinal,
    recibidoPor: admin,
    recibidoAt: ahora,
  };
}

export { fmtMonto };
