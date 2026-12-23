import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DIM_FACE_API,
  MODELO_FACE_API,
  UMBRAL_DISTANCIA_FACE_API,
  distanciaEuclidiana,
  promedioEmbeddings,
  mejorDistanciaContraPlantilla,
  plantillaVigente,
  evaluarMatchPlantilla,
} from './embedding.js';

function vec(base, delta = 0) {
  return Array.from({ length: DIM_FACE_API }, (_, i) => Math.sin(i * base) * 0.1 + delta);
}

test('distanciaEuclidiana básica', () => {
  assert.equal(distanciaEuclidiana([0, 0], [3, 4]), 5);
  assert.ok(Number.isNaN(distanciaEuclidiana([1], [1, 2])));
});

test('promedioEmbeddings promedia por componente', () => {
  assert.deepEqual(promedioEmbeddings([[0, 2], [2, 4]]), [1, 3]);
  assert.equal(promedioEmbeddings([[1], [1, 2]]), null);
});

test('mejorDistanciaContraPlantilla usa extras', () => {
  const probe = vec(1);
  const plantilla = { embedding: vec(2), embeddings_extra: [vec(1)] };
  assert.equal(mejorDistanciaContraPlantilla(probe, plantilla), 0);
});

test('plantilla gray32 del piloto no es vigente', () => {
  assert.equal(plantillaVigente({ modelo: 'pos3b-gray32-v1', embedding: new Array(1024).fill(0.03) }), false);
  assert.equal(plantillaVigente({ modelo: MODELO_FACE_API, embedding: vec(1) }), true);
});

test('evaluarMatchPlantilla acepta cerca y rechaza lejos', () => {
  const plantilla = { modelo: MODELO_FACE_API, embedding: vec(1) };
  assert.equal(evaluarMatchPlantilla({ probe: vec(1, 0.01), modeloProbe: MODELO_FACE_API, plantilla }).ok, true);
  const lejos = evaluarMatchPlantilla({ probe: vec(1, 0.1), modeloProbe: MODELO_FACE_API, plantilla });
  assert.equal(lejos.ok, false);
  assert.ok(lejos.distancia > UMBRAL_DISTANCIA_FACE_API);
  assert.equal(
    evaluarMatchPlantilla({ probe: vec(1), plantilla: { modelo: 'pos3b-gray32-v1', embedding: vec(1) } }).motivo,
    'plantilla_antigua',
  );
});
