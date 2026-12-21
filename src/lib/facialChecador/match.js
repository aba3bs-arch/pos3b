/**
 * Helpers puros de matching facial (embeddings).
 * Independientes del modelo (face-api / MediaPipe / edge): solo vectores + umbral.
 */

/** Umbral por defecto de similitud coseno (0–1). Ajustar en piloto. */
export const UMBRAL_MATCH_DEFAULT = 0.72;

/**
 * Similitud coseno entre dos vectores de la misma dimensión.
 * @param {number[]|Float32Array|Float64Array} a
 * @param {number[]|Float32Array|Float64Array} b
 * @returns {number} en [-1, 1]; NaN si inválido
 */
export function similitudCoseno(a, b) {
  if (!a || !b || a.length !== b.length || a.length === 0) return NaN;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i += 1) {
    const x = Number(a[i]);
    const y = Number(b[i]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return NaN;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  if (na <= 0 || nb <= 0) return NaN;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

/**
 * Decide si el probe coincide con la plantilla.
 * @param {{
 *   probe: number[]|Float32Array,
 *   plantilla: number[]|Float32Array,
 *   umbral?: number,
 *   modeloProbe?: string,
 *   modeloPlantilla?: string,
 * }} args
 * @returns {{
 *   ok: boolean,
 *   score: number|null,
 *   motivo?: string,
 * }}
 */
export function evaluarMatchFacial({
  probe,
  plantilla,
  umbral = UMBRAL_MATCH_DEFAULT,
  modeloProbe,
  modeloPlantilla,
} = {}) {
  if (modeloProbe && modeloPlantilla && String(modeloProbe) !== String(modeloPlantilla)) {
    return { ok: false, score: null, motivo: 'modelo_distinto' };
  }
  if (!probe?.length || !plantilla?.length) {
    return { ok: false, score: null, motivo: 'sin_embedding' };
  }
  if (probe.length !== plantilla.length) {
    return { ok: false, score: null, motivo: 'dim_distinta' };
  }
  const score = similitudCoseno(probe, plantilla);
  if (!Number.isFinite(score)) {
    return { ok: false, score: null, motivo: 'score_invalido' };
  }
  const lim = Number(umbral);
  const corte = Number.isFinite(lim) ? lim : UMBRAL_MATCH_DEFAULT;
  if (score < corte) {
    return { ok: false, score, motivo: 'bajo_umbral' };
  }
  return { ok: true, score };
}
