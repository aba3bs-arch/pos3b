import assert from 'node:assert/strict';
import test from 'node:test';
import { fechaCorteSugerida, fechaCorteTurnoAEntregar } from './corteCaja.js';

const diurno = { id: 'diurno', nombre: 'Turno diurno', hora_inicio: '07:00', hora_fin: '19:00' };
const nocturno = { id: 'nocturno', nombre: 'Turno nocturno', hora_inicio: '19:00', hora_fin: '07:00' };

/** Fecha fija en America/Hermosillo vía UTC offset aproximado (−7). */
function atNogales(ymd, hh, mm = 0) {
  // Construye un Instant que en TZ_CAJA (Hermosillo, sin DST) sea ymd hh:mm.
  return new Date(`${ymd}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00-07:00`);
}

test('nocturno: fechaCorteSugerida en madrugada = día de inicio', () => {
  assert.equal(fechaCorteSugerida(nocturno, atNogales('2026-12-18', 1, 0)), '2026-12-17');
  assert.equal(fechaCorteSugerida(nocturno, atNogales('2026-12-17', 20, 0)), '2026-12-17');
});

test('diurno a entregar en madrugada del nocturno = ayer (no hoy)', () => {
  // 01:00 del 18: el diurno que se entrega es el del 17.
  assert.equal(
    fechaCorteTurnoAEntregar(diurno, nocturno, atNogales('2026-12-18', 1, 0)),
    '2026-12-17',
  );
  assert.equal(
    fechaCorteTurnoAEntregar(diurno, nocturno, atNogales('2026-12-18', 6, 30)),
    '2026-12-17',
  );
});

test('diurno a entregar en la noche (antes de medianoche) = hoy', () => {
  assert.equal(
    fechaCorteTurnoAEntregar(diurno, nocturno, atNogales('2026-12-17', 20, 0)),
    '2026-12-17',
  );
});

test('nocturno a entregar durante diurno = ayer (inicio del nocturno)', () => {
  assert.equal(
    fechaCorteTurnoAEntregar(nocturno, diurno, atNogales('2026-12-18', 10, 0)),
    '2026-12-17',
  );
});
