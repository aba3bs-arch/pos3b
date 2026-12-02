import assert from 'node:assert/strict';
import {
  MINIMO_VISTO_BUENO,
  accionTrasEvaluacion,
  calificarEvaluacionPrestamo,
  leerEvaluacionPrestamo,
} from './evaluacionPrestamo.js';

assert.equal(MINIMO_VISTO_BUENO, 80);

const vacia = calificarEvaluacionPrestamo({});
assert.equal(vacia.completo, false);
assert.equal(vacia.aprobado, false);
assert.equal(vacia.porcentaje, 0);

const todasExcelente = calificarEvaluacionPrestamo({
  puntualidad: 'excelente',
  asistencia: 'excelente',
  faltantes: 'excelente',
  consumo: 'excelente',
  operacion: 'excelente',
});
assert.equal(todasExcelente.porcentaje, 100);
assert.equal(todasExcelente.aprobado, true);

const todasBuenas = calificarEvaluacionPrestamo({
  puntualidad: 'buena',
  asistencia: 'buena',
  faltantes: 'buena',
  consumo: 'buena',
  operacion: 'buena',
});
assert.equal(todasBuenas.porcentaje, 80);
assert.equal(todasBuenas.aprobado, true);

const justo = calificarEvaluacionPrestamo({
  puntualidad: 'excelente',
  asistencia: 'excelente',
  faltantes: 'buena',
  consumo: 'buena',
  operacion: 'buena',
});
assert.equal(justo.porcentaje, 88);
assert.equal(justo.aprobado, true);

const bajo = calificarEvaluacionPrestamo({
  puntualidad: 'excelente',
  asistencia: 'buena',
  faltantes: 'buena',
  consumo: 'buena',
  operacion: 'por_mejorar',
});
assert.equal(bajo.porcentaje, 76);
assert.equal(bajo.aprobado, false);
assert.equal(accionTrasEvaluacion(vacia), 'esperar');
assert.equal(accionTrasEvaluacion(todasExcelente), 'visto');
assert.equal(accionTrasEvaluacion(bajo), 'desaprobar');

const conDeficiente = calificarEvaluacionPrestamo({
  puntualidad: 'excelente',
  asistencia: 'excelente',
  faltantes: 'excelente',
  consumo: 'excelente',
  operacion: 'por_mejorar',
});
assert.equal(conDeficiente.porcentaje, 88);
assert.equal(conDeficiente.aprobado, true);

const opcionAjena = calificarEvaluacionPrestamo({
  puntualidad: 'por_mejorar',
  asistencia: 'excelente',
  faltantes: 'excelente',
  consumo: 'excelente',
  operacion: 'excelente',
});
assert.equal(opcionAjena.completo, false);
assert.equal(opcionAjena.aprobado, false);

const leida = leerEvaluacionPrestamo(JSON.stringify({
  factores: justo.factores,
  porcentaje: justo.porcentaje,
  automatica: true,
}));
assert.equal(leida.aprobado, true);
assert.equal(leida.porcentaje, 88);
assert.equal(leida.automatica, true);

// Evaluaciones legacy (5 factores manuales) siguen leyéndose.
const legacy = leerEvaluacionPrestamo({
  factores: {
    puntualidad: 'excelente',
    atencion: 'excelente',
    operacion: 'buena',
    valores: 'buena',
    inventarios: 'buena',
  },
  porcentaje: 88,
});
assert.equal(legacy.completo, true);
assert.equal(legacy.porcentaje, 88);
assert.equal(legacy.aprobado, true);

console.log('evaluacionPrestamo.test.mjs ok');
