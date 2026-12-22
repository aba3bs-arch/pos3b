/**
 * Cámara frontal → descriptor facial (face-api).
 */

import { perfilCamaraSelfie } from './camara.js';
import { descriptorDesdeFuente } from './faceApi.js';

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
 * Captura un selfie desde el video activo.
 * @param {HTMLVideoElement} video
 */
export async function capturarSelfieEmbedding(video) {
  if (!video || video.readyState < 2 || !video.videoWidth) {
    return { ok: false, error: 'Espera a que la cámara esté lista.' };
  }
  return descriptorDesdeFuente(video);
}
