/**
 * Costo por pieza desde el valor del ticket (Coca-Cola, Pepsi, Bimbo).
 * El cajero captura cantidad recibida + monto del producto en el ticket;
 * costo unitario = valor_ticket ÷ piezas.
 */

import { esSodaPepsiOCoca } from './empaqueSoda.js';

function blobProductoProveedor(producto, proveedorNombre = '') {
  return `${producto?.nombre || ''} ${producto?.marca || ''} ${producto?.descripcion || ''} ${producto?.cat || ''} ${producto?.categoria || ''} ${proveedorNombre || ''}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/** ¿Proveedor típico de pan / pastelitos Bimbo? */
export function esProveedorBimbo(nombre) {
  const n = String(nombre || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return /\bbimbo\b/.test(n);
}

/** ¿Proveedor Coca-Cola / Pepsi (refresco)? */
export function esProveedorSodaCocaPepsi(nombre) {
  const n = String(nombre || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (/\bpepsi\b|\bpepsico\b/.test(n)) return true;
  if (/\bcoca[\s-]?cola\b|\bcoke\b/.test(n)) return true;
  if (/\bcoca\b/.test(n) && !/\bcacao\b/.test(n)) return true;
  return false;
}

/**
 * Productos donde el cajero puede capturar valor de ticket → costo unitario.
 * Solo Coca-Cola, Pepsi y Bimbo (sin mixtos / Big C Frut).
 */
export function esProductoCostoTicket(producto, proveedorNombre = '') {
  if (!producto && !proveedorNombre) return false;
  const blob = blobProductoProveedor(producto || {}, proveedorNombre);

  if (/\bbimbo\b/.test(blob)) return true;
  if (esSodaPepsiOCoca(producto)) return true;
  if (/\bpepsi\b/.test(blob)) return true;
  if (/\bcoca[\s-]?cola\b|\bcoke\b/.test(blob)) return true;
  if (/\bcoca\b/.test(blob) && /(cola|refresco|soda|lt|l\b|ml)/.test(blob)) return true;

  // Todo el catálogo ligado a ese proveedor
  if (esProveedorBimbo(proveedorNombre) || esProveedorSodaCocaPepsi(proveedorNombre)) return true;

  return false;
}

/** Redondeo a pesos enteros (MXN). */
export function redondearCostoUnitario(n) {
  const x = Number(n);
  if (!Number.isFinite(x)) return 0;
  return Math.round(x);
}

/**
 * Costo por pieza = valor del ticket ÷ cantidad de piezas recibidas.
 * Queda en pesos enteros (ej. 90÷12 → 8).
 * @returns {number|null} null si no se puede calcular
 */
export function costoUnitarioDesdeValorTicket(valorTicket, cantidadPiezas) {
  const valor = Number(String(valorTicket ?? '').replace(',', '.'));
  const qty = Math.floor(Number(cantidadPiezas) || 0);
  if (!(valor > 0) || !(qty > 0)) return null;
  return redondearCostoUnitario(valor / qty);
}

/**
 * Piezas a usar para el prorrateo según el modo de Compras.
 * - Recepción: qty_recibido
 * - Entrega directa: qty_pedido (cantidad entregada)
 * - Pedido (armado): no aplica ticket aún → 0
 */
export function cantidadParaCostoTicket(linea, { modoRecepcion = false, modoEntregaDirecta = false } = {}) {
  if (modoRecepcion) return Math.max(0, Math.floor(Number(linea?.qty_recibido) || 0));
  if (modoEntregaDirecta) return Math.max(0, Math.floor(Number(linea?.qty_pedido) || 0));
  return 0;
}

/**
 * Aplica patch a una línea y, si usa costo por ticket, recalcula costo_est.
 */
export function aplicarPatchLineaCostoTicket(linea, patch, modos = {}) {
  const next = { ...linea, ...patch };
  if (!next.usa_costo_ticket) return next;

  const qty = cantidadParaCostoTicket(next, modos);
  const unit = costoUnitarioDesdeValorTicket(next.valor_ticket, qty);
  if (unit != null) next.costo_est = unit;
  return next;
}
