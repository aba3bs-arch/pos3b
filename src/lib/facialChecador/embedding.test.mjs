import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DIM_FACE_GRAY32,
  SIDE_FACE_GRAY32,
  embeddingDesdePixelesGris,
  promedioEmbeddings,
  mejorScoreContraPlantilla,
  normalizarL2,
} from './embedding.js';
import { similitudCoseno } from './match.js';

function ramp(side) {
  const out = new Array(side * side);
  for (let i = 0; i < out.length; i += 1) out[i] = (i % 255) + 1;
  return out;
}

test('embeddingDesdePixelesGris normaliza y tiene dim fija', () => {
  const emb = embeddingDesdePixelesGris(ramp(SIDE_FACE_GRAY32));
  assert.ok(emb);
  assert.equal(emb.length, DIM_FACE_GRAY32);
  const n = Math.sqrt(emb.reduce((s, x) => s + x * x, 0));
  assert.ok(Math.abs(n - 1) < 1e-6);
});

test('embedding rechaza frame negro', () => {
  assert.equal(embeddingDesdePixelesGris(new Array(DIM_FACE_GRAY32).fill(0)), null);
});

test('promedioEmbeddings + match consigo mismo', () => {
  const a = embeddingDesdePixelesGris(ramp(SIDE_FACE_GRAY32));
  const b = embeddingDesdePixelesGris(ramp(SIDE_FACE_GRAY32).map((x) => Math.min(255, x + 2)));
  const avg = promedioEmbeddings([a, b]);
  assert.ok(avg);
  const score = similitudCoseno(a, avg);
  assert.ok(score > 0.9);
});

test('mejorScoreContraPlantilla usa extras', () => {
  const probe = normalizarL2([1, 0, 0, 0]);
  const plantilla = {
    embedding: normalizarL2([0, 1, 0, 0]),
    embeddings_extra: [normalizarL2([1, 0, 0, 0])],
  };
  const s = mejorScoreContraPlantilla(probe, plantilla, similitudCoseno);
  assert.ok(Math.abs(s - 1) < 1e-9);
});
