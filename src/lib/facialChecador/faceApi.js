/**
 * Reconocimiento facial real on-device con face-api (descriptor 128-D).
 * Los modelos (~7 MB) se descargan una sola vez desde public/models/face-api
 * y solo cuando se abre la cámara de rostro o se sube una foto.
 */

import { MODELO_FACE_API, DIM_FACE_API } from './embedding.js';

let cargaPromise = null;

function rutaModelos() {
  const base = (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/';
  return `${base.replace(/\/?$/, '/')}models/face-api`;
}

/** Carga librería + modelos (memoizado). */
export function cargarFaceApi() {
  if (!cargaPromise) {
    cargaPromise = (async () => {
      const faceapi = await import('@vladmandic/face-api');
      await faceapi.tf.ready();
      const url = rutaModelos();
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(url),
        faceapi.nets.faceLandmark68Net.loadFromUri(url),
        faceapi.nets.faceRecognitionNet.loadFromUri(url),
      ]);
      return faceapi;
    })().catch((e) => {
      cargaPromise = null;
      throw e;
    });
  }
  return cargaPromise;
}

function previewDesdeCaja(fuente, box) {
  try {
    const pad = Math.max(box.width, box.height) * 0.25;
    const w = fuente.videoWidth || fuente.naturalWidth || fuente.width;
    const h = fuente.videoHeight || fuente.naturalHeight || fuente.height;
    const sx = Math.max(0, box.x - pad);
    const sy = Math.max(0, box.y - pad);
    const sw = Math.min(w - sx, box.width + pad * 2);
    const sh = Math.min(h - sy, box.height + pad * 2);
    const c = document.createElement('canvas');
    c.width = 160;
    c.height = 160;
    c.getContext('2d')?.drawImage(fuente, sx, sy, sw, sh, 0, 0, 160, 160);
    return c.toDataURL('image/jpeg', 0.75);
  } catch {
    return '';
  }
}

/**
 * Detecta exactamente un rostro y devuelve su descriptor.
 * @param {HTMLVideoElement|HTMLImageElement|HTMLCanvasElement} fuente
 * @returns {Promise<{ ok: boolean, embedding?: number[], previewDataUrl?: string, modelo?: string, dim?: number, error?: string }>}
 */
export async function descriptorDesdeFuente(fuente) {
  if (!fuente) return { ok: false, error: 'Sin imagen.' };
  let faceapi;
  try {
    faceapi = await cargarFaceApi();
  } catch {
    return { ok: false, error: 'No se pudo cargar el reconocimiento facial. Revisa la conexión e intenta de nuevo.' };
  }
  const opciones = new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.5 });
  const caras = await faceapi.detectAllFaces(fuente, opciones).withFaceLandmarks().withFaceDescriptors();
  if (!caras.length) return { ok: false, error: 'No se detectó un rostro. Mira de frente a la cámara con buena luz.' };
  if (caras.length > 1) return { ok: false, error: 'Se detectó más de un rostro. Debe aparecer solo la persona.' };
  const { descriptor, detection } = caras[0];
  const box = detection.box;
  const ancho = fuente.videoWidth || fuente.naturalWidth || fuente.width || 0;
  if (ancho && box.width < ancho * 0.12) {
    return { ok: false, error: 'El rostro se ve muy pequeño. Acércate a la cámara.' };
  }
  return {
    ok: true,
    embedding: Array.from(descriptor),
    previewDataUrl: previewDesdeCaja(fuente, box),
    modelo: MODELO_FACE_API,
    dim: DIM_FACE_API,
  };
}

function conMargen(img) {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const c = document.createElement('canvas');
  c.width = Math.round(w * 2.2);
  c.height = Math.round(h * 2.4);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#8a8f96';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, (c.width - w) / 2, (c.height - h) / 2);
  return c;
}

/**
 * Descriptor desde un archivo de imagen (foto subida).
 * @param {File|Blob} archivo
 */
export async function descriptorDesdeArchivo(archivo) {
  if (!archivo || !String(archivo.type || '').startsWith('image/')) {
    return { ok: false, error: 'Selecciona una imagen (JPG o PNG).' };
  }
  const url = URL.createObjectURL(archivo);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const res = await descriptorDesdeFuente(img);
    if (res.ok || !/No se detectó/.test(res.error || '')) return res;
    // El detector falla con fotos recortadas al ras de la cara: reintentar con margen.
    return await descriptorDesdeFuente(conMargen(img));
  } catch {
    return { ok: false, error: 'No se pudo leer la imagen.' };
  } finally {
    URL.revokeObjectURL(url);
  }
}
