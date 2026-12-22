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
  MODELO_FACE_API,
  DIM_FACE_API,
  UMBRAL_DISTANCIA_FACE_API,
  distanciaEuclidiana,
  promedioEmbeddings,
  mejorDistanciaContraPlantilla,
  plantillaVigente,
  evaluarMatchPlantilla,
} from './embedding.js';
export { cargarFaceApi, descriptorDesdeFuente, descriptorDesdeArchivo } from './faceApi.js';
export {
  camaraSelfieDisponible,
  perfilCamaraSelfie,
  elegirCamaraFrontal,
} from './camara.js';
export {
  abrirStreamSelfie,
  detenerStream,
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
