import assert from 'node:assert/strict';
import {
  agruparHistorialPorEmpleadoYTurno,
  claveEmpleadoMarcaje,
  duracionBloqueHoras,
  etiquetaEstadoBloque,
} from './historialChecador.js';

const L = (d, h, m = 0) => new Date(2026, 11, d, h, m).toISOString();

assert.equal(claveEmpleadoMarcaje({ usuario_id: 7, nombre: 'lucia sombra' }), 'id:7');
assert.equal(claveEmpleadoMarcaje({ nombre: 'Lucia Sombra' }), 'nom:lucia sombra');

const marcajes = [
  { id: 'l-sal-19', nombre: 'lucia sombra', tipo: 'SALIDA', created_at: L(19, 7, 22) },
  { id: 's-ent-19', nombre: 'Sandra Lourdes Martinez Galindo', tipo: 'ENTRADA', created_at: L(19, 7, 22) },
  { id: 's-sal-18', nombre: 'Sandra Lourdes Martinez Galindo', tipo: 'SALIDA', created_at: L(18, 19, 22) },
  { id: 'l-ent-18n', nombre: 'lucia sombra', tipo: 'ENTRADA', created_at: L(18, 19, 12) },
  { id: 'l-sal-18', nombre: 'lucia sombra', tipo: 'SALIDA', created_at: L(18, 7, 23) },
  { id: 's-ent-18', nombre: 'Sandra Lourdes Martinez Galindo', tipo: 'ENTRADA', created_at: L(18, 7, 0) },
  { id: 's-sal-17', nombre: 'Sandra Lourdes Martinez Galindo', tipo: 'SALIDA', created_at: L(17, 19, 14) },
  { id: 'l-ent-17n', nombre: 'lucia sombra', tipo: 'ENTRADA', created_at: L(17, 19, 4) },
  { id: 'l-sal-17', nombre: 'lucia sombra', tipo: 'SALIDA', created_at: L(17, 8, 8) },
];

const grupos = agruparHistorialPorEmpleadoYTurno(marcajes);
assert.equal(grupos.length, 2, 'un grupo por empleado');

const lucia = grupos.find((g) => g.nombre === 'lucia sombra');
const sandra = grupos.find((g) => g.nombre === 'Sandra Lourdes Martinez Galindo');
assert.ok(lucia && sandra);

const luciaNoche18 = lucia.bloques.find((b) => b.entrada?.id === 'l-ent-18n');
assert.equal(luciaNoche18.estado, 'cumplido');
assert.equal(luciaNoche18.salida.id, 'l-sal-19', 'la salida de madrugada cierra el nocturno del día anterior');
assert.equal(luciaNoche18.dia, '2026-12-18');

const luciaNoche17 = lucia.bloques.find((b) => b.entrada?.id === 'l-ent-17n');
assert.equal(luciaNoche17.salida.id, 'l-sal-18');
assert.equal(lucia.bloques.find((b) => b.salida?.id === 'l-sal-17')?.estado, 'sin_entrada');

const sandraDia18 = sandra.bloques.find((b) => b.entrada?.id === 's-ent-18');
assert.equal(sandraDia18.estado, 'cumplido');
assert.equal(sandraDia18.salida.id, 's-sal-18', 'la salida de las 19:22 cierra el diurno, no abre otro turno');
assert.equal(sandra.bloques.find((b) => b.entrada?.id === 's-ent-19')?.estado, 'sin_salida');
assert.equal(sandra.cumplidos, 1);
assert.equal(sandra.incompletos, 2);

assert.equal(etiquetaEstadoBloque('cumplido'), 'Cumplido');
assert.equal(etiquetaEstadoBloque('sin_salida'), 'Falta salida');
assert.match(duracionBloqueHoras(sandraDia18), /^12 h/);

const desde = new Date(2026, 11, 18, 0, 0, 0);
const hasta = new Date(2026, 11, 18, 23, 59, 59, 999);
const solo18 = agruparHistorialPorEmpleadoYTurno(marcajes, { desde, hasta });
const lucia18 = solo18.find((g) => g.nombre === 'lucia sombra');
assert.ok(lucia18.bloques.some((b) => b.entrada?.id === 'l-ent-18n' && b.salida?.id === 'l-sal-19'));
assert.ok(lucia18.bloques.some((b) => b.entrada?.id === 'l-ent-17n' && b.salida?.id === 'l-sal-18'));

console.log('historialChecador.test.mjs ok');
