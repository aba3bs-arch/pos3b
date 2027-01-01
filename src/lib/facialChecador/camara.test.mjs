import assert from 'node:assert/strict';
import test from 'node:test';
import {
  camaraSelfieDisponible,
  perfilCamaraSelfie,
  elegirCamaraFrontal,
} from './camara.js';

test('camaraSelfieDisponible false en Node sin mediaDevices', () => {
  assert.equal(camaraSelfieDisponible(), false);
});

test('perfilCamaraSelfie usa facingMode user (path selfie)', () => {
  const p = perfilCamaraSelfie();
  assert.equal(p.facingMode, 'user');
  assert.equal(p.videoConstraints.facingMode.ideal, 'user');
  assert.ok(Array.isArray(p.intentos));
  assert.ok(p.intentos.length >= 2);
  assert.equal(p.intentos[0].audio, false);
  assert.ok(
    p.intentos.some((c) => c.video === true || c.video?.facingMode === 'user' || c.video?.facingMode?.ideal === 'user'),
  );
});

test('perfil con UA móvil → mobile true + facing user', () => {
  const mockNav = {
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
    platform: 'iPhone',
    maxTouchPoints: 5,
    mediaDevices: { getUserMedia: async () => ({}) },
  };
  Object.defineProperty(globalThis, 'navigator', {
    value: mockNav,
    configurable: true,
    writable: true,
  });
  try {
    assert.equal(camaraSelfieDisponible(), true);
    const p = perfilCamaraSelfie();
    assert.equal(p.mobile, true);
    assert.equal(p.ios, true);
    assert.equal(p.facingMode, 'user');
  } finally {
    Object.defineProperty(globalThis, 'navigator', {
      value: undefined,
      configurable: true,
      writable: true,
    });
  }
});

test('elegirCamaraFrontal prefiere label frontal', () => {
  const hit = elegirCamaraFrontal([
    { id: 'a', label: 'Camera 0, Facing back' },
    { id: 'b', label: 'Front Camera' },
    { id: 'c', label: 'USB Webcam' },
  ]);
  assert.equal(hit.id, 'b');
});

test('elegirCamaraFrontal respeta preferidaId', () => {
  const hit = elegirCamaraFrontal(
    [
      { id: 'a', label: 'Front Camera' },
      { id: 'b', label: 'Back Camera' },
    ],
    'b',
  );
  assert.equal(hit.id, 'b');
});
