/**
 * Hay un cobro abierto (pantalla de pago o el ticket de cambio todavía en pantalla).
 * La actualización espera a que el cajero termine.
 */
export const EVENTO_COBRO_EN_CURSO = 'pos3b-cobro-en-curso';
const LS_COBRO = 'pos3b_cobro_en_curso';

export function marcarCobroEnCurso(activo) {
  try {
    if (activo) sessionStorage.setItem(LS_COBRO, '1');
    else sessionStorage.removeItem(LS_COBRO);
  } catch {
    /* ignore */
  }
  try {
    window.dispatchEvent(new CustomEvent(EVENTO_COBRO_EN_CURSO, { detail: { activo: !!activo } }));
  } catch {
    /* ignore */
  }
}

export function hayCobroEnCurso() {
  try {
    return sessionStorage.getItem(LS_COBRO) === '1';
  } catch {
    return false;
  }
}
