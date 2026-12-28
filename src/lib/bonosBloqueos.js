/**
 * Bloqueo manual de bono por empleado de tienda (directo).
 * Sin bono de `desde_ymd` a `vuelve_ymd - 1` (`vuelve_ymd` = desde + dias).
 * Una reactivación posterior a `desde_ymd` (ya vigente) lo anula.
 */
import { etiquetaTienda, normalizarCodigoTienda } from '../constants/sucursales.js';
import { EVENTO_BONOS_REACTIVACIONES } from './bonosReactivaciones.js';

export const AVISO_FALTA_BONOS_BLOQUEOS =
  'Falta la tabla bonos_bloqueos. En Supabase → SQL Editor pega supabase/fix_bonos_bloqueos.sql y pulsa Run.';

export const DIAS_BLOQUEO_MANUAL_DEFAULT = 7;
export const DIAS_BLOQUEO_MANUAL_MAX = 90;

const RE_YMD = /^\d{4}-\d{2}-\d{2}$/;

function faltaTabla(error) {
  const msg = String(error?.message || error || '').toLowerCase();
  return (
    error?.code === '42P01'
    || msg.includes('bonos_bloqueos')
    || (msg.includes('schema cache') && msg.includes('bloqueo'))
  );
}

function emit() {
  try {
    window.dispatchEvent(new CustomEvent(EVENTO_BONOS_REACTIVACIONES));
  } catch {
    /* ignore */
  }
}

function sumarDias(ymd, dias) {
  const [y, m, d] = String(ymd).slice(0, 10).split('-').map(Number);
  const dt = new Date(y, m - 1, d + (Number(dias) || 0));
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${dt.getFullYear()}-${mm}-${dd}`;
}

export function normalizarDiasBloqueo(dias) {
  const n = Math.round(Number(dias));
  if (!Number.isFinite(n) || n < 1) return DIAS_BLOQUEO_MANUAL_DEFAULT;
  return Math.min(n, DIAS_BLOQUEO_MANUAL_MAX);
}

function normalizarFila(r) {
  const desdeYmd = String(r?.desde_ymd ?? r?.desdeYmd ?? '').slice(0, 10);
  const dias = normalizarDiasBloqueo(r?.dias);
  const vuelve = String(r?.vuelve_ymd ?? r?.vuelveYmd ?? '').slice(0, 10);
  return {
    ...r,
    desde_ymd: desdeYmd,
    dias,
    vuelve_ymd: RE_YMD.test(vuelve) ? vuelve : (RE_YMD.test(desdeYmd) ? sumarDias(desdeYmd, dias) : ''),
    sucursal_id: normalizarCodigoTienda(r?.sucursal_id) || r?.sucursal_id,
  };
}

/** Mapa usuarioId → [{ desdeYmd, dias, vuelveYmd, motivo, ... }] */
export function mapaBloqueosManualesBono(rows = []) {
  const map = {};
  for (const raw of rows || []) {
    const r = normalizarFila(raw);
    const uid = String(r.usuario_id ?? r.usuarioId ?? '').trim();
    if (!uid || !RE_YMD.test(r.desde_ymd) || !RE_YMD.test(r.vuelve_ymd)) continue;
    if (!map[uid]) map[uid] = [];
    map[uid].push({ ...r, usuarioId: uid, desdeYmd: r.desde_ymd, vuelveYmd: r.vuelve_ymd });
  }
  return map;
}

/**
 * Bloqueo manual vigente hoy (el que termina más tarde) o null.
 * Se ignoran los bloqueos que empezaron antes de una reactivación ya vigente.
 */
export function bloqueoManualVigente(bloqueos = [], { hoy, reactivacionVuelveYmd = '' } = {}) {
  const h = String(hoy || '').slice(0, 10);
  if (!h) return null;
  const reac = String(reactivacionVuelveYmd || '').slice(0, 10);
  let mejor = null;
  for (const b of bloqueos || []) {
    const desde = String(b?.desdeYmd ?? b?.desde_ymd ?? '').slice(0, 10);
    const vuelve = String(b?.vuelveYmd ?? b?.vuelve_ymd ?? '').slice(0, 10);
    if (!desde || !vuelve) continue;
    if (reac && h >= reac && desde < reac) continue;
    if (h < desde || h >= vuelve) continue;
    if (!mejor || vuelve > mejor.vuelveYmd) mejor = { ...b, desdeYmd: desde, vuelveYmd: vuelve };
  }
  return mejor;
}

/**
 * @returns {Promise<{ ok: boolean, data: Array, error?: string, faltaTabla?: boolean }>}
 */
export async function listarBonosBloqueos(supabase, {
  sucursalId = '',
  usuarioId = '',
  vigentesDesdeYmd = '',
  limit = 200,
} = {}) {
  if (!supabase) return { ok: false, data: [], error: 'Sin conexión.' };
  let q = supabase
    .from('bonos_bloqueos')
    .select('id,usuario_id,nombre,sucursal_id,desde_ymd,dias,vuelve_ymd,motivo,autorizado_por,autorizado_por_rol,created_at')
    .order('created_at', { ascending: false })
    .limit(Math.min(Math.max(Number(limit) || 200, 1), 500));
  const suc = normalizarCodigoTienda(sucursalId);
  if (suc) q = q.eq('sucursal_id', suc);
  if (usuarioId) q = q.eq('usuario_id', String(usuarioId));
  if (RE_YMD.test(String(vigentesDesdeYmd || ''))) q = q.gt('vuelve_ymd', vigentesDesdeYmd);
  const { data, error } = await q;
  if (error) {
    if (faltaTabla(error)) {
      return { ok: false, data: [], error: AVISO_FALTA_BONOS_BLOQUEOS, faltaTabla: true };
    }
    return { ok: false, data: [], error: error.message };
  }
  return { ok: true, data: (data || []).map(normalizarFila) };
}

export async function bloquearBonoEmpleado(supabase, {
  usuarioId,
  nombre = '',
  sucursalId,
  desdeYmd,
  dias = DIAS_BLOQUEO_MANUAL_DEFAULT,
  motivo = '',
  autorizadoPor = '',
  autorizadoPorRol = '',
} = {}) {
  if (!supabase) return { ok: false, error: 'Sin conexión.' };
  const uid = String(usuarioId || '').trim();
  const suc = normalizarCodigoTienda(sucursalId);
  const desde = String(desdeYmd || '').slice(0, 10);
  if (!uid || !suc || !RE_YMD.test(desde)) {
    return { ok: false, error: 'Indica empleado de tienda, sucursal y fecha de inicio del bloqueo.' };
  }
  const n = Math.round(Number(dias));
  if (!Number.isFinite(n) || n < 1 || n > DIAS_BLOQUEO_MANUAL_MAX) {
    return { ok: false, error: `Los días de bloqueo deben ser entre 1 y ${DIAS_BLOQUEO_MANUAL_MAX}.` };
  }

  const row = {
    usuario_id: uid,
    nombre: String(nombre || '').trim() || null,
    sucursal_id: suc,
    desde_ymd: desde,
    dias: n,
    vuelve_ymd: sumarDias(desde, n),
    motivo: String(motivo || '').trim() || 'Bloqueo de bono',
    autorizado_por: String(autorizadoPor || '').trim() || null,
    autorizado_por_rol: String(autorizadoPorRol || '').trim() || null,
  };

  const ins = await supabase.from('bonos_bloqueos').insert([row]).select('*').single();
  if (ins.error) {
    if (faltaTabla(ins.error)) {
      return { ok: false, error: AVISO_FALTA_BONOS_BLOQUEOS, faltaTabla: true };
    }
    return { ok: false, error: ins.error.message };
  }
  emit();
  return { ok: true, row: normalizarFila(ins.data || row) };
}

export async function quitarBloqueoBono(supabase, id) {
  if (!supabase || !id) return { ok: false, error: 'Registro inválido.' };
  const { error } = await supabase.from('bonos_bloqueos').delete().eq('id', id);
  if (error) {
    if (faltaTabla(error)) {
      return { ok: false, error: AVISO_FALTA_BONOS_BLOQUEOS, faltaTabla: true };
    }
    return { ok: false, error: error.message };
  }
  emit();
  return { ok: true };
}

function fmtYmd(ymd) {
  const [y, m, d] = String(ymd || '').slice(0, 10).split('-');
  return d && m ? `${d}/${m}/${y}` : String(ymd || '');
}

export function etiquetaBloqueoBono(row) {
  const r = normalizarFila(row);
  if (!r.desde_ymd) return '';
  const suc = etiquetaTienda(r.sucursal_id || '');
  const base = `${fmtYmd(r.desde_ymd)} · ${r.dias} día${r.dias === 1 ? '' : 's'} · vuelve ${fmtYmd(r.vuelve_ymd)}`;
  return suc ? `${base} · ${suc}` : base;
}
