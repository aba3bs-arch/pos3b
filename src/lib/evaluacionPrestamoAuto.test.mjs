import assert from 'node:assert/strict';
import {
  opcionPorConteo,
  opcionPorMonto,
  opcionPorPctOperacion,
  opcionesAsistenciaPuntualidad,
  umbralesEvalPrestamoParaEmpleado,
  UMBRALES_EVAL_AUTO,
  UMBRALES_EVAL_AUTO_INDIRECTO,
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
assert.equal(UMBRALES_EVAL_AUTO_INDIRECTO.faltasBuenaMax, 0);
assert.equal(MINIMO_VISTO_BUENO, 80);

// Sin evidencia de asistencia → deficiente en ambos.
const sinAsis = opcionesAsistenciaPuntualidad({
  sinDatosAsistencia: true,
  faltas: 0,
  retardos: 0,
  umbrales: UMBRALES_EVAL_AUTO,
});
assert.equal(sinAsis.asistencia, 'deficiente');
assert.equal(sinAsis.puntualidad, 'deficiente');

// Tienda: 1 falta sigue siendo buena.
const tienda = opcionesAsistenciaPuntualidad({
  faltas: 1,
  retardos: 2,
  umbrales: umbralesEvalPrestamoParaEmpleado({ tipo_empleado: 'tienda', sucursal_id: '3B3', rol: 'Cajero' }),
});
assert.equal(tienda.asistencia, 'buena');
assert.equal(tienda.puntualidad, 'buena');

// Indirecto: 1 falta ya es deficiente; 2 retardos deficiente.
const umbInd = umbralesEvalPrestamoParaEmpleado({
  tipo_empleado: 'indirecto',
  sucursal_id: 'MAIN',
  rol: 'Gerente',
});
assert.equal(umbInd.faltasBuenaMax, 0);
assert.equal(umbInd.retardosBuenaMax, 1);
const ind1 = opcionesAsistenciaPuntualidad({ faltas: 1, retardos: 1, umbrales: umbInd });
assert.equal(ind1.asistencia, 'deficiente');
assert.equal(ind1.puntualidad, 'buena');
const ind2 = opcionesAsistenciaPuntualidad({ faltas: 0, retardos: 2, umbrales: umbInd });
assert.equal(ind2.puntualidad, 'deficiente');

// Sin supabase / sin checadas: asistencia y puntualidad en contra → no aprueba solo por eso.
const sinDb = await evaluarPrestamoEmpleadoAutomatico(null, {
  empleado: { id: 'u1', nombre: 'Ana', sucursal_id: '3B3', rol: 'Cajero', tipo_empleado: 'tienda' },
  sucursal: '3B3',
  fecha: new Date('2026-03-15T12:00:00'),
});
assert.equal(sinDb.ok, true);
assert.equal(sinDb.evaluacion.automatica, true);
assert.equal(sinDb.evaluacion.completo, true);
assert.equal(sinDb.evaluacion.detalle.sinDatosAsistencia, true);
assert.equal(sinDb.evaluacion.factores.puntualidad, 'deficiente');
assert.equal(sinDb.evaluacion.factores.asistencia, 'deficiente');
assert.equal(sinDb.evaluacion.factores.faltantes, 'excelente');
assert.equal(sinDb.evaluacion.factores.consumo, 'excelente');
assert.equal(sinDb.evaluacion.factores.operacion, 'buena');
// (40+40+100+100+80)/5 = 72
assert.equal(sinDb.evaluacion.porcentaje, 72);
assert.equal(sinDb.evaluacion.aprobado, false);

console.log('evaluacionPrestamoAuto.test.mjs ok');
