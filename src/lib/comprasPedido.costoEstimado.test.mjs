import assert from 'node:assert/strict';
import { costoEstimadoProducto } from './comprasPedido.js';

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

mem.clear();

// Coca con precio_ruta de camión NO debe usar ese precio en Compras.
const coca = {
  id: 'coca-600',
  nombre: 'Coca Cola 600ml',
  cat: 'BEBIDAS',
  precio_ruta: 18,
  precio_compra_con: 16.5,
  precio: 22,
};
assert.equal(costoEstimadoProducto(coca, { proveedorNombre: 'Coca Cola' }), 16.5);

// Marlboro sigue con precio ruta / tarifa CEDIS.
const marlboro = {
  id: 'm1',
  nombre: 'Marlboro Rojo',
  cat: 'CIGARROS',
  precio_ruta: 6,
  precio_compra_con: 5.25,
};
assert.equal(costoEstimadoProducto(marlboro, { proveedorNombre: 'Smoking' }), 6);

const pallSinRuta = {
  id: 'p1',
  nombre: 'PallMall Alaska',
  precio_ruta: 0,
  precio_compra_con: 5.25,
};
assert.equal(costoEstimadoProducto(pallSinRuta), 6);

console.log('comprasPedido.costoEstimado.test.mjs OK');
