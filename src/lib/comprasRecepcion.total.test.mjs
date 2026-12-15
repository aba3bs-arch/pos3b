import assert from 'node:assert/strict';
import {
  ajustarCostosAlTicket,
  costoPaqueteDesdePieza,
  costoPiezaDesdePaquete,
  empaqueCompraPiezas,
  parseTotalTicket,
  round2,
  totalLineasCompra,
} from './comprasRecepcion.js';

assert.equal(round2(10.126), 10.13);
assert.equal(round2(16.5 * 50), 825);

assert.equal(parseTotalTicket('825'), 825);
assert.equal(parseTotalTicket('$825.00 MXN'), 825);
assert.equal(parseTotalTicket('825,50'), 825.5);
assert.equal(parseTotalTicket('1,234.56'), 1234.56);

assert.equal(empaqueCompraPiezas({ nombre: 'COCA COLA LIGHT RETORNABLE 500ML' }), 12);
assert.equal(costoPiezaDesdePaquete(334, 12), round2(334 / 12));
// Ida y vuelta con redondeo a centavos puede perder $0.04; la fuente de verdad es la caja.
assert.equal(costoPaqueteDesdePieza(costoPiezaDesdePaquete(334, 12), 12), 333.96);

// Costo caja 334, 12 piezas recibidas → total 334 (no 4008)
const lineasCoca = [
  { id: 'a', qty_recibido: 12, costo_est: 334, empaque: 12 },
];
assert.equal(totalLineasCompra(lineasCoca), 334);

const lineasMix = [
  { id: 'a', qty_recibido: 12, costo_est: 334, empaque: 12 },
  { id: 'b', qty_recibido: 10, costo_est: 216, empaque: 12 }, // caja 216 → pieza 18
];
assert.equal(totalLineasCompra(lineasMix), round2(334 + 180));

const items = [
  { id: 'a', nombre: 'Coca 600', qty: 10, costo: 41 },
  { id: 'b', nombre: 'Coca 3L', qty: 10, costo: 41 },
];
const adj = ajustarCostosAlTicket(items, 825);
assert.equal(adj.ajustado, true);
assert.equal(adj.suma, 820);
assert.equal(adj.total, 825);
const sumaFinal = round2(adj.items.reduce((a, it) => a + round2(it.qty * it.costo), 0));
assert.equal(sumaFinal, 825);

const yaCuadra = ajustarCostosAlTicket(
  [
    { id: 'x', qty: 5, costo: 165 },
  ],
  825,
);
assert.equal(yaCuadra.ajustado, false);
assert.equal(yaCuadra.suma, 825);

const entregaKeys = totalLineasCompra(
  [
    { id: '1', qty_pedido: 2, costo_est: 12.345, empaque: 1 },
    { id: '2', qty_pedido: 1, costo_est: 10, empaque: 1 },
  ],
  { qtyKey: 'qty_pedido', costoKey: 'costo_est' },
);
assert.equal(entregaKeys, round2(round2(2 * 12.345) + 10));

console.log('comprasRecepcion.total.test.mjs OK');
