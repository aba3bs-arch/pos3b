import assert from 'node:assert/strict';
import test from 'node:test';
import {
  UMBRAL_MATCH_DEFAULT,
  similitudCoseno,
  evaluarMatchFacial,
} from './match.js';

test('similitudCoseno: idénticos → 1', () => {
  assert.equal(similitudCoseno([1, 0, 0], [1, 0, 0]), 1);
});

test('similitudCoseno: ortogonales → 0', () => {
  assert.equal(similitudCoseno([1, 0], [0, 1]), 0);
});

test('similitudCoseno: opuestos → -1', () => {
  assert.equal(similitudCoseno([1, 0], [-1, 0]), -1);
});

test('similitudCoseno: dim distinta → NaN', () => {
  assert.ok(Number.isNaN(similitudCoseno([1, 2], [1])));
});

test('evaluarMatchFacial: acepta score sobre umbral', () => {
  const plantilla = [0.8, 0.2, 0.1];
  const probe = [0.79, 0.21, 0.11];
  const r = evaluarMatchFacial({ probe, plantilla, umbral: 0.9 });
  assert.equal(r.ok, true);
  assert.ok(r.score > 0.9);
});

test('evaluarMatchFacial: rechaza bajo umbral', () => {
  const r = evaluarMatchFacial({
    probe: [1, 0, 0],
    plantilla: [0, 1, 0],
    umbral: UMBRAL_MATCH_DEFAULT,
  });
  assert.equal(r.ok, false);
  assert.equal(r.motivo, 'bajo_umbral');
  assert.equal(r.score, 0);
});

test('evaluarMatchFacial: modelo distinto', () => {
  const r = evaluarMatchFacial({
    probe: [1, 0],
    plantilla: [1, 0],
    modeloProbe: 'v1',
    modeloPlantilla: 'v2',
  });
  assert.equal(r.ok, false);
  assert.equal(r.motivo, 'modelo_distinto');
});

test('evaluarMatchFacial: sin embedding', () => {
  const r = evaluarMatchFacial({ probe: [], plantilla: [1] });
  assert.equal(r.ok, false);
  assert.equal(r.motivo, 'sin_embedding');
});
