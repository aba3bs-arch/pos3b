import assert from 'node:assert/strict';
import {
  ctPuedeSerSolicitado,
  colorDisponibilidadCt,
  estadoDisponibilidadCt,
  etiquetaDisponibilidadCt,
  fechasOcupadasCt,
  ctPuedeSolicitarseEnFecha,
  ctPuedeCubrirSucursal,
  ctPuedeCubrirTurno,
  ctPuedeCubrirEn,
  ctPuedeCubrirDia,
  ctDiasHabilitados,
  etiquetaDiasCt,
  extrasTrasLiberarCumplirCt,
  etiquetaCatalogoDisponibilidadCt,
  fmtFechaOcupacionCt,
} from './cubreSolicitudes.js';

assert.equal(estadoDisponibilidadCt({ estado: 'baja' }), 'baja');
assert.equal(
  estadoDisponibilidadCt({
    id: '1',
    estado: 'activo',
    extras: { ct_hold_until: new Date(Date.now() + 86400000).toISOString() },
  }),
  'hold',
);
assert.equal(
  estadoDisponibilidadCt({
    id: '1',
    estado: 'activo',
    extras: { ct_disponibilidad: 'no_disponible' },
  }),
  'no_disponible',
);
assert.equal(
  estadoDisponibilidadCt({ id: '1', estado: 'activo', extras: {} }, [
    { ct_rh_id: '1', estado: 'aceptada', fecha: '2026-09-15' },
  ]),
  'cubriendo',
);
assert.equal(estadoDisponibilidadCt({ id: '2', estado: 'activo', extras: {} }, []), 'disponible');

// Con fecha: solo bloquea el mismo día
assert.equal(
  estadoDisponibilidadCt(
    { id: '1', estado: 'activo', extras: {} },
    [{ ct_rh_id: '1', estado: 'aceptada', fecha: '2026-09-15' }],
    { fecha: '2026-09-16' },
  ),
  'disponible',
);
assert.equal(
  estadoDisponibilidadCt(
    { id: '1', estado: 'activo', extras: {} },
    [{ ct_rh_id: '1', estado: 'solicitada', fecha: '2026-09-15' }],
    { fecha: '2026-09-15' },
  ),
  'cubriendo',
);

assert.deepEqual(
  fechasOcupadasCt('1', [
    { ct_rh_id: '1', estado: 'aceptada', fecha: '2026-09-16' },
    { ct_rh_id: '1', estado: 'solicitada', fecha: '2026-09-15' },
    { ct_rh_id: '1', estado: 'cancelada', fecha: '2026-09-14' },
    { ct_rh_id: '2', estado: 'aceptada', fecha: '2026-09-17' },
  ]),
  ['2026-09-15', '2026-09-16'],
);

assert.equal(
  ctPuedeSolicitarseEnFecha(
    { id: '1', estado: 'activo', extras: {} },
    [{ ct_rh_id: '1', estado: 'aceptada', fecha: '2026-09-15' }],
    '2026-09-16',
  ),
  true,
);
assert.equal(
  ctPuedeSolicitarseEnFecha(
    { id: '1', estado: 'activo', extras: {} },
    [{ ct_rh_id: '1', estado: 'aceptada', fecha: '2026-09-15' }],
    '2026-09-15',
  ),
  false,
);
assert.equal(
  ctPuedeSolicitarseEnFecha(
    {
      disponibilidad: 'cubriendo',
      fechas_ocupadas: ['2026-09-15'],
    },
    [],
    '2026-09-16',
  ),
  true,
);
assert.equal(
  ctPuedeSolicitarseEnFecha(
    { disponibilidad: 'hold', fechas_ocupadas: [] },
    [],
    '2026-09-16',
  ),
  false,
);

assert.equal(ctPuedeSerSolicitado('disponible'), true);
assert.equal(ctPuedeSerSolicitado('hold'), false);
assert.equal(colorDisponibilidadCt('disponible'), '#2e7d32');
assert.equal(colorDisponibilidadCt('cubriendo'), '#c62828');
assert.match(etiquetaDisponibilidadCt('hold'), /Hold/i);

assert.equal(ctPuedeCubrirSucursal({}, 'FUSION'), true);
assert.equal(ctPuedeCubrirSucursal({ ct_sucursales: ['FUSION', '3B2'] }, '3B5'), false);
assert.equal(ctPuedeCubrirSucursal({ ct_sucursales: ['FUSION'] }, 'FUSION'), true);
assert.equal(ctPuedeCubrirTurno({}, 'nocturno'), true);
assert.equal(ctPuedeCubrirTurno({ ct_solo_dia: true }, 'nocturno'), false);
assert.equal(ctPuedeCubrirTurno({ ct_solo_dia: true }, 'diurno'), true);
assert.equal(ctPuedeCubrirEn({ ct_sucursales: ['3B2'], ct_solo_dia: true }, { sucursal_id: '3B2', turno_id: 'diurno' }), true);
assert.equal(ctPuedeCubrirEn({ ct_sucursales: ['3B2'], ct_solo_dia: true }, { sucursal_id: '3B2', turno_id: 'nocturno' }), false);

// Días de la semana: 2026-09-16 = miércoles (3)
assert.equal(ctDiasHabilitados({}), null);
assert.deepEqual(ctDiasHabilitados({ ct_dias: [1, 3, 5] }), [1, 3, 5]);
assert.equal(ctPuedeCubrirDia({}, '2026-09-16'), true);
assert.equal(ctPuedeCubrirDia({ ct_dias: [1, 3, 5] }, '2026-09-16'), true); // mié
assert.equal(ctPuedeCubrirDia({ ct_dias: [1, 3, 5] }, '2026-09-15'), false); // mar
assert.equal(ctPuedeCubrirDia({ ct_dias: [0, 6] }, '2026-09-20'), true); // dom
assert.equal(ctPuedeCubrirDia({ ct_dias: [] }, '2026-09-16'), false);
assert.equal(
  estadoDisponibilidadCt(
    { id: '9', estado: 'activo', extras: { ct_dias: [1, 2, 4, 5] } },
    [],
    { fecha: '2026-09-16' },
  ),
  'no_disponible',
);
assert.equal(
  estadoDisponibilidadCt(
    { id: '9', estado: 'activo', extras: { ct_dias: [1, 2, 3, 4, 5] } },
    [],
    { fecha: '2026-09-16' },
  ),
  'disponible',
);
assert.equal(
  ctPuedeCubrirEn(
    { ct_dias: [6, 0] },
    { fecha: '2026-09-16' },
  ),
  false,
);
assert.match(etiquetaDiasCt({ ct_dias: [1, 3] }), /Lun/);
assert.match(etiquetaDiasCt({ ct_dias: [1, 3] }), /Mié/);
assert.equal(etiquetaDiasCt({}), 'Todos los días');

// Cumplida / evaluada: ese día ya no ocupa; se puede pedir otro turno.
assert.deepEqual(
  fechasOcupadasCt('1', [
    { ct_rh_id: '1', estado: 'cumplida', fecha: '2026-11-28' },
    { ct_rh_id: '1', estado: 'aceptada', fecha: '2026-11-29' },
  ]),
  ['2026-11-29'],
);
assert.equal(
  estadoDisponibilidadCt(
    { id: '1', estado: 'activo', extras: {} },
    [{ ct_rh_id: '1', estado: 'cumplida', fecha: '2026-11-28' }],
    { fecha: '2026-11-28' },
  ),
  'disponible',
);
assert.equal(
  ctPuedeSolicitarseEnFecha(
    { id: '1', estado: 'activo', extras: {} },
    [{ ct_rh_id: '1', estado: 'cumplida', fecha: '2026-11-28' }],
    '2026-11-28',
  ),
  true,
);

const libManual = extrasTrasLiberarCumplirCt({ ct_disponibilidad: 'no_disponible' });
assert.equal(libManual.changed, true);
assert.equal(libManual.extras.ct_disponibilidad, 'disponible');

const libHold = extrasTrasLiberarCumplirCt({
  ct_disponibilidad: 'no_disponible',
  ct_hold_until: new Date(Date.now() + 86400000).toISOString(),
});
assert.equal(libHold.changed, false);
assert.equal(libHold.skipped, 'hold_activo');

// Catálogo: semáforo por día (caso SAMUEL — cumplida ayer no debe pintar rojo hoy)
assert.equal(fmtFechaOcupacionCt('2026-11-28'), '28/11');
assert.equal(
  etiquetaCatalogoDisponibilidadCt('disponible', ['2026-11-30'], '2026-11-29'),
  'Disponible · cubre 30/11',
);
assert.equal(
  etiquetaCatalogoDisponibilidadCt('cubriendo', ['2026-11-29'], '2026-11-29'),
  'Cubriendo · 29/11',
);
assert.equal(
  estadoDisponibilidadCt(
    { id: 'sam', estado: 'activo', extras: {} },
    [{ ct_rh_id: 'sam', estado: 'aceptada', fecha: '2026-11-30' }],
    { fecha: '2026-11-29' },
  ),
  'disponible',
  'cobertura en otro día no bloquea el catálogo de hoy',
);

console.log('cubreSolicitudes.test.mjs ok');
