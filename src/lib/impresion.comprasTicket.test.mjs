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
  items: [{ id: '1', nombre: 'Coca 600', qty_pedido: 10, costo_est: 16.5 }],
  total: 165,
});
assert.match(pedido, />Costo</);
assert.match(pedido, />Importe</);
assert.match(pedido, /\$16\.50/);
assert.match(pedido, /\$165\.00/);

const recepcion = htmlRecepcionCompra({
  proveedor: 'Coca Cola',
  items: [{ id: '1', nombre: 'Coca 600', qty: 10, costo: 16.5 }],
  total: 165,
  metodo_pago: 'efectivo',
});
assert.match(recepcion, />Costo</);
assert.match(recepcion, />Importe</);
assert.match(recepcion, /\$16\.50/);
assert.match(recepcion, /\$165\.00/);

console.log('impresion.comprasTicket.test.mjs OK');
