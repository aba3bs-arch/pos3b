/**
 * PIN temporal CT debe poder armar un empleado de Reloj (entrada/salida).
 * node src/lib/cubreSolicitudes.pinTemporalChecador.test.mjs
 */
import assert from 'node:assert/strict';
import { construirUsuarioDesdeSolicitudCt, pinTemporalCtActivo } from './cubreSolicitudes.js';

const solicitud = {
  id: 'sol-1',
  estado: 'aceptada',
  pin_temporal: '1256',
  sucursal_id: '3B6',
  fecha: '2026-11-29',
  ct_nombre: 'Samuel CT',
  ct_telefono: '6621234567',
  turno_id: 'nocturno',
  turno_etiqueta: 'Turno nocturno',
  pin_valido_desde: '2026-11-29T00:00:00.000Z',
  pin_valido_hasta: '2026-11-30T14:00:00.000Z',
};

const ahora = new Date('2026-11-30T05:30:00.000Z'); // ~22:30 Hermosillo día cobertura
assert.equal(pinTemporalCtActivo(solicitud, ahora), true, 'PIN temporal activo en ventana');

const u = construirUsuarioDesdeSolicitudCt(solicitud);
assert.equal(u.esCubreTurno, true);
assert.equal(u.nombre, 'Samuel CT');
assert.equal(u.cubreSolicitudId, 'sol-1');
assert.ok(!u.id, 'CT temporal no usa usuarios.id');

// Empleado que armaría el Reloj
const empleadoReloj = {
  id: null,
  nombre: u.nombre,
  rol: u.rol || 'Cajero',
  sucursal_id: u.sucursal_id,
  esCubreTurno: true,
  cubreSolicitudId: u.cubreSolicitudId,
};
assert.equal(`${empleadoReloj.nombre} (cubre turno)`, 'Samuel CT (cubre turno)');

console.log('cubreSolicitudes.pinTemporalChecador.test.mjs ok');
