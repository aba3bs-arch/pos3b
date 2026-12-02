import assert from 'node:assert/strict';
import {
  opcionPorConteo,
  opcionPorMonto,
  opcionPorPctOperacion,
  UMBRALES_EVAL_AUTO,
  evaluarPrestamoEmpleadoAutomatico,
} from './evaluacionPrestamoAuto.js';
import { MINIMO_VISTO_BUENO } from './evaluacionPrestamo.js';

assert.equal(opcionPorConteo(0, 2), 'excelente');
assert.equal(opcionPorConteo(1, 2), 'buena');
assert.equal(opcionPorConteo(2, 2), 'buena');
assert.equal(opcionPorConteo(3, 2), 'deficiente');

assert.equal(opcionPorMonto(0, 500), 'excelente');
assert.equal(opcionPorMonto(200, 500), 'buena');
assert.equal(opcionPorMonto(501, 500), 'deficiente');

assert.equal(opcionPorPctOperacion(95), 'excelente');
assert.equal(opcionPorPctOperacion(80), 'buena');
assert.equal(opcionPorPctOperacion(79), 'por_mejorar');
assert.equal(opcionPorPctOperacion(null), 'buena');

assert.equal(UMBRALES_EVAL_AUTO.retardosBuenaMax, 2);
assert.equal(MINIMO_VISTO_BUENO, 80);

// Sin supabase: aún arma evaluación completa con datos en cero → 100%.
const sinDb = await evaluarPrestamoEmpleadoAutomatico(null, {
  empleado: { id: 'u1', nombre: 'Ana', sucursal_id: '3B3' },
  sucursal: '3B3',
  fecha: new Date('2026-03-15T12:00:00'),
});
assert.equal(sinDb.ok, true);
assert.equal(sinDb.evaluacion.automatica, true);
assert.equal(sinDb.evaluacion.completo, true);
// Sin checklist: operación cae a Buena (80); el resto Excelente → 96%.
assert.equal(sinDb.evaluacion.porcentaje, 96);
assert.equal(sinDb.evaluacion.aprobado, true);
assert.equal(sinDb.evaluacion.factores.puntualidad, 'excelente');
assert.equal(sinDb.evaluacion.factores.asistencia, 'excelente');
assert.equal(sinDb.evaluacion.factores.faltantes, 'excelente');
assert.equal(sinDb.evaluacion.factores.consumo, 'excelente');
assert.equal(sinDb.evaluacion.factores.operacion, 'buena');

console.log('evaluacionPrestamoAuto.test.mjs ok');
