import assert from 'node:assert/strict';
import test from 'node:test';

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { mem.set(k, String(v)); },
  removeItem: (k) => { mem.delete(k); },
};

const { evaluarVinculoDispositivo } = await import('./dispositivoUsuario.js');

function cajero(extra = {}) {
  return { id: 'c1', rol: 'Cajero', nombre: 'Caja', ...extra };
}

test('cajero en el móvil de la tienda puede anclar el segundo equipo', () => {
  mem.set('pos3b_dispositivo_id', 'movil-tienda');
  const r = evaluarVinculoDispositivo(
    cajero({ dispositivo_id: 'caja-pc' }),
    { terminalFijada: false, esMovil: true },
  );
  assert.equal(r.ok, true);
  assert.equal(r.vincular, true);
  assert.equal(r.deviceId, 'movil-tienda');
});

test('cajero en el móvil, sin equipos previos, también se ancla', () => {
  mem.set('pos3b_dispositivo_id', 'movil-tienda');
  const r = evaluarVinculoDispositivo(cajero(), { terminalFijada: false, esMovil: true });
  assert.equal(r.ok, true);
  assert.equal(r.vincular, true);
});

test('cajero con caja y móvil ya no entra en un tercer equipo', () => {
  mem.set('pos3b_dispositivo_id', 'otro-celular');
  const r = evaluarVinculoDispositivo(
    cajero({ dispositivo_id: 'caja-pc', dispositivo_id_2: 'movil-tienda' }),
    { terminalFijada: false, esMovil: true },
  );
  assert.equal(r.ok, false);
});

test('repartidor en un móvil sin tienda fijada no toma un segundo equipo', () => {
  mem.set('pos3b_dispositivo_id', 'movil');
  const r = evaluarVinculoDispositivo(
    { id: 'r1', rol: 'Repartidor', dispositivo_id: 'otro' },
    { terminalFijada: false, esMovil: true },
  );
  assert.equal(r.ok, false);
});

test('el mismo móvil ya vinculado entra sin volver a anclar', () => {
  mem.set('pos3b_dispositivo_id', 'movil-tienda');
  const r = evaluarVinculoDispositivo(
    cajero({ dispositivo_id: 'caja-pc', dispositivo_id_2: 'movil-tienda' }),
    { terminalFijada: false, esMovil: true },
  );
  assert.equal(r.ok, true);
  assert.equal(r.vincular, undefined);
});
