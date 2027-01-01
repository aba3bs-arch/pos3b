/**
 * Descriptor facial face-api (128-D, distancia euclidiana).
 * Mismo modelo en enrolamiento y verificación; plantillas de otro modelo
 * (p. ej. el piloto gray32) se tratan como no enroladas.
 */

export const MODELO_FACE_API = 'faceapi-128-v1';
export const DIM_FACE_API = 128;

/**
 * Distancia máxima para aceptar el rostro. face-api sugiere 0.6; usamos 0.5
 * para que una persona distinta no pase (con fotos reales 0 de 471 pares
 * distintos quedaron ≤ 0.6).
 */
export const UMBRAL_DISTANCIA_FACE_API = 0.5;

/**
 * @param {ArrayLike<number>} a
 * @param {ArrayLike<number>} b
 * @returns {number} NaN si inválido
 */
export function distanciaEuclidiana(a, b) {
  if (!a || !b || a.length !== b.length || a.length === 0) return NaN;
  let s = 0;
  for (let i = 0; i < a.length; i += 1) {
    const d = Number(a[i]) - Number(b[i]);
    if (!Number.isFinite(d)) return NaN;
    s += d * d;
  }
  return Math.sqrt(s);
}

/**
 * Promedio de descriptores de la misma dimensión.
 * @param {number[][]} list
 */
export function promedioEmbeddings(list) {
  const rows = (list || []).filter((e) => Array.isArray(e) && e.length);
  if (!rows.length) return null;
  const dim = rows[0].length;
  if (!rows.every((e) => e.length === dim)) return null;
  const acc = new Array(dim).fill(0);
  for (const e of rows) {
    for (let i = 0; i < dim; i += 1) acc[i] += Number(e[i]) || 0;
  }
  return acc.map((x) => x / rows.length);
}

/**
 * Menor distancia vs plantilla principal y extras.
 * @param {number[]} probe
 * @param {{ embedding?: number[], embeddings_extra?: number[][] }} plantilla
 */
export function mejorDistanciaContraPlantilla(probe, plantilla) {
  const cands = [];
  if (plantilla?.embedding?.length) cands.push(plantilla.embedding);
  if (Array.isArray(plantilla?.embeddings_extra)) {
    for (const e of plantilla.embeddings_extra) {
      if (Array.isArray(e) && e.length) cands.push(e);
    }
  }
  let best = Infinity;
  for (const c of cands) {
    const d = distanciaEuclidiana(probe, c);
    if (Number.isFinite(d) && d < best) best = d;
  }
  return Number.isFinite(best) ? best : NaN;
}

/** ¿La plantilla guardada sirve con el modelo actual? */
export function plantillaVigente(plantilla) {
  return Boolean(
    plantilla?.embedding?.length === DIM_FACE_API
    && String(plantilla?.modelo || '') === MODELO_FACE_API,
  );
}

/**
 * @param {{ probe: number[], modeloProbe?: string, plantilla: object, umbral?: number }} args
 * @returns {{ ok: boolean, distancia: number|null, motivo?: string }}
 */
export function evaluarMatchPlantilla({ probe, modeloProbe, plantilla, umbral = UMBRAL_DISTANCIA_FACE_API } = {}) {
  if (!plantillaVigente(plantilla)) return { ok: false, distancia: null, motivo: 'plantilla_antigua' };
  if (modeloProbe && modeloProbe !== MODELO_FACE_API) return { ok: false, distancia: null, motivo: 'modelo_distinto' };
  if (!probe || probe.length !== DIM_FACE_API) return { ok: false, distancia: null, motivo: 'sin_embedding' };
  const distancia = mejorDistanciaContraPlantilla(probe, plantilla);
  if (!Number.isFinite(distancia)) return { ok: false, distancia: null, motivo: 'score_invalido' };
  if (distancia > umbral) return { ok: false, distancia, motivo: 'bajo_umbral' };
  return { ok: true, distancia };
}
