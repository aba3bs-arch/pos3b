import assert from 'node:assert/strict';
import {
  horaEnTurno,
  puedeGuardarCorteTrasFinTurno,
  sugerirTurnoParaCorte,
  turnoActual,
  turnoConTolerancia,
  turnoYaTermino,
  usuarioAutorizadoCorte,
} from './turnos.js';

const diurno = { id: 'diurno', nombre: 'Turno diurno', hora_inicio: '07:00', hora_fin: '19:00' };
const nocturno = { id: 'nocturno', nombre: 'Turno nocturno', hora_inicio: '19:00', hora_fin: '07:00' };
const list = [diurno, nocturno];

function at(h, m = 0) {
  // Fecha local fija; horaEnTurno usa America/Hermosillo (mismo offset que Sonora = UTC-7 sin DST)
  return new Date(Date.UTC(2026, 7, 22, h + 7, m, 0));
}

// Horario actual define el turno en curso
assert.equal(turnoActual(list, at(10)).id, 'diurno');
assert.equal(turnoActual(list, at(20)).id, 'nocturno');
assert.equal(turnoActual(list, at(3)).id, 'nocturno');
assert.equal(turnoActual(list, at(7)).id, 'diurno');

// Tolerancia: 30 min después del fin del nocturno (07:00) → hasta 07:30
{
  const tol = { minutos_antes: 30, minutos_despues_fin: 30 };
  const ventana = turnoConTolerancia(nocturno, tol);
  assert.equal(ventana.hora_inicio, '18:30');
  assert.equal(ventana.hora_fin, '07:30');
  assert.equal(horaEnTurno(ventana, at(7, 15)), true);
  assert.equal(horaEnTurno(ventana, at(7, 45)), false);
}

// Sugerencia: de día sin entrega → diurno en curso (aún no se puede guardar)
{
  const s = sugerirTurnoParaCorte(list, at(10), {
    user: { rol: 'Cajero', turno_id: 'diurno' },
  });
  assert.equal(s.turno.id, 'diurno');
  assert.equal(s.motivo, 'actual');
}

// Fin de turno: diurno a las 10 aún no termina; a las 20 ya sí
assert.equal(turnoYaTermino(diurno, at(10)), false);
assert.equal(turnoYaTermino(diurno, at(20)), true);
assert.equal(turnoYaTermino(nocturno, at(20)), false);
assert.equal(turnoYaTermino(nocturno, at(8)), true);

// Cajero no guarda hasta que termine; admin sí
assert.equal(puedeGuardarCorteTrasFinTurno({ rol: 'Cajero' }, diurno, at(10)).ok, false);
assert.equal(puedeGuardarCorteTrasFinTurno({ rol: 'Cajero' }, diurno, at(20)).ok, true);
assert.equal(puedeGuardarCorteTrasFinTurno({ rol: 'Administrador' }, diurno, at(10)).ok, true);

// Cajero nocturno aún en tolerancia post-cierre → sugiere entrega (su turno)
{
  const s = sugerirTurnoParaCorte(list, at(7, 15), {
    user: { rol: 'Cajero', turno_id: 'nocturno' },
    tolerancia: { minutos_antes: 30, minutos_despues_fin: 30 },
  });
  assert.equal(s.turno.id, 'nocturno');
  assert.equal(s.motivo, 'entrega');
}

// Pasada la tolerancia: sigue el pendiente de entrega (nocturno) para poder guardar el corte
{
  const s = sugerirTurnoParaCorte(list, at(8, 0), {
    user: { rol: 'Cajero', turno_id: 'nocturno' },
    tolerancia: { minutos_antes: 30, minutos_despues_fin: 30 },
  });
  assert.equal(s.turno.id, 'nocturno');
  assert.equal(s.motivo, 'entrega');
}

// Saliente ya con corte de caja: supervisor/cajero ven el en curso (no pegar «se entrega»).
{
  const s = sugerirTurnoParaCorte(list, at(10), {
    user: { rol: 'Administrador', turno_id: 'diurno' },
    entregaYaCortada: true,
  });
  assert.equal(s.turno.id, 'diurno');
  assert.equal(s.motivo, 'actual');
}
{
  const s = sugerirTurnoParaCorte(list, at(10), {
    user: { rol: 'Cajero', turno_id: 'nocturno' },
    entregaYaCortada: true,
  });
  assert.equal(s.turno.id, 'diurno');
  assert.equal(s.motivo, 'actual');
}

const ct = { rol: 'Cajero', esCubreTurno: true, turno_id: 'diurno', nombre: 'Ana Lopez' };
assert.equal(usuarioAutorizadoCorte(ct, diurno, at(10), { turnos: list }).ok, true);
assert.equal(
  usuarioAutorizadoCorte({ rol: 'Cajero', esCubreTurno: true, turno_id: null, nombre: 'Ana Lopez' }, diurno, at(10), { turnos: list }).ok,
  true,
);
assert.equal(usuarioAutorizadoCorte({ rol: 'Cajero', turno_id: null }, diurno, at(10), { turnos: list }).ok, false);
assert.equal(
  usuarioAutorizadoCorte({ rol: 'Cajero', esCubreTurno: true, turno_id: 'nocturno', nombre: 'Ana Lopez' }, diurno, at(10), { turnos: list }).ok,
  false,
);

console.log('turnos.corte.test.mjs ok');
