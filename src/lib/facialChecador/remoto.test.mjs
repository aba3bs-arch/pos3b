import assert from 'node:assert/strict';
import test from 'node:test';
import {
  EVENTO_FACE_OK,
  canalFaceChecador,
  construirPayloadFaceOk,
  validarPayloadFaceOk,
  suscribirFaceOkStub,
  enviarFaceOkStub,
  TIMEOUT_FACE_OK_MS,
} from './remoto.js';

test('canalFaceChecador normaliza sucursal + userId', () => {
  assert.equal(canalFaceChecador('3b5', 'uid-1'), 'pos-face-checador-3B5-uid-1');
  assert.equal(canalFaceChecador('', ''), 'pos-face-checador-MAIN-anon');
});

test('construirPayloadFaceOk + validar ok', () => {
  const challenge = 'chal-abc';
  const payload = construirPayloadFaceOk({
    challengeId: challenge,
    dispositivoId: 'phone-1',
    tipo: 'ENTRADA',
    score: 0.91,
    modelo: 'stub-v0',
  });
  assert.equal(payload.ok, true);
  assert.equal(payload.challenge_id, challenge);

  const v = validarPayloadFaceOk(payload, {
    challengeIdEsperado: challenge,
    dispositivoLocalId: 'pc-caja',
    dispositivosVinculados: ['pc-caja', 'phone-1'],
  });
  assert.equal(v.ok, true);
  assert.equal(v.tipo, 'ENTRADA');
  assert.equal(v.score, 0.91);
});

test('validar rechaza challenge mismatch', () => {
  const payload = construirPayloadFaceOk({
    challengeId: 'a',
    dispositivoId: 'phone-1',
    tipo: 'SALIDA',
  });
  const v = validarPayloadFaceOk(payload, { challengeIdEsperado: 'b' });
  assert.equal(v.ok, false);
  assert.equal(v.error, 'challenge_mismatch');
});

test('validar rechaza eco local', () => {
  const payload = construirPayloadFaceOk({
    challengeId: 'c1',
    dispositivoId: 'pc-caja',
    tipo: 'ENTRADA',
  });
  const v = validarPayloadFaceOk(payload, {
    challengeIdEsperado: 'c1',
    dispositivoLocalId: 'pc-caja',
  });
  assert.equal(v.ok, false);
  assert.equal(v.error, 'eco_local');
});

test('validar rechaza dispositivo no vinculado', () => {
  const payload = construirPayloadFaceOk({
    challengeId: 'c1',
    dispositivoId: 'intruso',
    tipo: 'ENTRADA',
  });
  const v = validarPayloadFaceOk(payload, {
    challengeIdEsperado: 'c1',
    dispositivosVinculados: ['pc-caja', 'phone-1'],
  });
  assert.equal(v.ok, false);
  assert.equal(v.error, 'dispositivo_no_vinculado');
});

test('validar rechaza payload expirado', () => {
  const payload = construirPayloadFaceOk({
    challengeId: 'c1',
    dispositivoId: 'phone-1',
    tipo: 'ENTRADA',
  });
  payload.at = new Date(Date.now() - TIMEOUT_FACE_OK_MS - 1000).toISOString();
  const v = validarPayloadFaceOk(payload, {
    challengeIdEsperado: 'c1',
    dispositivosVinculados: ['phone-1'],
  });
  assert.equal(v.ok, false);
  assert.equal(v.error, 'expirado');
});

test('stub handshake: phone publica, PC recibe y valida', async () => {
  const handlers = new Map();
  const bus = {
    subscribe(canal, event, handler) {
      handlers.set(`${canal}|${event}`, handler);
      return () => handlers.delete(`${canal}|${event}`);
    },
    async publish(canal, event, payload) {
      const h = handlers.get(`${canal}|${event}`);
      if (h) h(payload);
    },
  };

  const challenge = 'live-1';
  let recibido = null;
  const cleanup = suscribirFaceOkStub(bus, {
    sucursal: '3B10',
    userId: 'emp-9',
    onFaceOk: (p) => { recibido = p; },
  });

  const payload = construirPayloadFaceOk({
    challengeId: challenge,
    dispositivoId: 'phone-9',
    tipo: 'SALIDA',
    score: 0.88,
  });
  const sent = await enviarFaceOkStub(bus, {
    sucursal: '3B10',
    userId: 'emp-9',
    payload,
  });
  assert.equal(sent.ok, true);
  assert.equal(recibido?.challenge_id, challenge);
  assert.equal(EVENTO_FACE_OK, 'face_ok');

  const v = validarPayloadFaceOk(recibido, {
    challengeIdEsperado: challenge,
    dispositivoLocalId: 'pc-9',
    dispositivosVinculados: ['pc-9', 'phone-9'],
  });
  assert.equal(v.ok, true);
  cleanup();
});
