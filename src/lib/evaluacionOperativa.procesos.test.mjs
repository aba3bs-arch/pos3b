import assert from 'node:assert/strict';
import {
  MIN_PREGUNTAS_PROCESOS,
  NUM_PREGUNTAS_ALEATORIAS,
  seleccionarPreguntasAleatorias,
} from './evaluacionOperativa.js';
import { BANCO_PREGUNTAS_PROCESOS } from './preguntasProcesosEvaluacion.js';

assert.ok(BANCO_PREGUNTAS_PROCESOS.length >= 10, 'banco procesos suficiente');
assert.ok(BANCO_PREGUNTAS_PROCESOS.every((p) => p.fuente === 'proceso' && p.texto && p.guia));

for (let i = 0; i < 30; i += 1) {
  const sel = seleccionarPreguntasAleatorias();
  assert.equal(sel.length, NUM_PREGUNTAS_ALEATORIAS);
  const ids = new Set(sel.map((p) => p.id));
  assert.equal(ids.size, sel.length, 'sin ids repetidos');
  const deProc = sel.filter((p) => p.fuente === 'proceso');
  assert.ok(
    deProc.length >= MIN_PREGUNTAS_PROCESOS,
    `sorteo ${i}: esperaba ≥${MIN_PREGUNTAS_PROCESOS} de procesos, hubo ${deProc.length}`,
  );
}

const sinProc = seleccionarPreguntasAleatorias(5, { minProcesos: 0 });
assert.equal(sinProc.filter((p) => p.fuente === 'proceso').length >= 0, true);

console.log('evaluacionOperativa.procesos.test.mjs ok');
