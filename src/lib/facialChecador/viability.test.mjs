/**
 * Prueba de integración liviana: flag → gate → match → handshake B → registrar.
 * Demuestra que el path de viabilidad cierra sin tocar Checador UI.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { facialChecadorHabilitado } from './flag.js';
import { puedeIntentarFaceChecador, puedeRegistrarTrasFace } from './gates.js';
import { evaluarMatchFacial } from './match.js';
import { perfilCamaraSelfie } from './camara.js';
import {
  construirPayloadFaceOk,
  validarPayloadFaceOk,
  suscribirFaceOkStub,
  enviarFaceOkStub,
} from './remoto.js';

test('flag forzado off → Checador no entra a face', () => {
  assert.equal(facialChecadorHabilitado({ forzar: false }), false);
  const gate = puedeIntentarFaceChecador({
    flag: false,
    user: { id: 'u1' },
    plantilla: { embedding: [1, 0, 0] },
  });
  assert.equal(gate.ok, false);
  assert.equal(gate.motivo, 'flag_off');
});

test('piloto: flag default permite gate con plantilla', () => {
  const gate = puedeIntentarFaceChecador({
    flag: true,
    user: { id: 'u1' },
    plantilla: { embedding: [1, 0, 0] },
  });
  assert.equal(gate.ok, true);
});

test('path A (celular): gate + selfie profile + match → registrar', () => {
  const plantilla = [0.6, 0.3, 0.1, 0.05];
  const probe = [0.61, 0.29, 0.11, 0.04];

  const gate = puedeIntentarFaceChecador({
    flag: true,
    user: { id: 'emp-1' },
    dispositivoOk: true,
    plantilla: { embedding: plantilla, modelo: 'stub-v0' },
  });
  assert.equal(gate.ok, true);

  const cam = perfilCamaraSelfie();
  assert.equal(cam.facingMode, 'user');

  const match = evaluarMatchFacial({
    probe,
    plantilla,
    umbral: 0.85,
    modeloProbe: 'stub-v0',
    modeloPlantilla: 'stub-v0',
  });
  assert.equal(match.ok, true);

  const reg = puedeRegistrarTrasFace({ matchOk: match.ok });
  assert.equal(reg.ok, true);
  assert.equal(reg.via, 'face');
});

test('path B (híbrido): PC espera face_ok del phone vinculado', async () => {
  const handlers = new Map();
  const bus = {
    subscribe(canal, event, handler) {
      handlers.set(`${canal}|${event}`, handler);
      return () => handlers.delete(`${canal}|${event}`);
    },
    async publish(canal, event, payload) {
      handlers.get(`${canal}|${event}`)?.(payload);
    },
  };

  const challenge = 'viability-b-1';
  let faceOk = null;
  suscribirFaceOkStub(bus, {
    sucursal: '3B5',
    userId: 'emp-2',
    onFaceOk: (p) => { faceOk = p; },
  });

  // Phone: match local (stub) luego broadcast
  const match = evaluarMatchFacial({
    probe: [1, 0, 0],
    plantilla: [1, 0, 0],
    umbral: 0.7,
  });
  assert.equal(match.ok, true);

  await enviarFaceOkStub(bus, {
    sucursal: '3B5',
    userId: 'emp-2',
    payload: construirPayloadFaceOk({
      challengeId: challenge,
      dispositivoId: 'phone-emp-2',
      tipo: 'ENTRADA',
      score: match.score,
    }),
  });

  const v = validarPayloadFaceOk(faceOk, {
    challengeIdEsperado: challenge,
    dispositivoLocalId: 'pc-caja',
    dispositivosVinculados: ['pc-caja', 'phone-emp-2'],
  });
  assert.equal(v.ok, true);

  const reg = puedeRegistrarTrasFace({ matchOk: v.ok });
  assert.equal(reg.via, 'face');
});
