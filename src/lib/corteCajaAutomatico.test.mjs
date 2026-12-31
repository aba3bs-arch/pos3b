/**
 * node --test src/lib/corteCajaAutomatico.test.mjs
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  NOTA_CORTE_CAJA_AUTOMATICO,
  USUARIO_CORTE_CAJA_AUTOMATICO,
  armarCorteCajaAutomatico,
  asegurarCorteCajaAutomatico,
  corteCajaAutomaticoSinCorregir,
  esCorteCajaAutomatico,
} from './corteCajaAutomatico.js';
import { fechaCorteTurnoAEntregar } from './corteCaja.js';
import { turnoActual, turnoEnEntrega } from './turnos.js';

const diurno = { id: 'diurno', nombre: 'Turno diurno', hora_inicio: '07:00', hora_fin: '19:00' };
const nocturno = { id: 'nocturno', nombre: 'Turno nocturno', hora_inicio: '19:00', hora_fin: '07:00' };
const turnos = [diurno, nocturno];

function atNogales(ymd, hh, mm = 0) {
  return new Date(`${ymd}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00-07:00`);
}

test('el corte automático deja contado igual al esperado y se puede reconocer', () => {
  const corte = armarCorteCajaAutomatico({
    fecha: '2026-12-17',
    sucursal: '3B2',
    turno: nocturno,
    nombreTurno: 'Turno nocturno',
    resumen: {
      ticketsBruto: 4,
      cancelaciones: 1,
      total: 120.5,
      totalBruto: 140.5,
      totalCancelaciones: 20,
      efectivoEsperado: 80.5,
      electronico: 40,
      grupos: { efectivo: 80.5, tarjeta: 40, transferencia: 0, qr: 0, otros: 0 },
      detalleMetodos: [{ metodo: 'Efectivo', monto: 80.5 }],
    },
  });
  assert.equal(corte.efectivoContado, 80.5);
  assert.equal(corte.diferencia, 0);
  assert.equal(corte.usuario, USUARIO_CORTE_CAJA_AUTOMATICO);
  assert.equal(corte.notas, NOTA_CORTE_CAJA_AUTOMATICO);
  assert.equal(esCorteCajaAutomatico(corte), true);
  assert.equal(corteCajaAutomaticoSinCorregir(corte), true);
  assert.equal(
    corteCajaAutomaticoSinCorregir({ ...corte, notas: `${corte.notas}\nCorregido por Ana · 31/12/26` }),
    false,
  );
});

test('guarda el nocturno terminado con las ventas del sistema', async () => {
  const guardados = [];
  const r = await asegurarCorteCajaAutomatico(null, {
    sucursal: '3B4',
    now: atNogales('2026-12-18', 10, 0),
  }, {
    omitirSyncNube: true,
    leerTurnos: () => turnos,
    turnoEnEntrega,
    turnoActual,
    fechaCorteTurnoAEntregar,
    corteYaRegistrado: async () => ({ existe: false }),
    cargarDiaCaja: async (_sb, q) => {
      assert.equal(q.fecha, '2026-12-17');
      assert.equal(q.turno.id, 'nocturno');
      return {
        ventas: [{ total: 50, metodo_pago: 'Efectivo' }],
        cancelaciones: [],
      };
    },
    guardarCorte: async (_sb, corte, usuarioId) => {
      guardados.push({ corte, usuarioId });
      return { ok: true, id: 'c1' };
    },
  });
  assert.equal(r.ok, true);
  assert.equal(r.guardado, true);
  assert.equal(guardados.length, 1);
  assert.equal(guardados[0].usuarioId, null);
  assert.equal(guardados[0].corte.turno_id, 'nocturno');
  assert.equal(guardados[0].corte.fecha, '2026-12-17');
  assert.equal(guardados[0].corte.efectivoContado, 50);
  assert.equal(guardados[0].corte.totalVentas, 50);
});

test('no pisa un corte que ya existe', async () => {
  let guardados = 0;
  const r = await asegurarCorteCajaAutomatico(null, {
    sucursal: '3B4',
    now: atNogales('2026-12-18', 10, 0),
  }, {
    omitirSyncNube: true,
    leerTurnos: () => turnos,
    turnoEnEntrega,
    turnoActual,
    fechaCorteTurnoAEntregar,
    corteYaRegistrado: async () => ({ existe: true }),
    guardarCorte: async () => {
      guardados += 1;
      return { ok: true };
    },
  });
  assert.equal(r.skipped, true);
  assert.equal(r.motivo, 'ya_existe');
  assert.equal(guardados, 0);
});

test('si no se pueden leer las ventas, no guarda un corte en cero', async () => {
  let guardados = 0;
  const r = await asegurarCorteCajaAutomatico(null, {
    sucursal: '3B4',
    now: atNogales('2026-12-18', 10, 0),
  }, {
    omitirSyncNube: true,
    leerTurnos: () => turnos,
    turnoEnEntrega,
    turnoActual,
    fechaCorteTurnoAEntregar,
    corteYaRegistrado: async () => ({ existe: false }),
    cargarDiaCaja: async () => ({ error: 'sin red', ventas: [], cancelaciones: [] }),
    guardarCorte: async () => {
      guardados += 1;
      return { ok: true };
    },
  });
  assert.equal(r.ok, false);
  assert.equal(r.motivo, 'ventas');
  assert.equal(guardados, 0);
});

test('MAIN no genera corte automático de tienda', async () => {
  const r = await asegurarCorteCajaAutomatico(null, { sucursal: 'MAIN' }, { omitirSyncNube: true });
  assert.equal(r.skipped, true);
  assert.equal(r.motivo, 'tienda');
});
