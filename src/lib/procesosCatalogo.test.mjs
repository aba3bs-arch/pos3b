import assert from 'node:assert/strict';
import { listarProcesos, obtenerProceso, PROCESOS_SEMILLA } from './procesosCatalogo.js';
import {
  listarProcesosDesdeStore,
  puedeGestionarProcesos,
} from './procesosStore.js';

const lista = listarProcesos();
assert.ok(lista.length >= 7, 'PA3B-001 a 007');
assert.equal(PROCESOS_SEMILLA.length, 7);

const normas = obtenerProceso('pa3b-001-normas');
assert.ok(normas, 'PA3B-001 existe');
assert.equal(normas.codigo, 'PA3B-001');
assert.equal(normas.piezas.length, 8, '8 normas');
assert.ok(normas.documentoUrl.includes('PA3B-001'));
assert.ok(normas.piezas.every((p) => p.clave && p.titulo && p.numero));
assert.equal(normas.piezas[3].titulo, 'Orden');
assert.match(normas.piezas[3].clave, /PEPS/i);

const operativo = obtenerProceso('pa3b-002-operativo');
assert.ok(operativo);
assert.ok(operativo.piezas.some((p) => /checador/i.test(p.titulo) || /checador/i.test(p.clave)));
assert.ok(operativo.piezas.some((p) => /salida/i.test(p.titulo)));

const bonos = obtenerProceso('pa3b-006-bonos');
assert.ok(bonos);
assert.match(bonos.intro, /automátic/i);
assert.ok(bonos.piezas.some((p) => /Configuración/i.test(p.clave) || /Configuración/i.test(p.ref || '')));

const corte = obtenerProceso('pa3b-005-corte');
assert.ok(corte);
assert.match(corte.resumen, /POS/i);

for (const p of lista) {
  assert.ok(p.documentoUrl, `${p.id} tiene doc`);
  assert.ok((p.piezas || []).length >= 3, `${p.id} tiene piezas`);
}

assert.equal(puedeGestionarProcesos({ rol: 'Cajero' }), false);
assert.equal(puedeGestionarProcesos({ rol: 'Administrador' }), true);

const ovTest = {
  ocultos: ['pa3b-007-inventario'],
  procesos: {
    'pa3b-001-normas': {
      piezas: { disciplina: { clave: 'Clave editada test' } },
    },
  },
};
const visibles = listarProcesosDesdeStore({ overrides: ovTest });
assert.ok(!visibles.some((p) => p.id === 'pa3b-007-inventario'));
const conOcultos = listarProcesosDesdeStore({ overrides: ovTest, incluirOcultos: true });
assert.ok(conOcultos.some((p) => p.id === 'pa3b-007-inventario' && p._oculto));
const n2 = listarProcesosDesdeStore({ overrides: ovTest }).find((p) => p.id === 'pa3b-001-normas');
assert.equal(n2.piezas.find((z) => z.id === 'disciplina').clave, 'Clave editada test');

console.log('procesosCatalogo.test.mjs ok');
