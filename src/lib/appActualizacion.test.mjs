import assert from 'node:assert/strict';
import test from 'node:test';
import { decidirActualizacion } from './appActualizacion.js';

const base = {
  buildLocal: 'aaa',
  buildRemoto: 'bbb',
  buildLiberado: '',
  sinLiberacion: false,
  esPrincipal: false,
  cobroEnCurso: false,
  enDesarrollo: false,
};

test('sin build remoto no hace nada', () => {
  assert.equal(decidirActualizacion({ ...base, buildRemoto: '' }).accion, 'nada');
});

test('ya está en el build nuevo', () => {
  assert.equal(decidirActualizacion({ ...base, buildLocal: 'bbb', buildRemoto: 'bbb' }).accion, 'nada');
});

test('en desarrollo no recarga solo', () => {
  assert.equal(decidirActualizacion({ ...base, enDesarrollo: true, buildLiberado: 'bbb' }).accion, 'nada');
});

test('el administrador principal es quien suelta la versión', () => {
  assert.equal(decidirActualizacion({ ...base, esPrincipal: true }).accion, 'pedir_aplicar');
});

test('la sucursal espera a que el principal la suelte', () => {
  assert.equal(decidirActualizacion(base).accion, 'esperar_principal');
});

test('un administrador que no es el principal también espera', () => {
  assert.equal(decidirActualizacion({ ...base, esPrincipal: false }).accion, 'esperar_principal');
});

test('sin tabla de liberación nadie entra solo', () => {
  assert.equal(decidirActualizacion({ ...base, sinLiberacion: true }).accion, 'esperar_principal');
  assert.equal(
    decidirActualizacion({ ...base, sinLiberacion: true, esPrincipal: true }).accion,
    'pedir_aplicar',
  );
});

test('ya suelta: la sucursal entra sola', () => {
  assert.equal(decidirActualizacion({ ...base, buildLiberado: 'bbb' }).accion, 'aplicar');
});

test('ya suelta: si están cobrando, espera a que terminen', () => {
  assert.equal(
    decidirActualizacion({ ...base, buildLiberado: 'bbb', cobroEnCurso: true }).accion,
    'esperar_cobro',
  );
});

test('ya suelta: los demás administradores entran solos', () => {
  assert.equal(
    decidirActualizacion({ ...base, buildLiberado: 'bbb', esPrincipal: true }).accion,
    'aplicar',
  );
});
