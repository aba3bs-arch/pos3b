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
assert.equal(parseTotalTicket('825'), 825);
assert.equal(parseTotalTicket('$825.00 MXN'), 825);

assert.equal(empaqueCompraPiezas({ nombre: 'COCA COLA LIGHT RETORNABLE 500ML' }), 12);

// 334 ÷ 24 = 13.92 (piezas recibidas, no empaque fijo 12)
assert.equal(costoPiezaDesdePaquete(334, 24), 13.92);
assert.equal(costoPiezaDesdePaquete(334, 12), round2(334 / 12));
// 13.92×24 redondea a 334.08; la fuente de verdad del lote es el costo caja.
assert.equal(costoPaqueteDesdePieza(13.92, 24), 334.08);
assert.equal(costoPaqueteDesdePieza(costoPiezaDesdePaquete(336, 24), 24), 336);

// Costo caja es el importe del lote: 24 pzas a $334 → total línea $334
assert.equal(
  totalLineasCompra([{ id: 'a', qty_recibido: 24, costo_est: 334, empaque: 12 }]),
  334,
);

assert.equal(
  totalLineasCompra([
    { id: 'a', qty_recibido: 24, costo_est: 334 },
    { id: 'b', qty_recibido: 10, costo_est: 180 },
  ]),
  514,
);

const items = [
  { id: 'a', nombre: 'Coca 600', qty: 10, costo: 41 },
  { id: 'b', nombre: 'Coca 3L', qty: 10, costo: 41 },
];
const adj = ajustarCostosAlTicket(items, 825);
assert.equal(adj.ajustado, true);
assert.equal(adj.suma, 820);
const sumaFinal = round2(adj.items.reduce((a, it) => a + round2(it.qty * it.costo), 0));
assert.equal(sumaFinal, 825);

console.log('comprasRecepcion.total.test.mjs OK');
