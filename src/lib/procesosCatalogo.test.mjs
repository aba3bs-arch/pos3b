import assert from 'node:assert/strict';
import { listarProcesos, obtenerProceso } from './procesosCatalogo.js';

const lista = listarProcesos();
assert.ok(lista.length >= 1, 'al menos normas operativas');

const normas = obtenerProceso('pa3b-001-normas');
assert.ok(normas, 'PA3B-001 existe');
assert.equal(normas.codigo, 'PA3B-001');
assert.equal(normas.piezas.length, 8, '8 normas');
assert.ok(normas.documentoUrl.includes('PA3B-001'));
assert.ok(normas.piezas.every((p) => p.clave && p.titulo && p.numero));
assert.equal(normas.piezas[3].titulo, 'Orden');
assert.match(normas.piezas[3].clave, /PEPS/i);

console.log('procesosCatalogo.test.mjs ok');
