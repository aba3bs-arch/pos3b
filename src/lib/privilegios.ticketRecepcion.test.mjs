import assert from 'node:assert/strict';
import {
  sanitizarPrivilegios,
  normalizarListaModulos,
  modulosPermitidosDesde,
} from './privilegios.js';

assert.ok(
  normalizarListaModulos(['Inicio', 'Ticket recepción', 'Compras']).includes('Ticket recepción'),
  'Ticket recepción es un módulo válido',
);

const defaultsCajero = ['Inicio', 'Ventas', 'Escáner caja', 'Ticket recepción', 'Compras'];
assert.ok(
  modulosPermitidosDesde({}, 'Cajero', null, defaultsCajero).includes('Ticket recepción'),
  'defaults del cajero conservan Ticket recepción',
);

const migradoPorEscaner = sanitizarPrivilegios({
  porRol: { Cajero: ['Inicio', 'Ventas', 'Escáner caja', 'Compras'] },
  porUsuario: { u1: ['Inicio', 'Escáner caja'] },
});
assert.ok(
  migradoPorEscaner.porRol.Cajero.includes('Ticket recepción'),
  'migra Ticket recepción si el rol tenía Escáner caja',
);
assert.ok(
  migradoPorEscaner.porUsuario.u1.includes('Ticket recepción'),
  'migra Ticket recepción si el usuario tenía Escáner caja',
);
assert.ok(migradoPorEscaner._migratedModulos.includes('Ticket recepción'));

const migradoPorRol = sanitizarPrivilegios({
  porRol: { Supervisor: ['Inicio', 'Ventas', 'Compras'] },
});
assert.ok(
  migradoPorRol.porRol.Supervisor.includes('Ticket recepción'),
  'Supervisor recibe Ticket recepción aunque no tenga Escáner caja en la lista',
);

const auditorSin = sanitizarPrivilegios({
  porRol: { Auditor: ['Inicio', 'Checar tickets', 'Compras'] },
});
assert.equal(
  auditorSin.porRol.Auditor.includes('Ticket recepción'),
  false,
  'Auditor no recibe Ticket recepción por migración',
);

const yaMigrado = sanitizarPrivilegios({
  porRol: { Cajero: ['Inicio', 'Escáner caja'] },
  _migratedModulos: ['Ticket recepción'],
});
assert.equal(
  yaMigrado.porRol.Cajero.includes('Ticket recepción'),
  false,
  'no vuelve a agregar Ticket recepción si ya se migró y el admin lo quitó',
);

console.log('privilegios.ticketRecepcion.test.mjs ok');
