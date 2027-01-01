/**
 * Feature flag del reconocimiento facial para checador.
 * Piloto: ON por defecto. Apagar con localStorage `pos3b_facial_checador` = "0"|"false"|"off".
 */

export const LS_FACIAL_CHECADOR = 'pos3b_facial_checador';

function leerOverrideLocal() {
  try {
    if (typeof localStorage === 'undefined') return null;
    const v = String(localStorage.getItem(LS_FACIAL_CHECADOR) || '').trim().toLowerCase();
    if (!v) return null;
    if (v === '0' || v === 'false' || v === 'off') return false;
    if (v === '1' || v === 'true' || v === 'on') return true;
    return null;
  } catch {
    return null;
  }
}

/**
 * @param {{ forzar?: boolean }} [opts]
 * @returns {boolean}
 */
export function facialChecadorHabilitado(opts = {}) {
  if (opts.forzar === true) return true;
  if (opts.forzar === false) return false;
  const override = leerOverrideLocal();
  if (typeof override === 'boolean') return override;
  return true; // piloto ON
}
