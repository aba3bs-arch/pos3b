/**
 * Captura de selfie → embedding (canvas + FaceDetector opcional).
 */

import {
  DIM_FACE_GRAY32,
  MODELO_FACE_GRAY32,
  SIDE_FACE_GRAY32,
  embeddingDesdePixelesGris,
} from './embedding.js';
import { perfilCamaraSelfie } from './camara.js';

export { MODELO_FACE_GRAY32, DIM_FACE_GRAY32, SIDE_FACE_GRAY32 };

/**
 * Abre stream frontal (misma idea que escáner, facingMode user).
 * @returns {Promise<MediaStream>}
 */
export async function abrirStreamSelfie() {
  if (!navigator?.mediaDevices?.getUserMedia) {
    throw new Error('Este dispositivo no permite cámara.');
  }
  const { intentos } = perfilCamaraSelfie();
  let lastErr = null;
  for (const c of intentos) {
    try {
      return await navigator.mediaDevices.getUserMedia(c);
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('No se pudo abrir la cámara frontal.');
}

export function detenerStream(stream) {
  try {
    stream?.getTracks?.().forEach((t) => t.stop());
  } catch {
    /* ignore */
  }
}

/**
 * Dibuja el frame actual del video a un canvas.
 * @param {HTMLVideoElement} video
 */
export function frameVideoACanvas(video) {
  if (!video || video.readyState < 2) return null;
  const w = video.videoWidth || 640;
  const h = video.videoHeight || 480;
  if (!w || !h) return null;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, w, h);
  return canvas;
}

/**
 * @param {HTMLCanvasElement} canvas
 * @returns {Promise<{ x: number, y: number, width: number, height: number }|null>}
 */
export async function detectarCajaRostro(canvas) {
  if (typeof window === 'undefined' || typeof window.FaceDetector !== 'function') {
    return null;
  }
  try {
    const det = new window.FaceDetector({ fastMode: true, maxDetectedFaces: 2 });
    const faces = await det.detect(canvas);
    if (!faces?.length) return { empty: true };
    if (faces.length > 1) return { multiple: true };
    const b = faces[0].boundingBox;
    return {
      x: Number(b.x) || 0,
      y: Number(b.y) || 0,
      width: Number(b.width) || 0,
      height: Number(b.height) || 0,
    };
  } catch {
    return null;
  }
}

function cajaCentro(canvas) {
  const side = Math.min(canvas.width, canvas.height) * 0.72;
  return {
    x: (canvas.width - side) / 2,
    y: (canvas.height - side) / 2,
    width: side,
    height: side,
  };
}

/**
 * Recorta rostro → embedding gray32 + preview JPEG.
 * @param {HTMLCanvasElement} canvas
 * @returns {Promise<{
 *   ok: boolean,
 *   embedding?: number[],
 *   previewDataUrl?: string,
 *   modelo?: string,
 *   dim?: number,
 *   error?: string,
 *   usoFaceDetector?: boolean,
 * }>}
 */
export async function embeddingDesdeCanvas(canvas) {
  if (!canvas?.width) return { ok: false, error: 'Sin imagen.' };

  const det = await detectarCajaRostro(canvas);
  if (det?.empty) return { ok: false, error: 'No se detectó un rostro. Mira de frente a la cámara.' };
  if (det?.multiple) return { ok: false, error: 'Se detectó más de un rostro. Debe aparecer solo la persona.' };

  const box = det && det.width > 0 ? det : cajaCentro(canvas);
  const usoFaceDetector = Boolean(det && det.width > 0);

  const side = SIDE_FACE_GRAY32;
  const out = document.createElement('canvas');
  out.width = side;
  out.height = side;
  const octx = out.getContext('2d', { willReadFrequently: true });
  if (!octx) return { ok: false, error: 'No se pudo procesar la imagen.' };

  const pad = Math.max(box.width, box.height) * 0.12;
  const sx = Math.max(0, box.x - pad);
  const sy = Math.max(0, box.y - pad);
  const sw = Math.min(canvas.width - sx, box.width + pad * 2);
  const sh = Math.min(canvas.height - sy, box.height + pad * 2);
  octx.drawImage(canvas, sx, sy, sw, sh, 0, 0, side, side);

  const img = octx.getImageData(0, 0, side, side);
  const gris = new Array(side * side);
  for (let i = 0, p = 0; i < gris.length; i += 1, p += 4) {
    gris[i] = 0.299 * img.data[p] + 0.587 * img.data[p + 1] + 0.114 * img.data[p + 2];
  }
  const embedding = embeddingDesdePixelesGris(gris, side);
  if (!embedding) return { ok: false, error: 'Imagen demasiado oscura o inválida. Mejora la luz.' };

  let previewDataUrl = '';
  try {
    const prev = document.createElement('canvas');
    prev.width = 160;
    prev.height = 160;
    const pctx = prev.getContext('2d');
    pctx?.drawImage(out, 0, 0, 160, 160);
    previewDataUrl = prev.toDataURL('image/jpeg', 0.72);
  } catch {
    previewDataUrl = '';
  }

  return {
    ok: true,
    embedding,
    previewDataUrl,
    modelo: MODELO_FACE_GRAY32,
    dim: DIM_FACE_GRAY32,
    usoFaceDetector,
  };
}

/**
 * Captura un selfie desde el video activo.
 * @param {HTMLVideoElement} video
 */
export async function capturarSelfieEmbedding(video) {
  const canvas = frameVideoACanvas(video);
  if (!canvas) return { ok: false, error: 'Espera a que la cámara esté lista.' };
  return embeddingDesdeCanvas(canvas);
}
