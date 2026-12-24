import {
  evaluarLegibilidad,
  evaluarRostroEnGuia,
  medirCalidadGris,
  rgbaAGris,
} from './fotosChecador.js';

const MEDIAPIPE_VERSION = '0.10.21';
const WASM_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`;
const MODELO_URL = `${import.meta.env?.BASE_URL || '/'}models/blaze_face_short_range.tflite`;

let detectorPromise = null;

/** Carga (una sola vez) el detector de rostros de MediaPipe. */
export function cargarDetectorRostro() {
  if (!detectorPromise) {
    detectorPromise = (async () => {
      const { FilesetResolver, FaceDetector } = await import('@mediapipe/tasks-vision');
      const fileset = await FilesetResolver.forVisionTasks(WASM_URL);
      const crear = (delegate) => FaceDetector.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: MODELO_URL, delegate },
        runningMode: 'IMAGE',
        minDetectionConfidence: 0.5,
      });
      try {
        return await crear('GPU');
      } catch {
        return crear('CPU');
      }
    })().catch((err) => {
      detectorPromise = null;
      throw err;
    });
  }
  return detectorPromise;
}

function rostrosDesdeResultado(res) {
  return (res?.detections || []).map((d) => ({
    x: d.boundingBox?.originX || 0,
    y: d.boundingBox?.originY || 0,
    w: d.boundingBox?.width || 0,
    h: d.boundingBox?.height || 0,
    score: d.categories?.[0]?.score ?? null,
  }));
}

function medirCalidadCanvas(canvas) {
  const anchoMuestra = 240;
  const escala = anchoMuestra / canvas.width;
  const w = anchoMuestra;
  const h = Math.max(1, Math.round(canvas.height * escala));
  const tmp = document.createElement('canvas');
  tmp.width = w;
  tmp.height = h;
  const ctx = tmp.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(canvas, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  return medirCalidadGris(rgbaAGris(data, w, h), w, h);
}

/**
 * Revisa una foto ya recortada a 3:4: que sea legible y que tenga
 * un solo rostro dentro de la silueta guía.
 * @returns {Promise<{ok:boolean, error?:string, motivo?:string}>}
 */
export async function revisarFotoChecador(canvas) {
  const legible = evaluarLegibilidad(medirCalidadCanvas(canvas));
  if (!legible.ok) return legible;

  let detector;
  try {
    detector = await cargarDetectorRostro();
  } catch {
    return {
      ok: false,
      motivo: 'sin_detector',
      error: 'No se pudo revisar tu rostro (revisa tu conexión a internet) e intenta de nuevo.',
    };
  }
  const res = detector.detect(canvas);
  return evaluarRostroEnGuia(rostrosDesdeResultado(res), { ancho: canvas.width, alto: canvas.height });
}
