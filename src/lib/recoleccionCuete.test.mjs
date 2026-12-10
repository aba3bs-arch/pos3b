import assert from 'node:assert/strict';
import {
  esLineaCuete,
  importeLineaCuete,
  puedeRecolectarCuete,
  totalCueteEnVenta,
  CATEGORIA_GASTO_CUETE,
  SUBCATEGORIA_GASTO_CUETE,
} from './recoleccionCuete.js';

assert.equal(esLineaCuete({ cat: 'CUETES', importe: 10 }), true);
assert.equal(esLineaCuete({ cat: 'cuetes', cantidad: 2, precio: 5 }), true);
assert.equal(esLineaCuete({ cat: 'ABARROTES', importe: 10 }), false);
assert.equal(esLineaCuete({ cat: 'CUETES', _pago_mixto: true, importe: 10 }), false);

assert.equal(importeLineaCuete({ cat: 'CUETES', importe: 12.5 }), 12.5);
assert.equal(importeLineaCuete({ cat: 'CUETES', cantidad: 3, precio: 10 }), 30);
assert.equal(importeLineaCuete({ cat: 'ABARROTES', importe: 99 }), 0);

assert.equal(
  totalCueteEnVenta({
    articulos: [
      { cat: 'CUETES', importe: 100 },
      { cat: 'ABARROTES', importe: 50 },
      { cat: 'CUETES', cantidad: 2, precio: 25 },
    ],
  }),
  150,
);

assert.equal(puedeRecolectarCuete({ rol: 'Administrador', nombre: 'Admin' }), true);
assert.equal(puedeRecolectarCuete({ rol: 'Repartidor', nombre: 'Luis' }), true);
assert.equal(puedeRecolectarCuete({ rol: 'Cajero', nombre: 'Ana' }), false);
assert.equal(puedeRecolectarCuete({ rol: 'Cajero', nombre: 'Luis Enrique Osuna Mada' }), true);
assert.equal(puedeRecolectarCuete(null), false);

assert.equal(CATEGORIA_GASTO_CUETE, 'PROVEEDORES');
assert.equal(SUBCATEGORIA_GASTO_CUETE, 'CUETES');

console.log('recoleccionCuete.test.mjs ok');
