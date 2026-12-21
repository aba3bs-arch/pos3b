/**
 * Reconocimiento facial para checador (entrada/salida) vía celular vinculado.
 *
 * SCAFFOLD / VIABILIDAD — no conectado a Checador.jsx.
 * Feature flag default OFF (`facialChecadorHabilitado`).
 * Producción permanece PIN-only hasta go-ahead explícito.
 *
 * Ver diseño en Agent Store: docs/facial-checador-design.md
 */

export { facialChecadorHabilitado, LS_FACIAL_CHECADOR } from './flag.js';
export {
  UMBRAL_MATCH_DEFAULT,
  similitudCoseno,
  evaluarMatchFacial,
} from './match.js';
export {
  camaraSelfieDisponible,
  perfilCamaraSelfie,
  elegirCamaraFrontal,
} from './camara.js';
export {
  EVENTO_FACE_OK,
  EVENTO_FACE_CHALLENGE,
  TIMEOUT_FACE_OK_MS,
  canalFaceChecador,
  construirPayloadFaceOk,
  validarPayloadFaceOk,
  suscribirFaceOkStub,
  enviarFaceOkStub,
} from './remoto.js';
export {
  puedeIntentarFaceChecador,
  puedeRegistrarTrasFace,
} from './gates.js';
