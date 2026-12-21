/**
 * Gates de sesión / dispositivo / plantilla para face checador.
 * No insertan marcajes; solo deciden si se puede intentar el path facial.
 */

import { facialChecadorHabilitado } from './flag.js';

/**
 * @param {{
 *   user?: { id?: string, rol?: string, esCubreTurno?: boolean, es_recolector_rt?: boolean },
 *   esCubre?: boolean,
 *   plantilla?: { embedding?: number[], modelo?: string } | null,
 *   dispositivoOk?: boolean,
 *   esAdminOCentral?: boolean,
 *   flag?: boolean,
 *   exigirPlantilla?: boolean,
 * }} args
 * @returns {{
 *   ok: boolean,
 *   motivo?: string,
 *   saltarFace?: boolean,
 * }}
 */
export function puedeIntentarFaceChecador({
  user,
  esCubre,
  plantilla,
  dispositivoOk = true,
  esAdminOCentral = false,
  flag,
  exigirPlantilla = true,
} = {}) {
  const habilitado = typeof flag === 'boolean' ? flag : facialChecadorHabilitado();
  if (!habilitado) {
    return { ok: false, motivo: 'flag_off' };
  }

  // Admin / personal central: v1 recomienda no exigir face (como device).
  if (esAdminOCentral) {
    return { ok: true, saltarFace: true, motivo: 'admin_o_central' };
  }

  const cubre = Boolean(esCubre || user?.esCubreTurno);
  if (cubre || user?.es_recolector_rt) {
    return { ok: false, motivo: 'cubre_sin_galeria' };
  }

  if (!user?.id) {
    return { ok: false, motivo: 'sin_usuario_id' };
  }

  if (!dispositivoOk) {
    return { ok: false, motivo: 'dispositivo_bloqueado' };
  }

  if (exigirPlantilla) {
    const emb = plantilla?.embedding;
    if (!emb || !emb.length) {
      return { ok: false, motivo: 'sin_plantilla' };
    }
  }

  return { ok: true };
}

/**
 * ¿El marcaje final puede proceder tras un intento face?
 * Combina resultado de match + política de fallback.
 *
 * @param {{
 *   matchOk: boolean,
 *   permitirFallbackPinAdmin?: boolean,
 *   pinAdminOk?: boolean,
 * }} args
 */
export function puedeRegistrarTrasFace({
  matchOk,
  permitirFallbackPinAdmin = false,
  pinAdminOk = false,
} = {}) {
  if (matchOk) return { ok: true, via: 'face' };
  if (permitirFallbackPinAdmin && pinAdminOk) {
    return { ok: true, via: 'pin_admin_fallback' };
  }
  return { ok: false, motivo: 'face_fallido' };
}
