/**
 * Acceso móvil de sucursal: ambos turnos con su PIN fuera de ventana.
 * node src/lib/turnos.movil-ops.test.mjs
 */
import assert from 'node:assert/strict';
import { usuarioAutorizadoLogin } from './turnos.js';

const diurno = { id: 'diurno', nombre: 'Diurno', hora_inicio: '07:00', hora_fin: '19:00' };
const nocturno = { id: 'nocturno', nombre: 'Nocturno', hora_inicio: '19:00', hora_fin: '07:00' };
const turnos = [diurno, nocturno];

/** Mediodía Nogales (fuera de ventana nocturna). 12:00 Hermosillo = 19:00 UTC */
function mediodia() {
  return new Date('2026-09-22T19:00:00.000Z');
}

/** Madrugada (fuera de ventana diurna). 02:00 Hermosillo = 09:00 UTC */
function madrugada() {
  return new Date('2026-09-23T09:00:00.000Z');
}

const cajeroNoche = {
  id: 101,
  nombre: 'Noche Test',
  rol: 'Cajero',
  turno_id: 'nocturno',
  activo: true,
};

const cajeroDia = {
  id: 102,
  nombre: 'Dia Test',
  rol: 'Cajero',
  turno_id: 'diurno',
  activo: true,
};

const fueraEscritorio = usuarioAutorizadoLogin(cajeroNoche, mediodia(), turnos, 'FUSION', { forzarMovil: false });
assert.equal(fueraEscritorio.ok, false, 'escritorio: nocturno bloqueado a mediodía');

const movilNoche = usuarioAutorizadoLogin(cajeroNoche, mediodia(), turnos, 'FUSION', { forzarMovil: true });
assert.equal(movilNoche.ok, true, 'móvil: nocturno puede entrar a mediodía');
assert.equal(movilNoche.accesoMovilOps, true);

const movilDiaFuera = usuarioAutorizadoLogin(cajeroDia, madrugada(), turnos, 'FUSION', { forzarMovil: true });
assert.equal(movilDiaFuera.ok, true, 'móvil: diurno puede entrar de madrugada');
assert.equal(movilDiaFuera.accesoMovilOps, true);

const escritorioDiaFuera = usuarioAutorizadoLogin(cajeroDia, madrugada(), turnos, 'FUSION', { forzarMovil: false });
assert.equal(escritorioDiaFuera.ok, false, 'escritorio: diurno bloqueado de madrugada');

const ventaBloquea = usuarioAutorizadoLogin(cajeroNoche, mediodia(), turnos, 'FUSION', {
  forzarMovil: true,
  exigirVentanaTurno: true,
});
assert.equal(ventaBloquea.ok, false, 'venta en móvil sigue exigiendo ventana');

console.log('turnos.movil-ops.test.mjs ok');
