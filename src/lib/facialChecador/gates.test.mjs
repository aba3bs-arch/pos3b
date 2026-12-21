import assert from 'node:assert/strict';
import test from 'node:test';
import {
  puedeIntentarFaceChecador,
  puedeRegistrarTrasFace,
  mensajeMotivoFaceGate,
  debeExigirFaceEnChecador,
} from './gates.js';

test('flag off → no intenta face', () => {
  const r = puedeIntentarFaceChecador({
    flag: false,
    user: { id: 'u1' },
    plantilla: { embedding: [1, 0] },
  });
  assert.equal(r.ok, false);
  assert.equal(r.motivo, 'flag_off');
});

test('admin/central salta face pero gate ok', () => {
  const r = puedeIntentarFaceChecador({
    flag: true,
    user: { id: 'admin' },
    esAdminOCentral: true,
  });
  assert.equal(r.ok, true);
  assert.equal(r.saltarFace, true);
});

test('cubre sin galería', () => {
  const r = puedeIntentarFaceChecador({
    flag: true,
    user: { id: null, esCubreTurno: true },
    esCubre: true,
  });
  assert.equal(r.ok, false);
  assert.equal(r.motivo, 'cubre_sin_galeria');
});

test('dispositivo bloqueado', () => {
  const r = puedeIntentarFaceChecador({
    flag: true,
    user: { id: 'u1' },
    dispositivoOk: false,
    plantilla: { embedding: [1] },
  });
  assert.equal(r.ok, false);
  assert.equal(r.motivo, 'dispositivo_bloqueado');
});

test('sin plantilla', () => {
  const r = puedeIntentarFaceChecador({
    flag: true,
    user: { id: 'u1' },
    plantilla: null,
  });
  assert.equal(r.ok, false);
  assert.equal(r.motivo, 'sin_plantilla');
});

test('path completo ok', () => {
  const r = puedeIntentarFaceChecador({
    flag: true,
    user: { id: 'u1' },
    dispositivoOk: true,
    plantilla: { embedding: [0.1, 0.2], modelo: 'v1' },
  });
  assert.equal(r.ok, true);
});

test('registrar tras face: match ok', () => {
  assert.deepEqual(puedeRegistrarTrasFace({ matchOk: true }), { ok: true, via: 'face' });
});

test('registrar tras face: fallback admin', () => {
  const r = puedeRegistrarTrasFace({
    matchOk: false,
    permitirFallbackPinAdmin: true,
    pinAdminOk: true,
  });
  assert.equal(r.ok, true);
  assert.equal(r.via, 'pin_admin_fallback');
});

test('registrar tras face: rechazo', () => {
  const r = puedeRegistrarTrasFace({ matchOk: false });
  assert.equal(r.ok, false);
});

test('mensaje sin_plantilla es claro', () => {
  assert.match(mensajeMotivoFaceGate('sin_plantilla'), /Usuarios/i);
});

test('debeExigirFaceEnChecador solo móvil + usuario fijo', () => {
  assert.equal(
    debeExigirFaceEnChecador({
      esMovil: true,
      flag: true,
      user: { id: 'u1' },
    }),
    true,
  );
  assert.equal(
    debeExigirFaceEnChecador({
      esMovil: false,
      flag: true,
      user: { id: 'u1' },
    }),
    false,
  );
  assert.equal(
    debeExigirFaceEnChecador({
      esMovil: true,
      flag: true,
      user: { id: 'u1' },
      esAdminOCentral: true,
    }),
    false,
  );
});
