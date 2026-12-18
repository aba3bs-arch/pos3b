import test from 'node:test';
import assert from 'node:assert/strict';

const store = {};
globalThis.localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: (k) => { delete store[k]; },
};

const { fijarSesionPrivilegios, puedeVerModulo, modulosParaSidebar } = await import('./roles.js');
const { guardarPrivilegiosLocal } = await import('./posConfig.js');
const guardarPrivilegios = (d) => guardarPrivilegiosLocal(d, { silencioso: true });

const cajeroSinCobranza = ['Inicio', 'Ventas', 'Corte de caja', 'Corte Abarrotes'];

test('CT con PIN temporal (sin usuario) ve Cobranza aunque el rol Cajero no la tenga', () => {
  guardarPrivilegios({ porRol: { Cajero: cajeroSinCobranza }, porUsuario: {} });
  fijarSesionPrivilegios({ id: null, nombre: 'Esmeralda', rol: 'Cajero', esCubreTurno: true });
  assert.equal(puedeVerModulo('Cajero', 'Cobranza', null), true);
  assert.ok(modulosParaSidebar('Cajero', null).includes('Cobranza'));
  fijarSesionPrivilegios(null);
});

test('cajero normal sin Cobranza en su lista sigue sin verla', () => {
  guardarPrivilegios({ porRol: { Cajero: cajeroSinCobranza }, porUsuario: {} });
  fijarSesionPrivilegios({ id: 'u1', nombre: 'Ana', rol: 'Cajero' });
  assert.equal(puedeVerModulo('Cajero', 'Cobranza', 'u1'), false);
  fijarSesionPrivilegios(null);
});
