import assert from 'node:assert/strict';
import {
  capturarLineasBorrador,
  fusionarBorradorEnLineas,
  guardarBorradorPedidoCompra,
  leerBorradorPedidoCompra,
  limpiarBorradorPedidoCompra,
  listarBorradoresPedidoCompra,
  borradorTieneCaptura,
} from './comprasBorradorPedidoPersistencia.js';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { store.set(k, String(v)); },
  removeItem: (k) => { store.delete(k); },
  get length() { return store.size; },
  key: (i) => [...store.keys()][i] ?? null,
};
globalThis.sessionStorage = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
  length: 0,
  key: () => null,
};

const lineas = [
  { id: '1', nombre: 'Agua', qty_pedido: 0, costo_est: 0, empaque: 1 },
  { id: '2', nombre: 'Coca', qty_pedido: 24, costo_est: 334, empaque: 24 },
];

const captura = capturarLineasBorrador(lineas);
assert.equal(captura.length, 1);
assert.equal(captura[0].id, '2');
assert.equal(captura[0].qty_pedido, 24);

assert.equal(borradorTieneCaptura({ lineasCaptura: captura, notasPedido: '' }), true);
assert.equal(borradorTieneCaptura({ lineasCaptura: [], notasPedido: 'hola' }), true);
assert.equal(borradorTieneCaptura({ lineasCaptura: [], notasPedido: '' }), false);

guardarBorradorPedidoCompra('3B5', 'u1', 'prov-1', {
  modo: 'pedido',
  herramientaAbierta: true,
  notasPedido: 'Martes',
  lineasCaptura: captura,
});

const leido = leerBorradorPedidoCompra('3B5', 'u1', 'prov-1');
assert.ok(leido);
assert.equal(leido.notasPedido, 'Martes');
assert.equal(leido.lineasCaptura[0].qty_pedido, 24);

const base = [
  { id: '1', nombre: 'Agua', qty_pedido: 0, costo_est: 10, empaque: 1, teorico: 5, sugerido: 2 },
  { id: '2', nombre: 'Coca', qty_pedido: 0, costo_est: 0, empaque: 24, teorico: 1, sugerido: 12 },
];
const merged = fusionarBorradorEnLineas(base, leido);
assert.equal(merged.find((l) => l.id === '2').qty_pedido, 24);
assert.equal(merged.find((l) => l.id === '2').costo_est, 334);
assert.equal(merged.find((l) => l.id === '1').sugerido, 2, 'métricas vivas se conservan');

const conHuerfana = fusionarBorradorEnLineas(base, {
  lineasCaptura: [{ id: '999', qty_pedido: 6, costo_est: 0, nombre: 'Extra', empaque: 12 }],
});
assert.ok(conHuerfana.some((l) => String(l.id) === '999'));

const lista = listarBorradoresPedidoCompra('3B5', 'u1');
assert.equal(lista.length, 1);
assert.equal(lista[0].proveedorId, 'prov-1');

limpiarBorradorPedidoCompra('3B5', 'u1', 'prov-1');
assert.equal(leerBorradorPedidoCompra('3B5', 'u1', 'prov-1'), null);

console.log('comprasBorradorPedidoPersistencia.test.mjs ok');
