import assert from 'node:assert/strict';
import {
  ESTADO_ABB_FJBB,
  darVistoBuenoPrestamo,
  desaprobarPrestamoPorEvaluacion,
  etiquetaMovimientoFondo,
  prestamoEstaRecordado,
  puedeAutorizarPrestamoAbbFjbb,
  puedeDarVistoBuenoPrestamo,
  puedeDesembolsarPrestamo,
  recordarPrestamo,
  resumenFondoPrestamos,
} from './fondoPrestamos.js';

const gerente = { nombre: 'Andrés Marrero', rol: 'Gerente' };
const principal = { nombre: 'Administrador principal', rol: 'Administrador', es_admin_principal: true };
const abb = { nombre: 'Antonio', rol: 'Administrador' };
const fjbb = { nombre: 'Francisco', rol: 'Administrador' };
const jlbb = { nombre: 'José Luis', rol: 'Administrador' };
const cajero = { nombre: 'Juan', rol: 'Cajero' };

assert.equal(puedeDarVistoBuenoPrestamo(gerente), true);
assert.equal(puedeDarVistoBuenoPrestamo(principal), true);
assert.equal(puedeDarVistoBuenoPrestamo(abb), false);
assert.equal(puedeDarVistoBuenoPrestamo(cajero), false);

assert.equal(puedeAutorizarPrestamoAbbFjbb(abb), true);
assert.equal(puedeAutorizarPrestamoAbbFjbb(fjbb), true);
assert.equal(puedeAutorizarPrestamoAbbFjbb(jlbb), false);
assert.equal(puedeDesembolsarPrestamo(jlbb), true);
assert.equal(puedeDesembolsarPrestamo(abb), false);
assert.equal(puedeDesembolsarPrestamo(gerente), true);
assert.equal(puedeDesembolsarPrestamo(principal), true);

const fondo = resumenFondoPrestamos([
  { tipo: 'capital', monto: 10000 },
  { tipo: 'desembolso', monto: 2000 },
  { tipo: 'reingreso_nomina', monto: 500 },
]);
assert.equal(fondo.capitalAportado, 10000);
assert.equal(fondo.desembolsado, 2000);
assert.equal(fondo.reingresado, 500);
assert.equal(fondo.capital, 8500);

const fondoCobro = resumenFondoPrestamos([
  { tipo: 'capital', monto: 10000 },
  { tipo: 'desembolso', monto: 2000 },
  { tipo: 'reingreso_nomina', monto: 500 },
  { tipo: 'reingreso_cobro', monto: 300 },
]);
assert.equal(fondoCobro.reingresado, 800);
assert.equal(fondoCobro.capital, 8800);
assert.equal(etiquetaMovimientoFondo('reingreso_cobro'), 'Cobro JLBB');
assert.equal(etiquetaMovimientoFondo('reingreso_nomina'), 'Reingreso de nómina');

assert.equal(resumenFondoPrestamos([]).capital, 0);

const mem = {
  valor: '',
  getItem() { return this.valor; },
  setItem(_k, v) { this.valor = v; },
};
const ahora = 1_700_000_000_000;
recordarPrestamo('u1', 'p1', 15, ahora, mem);
assert.equal(prestamoEstaRecordado('u1', 'p1', ahora + 14 * 60 * 1000, mem), true);
assert.equal(prestamoEstaRecordado('u1', 'p1', ahora + 16 * 60 * 1000, mem), false);
assert.equal(prestamoEstaRecordado('u2', 'p1', ahora + 1000, mem), false);

function supabaseFalso(prestamo) {
  const updates = [];
  const chain = (tabla) => {
    const fila = () => (
      tabla === 'prestamos'
        ? { ...prestamo, ...(updates.at(-1)?.estado ? updates.at(-1) : {}) }
        : { id: 'n1', nombre: 'Antonio', activo: true }
    );
    const lista = () => (tabla === 'usuarios' ? [fila()] : [fila()]);
    const q = {
      select() { return q; },
      eq() { return q; },
      in() { return q; },
      is() { return q; },
      order() { return q; },
      limit() { return q; },
      update(patch) {
        if (tabla === 'prestamos') updates.push(patch);
        return q;
      },
      insert() { return q; },
      single: async () => ({ data: fila(), error: null }),
      then(ok, fail) { return Promise.resolve({ data: lista(), error: null }).then(ok, fail); },
    };
    return q;
  };
  return {
    updates,
    from(tabla) { return chain(tabla); },
    functions: { invoke: async () => ({ data: null, error: null }) },
  };
}

const bajo = {
  puntualidad: 'deficiente',
  asistencia: 'deficiente',
  faltantes: 'buena',
  consumo: 'buena',
  operacion: 'buena',
};
const sb = supabaseFalso({
  id: 'p1',
  estado: 'pendiente_visto_bueno',
  nombre_empleado: 'Ana',
  monto_original: 500,
  sucursal_id: '3B3',
});
const des = await desaprobarPrestamoPorEvaluacion(sb, 'p1', {
  user: gerente,
  nombre: 'Andrés Marrero',
  evaluacion: bajo,
});
assert.equal(des.ok, true);
assert.equal(sb.updates[0].estado, 'rechazado');
assert.equal(sb.updates[0].saldo, 0);
assert.equal(sb.updates[0].evaluacion_visto_bueno.porcentaje, 64);

// Con evaluación alta también se puede rechazar (solicitud abierta).
const sb2 = supabaseFalso({
  id: 'p2',
  estado: 'pendiente_visto_bueno',
  nombre_empleado: 'Ana',
  monto_original: 500,
  sucursal_id: '3B3',
});
const alto = await desaprobarPrestamoPorEvaluacion(sb2, 'p2', {
  user: gerente,
  evaluacion: {
    puntualidad: 'excelente',
    asistencia: 'excelente',
    faltantes: 'excelente',
    consumo: 'excelente',
    operacion: 'excelente',
    automatica: true,
  },
});
assert.equal(alto.ok, true);
assert.equal(sb2.updates.at(-1).estado, 'rechazado');
assert.equal(sb2.updates.at(-1).evaluacion_visto_bueno.porcentaje, 100);

// El gerente puede dar visto bueno aunque el % esté bajo el mínimo.
const sb3 = supabaseFalso({
  id: 'p3',
  estado: 'pendiente_visto_bueno',
  nombre_empleado: 'Angela',
  monto_original: 500,
  sucursal_id: '3B3',
});
const override = await darVistoBuenoPrestamo(sb3, 'p3', {
  user: gerente,
  nombre: 'Andrés Marrero',
  evaluacion: bajo,
});
assert.equal(override.ok, true);
assert.equal(sb3.updates.at(-1).estado, ESTADO_ABB_FJBB);
assert.equal(sb3.updates.at(-1).evaluacion_visto_bueno.porcentaje, 64);
assert.equal(sb3.updates.at(-1).evaluacion_visto_bueno.override_bajo_minimo, true);
assert.equal(sb3.updates.at(-1).evaluacion_visto_bueno.override_por, 'Andrés Marrero');

console.log('fondoPrestamos.test.mjs ok');
