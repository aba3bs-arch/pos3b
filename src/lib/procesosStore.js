/**
 * Overrides de procesos (ocultar / editar piezas).
 * Solo administradores escriben. Lectura: semilla + LS + Supabase (si hay tabla).
 */
import { listarProcesosSemilla, obtenerProcesoSemilla } from './procesosCatalogo.js';
import { tienePrivilegiosCompletos } from './roles.js';

const LS_KEY = 'pos3b_procesos_overrides_v1';
const TABLA = 'procesos_overrides';

/** Solo Administrador (y privilegios completos equivalentes) pueden editar/ocultar. */
export function puedeGestionarProcesos(user) {
  return tienePrivilegiosCompletos(user);
}

function overridesVacios() {
  return { ocultos: [], procesos: {} };
}

export function leerOverridesLocal() {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(LS_KEY) : null;
    if (!raw) return overridesVacios();
    const parsed = JSON.parse(raw);
    return {
      ocultos: Array.isArray(parsed?.ocultos) ? parsed.ocultos.filter((x) => typeof x === 'string') : [],
      procesos: parsed?.procesos && typeof parsed.procesos === 'object' ? parsed.procesos : {},
    };
  } catch {
    return overridesVacios();
  }
}

export function guardarOverridesLocal(overrides) {
  const limpio = {
    ocultos: Array.isArray(overrides?.ocultos) ? [...new Set(overrides.ocultos)] : [],
    procesos: overrides?.procesos && typeof overrides.procesos === 'object' ? overrides.procesos : {},
  };
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(LS_KEY, JSON.stringify(limpio));
  }
  return limpio;
}

function mergeOverrides(base, remoto) {
  const a = base || overridesVacios();
  const b = remoto || overridesVacios();
  return {
    ocultos: [...new Set([...(a.ocultos || []), ...(b.ocultos || [])])],
    procesos: { ...(a.procesos || {}), ...(b.procesos || {}) },
  };
}

function aplicarOverridesAProceso(semilla, ovProc) {
  if (!semilla) return null;
  const p = {
    ...semilla,
    tags: [...(semilla.tags || [])],
    piezas: (semilla.piezas || []).map((z) => ({ ...z, bullets: [...(z.bullets || [])] })),
  };
  if (!ovProc || typeof ovProc !== 'object') return p;
  if (typeof ovProc.titulo === 'string' && ovProc.titulo.trim()) p.titulo = ovProc.titulo.trim();
  if (typeof ovProc.resumen === 'string') p.resumen = ovProc.resumen;
  if (typeof ovProc.intro === 'string') p.intro = ovProc.intro;
  if (Array.isArray(ovProc.tags)) p.tags = ovProc.tags.map(String);
  const ovPiezas = ovProc.piezas && typeof ovProc.piezas === 'object' ? ovProc.piezas : {};
  p.piezas = p.piezas.map((z) => {
    const oz = ovPiezas[z.id];
    if (!oz || typeof oz !== 'object') return z;
    return {
      ...z,
      titulo: typeof oz.titulo === 'string' && oz.titulo.trim() ? oz.titulo.trim() : z.titulo,
      clave: typeof oz.clave === 'string' && oz.clave.trim() ? oz.clave.trim() : z.clave,
      responsable: typeof oz.responsable === 'string' ? oz.responsable : z.responsable,
      ref: typeof oz.ref === 'string' || oz.ref === null ? oz.ref : z.ref,
      bullets: Array.isArray(oz.bullets) ? oz.bullets.map(String).filter(Boolean) : z.bullets,
    };
  });
  return p;
}

/**
 * @param {object} [opts]
 * @param {object} [opts.overrides]
 * @param {boolean} [opts.incluirOcultos] — admin: ver también ocultos
 */
export function listarProcesosDesdeStore(opts = {}) {
  const ov = opts.overrides || leerOverridesLocal();
  const ocultos = new Set(ov.ocultos || []);
  const semilla = listarProcesosSemilla();
  return semilla
    .map((p) => {
      const merged = aplicarOverridesAProceso(p, ov.procesos?.[p.id]);
      if (!merged) return null;
      return { ...merged, _oculto: ocultos.has(p.id) };
    })
    .filter(Boolean)
    .filter((p) => (opts.incluirOcultos ? true : !p._oculto));
}

export function obtenerProcesoDesdeStore(id, opts = {}) {
  return listarProcesosDesdeStore({ ...opts, incluirOcultos: true }).find((p) => p.id === id) || null;
}

export async function cargarOverridesRemotos(supabase) {
  if (!supabase) return leerOverridesLocal();
  try {
    const { data, error } = await supabase.from(TABLA).select('payload').eq('id', 'global').maybeSingle();
    if (error) throw error;
    const remoto = data?.payload && typeof data.payload === 'object' ? data.payload : null;
    if (!remoto) return leerOverridesLocal();
    const merged = mergeOverrides(leerOverridesLocal(), {
      ocultos: remoto.ocultos,
      procesos: remoto.procesos,
    });
    guardarOverridesLocal(merged);
    return merged;
  } catch {
    return leerOverridesLocal();
  }
}

export async function persistirOverrides(supabase, overrides, user) {
  if (!puedeGestionarProcesos(user)) {
    throw new Error('Solo administradores pueden modificar procesos.');
  }
  const limpio = guardarOverridesLocal(overrides);
  if (!supabase) return limpio;
  try {
    await supabase.from(TABLA).upsert({
      id: 'global',
      payload: limpio,
      actualizado_por: user?.nombre || user?.id || null,
      actualizado_en: new Date().toISOString(),
    });
  } catch {
    /* tabla puede no existir aún; LS basta */
  }
  return limpio;
}

export async function ocultarProceso(supabase, user, procesoId, ocultar = true) {
  if (!puedeGestionarProcesos(user)) throw new Error('Solo administradores pueden modificar procesos.');
  const ov = leerOverridesLocal();
  const set = new Set(ov.ocultos || []);
  if (ocultar) set.add(procesoId);
  else set.delete(procesoId);
  return persistirOverrides(supabase, { ...ov, ocultos: [...set] }, user);
}

export async function guardarPiezaOverride(supabase, user, procesoId, piezaId, campos) {
  if (!puedeGestionarProcesos(user)) throw new Error('Solo administradores pueden modificar procesos.');
  const semilla = obtenerProcesoSemilla(procesoId);
  if (!semilla?.piezas?.some((z) => z.id === piezaId)) throw new Error('Pieza no encontrada.');
  const ov = leerOverridesLocal();
  const proc = { ...(ov.procesos?.[procesoId] || {}) };
  const piezas = { ...(proc.piezas || {}) };
  piezas[piezaId] = {
    ...(piezas[piezaId] || {}),
    ...campos,
  };
  proc.piezas = piezas;
  return persistirOverrides(supabase, {
    ...ov,
    procesos: { ...ov.procesos, [procesoId]: proc },
  }, user);
}

export async function guardarMetaProceso(supabase, user, procesoId, campos) {
  if (!puedeGestionarProcesos(user)) throw new Error('Solo administradores pueden modificar procesos.');
  const ov = leerOverridesLocal();
  const proc = { ...(ov.procesos?.[procesoId] || {}), ...campos };
  return persistirOverrides(supabase, {
    ...ov,
    procesos: { ...ov.procesos, [procesoId]: proc },
  }, user);
}

export async function restaurarProcesoSemilla(supabase, user, procesoId) {
  if (!puedeGestionarProcesos(user)) throw new Error('Solo administradores pueden modificar procesos.');
  const ov = leerOverridesLocal();
  const procesos = { ...(ov.procesos || {}) };
  delete procesos[procesoId];
  const ocultos = (ov.ocultos || []).filter((id) => id !== procesoId);
  return persistirOverrides(supabase, { ocultos, procesos }, user);
}
