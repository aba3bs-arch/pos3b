/**
 * Borrador local del pedido / entrega directa en Compras.
 * Sobrevive al cambiar de módulo (App desmonta Compras) y a recargar la caja.
 */

import { normalizarCodigoTienda } from '../constants/sucursales.js';
import {
  borrarCarritoAlmacenado,
  guardarCarritoAlmacenado,
  leerCarritoAlmacenado,
} from './persistenciaCarrito.js';

export const LS_COMPRAS_BORRADOR_PREFIX = 'pos3b_compras_borrador_pedido_';

export function claveBorradorPedidoCompra(sucursal, userId, proveedorId) {
  const s = normalizarCodigoTienda(sucursal) || 'MAIN';
  const u = String(userId || 'anon').trim() || 'anon';
  const p = String(proveedorId || '').trim();
  if (!p) return null;
  return `${LS_COMPRAS_BORRADOR_PREFIX}${s}_${u}_${p}`;
}

function normalizarLineaCaptura(row) {
  if (!row || row.id == null) return null;
  const qty = Math.max(0, Math.floor(Number(row.qty_pedido) || 0));
  const costo = Math.max(0, Number(row.costo_est) || 0);
  const empaque = Math.max(1, Math.floor(Number(row.empaque) || 1));
  // Solo persiste lo que el cajero capturó (o productos agregados por escáner).
  if (!(qty > 0 || costo > 0 || row.agregadaEscaneo === true)) return null;
  return {
    id: row.id,
    qty_pedido: qty,
    costo_est: costo,
    empaque,
    nombre: row.nombre ? String(row.nombre) : undefined,
    agregadaEscaneo: row.agregadaEscaneo === true ? true : undefined,
  };
}

/** Extrae captura mínima desde las líneas de la herramienta. */
export function capturarLineasBorrador(lineas) {
  return (lineas || []).map(normalizarLineaCaptura).filter(Boolean);
}

export function borradorTieneCaptura(payload) {
  if (!payload) return false;
  if (String(payload.notasPedido || '').trim()) return true;
  return Array.isArray(payload.lineasCaptura) && payload.lineasCaptura.length > 0;
}

/**
 * @returns {{ v: number, updatedAt: number, modo: string, herramientaAbierta: boolean, proveedorId: string, notasPedido: string, lineasCaptura: array } | null}
 */
export function leerBorradorPedidoCompra(sucursal, userId, proveedorId) {
  try {
    const clave = claveBorradorPedidoCompra(sucursal, userId, proveedorId);
    if (!clave) return null;
    const raw = leerCarritoAlmacenado(clave);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') return null;
    const lineasCaptura = Array.isArray(data.lineasCaptura)
      ? data.lineasCaptura.map(normalizarLineaCaptura).filter(Boolean)
      : [];
    const payload = {
      v: 1,
      updatedAt: Number(data.updatedAt) || Date.now(),
      modo: data.modo === 'entrega_directa' ? 'entrega_directa' : 'pedido',
      herramientaAbierta: data.herramientaAbierta !== false,
      proveedorId: String(data.proveedorId || proveedorId || ''),
      notasPedido: String(data.notasPedido || ''),
      lineasCaptura,
    };
    return borradorTieneCaptura(payload) ? payload : null;
  } catch {
    return null;
  }
}

export function guardarBorradorPedidoCompra(sucursal, userId, proveedorId, payload) {
  try {
    const clave = claveBorradorPedidoCompra(sucursal, userId, proveedorId);
    if (!clave) return;
    if (!payload || !borradorTieneCaptura(payload)) {
      borrarCarritoAlmacenado(clave);
      return;
    }
    const body = {
      v: 1,
      updatedAt: Date.now(),
      modo: payload.modo === 'entrega_directa' ? 'entrega_directa' : 'pedido',
      herramientaAbierta: payload.herramientaAbierta !== false,
      proveedorId: String(proveedorId || payload.proveedorId || ''),
      notasPedido: String(payload.notasPedido || ''),
      lineasCaptura: capturarLineasBorrador(
        (payload.lineasCaptura || []).map((l) => ({
          id: l.id,
          qty_pedido: l.qty_pedido,
          costo_est: l.costo_est,
          empaque: l.empaque,
          nombre: l.nombre,
          agregadaEscaneo: l.agregadaEscaneo,
        })),
      ),
    };
    if (!borradorTieneCaptura(body)) {
      borrarCarritoAlmacenado(clave);
      return;
    }
    guardarCarritoAlmacenado(clave, JSON.stringify(body));
  } catch {
    /* ignore quota / private mode */
  }
}

export function limpiarBorradorPedidoCompra(sucursal, userId, proveedorId) {
  try {
    const clave = claveBorradorPedidoCompra(sucursal, userId, proveedorId);
    if (clave) borrarCarritoAlmacenado(clave);
  } catch {
    /* ignore */
  }
}

/** Lista borradores de esta sucursal+usuario (para restaurar al entrar a Compras). */
export function listarBorradoresPedidoCompra(sucursal, userId) {
  const s = normalizarCodigoTienda(sucursal) || 'MAIN';
  const u = String(userId || 'anon').trim() || 'anon';
  const prefix = `${LS_COMPRAS_BORRADOR_PREFIX}${s}_${u}_`;
  const out = [];
  try {
    for (const area of [globalThis.localStorage, globalThis.sessionStorage]) {
      if (!area) continue;
      for (let i = 0; i < area.length; i += 1) {
        const k = area.key(i);
        if (!k || !k.startsWith(prefix)) continue;
        const proveedorId = k.slice(prefix.length);
        if (!proveedorId) continue;
        const data = leerBorradorPedidoCompra(sucursal, userId, proveedorId);
        if (data) out.push({ clave: k, proveedorId, ...data });
      }
    }
  } catch {
    /* ignore */
  }
  // Dedup por proveedor (local + session)
  const byProv = new Map();
  for (const row of out) {
    const prev = byProv.get(row.proveedorId);
    if (!prev || (row.updatedAt || 0) >= (prev.updatedAt || 0)) byProv.set(row.proveedorId, row);
  }
  return [...byProv.values()].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

/**
 * Aplica captura del borrador sobre filas construidas del catálogo.
 * Agrega filas huérfanas (escáner) que no estaban en el catálogo filtrado.
 */
export function fusionarBorradorEnLineas(lineas, borrador) {
  const captura = Array.isArray(borrador?.lineasCaptura) ? borrador.lineasCaptura : [];
  if (!captura.length) return lineas || [];

  const byId = new Map((lineas || []).map((l) => [String(l.id), { ...l }]));
  for (const c of captura) {
    const id = String(c.id);
    const prev = byId.get(id);
    if (prev) {
      byId.set(id, {
        ...prev,
        qty_pedido: Math.max(0, Number(c.qty_pedido) || 0),
        costo_est: Number(c.costo_est) > 0 ? Number(c.costo_est) : Number(prev.costo_est) || 0,
        empaque: Math.max(1, Number(c.empaque) || Number(prev.empaque) || 1),
      });
    } else {
      byId.set(id, {
        id: c.id,
        nombre: c.nombre || c.id,
        precio: 0,
        teorico: 0,
        sugerido: 0,
        vendido14: 0,
        empaque: Math.max(1, Number(c.empaque) || 1),
        costo_est: Math.max(0, Number(c.costo_est) || 0),
        qty_pedido: Math.max(0, Number(c.qty_pedido) || 0),
        qty_recibido: 0,
      });
    }
  }
  // Conserva orden original + huérfanas al final
  const orden = (lineas || []).map((l) => String(l.id));
  const seen = new Set(orden);
  const out = orden.map((id) => byId.get(id)).filter(Boolean);
  for (const [id, row] of byId) {
    if (!seen.has(id)) out.push(row);
  }
  return out;
}
