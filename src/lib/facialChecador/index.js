/**
 * Reconocimiento facial para checador (entrada/salida) vía celular vinculado.
 * Piloto: flag ON por defecto. Path A on-phone. Sin WebRTC.
 */

export { facialChecadorHabilitado, LS_FACIAL_CHECADOR } from './flag.js';
export {
  UMBRAL_MATCH_DEFAULT,
  similitudCoseno,
  evaluarMatchFacial,
} from './match.js';
export {
  MODELO_FACE_GRAY32,
  DIM_FACE_GRAY32,
  SIDE_FACE_GRAY32,
  UMBRAL_MATCH_GRAY32,
  normalizarL2,
  embeddingDesdePixelesGris,
  promedioEmbeddings,
  mejorScoreContraPlantilla,
} from './embedding.js';
export {
  camaraSelfieDisponible,
  perfilCamaraSelfie,
  elegirCamaraFrontal,
} from './camara.js';
export {
  abrirStreamSelfie,
  detenerStream,
  frameVideoACanvas,
  detectarCajaRostro,
  embeddingDesdeCanvas,
  capturarSelfieEmbedding,
} from './captura.js';
export {
  AVISO_FALTA_FACE_PLANTILLAS,
  obtenerPlantillaFacial,
  guardarPlantillaFacial,
  borrarPlantillaFacial,
  mapPlantillasPorUsuarios,
} from './plantillas.js';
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
  mensajeMotivoFaceGate,
  debeExigirFaceEnChecador,
} from './gates.js';
