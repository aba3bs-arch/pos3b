import assert from 'node:assert/strict';
import { htmlPedidoCompra, htmlRecepcionCompra } from './impresion.js';

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => {
    mem.set(k, String(v));
  },
  removeItem: (k) => {
    mem.delete(k);
  },
};

const pedido = htmlPedidoCompra({
  proveedor: 'Coca Cola',
  items: [{ id: '1', nombre: 'Coca Light', qty_pedido: 24, costo_est: 334, costo_paquete: 334 }],
  total: 334,
});
assert.match(pedido, />Caja</);
assert.match(pedido, />Pieza</);
assert.match(pedido, /\$334\.00/);
assert.match(pedido, /\$13\.92/);

const recepcion = htmlRecepcionCompra({
  proveedor: 'Coca Cola',
  items: [{
    id: '1',
    nombre: 'Coca Light',
    qty: 24,
    costo: 13.92,
    costo_paquete: 334,
  }],
  total: 334,
  metodo_pago: 'efectivo',
});
assert.match(recepcion, />Caja</);
assert.match(recepcion, />Pieza</);
assert.match(recepcion, /\$334\.00/);
assert.match(recepcion, /\$13\.92/);

console.log('impresion.comprasTicket.test.mjs OK');
