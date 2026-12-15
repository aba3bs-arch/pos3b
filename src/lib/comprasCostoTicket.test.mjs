import assert from 'node:assert/strict';
import test from 'node:test';
import {
  aplicarPatchLineaCostoTicket,
  cantidadParaCostoTicket,
  costoUnitarioDesdeValorTicket,
  esProductoCostoTicket,
  esProveedorBimbo,
  esProveedorSodaCocaPepsi,
} from './comprasCostoTicket.js';

test('detecta proveedores Coca / Pepsi / Bimbo', () => {
  assert.equal(esProveedorBimbo('BIMBO'), true);
  assert.equal(esProveedorBimbo('Distribuidora Bimbo Norte'), true);
  assert.equal(esProveedorBimbo('Sabritas'), false);
  assert.equal(esProveedorSodaCocaPepsi('Coca-Cola FEMSA'), true);
  assert.equal(esProveedorSodaCocaPepsi('PEPSI'), true);
  assert.equal(esProveedorSodaCocaPepsi('Big C Frut'), false);
});

test('detecta productos por nombre o por proveedor ligado', () => {
  assert.equal(esProductoCostoTicket({ nombre: 'Coca Cola 600ml' }), true);
  assert.equal(esProductoCostoTicket({ nombre: 'Pepsi 355ml' }), true);
  assert.equal(esProductoCostoTicket({ nombre: 'Pan Blanco Bimbo 680g' }), true);
  assert.equal(esProductoCostoTicket({ nombre: 'Agua Ciel 600ml' }), false);
  assert.equal(esProductoCostoTicket({ nombre: 'Agua Ciel 600ml' }, 'Coca Cola'), true);
  assert.equal(esProductoCostoTicket({ nombre: 'Donitas' }, 'Bimbo'), true);
  assert.equal(esProductoCostoTicket({ nombre: 'Multisabores 235ml' }, 'Big C Frut'), false);
});

test('costo unitario = valor ticket ÷ piezas (enteros)', () => {
  assert.equal(costoUnitarioDesdeValorTicket(90, 12), 8);
  assert.equal(costoUnitarioDesdeValorTicket('180,00', 24), 8);
  assert.equal(costoUnitarioDesdeValorTicket(100, 12), 8);
  assert.equal(costoUnitarioDesdeValorTicket(89, 12), 7);
  assert.equal(costoUnitarioDesdeValorTicket(100, 0), null);
  assert.equal(costoUnitarioDesdeValorTicket(0, 12), null);
});

test('cantidad según modo recepción / directa', () => {
  const linea = { qty_pedido: 24, qty_recibido: 12 };
  assert.equal(cantidadParaCostoTicket(linea, { modoRecepcion: true }), 12);
  assert.equal(cantidadParaCostoTicket(linea, { modoEntregaDirecta: true }), 24);
  assert.equal(cantidadParaCostoTicket(linea, {}), 0);
});

test('patch recalcula costo_est solo con usa_costo_ticket', () => {
  const base = {
    id: '1',
    usa_costo_ticket: true,
    qty_recibido: 0,
    valor_ticket: '',
    costo_est: 8,
  };
  const conValor = aplicarPatchLineaCostoTicket(
    base,
    { valor_ticket: 90, qty_recibido: 12 },
    { modoRecepcion: true },
  );
  assert.equal(conValor.costo_est, 8);

  const sinFlag = aplicarPatchLineaCostoTicket(
    { ...base, usa_costo_ticket: false, costo_est: 8 },
    { valor_ticket: 90, qty_recibido: 12 },
    { modoRecepcion: true },
  );
  assert.equal(sinFlag.costo_est, 8);
});
