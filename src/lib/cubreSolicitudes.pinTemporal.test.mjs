import assert from 'node:assert/strict';
import {
  GRACIA_PIN_TEMPORAL_CT_MIN,
  HORA_FIN_NOCTURNO_DEFAULT,
  estimarFinTurnoCt,
  ventanaPinParaFecha,
  pinTemporalCtActivo,
  pinTemporalCtVisible,
  pinValidoHastaEfectivo,
  ymdHermosillo,
  normalizarFechaYmd,
} from './cubreSolicitudes.js';

assert.equal(GRACIA_PIN_TEMPORAL_CT_MIN, 60);
assert.equal(HORA_FIN_NOCTURNO_DEFAULT, '07:00');
assert.equal(normalizarFechaYmd('2026-09-11T00:00:00.000Z'), '2026-09-11');
assert.equal(ymdHermosillo(new Date('2026-09-12T06:30:00.000Z')), '2026-09-11'); // 23:30 Sonora día 11

// Fin de turno anclado a Sonora (-07), no a la zona del proceso.
const finTarde = estimarFinTurnoCt('2026-09-11', 'tarde', 'Tarde');
assert.equal(finTarde.toISOString(), '2026-09-12T05:00:00.000Z'); // 22:00 -07

const v = ventanaPinParaFecha('2026-09-11', 'tarde', 'Tarde');
const hasta = new Date(v.pin_valido_hasta);
assert.equal(hasta.getTime(), finTarde.getTime() + 60 * 60 * 1000);
assert.equal(hasta.toISOString(), '2026-09-12T06:00:00.000Z'); // 23:00 -07

const base = {
  estado: 'aceptada',
  pin_temporal: '4827',
  fecha: '2026-09-11',
  turno_id: 'tarde',
  pin_valido_desde: v.pin_valido_desde,
  pin_valido_hasta: v.pin_valido_hasta,
};

assert.equal(pinTemporalCtActivo(base, new Date('2026-09-11T20:00:00-07:00')), true);
assert.equal(pinTemporalCtVisible(base, new Date('2026-09-11T20:00:00-07:00')), true);
assert.equal(pinTemporalCtActivo(base, new Date('2026-09-11T23:30:00-07:00')), false);
assert.equal(pinTemporalCtVisible(base, new Date('2026-09-11T23:30:00-07:00')), false);
assert.equal(pinTemporalCtActivo({ ...base, estado: 'solicitada' }, new Date('2026-09-11T20:00:00-07:00')), false);
assert.equal(pinTemporalCtActivo({ ...base, pin_temporal: '' }, new Date('2026-09-11T20:00:00-07:00')), false);

// Cumplida con PIN vigente: sigue usable en caja
assert.equal(pinTemporalCtVisible({ ...base, estado: 'cumplida' }, new Date('2026-09-11T20:00:00-07:00')), true);
assert.equal(pinTemporalCtActivo({ ...base, estado: 'cumplida' }, new Date('2026-09-11T20:00:00-07:00')), true);

// Fecha futura: se VE en pantalla (para anotar), pero aún no sirve en caja
const futuro = {
  ...base,
  fecha: '2099-06-01',
  ...ventanaPinParaFecha('2099-06-01', 'tarde', 'Tarde'),
};
assert.equal(pinTemporalCtVisible(futuro, new Date('2026-09-11T12:00:00-07:00')), true);
assert.equal(pinTemporalCtActivo(futuro, new Date('2026-09-11T12:00:00-07:00')), false);

// Nocturno: corte a las 07:00 Sonora (+ gracia → 08:00), no 06:00.
const finNoche = estimarFinTurnoCt('2026-09-11', 'noche', 'Nocturno');
assert.equal(finNoche.toISOString(), '2026-09-12T14:00:00.000Z'); // 07:00 -07 del día 12

const vNoche = ventanaPinParaFecha('2026-09-11', 'nocturno', 'Turno nocturno');
assert.equal(new Date(vNoche.pin_valido_hasta).toISOString(), '2026-09-12T15:00:00.000Z'); // 08:00 -07

// Etiqueta con rango 19:00–07:00
const finRango = estimarFinTurnoCt('2026-09-11', 'nocturno', 'Nocturno 19:00–07:00');
assert.equal(finRango.toISOString(), '2026-09-12T14:00:00.000Z');

// Config explícita de tienda (p. ej. corte 07:00)
const finCfg = estimarFinTurnoCt('2026-09-11', 'nocturno', 'nocturno', {
  turnos: [
    { id: 'diurno', hora_inicio: '07:00', hora_fin: '19:00' },
    { id: 'nocturno', hora_inicio: '19:00', hora_fin: '07:00' },
  ],
});
assert.equal(finCfg.toISOString(), '2026-09-12T14:00:00.000Z');

// PIN guardado con el viejo cierre 06:00 (+60 → 07:00) sigue válido a las 07:15
// porque se recalcula con corte 07:00 (+60 → 08:00).
const pinViejoNoche = {
  estado: 'aceptada',
  pin_temporal: '4827',
  fecha: '2026-09-11',
  turno_id: 'nocturno',
  turno_etiqueta: 'nocturno',
  sucursal_id: '3B2',
  pin_valido_desde: '2026-09-11T07:00:00.000Z',
  // Viejo bug: fin estimado 06:00 + 60 min = 07:00 Sonora
  pin_valido_hasta: '2026-09-12T14:00:00.000Z',
};
const hastaEf = pinValidoHastaEfectivo(pinViejoNoche);
assert.equal(hastaEf.toISOString(), '2026-09-12T15:00:00.000Z'); // 08:00 -07
assert.equal(pinTemporalCtActivo(pinViejoNoche, new Date('2026-09-12T07:15:00-07:00')), true);
assert.equal(pinTemporalCtActivo(pinViejoNoche, new Date('2026-09-12T08:15:00-07:00')), false);

console.log('cubreSolicitudes.pinTemporal.test.mjs ok');
