/**
 * Descriptor facial liviano on-device (grayscale 32×32 + L2).
 * Piloto: mismo modelo en enrollment y match. No es FaceNet;
 * se combina con PIN + dispositivo anclado.
 */

export const MODELO_FACE_GRAY32 = 'pos3b-gray32-v1';
export const SIDE_FACE_GRAY32 = 32;
export const DIM_FACE_GRAY32 = SIDE_FACE_GRAY32 * SIDE_FACE_GRAY32;

/** Umbral piloto (similitud coseno) para gray32. */
export const UMBRAL_MATCH_GRAY32 = 0.82;

/**
 * L2-normaliza un vector.
 * @param {number[]|Float32Array|Float64Array} v
 * @returns {number[]}
 */
export function normalizarL2(v) {
  const arr = Array.from(v || []).map((x) => Number(x));
  let n = 0;
  for (const x of arr) {
    if (!Number.isFinite(x)) return [];
    n += x * x;
  }
  if (n <= 0) return [];
  const inv = 1 / Math.sqrt(n);
  return arr.map((x) => x * inv);
}

/**
 * Embedding desde buffer de luminancia (side×side).
 * @param {ArrayLike<number>} pixels 0–255 o 0–1
 * @param {number} [side]
 */
export function embeddingDesdePixelesGris(pixels, side = SIDE_FACE_GRAY32) {
  const expect = side * side;
  if (!pixels || pixels.length !== expect) return null;
  const raw = new Array(expect);
  let max = 0;
  for (let i = 0; i < expect; i += 1) {
    let x = Number(pixels[i]);
    if (!Number.isFinite(x)) return null;
    if (x > 1.5) x /= 255; // 0–255 → 0–1
    raw[i] = x;
    if (x > max) max = x;
  }
  // Rechazar frame casi negro / vacío
  if (max < 0.05) return null;
  const emb = normalizarL2(raw);
  return emb.length === expect ? emb : null;
}

/**
 * Promedio de embeddings (misma dim) + L2.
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
  const inv = 1 / rows.length;
  for (let i = 0; i < dim; i += 1) acc[i] *= inv;
  const out = normalizarL2(acc);
  return out.length === dim ? out : null;
}

/**
 * Mejor score vs plantilla principal y extras.
 * @param {number[]} probe
 * @param {{ embedding?: number[], embeddings_extra?: number[][] }} plantilla
 * @param {(a: number[], b: number[]) => number} similitudFn
 */
export function mejorScoreContraPlantilla(probe, plantilla, similitudFn) {
  const cands = [];
  if (plantilla?.embedding?.length) cands.push(plantilla.embedding);
  const extra = plantilla?.embeddings_extra;
  if (Array.isArray(extra)) {
    for (const e of extra) {
      if (Array.isArray(e) && e.length) cands.push(e);
    }
  }
  let best = -Infinity;
  for (const c of cands) {
    const s = similitudFn(probe, c);
    if (Number.isFinite(s) && s > best) best = s;
  }
  return Number.isFinite(best) && best > -Infinity ? best : NaN;
}
