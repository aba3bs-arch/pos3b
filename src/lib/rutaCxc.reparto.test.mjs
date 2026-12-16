import assert from 'node:assert/strict';
import {
  eliminarCreditosPendientesRuta,
  puedeEliminarCreditosRuta,
  repartirMontoEntreCargos,
} from './rutaCxc.js';

function cargo(id, monto, created_at) {
  return { id, monto, created_at, tipo: 'cargo', estatus: 'pendiente' };
}

{
  const r = repartirMontoEntreCargos([], 10);
  assert.equal(r.ok, false);
}

{
  const r = repartirMontoEntreCargos([cargo('a', 10, '2026-01-01')], 0);
  assert.equal(r.ok, false);
}

{
  const r = repartirMontoEntreCargos([cargo('a', 10, '2026-01-01')], 11);
  assert.equal(r.ok, false);
}

{
  const cargos = [
    cargo('b', 15, '2026-01-02'),
    cargo('a', 10, '2026-01-01'),
    cargo('c', 20, '2026-01-03'),
  ];
  const r = repartirMontoEntreCargos(cargos, 22);
  assert.equal(r.ok, true);
  assert.equal(r.partes.length, 2);
  assert.equal(r.partes[0].cargo.id, 'a');
  assert.equal(r.partes[0].monto, 10);
  assert.equal(r.partes[0].parcial, false);
  assert.equal(r.partes[1].cargo.id, 'b');
  assert.equal(r.partes[1].monto, 12);
  assert.equal(r.partes[1].parcial, true);
  assert.equal(r.montoAplicado, 22);
}

{
  const r = repartirMontoEntreCargos([cargo('a', 17.1, '2026-01-01')], 17.1);
  assert.equal(r.ok, true);
  assert.equal(r.partes[0].parcial, false);
  assert.equal(r.partes[0].monto, 17.1);
}

// Monto fijo $1000 sobre dos folios de $1200: liquida el más viejo y deja $200 en el otro.
{
  const r = repartirMontoEntreCargos([
    cargo('f1', 700, '2026-03-01T10:00:00Z'),
    cargo('f2', 500, '2026-03-02T10:00:00Z'),
  ], 1000);
  assert.equal(r.ok, true);
  assert.equal(r.partes.length, 2);
  assert.deepEqual(
    r.partes.map((p) => [p.cargo.id, p.monto, p.parcial]),
    [['f1', 700, false], ['f2', 300, true]],
  );
  assert.equal(r.montoAplicado, 1000);
  assert.equal(r.modo, 'fifo_parcial');
}

// Si el monto coincide con un solo folio (aunque no sea el más viejo), se cobra ese.
{
  const r = repartirMontoEntreCargos([
    cargo('viejo', 45, '2026-01-01T10:00:00Z'),
    cargo('medio', 2897, '2026-01-02T10:00:00Z'),
    cargo('exacto', 320, '2026-01-03T10:00:00Z'),
  ], 320);
  assert.equal(r.ok, true);
  assert.equal(r.modo, 'folio_exacto');
  assert.equal(r.partes.length, 1);
  assert.equal(r.partes[0].cargo.id, 'exacto');
  assert.equal(r.partes[0].monto, 320);
  assert.equal(r.partes[0].parcial, false);
}

// Dos folios con el mismo monto: no hay coincidencia única → FIFO.
{
  const r = repartirMontoEntreCargos([
    cargo('a', 100, '2026-01-01T10:00:00Z'),
    cargo('b', 100, '2026-01-02T10:00:00Z'),
    cargo('c', 50, '2026-01-03T10:00:00Z'),
  ], 100);
  assert.equal(r.ok, true);
  assert.equal(r.modo, 'fifo');
  assert.equal(r.partes.length, 1);
  assert.equal(r.partes[0].cargo.id, 'a');
}

assert.equal(puedeEliminarCreditosRuta('Administrador'), true);
assert.equal(puedeEliminarCreditosRuta('Cajero'), false);
assert.equal(puedeEliminarCreditosRuta('Gerente'), false);

{
  const r = await eliminarCreditosPendientesRuta(null, {
    movimientoIds: ['x'],
    rolActor: 'Cajero',
  });
  assert.equal(r.ok, false);
  assert.match(String(r.error), /administrador/i);
}

console.log('rutaCxc.reparto.test.mjs ok');
