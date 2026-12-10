/**
 * Venta de cuetes en piso (POS) → acumulado a precio de venta → recolección
 * (admin / recolector) que genera gasto PROVEEDORES / CUETES en Corte Abarrotes.
 *
 * Acumulado = ventas CUETES desde la 1ª entrada de inventario del depto − recolecciones.
 */
import {
  equivalentesCodigoTienda,
  etiquetaTienda,
  listarSucursalesOperativas,
  normalizarCodigoTienda,
} from '../constants/sucursales.js';
import { agregarGastoTurno } from './corteContabilidad/store.js';
import { puedeRecolectarPagare } from './pagares.js';
import { esRolRepartidor, normalizarRol, tienePrivilegiosCompletos } from './roles.js';
import { consultarVentasPaginadas } from './ventasQuery.js';

export const CAT_CUETES = 'CUETES';
export const CATEGORIA_GASTO_CUETE = 'PROVEEDORES';
export const SUBCATEGORIA_GASTO_CUETE = 'CUETES';

export const AVISO_FALTA_RECOLECCION_CUETE =
  'Falta la tabla recolecciones_cuete. En Supabase → SQL Editor pega supabase/fix_recoleccion_cuete.sql y pulsa Run.';

/** Modos de conteo: no marcan “agregamos inventario” de la temporada. */
const MODOS_CONTEO = new Set(['conteo', 'conteo_departamento', 'ajuste']);

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function faltaTabla(error) {
  const msg = String(error?.message || error || '').toLowerCase();
  return (
    msg.includes('recolecciones_cuete')
    && (msg.includes('does not exist')
      || msg.includes('schema cache')
      || msg.includes('could not find the table')
      || msg.includes('permission denied'))
  );
}

function normCat(s) {
  return String(s || '')
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function esModoConteo(modo) {
  return MODOS_CONTEO.has(String(modo || '').trim().toLowerCase());
}

/** Línea de venta del departamento CUETES (precio de venta). */
export function esLineaCuete(art) {
  if (!art || art._pago_mixto) return false;
  return normCat(art.cat || art.departamento || art.depto) === CAT_CUETES;
}

/**
 * Importe a precio de venta. El POS guarda `qty` (no siempre `cantidad`/`importe`).
 */
export function importeLineaCuete(art) {
  if (!esLineaCuete(art)) return 0;
  const imp = Number(art.importe);
  if (Number.isFinite(imp) && imp > 0) return round2(imp);
  const qty = Number(art.qty ?? art.cantidad) || 0;
  const precio = Number(art.precio) || 0;
  return round2(qty * precio);
}

/** Total a precio de venta de cuetes en una venta POS. */
export function totalCueteEnVenta(venta) {
  let t = 0;
  for (const a of venta?.articulos || []) t += importeLineaCuete(a);
  return round2(t);
}

/**
 * Quién puede pulsar Recolectar cuete: administrador (efectivo) o recolector
 * (mismos nombres que pagarés / rol Repartidor).
 */
export function puedeRecolectarCuete(user) {
  if (!user) return false;
  if (tienePrivilegiosCompletos(user)) return true;
  if (puedeRecolectarPagare(user)) return true;
  if (esRolRepartidor(user?.rol)) return true;
  return normalizarRol(user?.rol) === 'Administrador';
}

function folioRecoleccion() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const r = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `RCQ-${y}${m}${day}-${r}`;
}

/**
 * Primera entrada de inventario CUETES en la sucursal (inicio de temporada).
 * Ignora conteos/ajustes; si solo hay esos, usa la más antigua.
 */
export async function fechaInicioInventarioCuete(supabase, sucursal) {
  if (!supabase || !sucursal) return { ok: false, desde: null, error: 'Sin conexión o sucursal.' };
  const vars = equivalentesCodigoTienda(sucursal);
  const sid = normalizarCodigoTienda(sucursal);
  let q = supabase
    .from('movimientos_inventario')
    .select('created_at,modo,tipo,departamento,sucursal_id')
    .eq('tipo', 'entrada')
    .eq('departamento', CAT_CUETES)
    .order('created_at', { ascending: true })
    .limit(80);
  q = vars.length > 1 ? q.in('sucursal_id', vars) : q.eq('sucursal_id', sid);

  const { data, error } = await q;
  if (error) {
    const msg = String(error.message || error);
    if (/departamento|column|schema cache|does not exist/i.test(msg)) {
      // Fallback sin filtro departamento: se filtrará en cliente si viene en fila
      let q2 = supabase
        .from('movimientos_inventario')
        .select('created_at,modo,tipo,departamento,sucursal_id,producto_nombre')
        .eq('tipo', 'entrada')
        .order('created_at', { ascending: true })
        .limit(200);
      q2 = vars.length > 1 ? q2.in('sucursal_id', vars) : q2.eq('sucursal_id', sid);
      const r2 = await q2;
      if (r2.error) return { ok: false, desde: null, error: r2.error.message };
      const rows = (r2.data || []).filter((m) => normCat(m.departamento) === CAT_CUETES);
      return elegirInicioInventario(rows);
    }
    return { ok: false, desde: null, error: msg };
  }
  return elegirInicioInventario(data || []);
}

/** @param {Array<{created_at?: string, modo?: string}>} rows */
export function elegirInicioInventario(rows) {
  const list = Array.isArray(rows) ? rows : [];
  if (!list.length) return { ok: true, desde: null, sinInventario: true };
  const real = list.find((m) => !esModoConteo(m?.modo));
  const pick = real || list[0];
  const iso = pick?.created_at ? String(pick.created_at) : null;
  if (!iso) return { ok: true, desde: null, sinInventario: true };
  const desde = new Date(iso);
  if (Number.isNaN(desde.getTime())) return { ok: true, desde: null, sinInventario: true };
  return { ok: true, desde, desdeIso: iso, modo: pick?.modo || null };
}

/**
 * Suma ventas POS de CUETES por sucursal desde que se agregó inventario.
 * Si no hay entrada de inventario, suma las ventas disponibles (sin recortar).
 */
export async function sumarVentasCueteSucursal(supabase, sucursal, { desde: desdeOverride = null } = {}) {
  if (!supabase || !sucursal) return { ok: false, total: 0, error: 'Sin conexión o sucursal.' };

  let desde = desdeOverride instanceof Date && !Number.isNaN(desdeOverride.getTime())
    ? desdeOverride
    : null;
  let desdeIso = desde ? desde.toISOString() : null;
  let avisoInventario = '';

  if (!desde) {
    const ini = await fechaInicioInventarioCuete(supabase, sucursal);
    if (!ini.ok) return { ok: false, total: 0, error: ini.error };
    if (ini.sinInventario) {
      avisoInventario = 'Sin entrada de inventario CUETES en esta sucursal; se muestran ventas recientes.';
    } else {
      desde = ini.desde;
      desdeIso = ini.desdeIso || (desde ? desde.toISOString() : null);
    }
  }

  const res = await consultarVentasPaginadas(supabase, {
    sucursal,
    desde,
    columns: 'id,sucursal_id,articulos,created_at,total',
    orderAsc: true,
  });
  if (res.error) return { ok: false, total: 0, error: res.error, desde: desdeIso };

  let total = 0;
  for (const v of res.data || []) {
    if (desde && v?.created_at) {
      const t = new Date(v.created_at);
      if (!Number.isNaN(t.getTime()) && t < desde) continue;
    }
    total += totalCueteEnVenta(v);
  }
  return {
    ok: true,
    total: round2(total),
    desde: desdeIso,
    aviso: [avisoInventario, res.aviso || ''].filter(Boolean).join(' '),
  };
}

export async function listarRecoleccionesCuete(supabase, { sucursal = null, limit = 200 } = {}) {
  if (!supabase) return { ok: false, data: [], error: 'Sin conexión.' };
  let q = supabase
    .from('recolecciones_cuete')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(Math.min(Math.max(Number(limit) || 200, 1), 500));
  if (sucursal) {
    const vars = equivalentesCodigoTienda(sucursal);
    q = vars.length > 1 ? q.in('sucursal_id', vars) : q.eq('sucursal_id', normalizarCodigoTienda(sucursal));
  }
  const { data, error } = await q;
  if (error) {
    if (faltaTabla(error)) return { ok: false, data: [], error: AVISO_FALTA_RECOLECCION_CUETE, faltaTabla: true };
    return { ok: false, data: [], error: error.message };
  }
  return { ok: true, data: data || [] };
}

export async function totalRecolectadoCueteSucursal(supabase, sucursal) {
  const res = await listarRecoleccionesCuete(supabase, { sucursal, limit: 500 });
  if (!res.ok) return { ok: false, total: 0, error: res.error, faltaTabla: res.faltaTabla };
  const total = round2((res.data || []).reduce((n, r) => n + (Number(r.monto) || 0), 0));
  return { ok: true, total, data: res.data };
}

/**
 * Pendiente = ventas CUETES desde inventario (precio venta) − recolecciones de la sucursal.
 */
export async function pendienteCueteSucursal(supabase, sucursal) {
  const [ventas, rec] = await Promise.all([
    sumarVentasCueteSucursal(supabase, sucursal),
    totalRecolectadoCueteSucursal(supabase, sucursal),
  ]);
  if (!ventas.ok) {
    return {
      ok: false,
      pendiente: 0,
      ventas: 0,
      recolectado: 0,
      desde: ventas.desde || null,
      error: ventas.error,
    };
  }
  if (!rec.ok) {
    return {
      ok: false,
      pendiente: round2(ventas.total),
      ventas: ventas.total,
      recolectado: 0,
      desde: ventas.desde || null,
      error: rec.error,
      faltaTabla: rec.faltaTabla,
    };
  }
  const pendiente = round2(Math.max(0, ventas.total - rec.total));
  return {
    ok: true,
    pendiente,
    ventas: ventas.total,
    recolectado: rec.total,
    desde: ventas.desde || null,
    recolecciones: rec.data || [],
  };
}

/**
 * Registra recolección (parcial o total), deja registro de quién recolectó
 * y carga gasto PROVEEDORES / CUETES en el corte de abarrotes de la tienda.
 */
export async function recolectarCuete(supabase, {
  sucursal,
  monto,
  user = null,
  notas = '',
} = {}) {
  if (!supabase) return { ok: false, error: 'Sin conexión.' };
  if (!puedeRecolectarCuete(user)) {
    return { ok: false, error: 'Solo administrador o recolector pueden recolectar cuetes.' };
  }
  const sid = normalizarCodigoTienda(sucursal);
  if (!sid) return { ok: false, error: 'Sucursal requerida.' };
  const m = round2(monto);
  if (!(m > 0.001)) return { ok: false, error: 'Monto inválido.' };

  const pend = await pendienteCueteSucursal(supabase, sid);
  if (pend.faltaTabla) return { ok: false, error: AVISO_FALTA_RECOLECCION_CUETE, faltaTabla: true };
  if (!pend.ok && pend.error && !pend.faltaTabla) {
    // Si falló solo ventas, aún no dejamos recolectar a ciegas
  }
  const pendienteAntes = round2(pend.pendiente);
  if (m > pendienteAntes + 0.001) {
    return {
      ok: false,
      error: `El monto ($${m.toFixed(2)}) supera el acumulado pendiente ($${pendienteAntes.toFixed(2)}).`,
    };
  }
  const pendienteDespues = round2(Math.max(0, pendienteAntes - m));

  const gastoRes = await agregarGastoTurno(
    supabase,
    sid,
    'abarrotes',
    {
      categoria: CATEGORIA_GASTO_CUETE,
      subcategoria: SUBCATEGORIA_GASTO_CUETE,
      monto: m,
      comentario: `Recolección cuetes · ${etiquetaTienda(sid)} · ${user?.nombre || '—'}`,
    },
    {
      user,
      nombreActor: user?.nombre,
      omitirChequeoDuplicado: true,
      omitirSustentoSmoking: true,
    },
  );
  if (!gastoRes.ok) {
    return { ok: false, error: gastoRes.error || 'No se pudo registrar el gasto PROVEEDORES / CUETES.' };
  }

  const row = {
    folio: folioRecoleccion(),
    sucursal_id: sid,
    monto: m,
    pendiente_antes: pendienteAntes,
    pendiente_despues: pendienteDespues,
    recolector_nombre: user?.nombre || null,
    recolector_id: user?.id != null ? String(user.id) : null,
    recolector_rol: normalizarRol(user?.rol) || null,
    gasto_id: gastoRes.data?.id != null ? String(gastoRes.data.id) : null,
    notas: String(notas || '').trim() || null,
  };

  const { data, error } = await supabase.from('recolecciones_cuete').insert([row]).select('*').single();
  if (error) {
    if (faltaTabla(error)) return { ok: false, error: AVISO_FALTA_RECOLECCION_CUETE, faltaTabla: true };
    return { ok: false, error: error.message };
  }

  return {
    ok: true,
    recoleccion: data,
    gasto: gastoRes.data || null,
    pendiente: pendienteDespues,
    mensaje: pendienteDespues < 0.001
      ? `Recolección total $${m.toFixed(2)} · ${etiquetaTienda(sid)} · acumulado en $0.`
      : `Recolección parcial $${m.toFixed(2)} · ${etiquetaTienda(sid)} · queda $${pendienteDespues.toFixed(2)}.`,
  };
}

/** Resumen para pestaña RC/VentaRuta: por tienda. */
export async function resumenRecoleccionesCuetePorTienda(supabase) {
  if (!supabase) return { ok: false, tiendas: [], error: 'Sin conexión.' };
  const sucs = listarSucursalesOperativas();
  const tiendas = [];
  let falta = false;
  let errorMsg = '';

  for (const suc of sucs) {
    const pend = await pendienteCueteSucursal(supabase, suc);
    if (pend.faltaTabla) {
      falta = true;
      errorMsg = AVISO_FALTA_RECOLECCION_CUETE;
    }
    const recs = pend.recolecciones || (await listarRecoleccionesCuete(supabase, { sucursal: suc, limit: 100 })).data || [];
    if (!(pend.ventas > 0.001) && !(pend.recolectado > 0.001) && !recs.length) continue;
    tiendas.push({
      sucursal_id: suc,
      nombre: etiquetaTienda(suc),
      ventas: pend.ventas || 0,
      recolectado: pend.recolectado || 0,
      pendiente: pend.pendiente || 0,
      desde: pend.desde || null,
      recolecciones: recs,
    });
  }

  tiendas.sort((a, b) => String(a.sucursal_id).localeCompare(String(b.sucursal_id)));
  return {
    ok: !falta,
    tiendas,
    error: falta ? errorMsg : '',
    faltaTabla: falta,
  };
}
