/**
 * node --test src/lib/candadoCorteCajaPendiente.test.mjs
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  consultarCandadoCorteCaja,
  debeAplicarCandadoCorteCaja,
  evaluarConsultaCorteCaja,
  mensajeCandadoCorteCaja,
  rolDebeGuardarCorteCaja,
} from './candadoCorteCajaPendiente.js';
import { fechaCorteTurnoAEntregar } from './corteCaja.js';
import { turnoActual, turnoEnEntrega } from './turnos.js';

const diurno = { id: 'diurno', nombre: 'Turno diurno', hora_inicio: '07:00', hora_fin: '19:00' };
const nocturno = { id: 'nocturno', nombre: 'Turno nocturno', hora_inicio: '19:00', hora_fin: '07:00' };
const turnos = [diurno, nocturno];

function atNogales(ymd, hh, mm = 0) {
  return new Date(`${ymd}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00-07:00`);
}

const cajero = { id: 'u1', rol: 'Cajero', nombre: 'Caja' };
const admin = { id: 'a1', rol: 'Administrador', nombre: 'Admin' };

test('solo cajero y cubre turno quedan obligados', () => {
  assert.equal(rolDebeGuardarCorteCaja(cajero), true);
  assert.equal(rolDebeGuardarCorteCaja({ rol: 'Cajero', esCubreTurno: true }), true);
  assert.equal(rolDebeGuardarCorteCaja(admin), false);
  assert.equal(rolDebeGuardarCorteCaja({ rol: 'Gerente' }), false);
  assert.equal(rolDebeGuardarCorteCaja({ rol: 'Supervisor' }), false);
  assert.equal(rolDebeGuardarCorteCaja({ rol: 'Cajero', esCtMovil: true }), false);
});

test('MAIN, CEDIS y ruta no aplican el candado', () => {
  assert.equal(debeAplicarCandadoCorteCaja({ user: cajero, sucursal: '3B1' }), true);
  assert.equal(debeAplicarCandadoCorteCaja({ user: cajero, sucursal: 'MAIN' }), false);
  assert.equal(debeAplicarCandadoCorteCaja({ user: cajero, sucursal: 'CEDIS' }), false);
  assert.equal(debeAplicarCandadoCorteCaja({ user: admin, sucursal: '3B1' }), false);
});

test('error de consulta no bloquea; ausencia de corte sí', () => {
  assert.deepEqual(evaluarConsultaCorteCaja({ existe: true }), { pendiente: false, indeterminado: false });
  assert.deepEqual(evaluarConsultaCorteCaja({ existe: false }), { pendiente: true, indeterminado: false });
  assert.deepEqual(evaluarConsultaCorteCaja({ existe: false, error: 'timeout' }), { pendiente: false, indeterminado: true });
});

test('mensaje nombra el turno y la fecha', () => {
  assert.equal(
    mensajeCandadoCorteCaja({ nombreTurno: 'Turno nocturno', fecha: '2026-12-17' }),
    'Falta guardar el corte de caja de Turno nocturno (2026-12-17).',
  );
});

test('diurno: nocturno de ayer sin corte queda pendiente', async () => {
  const now = atNogales('2026-12-18', 10, 0);
  const visto = [];
  const r = await consultarCandadoCorteCaja(null, {
    user: cajero,
    sucursal: '3B2',
    now,
  }, {
    omitirSyncNube: true,
    leerTurnos: () => turnos,
    turnoEnEntrega,
    turnoActual,
    fechaCorteTurnoAEntregar,
    corteYaRegistrado: async (_sb, q) => {
      visto.push(q);
      return { existe: false };
    },
  });
  assert.equal(r.aplica, true);
  assert.equal(r.pendiente, true);
  assert.equal(r.turno.id, 'nocturno');
  assert.equal(r.fecha, '2026-12-17');
  assert.equal(visto[0].turnoId, 'nocturno');
  assert.equal(visto[0].fecha, '2026-12-17');
});

test('si el corte ya está guardado, el candado se abre', async () => {
  const r = await consultarCandadoCorteCaja(null, {
    user: cajero,
    sucursal: '3B2',
    now: atNogales('2026-12-18', 10, 0),
  }, {
    omitirSyncNube: true,
    leerTurnos: () => turnos,
    turnoEnEntrega,
    turnoActual,
    fechaCorteTurnoAEntregar,
    corteYaRegistrado: async () => ({ existe: true }),
  });
  assert.equal(r.pendiente, false);
});

test('admin no consulta ni bloquea', async () => {
  let consultas = 0;
  const r = await consultarCandadoCorteCaja(null, {
    user: admin,
    sucursal: '3B2',
    now: atNogales('2026-12-18', 10, 0),
  }, {
    omitirSyncNube: true,
    leerTurnos: () => turnos,
    corteYaRegistrado: async () => {
      consultas += 1;
      return { existe: false };
    },
  });
  assert.equal(r.aplica, false);
  assert.equal(r.pendiente, false);
  assert.equal(consultas, 0);
});
