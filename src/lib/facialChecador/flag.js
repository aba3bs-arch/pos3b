/**
 * Feature flag del reconocimiento facial para checador.
 * Default OFF: producción sigue solo PIN hasta go-ahead explícito.
 *
 * Override (solo pruebas / piloto):
 * - localStorage `pos3b_facial_checador` = "1" | "true"
 * - o pasar `{ forzar: true }` a facialChecadorHabilitado
 */

export const LS_FACIAL_CHECADOR = 'pos3b_facial_checador';

function leerOverrideLocal() {
  try {
    if (typeof localStorage === 'undefined') return false;
    const v = String(localStorage.getItem(LS_FACIAL_CHECADOR) || '').trim().toLowerCase();
    return v === '1' || v === 'true' || v === 'on';
  } catch {
    return false;
  }
}

/**
 * @param {{ forzar?: boolean }} [opts]
 * @returns {boolean}
 */
export function facialChecadorHabilitado(opts = {}) {
  if (opts.forzar === true) return true;
  if (opts.forzar === false) return false;
  return leerOverrideLocal();
}
