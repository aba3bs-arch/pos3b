/**
 * Detección de actualizaciones del POS (build en la nube vs esta sesión).
 */
const LS_ACEPTADO = 'pos3b_app_build_aceptado';
const LS_POSPUESTO = 'pos3b_app_update_pospuesto_hasta';

export const EVENTO_APP_UPDATE = 'pos3b-app-update';

function buildActual() {
  try {
    return String(import.meta.env.VITE_APP_BUILD || '').trim();
  } catch {
    return '';
  }
}

export function buildIdActual() {
  return buildActual();
}

export function leerBuildAceptado() {
  try {
    return String(localStorage.getItem(LS_ACEPTADO) || '').trim();
  } catch {
    return '';
  }
}

export function marcarBuildAceptado(buildId) {
  try {
    if (buildId) localStorage.setItem(LS_ACEPTADO, String(buildId));
  } catch {
    /* ignore */
  }
}

export function posponerActualizacion(minutos = 60) {
  try {
    const hasta = Date.now() + Math.max(5, Number(minutos) || 60) * 60_000;
    sessionStorage.setItem(LS_POSPUESTO, String(hasta));
  } catch {
    /* ignore */
  }
}

export function actualizacionPospuesta() {
  try {
    const hasta = Number(sessionStorage.getItem(LS_POSPUESTO) || 0);
    return hasta > Date.now();
  } catch {
    return false;
  }
}

function urlVersionJson() {
  const base = import.meta.env.BASE_URL || '/';
  const root = base.endsWith('/') ? base : `${base}/`;
  return `${root}version.json?t=${Date.now()}`;
}

/**
 * Consulta public/version.json (no-cache).
 * @returns {Promise<{ pendiente: boolean, remota?: object, actual?: string, motivo?: string }>}
 */
export async function checarActualizacionApp() {
  // En dev también avisamos si hay version.json distinto (útil en preview).
  const actual = buildActual();
  let remota = null;
  try {
    const res = await fetch(urlVersionJson(), { cache: 'no-store' });
    if (!res.ok) return { pendiente: false, motivo: `http_${res.status}`, actual };
    remota = await res.json();
  } catch (e) {
    return { pendiente: false, motivo: e?.message || 'fetch', actual };
  }

  const remotoId = String(remota?.buildId || '').trim();
  if (!remotoId) return { pendiente: false, motivo: 'sin_build', actual, remota };

  // Build anterior o sin VITE_APP_BUILD (caché / portable viejo).
  if (actual && remotoId !== actual) {
    return { pendiente: true, remota, actual, motivo: 'build_desfasado' };
  }
  if (!actual && remotoId) {
    return { pendiente: true, remota, actual: '', motivo: 'build_desconocido' };
  }

  const aceptado = leerBuildAceptado();
  if (remotoId && remotoId !== aceptado) {
    return { pendiente: true, remota, actual: actual || remotoId, motivo: 'changelog_pendiente' };
  }

  return { pendiente: false, remota, actual, motivo: 'al_dia' };
}

export async function aplicarActualizacionApp(remota) {
  const id = String(remota?.buildId || buildActual() || '').trim();
  if (id) marcarBuildAceptado(id);
  try {
    sessionStorage.removeItem(LS_POSPUESTO);
  } catch {
    /* ignore */
  }

  // Intentar limpiar caches del navegador (PWA / fetch) antes de recargar.
  try {
    if (typeof caches !== 'undefined' && caches.keys) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
  } catch {
    /* ignore */
  }

  const url = new URL(window.location.href);
  url.searchParams.set('_upd', String(Date.now()));
  window.location.replace(url.toString());
}

/**
 * Qué hacer con un build nuevo.
 * El administrador principal lo suelta. Sucursales y los demás administradores
 * lo toman solos. Si hay un cobro abierto, se espera a que termine.
 *
 * @returns {{ accion: 'nada'|'pedir_aplicar'|'esperar_principal'|'esperar_cobro'|'aplicar' }}
 */
export function decidirActualizacion({
  buildLocal = '',
  buildRemoto = '',
  buildLiberado = '',
  sinLiberacion = false,
  esPrincipal = false,
  cobroEnCurso = false,
  enDesarrollo = false,
} = {}) {
  const remoto = String(buildRemoto || '').trim();
  const local = String(buildLocal || '').trim();
  const liberado = String(buildLiberado || '').trim();
  if (!remoto) return { accion: 'nada' };
  if (local && local === remoto) return { accion: 'nada' };
  if (enDesarrollo) return { accion: 'nada' };
  if (sinLiberacion || liberado !== remoto) {
    return { accion: esPrincipal ? 'pedir_aplicar' : 'esperar_principal' };
  }
  if (cobroEnCurso) return { accion: 'esperar_cobro' };
  return { accion: 'aplicar' };
}

function faltaLiberacion(error) {
  const msg = String(error?.message || error || '').toLowerCase();
  return error?.code === '42P01'
    || error?.code === '42703'
    || error?.code === 'PGRST204'
    || msg.includes('app_build_liberado')
    || msg.includes('pos_config')
    || (msg.includes('schema cache') && msg.includes('app_build'));
}

/** Build que el administrador principal ya soltó para todas las sesiones. */
export async function leerBuildLiberado(supabase) {
  if (!supabase) return { buildId: '', sinLiberacion: true };
  const { data, error } = await supabase
    .from('pos_config')
    .select('app_build_liberado')
    .eq('id', 'global')
    .maybeSingle();
  if (error) {
    if (faltaLiberacion(error)) return { buildId: '', sinLiberacion: true, error: error.message };
    return { buildId: '', sinLiberacion: true, error: error.message };
  }
  return { buildId: String(data?.app_build_liberado || '').trim(), sinLiberacion: false };
}

/** El administrador principal suelta este build. Las demás sesiones lo toman solas. */
export async function liberarBuild(supabase, buildId, nombre = '') {
  const id = String(buildId || '').trim();
  if (!supabase || !id) return { ok: false, error: 'Sin actualización para soltar' };
  const patch = {
    app_build_liberado: id,
    app_build_liberado_at: new Date().toISOString(),
    app_build_liberado_por: String(nombre || '').trim() || 'Administrador principal',
  };
  const { data, error } = await supabase
    .from('pos_config')
    .update(patch)
    .eq('id', 'global')
    .select('id');
  if (error) {
    if (faltaLiberacion(error)) {
      return {
        ok: false,
        sinLiberacion: true,
        error: 'Falta preparar Supabase. Ejecuta supabase/fix_app_actualizacion_liberada.sql y vuelve a aplicar.',
      };
    }
    return { ok: false, error: error.message };
  }
  if (!data?.length) {
    return {
      ok: false,
      sinLiberacion: true,
      error: 'No está la configuración global. Ejecuta supabase/fix_app_actualizacion_liberada.sql y vuelve a aplicar.',
    };
  }
  return { ok: true, buildId: id };
}

export function enDesarrolloLocal() {
  try {
    return Boolean(import.meta.env?.DEV);
  } catch {
    return false;
  }
}

export function emitirChequeoActualizacion() {
  try {
    window.dispatchEvent(new CustomEvent(EVENTO_APP_UPDATE));
  } catch {
    /* ignore */
  }
}
