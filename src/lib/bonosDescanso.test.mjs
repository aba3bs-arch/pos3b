import assert from 'node:assert/strict';
import { asignarDescansoConCt, fusionarPlanConUsuarios, moverCeldaSemana, claveLunesSemana } from './planHorario.js';
import { clavesDescansoPlanBono } from './bonosDescanso.js';

const usuarios = [
  { id: 1, nombre: 'Kathara', rol: 'Cajero', sucursal_id: '3B2', turno_id: 'nocturno', activo: true, tipo_empleado: 'tienda' },
  { id: 2, nombre: 'Maria', rol: 'Cajero', sucursal_id: '3B2', turno_id: 'diurno', activo: true, tipo_empleado: 'tienda' },
];

let plan = fusionarPlanConUsuarios({ filas: [] }, usuarios);
const filaKathara = plan.filas.find((f) => String(f.usuario_id) === '1').id;
// 2026-12-26 es sábado (día 6).
plan = asignarDescansoConCt(plan, filaKathara, 6, { id: 'rh:9', nombre: 'CT', telefono: '6310000000' });

const plantilla = usuarios;
assert.deepEqual(
  clavesDescansoPlanBono({ plantilla, plan, ymd: '2026-12-26' }),
  ['id:1'],
);
assert.deepEqual(
  clavesDescansoPlanBono({ plantilla, plan, ymd: '2026-12-25' }),
  [],
);
assert.deepEqual(
  clavesDescansoPlanBono({ plantilla, plan: null, ymd: '2026-12-26' }),
  [],
);

// Override de esa semana: el descanso pasa al viernes 25.
const lunes = claveLunesSemana('2026-12-26');
const movido = moverCeldaSemana(plan, lunes, filaKathara, 6, filaKathara, 5);
assert.deepEqual(
  clavesDescansoPlanBono({ plantilla, plan: movido, ymd: '2026-12-26' }),
  [],
);
assert.deepEqual(
  clavesDescansoPlanBono({ plantilla, plan: movido, ymd: '2026-12-25' }),
  ['id:1'],
);

console.log('bonosDescanso.test.mjs ok');
