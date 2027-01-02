import assert from 'node:assert/strict';
import {
  calcularAbarrotes,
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
