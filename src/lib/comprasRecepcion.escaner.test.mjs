import assert from 'node:assert/strict';
import {
  aplicarEscaneoLineasCompra,
  lineaHerramientaDesdeProducto,
} from './comprasRecepcion.js';

const inv = [
  { id: '750123', nombre: 'Coca 600ml', precio: 18, stock: 4, codigos_alt: ['coca600'] },
  { id: 'A1', nombre: 'Agua', precio: 10, stock: 2 },
  { id: 'B2', nombre: 'Coca Zero 600', precio: 19, stock: 1 },
];

const base = lineaHerramientaDesdeProducto(inv[1], { qtyPedido: 2 });
assert.equal(base.id, 'A1');
assert.equal(base.qty_pedido, 2);
assert.equal(base.qty_recibido, 0);

// Ya en lista: suma recepción
const r1 = aplicarEscaneoLineasCompra([base], inv, 'A1', { modo: 'recepcion', qty: 3 });
assert.ok(r1.ok);
assert.equal(r1.lineas[0].qty_recibido, 3);
assert.equal(r1.agregada, false);

// Fuera del catálogo del proveedor: agrega por código de barras
const r2 = aplicarEscaneoLineasCompra([base], inv, '750123', {
  modo: 'pedido',
  qty: 12,
  costoCajaCero: false,
  costoEst: 100,
});
assert.ok(r2.ok);
assert.equal(r2.agregada, true);
assert.equal(r2.lineaId, '750123');
const coca = r2.lineas.find((l) => l.id === '750123');
assert.ok(coca);
assert.equal(coca.qty_pedido, 12);
assert.equal(coca.nombre, 'Coca 600ml');
assert.equal(coca.costo_est, 100);

// Código alterno + entrega directa
const r3 = aplicarEscaneoLineasCompra([], inv, 'coca600', { modo: 'entrega', qty: 1, costoCajaCero: true });
assert.ok(r3.ok);
assert.equal(r3.lineas[0].qty_pedido, 1);
assert.equal(r3.lineas[0].costo_est, 0);

// Ambiguo por nombre (dos «Zero» sin código parcial único)
const invZero = [
  ...inv,
  { id: 'Z9', nombre: 'Sprite Zero', precio: 17, stock: 1 },
];
const r4 = aplicarEscaneoLineasCompra([], invZero, 'Zero', { modo: 'pedido' });
assert.equal(r4.ok, false);
assert.equal(r4.ambiguo, true);

// No encontrado
const r5 = aplicarEscaneoLineasCompra([], inv, '999999', { modo: 'recepcion' });
assert.equal(r5.ok, false);
assert.equal(r5.error, 'no_encontrado');

console.log('comprasRecepcion.escaner.test.mjs ok');
