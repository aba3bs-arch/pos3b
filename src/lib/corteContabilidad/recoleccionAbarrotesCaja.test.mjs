import assert from 'node:assert/strict';
import {
  calcularAbarrotes,
  estadoSiRecoleccionAbarrotesNoAplicada,
  estadoTrasRecoleccionAbarrotes,
} from './calc.js';

// 3B2: recolectó la caja anterior 6983 con venta en vivo 2097.
// Tras recolectar, caja anterior queda en 0 y la caja actual es solo la venta en vivo.
{
  const antes = {
    caja_anterior: 6983,
    venta: 2097,
    tarjeta: 0,
    recoleccion: 6983,
  };
  const calcAntes = calcularAbarrotes(antes, []);
  assert.equal(calcAntes.cajaActual, 2097);

  const despues = estadoTrasRecoleccionAbarrotes(antes, 6983);
  assert.equal(despues.caja_anterior, 0);
  assert.equal(despues.recoleccion, 0);
  assert.equal(despues.venta, 2097);
  const calcDespues = calcularAbarrotes(despues, []);
  assert.equal(calcDespues.cajaActual, 2097);
}

// Fusión: recolectó 9162. El abierto no puede seguir con esa caja anterior.
{
  const stale = {
    folio: 'AB-316',
    caja_anterior: 9162,
    venta: 549,
    tarjeta: 38,
    recoleccion: '9162',
  };
  const rec = {
    folio: 'REC-AB-316',
    turno: 'RECOLECCION',
    caja_actual: 196,
    detalle: {
      tipo_cierre: 'recoleccion',
      caja_anterior: 9162,
      recoleccion: 9162,
    },
  };
  const calcStale = calcularAbarrotes(stale, []);
  assert.equal(calcStale.cajaActual, 511);

  const fixed = estadoSiRecoleccionAbarrotesNoAplicada(stale, rec);
  assert.equal(fixed.caja_anterior, 0);
  assert.equal(fixed.recoleccion, 0);
  assert.equal(fixed.venta, 549);
  const calcFixed = calcularAbarrotes(fixed, []);
  assert.equal(calcFixed.cajaActual, 511);

  // Ya aplicada: no volver a restar.
  assert.equal(estadoSiRecoleccionAbarrotesNoAplicada(fixed, rec), null);
}

// 3B6: recolectó 9179 y el abierto siguió con esa caja. El 9 del campo no es otra recolección.
{
  const stale = {
    folio: 'AB-305',
    caja_anterior: 9179,
    venta: 1502,
    tarjeta: 0,
    recoleccion: '9',
  };
  const rec = {
    folio: 'REC-AB-305',
    turno: 'RECOLECCION',
    detalle: { tipo_cierre: 'recoleccion', caja_anterior: 9179, recoleccion: 9179 },
  };
  const fixed = estadoSiRecoleccionAbarrotesNoAplicada(stale, rec);
  assert.equal(fixed.caja_anterior, 0);
  assert.equal(fixed.recoleccion, 0);
  const calc = calcularAbarrotes(fixed, [{ monto: 50, estado_aprobacion: 'aprobado' }]);
  assert.equal(calc.cajaActual, 1452);
}

// Si ya cerraron el folio, la recolección vieja no pisa la caja nueva.
{
  const abierto = { folio: 'AB-317', caja_anterior: 511, venta: 20, recoleccion: 0 };
  const rec = {
    folio: 'REC-AB-316',
    turno: 'RECOLECCION',
    detalle: { tipo_cierre: 'recoleccion', caja_anterior: 9162, recoleccion: 9162 },
  };
  assert.equal(estadoSiRecoleccionAbarrotesNoAplicada(abierto, rec), null);
}

// 3B5: caja anterior 4250.01, recolección 4250, venta 1228, tarjeta 750.
{
  const despues = estadoTrasRecoleccionAbarrotes({
    caja_anterior: 4250.01,
    venta: 1228,
    tarjeta: 750,
    recoleccion: '4250',
  }, 4250);
  assert.equal(despues.caja_anterior, 0.01);
  const calc = calcularAbarrotes(despues, []);
  assert.equal(calc.cajaActual, 478.01);
}

// Recolección parcial: el remanente de caja anterior se queda, la venta en vivo no se duplica.
{
  const despues = estadoTrasRecoleccionAbarrotes({
    caja_anterior: 7789,
    venta: 139,
    tarjeta: 0,
    recoleccion: 5559,
  }, 5559);
  assert.equal(despues.caja_anterior, 2230);
  const calc = calcularAbarrotes(despues, [{ monto: 2230, estado_aprobacion: 'aprobado' }]);
  assert.equal(calc.cajaActual, 139);
}

console.log('recoleccionAbarrotesCaja: ok');
