import assert from 'node:assert/strict';
import test from 'node:test';

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { mem.set(k, String(v)); },
  removeItem: (k) => { mem.delete(k); },
};

const { facialChecadorHabilitado, LS_FACIAL_CHECADOR } = await import('./flag.js');

test('flag default OFF (producción PIN-only)', () => {
  mem.clear();
  assert.equal(facialChecadorHabilitado(), false);
});

test('flag forzar true / false', () => {
  mem.clear();
  assert.equal(facialChecadorHabilitado({ forzar: true }), true);
  assert.equal(facialChecadorHabilitado({ forzar: false }), false);
});

test('flag override localStorage', () => {
  mem.set(LS_FACIAL_CHECADOR, '1');
  assert.equal(facialChecadorHabilitado(), true);
  mem.set(LS_FACIAL_CHECADOR, 'false');
  assert.equal(facialChecadorHabilitado(), false);
});
