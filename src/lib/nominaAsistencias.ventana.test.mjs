/**
 * La nómina pide checadas con hora de Sonora, no como UTC.
 * Ejecutar: node src/lib/nominaAsistencias.ventana.test.mjs
 */
import assert from 'node:assert/strict';
import { ventanaAsistenciasNominaIso } from './nominaAsistencias.js';

const v = ventanaAsistenciasNominaIso('2026-12-12', '2026-12-18');
assert.equal(v.iniTs, '2026-12-12T00:00:00-07:00');
// Viernes 23:59:59 Sonora + 18 h para la salida del nocturno.
assert.equal(v.finTs, '2026-12-20T00:59:59.000Z');

// Una salida del viernes 18 a las 17:30 Sonora (00:30 UTC del sábado) queda dentro.
const salidaViernes = '2026-12-19T00:30:00.000Z';
assert.ok(salidaViernes >= new Date(v.iniTs).toISOString());
assert.ok(salidaViernes <= v.finTs);

// El inicio no incluye la noche del viernes anterior (11 dic 18:00 Sonora = 12 dic 01:00 UTC).
const nocheViernesAnterior = '2026-12-12T01:00:00.000Z';
assert.ok(nocheViernesAnterior < new Date(v.iniTs).toISOString());

console.log('nominaAsistencias.ventana.test.mjs OK');
