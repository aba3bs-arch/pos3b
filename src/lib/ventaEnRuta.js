/**
 * Venta en Ruta POS v2
 * MAIN (CEDIS) → carga camión → POS móvil → pedido en Compras.
 * El efectivo (RC/VentaRuta), el crédito y el corte de abarrotes se cargan
 * cuando la tienda presiona Recibir, después de confirmar el inventario.
 * Cliente externo (sin pedido) sigue cargando al cerrar la venta.
 *
 * El efectivo de mercancía NO va a RC Abarrotes: se registra en transito_efectivo
 * (tipo «Venta Ruta») y se liquida en RC/VentaRuta → Pendientes, igual que el control
 * de cobros de servicio en RC Servicios.
 */

import { etiquetaTienda, listarSucursalesOperativas, normalizarCodigoTienda, ALMACEN_CENTRAL } from '../constants/sucursales.js';
import {
  aplicarMovimientoInventario,
  aplicarSetStockAtomico,
  leerProductoInventarioFresco,
} from './inventarioMovimientos.js';
import { stockAlmacenCentral, asegurarMapaStock } from './inventarioMultitienda.js';
import { esRolRepartidor, normalizarRol } from './roles.js';
import { registrarCargoCreditoRuta } from './rutaCxc.js';
import { registrarEfectivoTransitoVentaRuta } from './rutaTransito.js';
import { puedeAccionVentaRuta } from './ventaEnRutaAcciones.js';
import { buscarUsuarioPorPinYSucursal } from './usuariosAuth.js';
import { listarRepartidores } from './controlEfectivo.js';
import { conImpuesto, gananciaDesdePrecios } from './productoForm.js';
import { familiaFoliosPago, folioConSufijoPago } from './foliosPago.js';
import {
  esCompraVentaEnRuta,
  montosPagoDesdeVentaRuta,
  quitarMarcaRecepcionPendiente,
  resolverVentaRutaDeCompra,
  ventaPendienteRecepcion,
} from './compraGastoCorte.js';

export { registrarEfectivoTransitoVentaRuta } from './rutaTransito.js';
/** @deprecated El efectivo de venta en ruta ya no entra a RC Abarrotes. */
export { registrarRecoleccionRcAbarrotesDesdeVentaRuta } from './rutaRcAbarrotes.js';

function normNombrePersona(s) {
  return String(s || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

const LS_CLIENTES = 'pos3b_ruta_clientes';
const LS_CARGAS = 'pos3b_ruta_cargas';
const LS_LINEAS = 'pos3b_ruta_carga_lineas';
const LS_VENTAS = 'pos3b_ruta_ventas';
const LS_CARGA_EVENTOS = 'pos3b_ruta_carga_eventos';

export const AVISO_FALTA_VENTA_RUTA =
  'Faltan tablas de Venta en Ruta. En Supabase ejecuta supabase/fix_autofin_y_venta_ruta_completo.sql (o fix_venta_en_ruta.sql + fix_precio_ruta_y_cxc.sql + fix_venta_ruta_pos_v2.sql).';

export const AVISO_FALTA_CARGA_EVENTOS =
  'Falta la tabla ruta_carga_eventos. En Supabase → SQL Editor ejecuta supabase/fix_ruta_carga_eventos.sql.';

export const NOMBRE_ALMACEN_RUTA = 'CEDIS · centro de distribución';

/**
 * Asegura que stock_sucursales.CEDIS.cedis refleje stock_cedis / MAIN.cedis legado
 * antes de descontar (el RPC antiguo a veces partía de 0 y no tocaba el almacén real).
 *
 * NUNCA reescribe el JSON completo de stock_sucursales: eso pisa el piso de otras
 * tiendas si otra caja acaba de recibir una compra (lost-update). Solo ajusta CEDIS
 * con el RPC atómico.
 */
export async function sincronizarStockCedisProducto(supabase, producto) {
  if (!supabase || !producto?.id) return { ok: false, error: 'Sin producto.' };
  const map = asegurarMapaStock(producto, ALMACEN_CENTRAL);
  const cedisMap = Math.floor(Number(map[ALMACEN_CENTRAL]?.cedis) || 0);
  const rawMap = producto.stock_sucursales && typeof producto.stock_sucursales === 'object'
    ? producto.stock_sucursales
    : {};
  const rawCedis = Math.floor(Number(rawMap?.[ALMACEN_CENTRAL]?.cedis) || 0);
  const rawMain = Math.floor(Number(rawMap?.MAIN?.cedis) || 0);
  const legacy = Math.floor(Number(producto.stock_cedis) || 0);
  const necesitaSync = cedisMap !== rawCedis || rawMain > 0 || (legacy > rawCedis && cedisMap !== legacy);
  if (!necesitaSync && cedisMap === legacy) {
    return { ok: true, producto, stock: cedisMap, sync: false };
  }
  const setR = await aplicarSetStockAtomico(supabase, {
    productoId: producto.id,
    sucursal: ALMACEN_CENTRAL,
    ubicacion: 'cedis',
    valor: cedisMap,
  });
  if (!setR.ok) return setR;
  return {
    ok: true,
    producto: { ...producto, ...(setR.patch || {}), ...(setR.producto || {}) },
    stock: cedisMap,
    sync: true,
    patch: setR.patch || null,
  };
}

/** Corrige CEDIS al valor esperado sin pisar piso de tiendas (RPC atómico). */
async function corregirCedisAtomico(supabase, productoId, valorEsperado, productoBase = {}) {
  const setR = await aplicarSetStockAtomico(supabase, {
    productoId,
    sucursal: ALMACEN_CENTRAL,
    ubicacion: 'cedis',
    valor: Math.max(0, Math.floor(Number(valorEsperado) || 0)),
  });
  if (!setR.ok) return setR;
  return {
    ok: true,
    patch: setR.patch,
    producto: { ...productoBase, ...(setR.patch || {}), ...(setR.producto || {}) },
  };
}

/**
 * Descuenta piezas del almacén CEDIS para una carga de camión.
 * Preferencia: movimiento atómico; si falta RPC, patch JSON de respaldo.
 */
export async function descontarCedisParaCarga(supabase, {
  producto,
  cantidad,
  motivo,
  usuario,
  folio,
} = {}) {
  const qty = Math.floor(Math.abs(Number(cantidad) || 0));
  if (!supabase) return { ok: false, error: 'Sin conexión.' };
  if (!producto?.id || !(qty > 0)) return { ok: false, error: 'Producto o cantidad inválidos.' };

  const fresco = await leerProductoInventarioFresco(supabase, producto.id);
  if (!fresco.ok) return fresco;

  const sync = await sincronizarStockCedisProducto(supabase, fresco.producto);
  if (!sync.ok) return sync;
  const prod = sync.producto;
  const disponible = stockAlmacenCentral(prod);
  if (disponible < qty) {
    return {
      ok: false,
      error: `Stock insuficiente en CEDIS (hay ${disponible}, pides ${qty}).`,
    };
  }

  const mov = await aplicarMovimientoInventario(supabase, {
    tipo: 'retiro',
    productoOrigen: { ...producto, ...prod },
    cantidad: qty,
    motivo: motivo || `Carga camión ruta ${folio || ''} · CEDIS`,
    usuario: usuario || '—',
    sucursal: ALMACEN_CENTRAL,
    sucursalOperacion: ALMACEN_CENTRAL,
    modo: 'cedis',
    folio: folio || undefined,
    meta: folio ? { carga_folio: folio, origen: 'ruta_carga' } : { origen: 'ruta_carga' },
  });
  if (mov.ok) {
    const esperado = Math.max(0, disponible - qty);
    const despues = Number(mov.stock_despues);
    // Si el RPC partió de 0 (mapa vacío / SQL viejo), corregir al valor real.
    if (!Number.isFinite(despues) || despues !== esperado) {
      const cor = await corregirCedisAtomico(supabase, producto.id, esperado, {
        ...prod,
        ...(mov.patch || {}),
      });
      if (!cor.ok) return cor;
      return {
        ok: true,
        patch: cor.patch,
        producto: cor.producto,
        stock_antes: disponible,
        stock_despues: esperado,
        corregido: true,
      };
    }
    return {
      ok: true,
      patch: mov.patch,
      producto: mov.producto || { ...prod, ...mov.patch },
      stock_antes: mov.stock_antes,
      stock_despues: mov.stock_despues,
    };
  }

  if (!mov.faltaRpc) return mov;

  // Respaldo: set atómico de CEDIS (no reescribe el JSON completo).
  const objetivo = Math.max(0, disponible - qty);
  const cor = await corregirCedisAtomico(supabase, producto.id, objetivo, prod);
  if (!cor.ok) return cor;
  return {
    ok: true,
    patch: cor.patch,
    producto: cor.producto,
    stock_antes: disponible,
    stock_despues: objetivo,
    fallbackJson: true,
    aviso: mov.error || null,
  };
}

/**
 * Devuelve piezas al CEDIS (cancelación de carga / ingreso inverso).
 */
export async function devolverCedisDesdeCarga(supabase, {
  producto,
  cantidad,
  motivo,
  usuario,
  folio,
} = {}) {
  const qty = Math.floor(Math.abs(Number(cantidad) || 0));
  if (!supabase) return { ok: false, error: 'Sin conexión.' };
  if (!producto?.id || !(qty > 0)) return { ok: false, error: 'Producto o cantidad inválidos.' };

  const fresco = await leerProductoInventarioFresco(supabase, producto.id);
  if (!fresco.ok) return fresco;
  const sync = await sincronizarStockCedisProducto(supabase, fresco.producto);
  if (!sync.ok) return sync;
  const prod = sync.producto;
  const antes = stockAlmacenCentral(prod);

  const mov = await aplicarMovimientoInventario(supabase, {
    tipo: 'entrada',
    productoOrigen: { ...producto, ...prod },
    cantidad: qty,
    motivo: motivo || `Cancelación carga ruta ${folio || ''} · → CEDIS`,
    usuario: usuario || '—',
    sucursal: ALMACEN_CENTRAL,
    sucursalOperacion: ALMACEN_CENTRAL,
    modo: 'cedis',
    folio: folio || undefined,
    meta: folio ? { carga_folio: folio, origen: 'ruta_carga_cancel' } : { origen: 'ruta_carga_cancel' },
  });
  if (mov.ok) {
    const esperado = antes + qty;
    const despues = Number(mov.stock_despues);
    if (!Number.isFinite(despues) || despues !== esperado) {
      const cor = await corregirCedisAtomico(supabase, producto.id, esperado, {
        ...prod,
        ...(mov.patch || {}),
      });
      if (!cor.ok) return cor;
      return {
        ok: true,
        patch: cor.patch,
        producto: cor.producto,
        stock_antes: antes,
        stock_despues: esperado,
        corregido: true,
      };
    }
    return {
      ok: true,
      patch: mov.patch,
      producto: mov.producto || { ...prod, ...mov.patch },
      stock_antes: mov.stock_antes,
      stock_despues: mov.stock_despues,
    };
  }
  if (!mov.faltaRpc) return mov;

  const objetivo = antes + qty;
  const cor = await corregirCedisAtomico(supabase, producto.id, objetivo, prod);
  if (!cor.ok) return cor;
  return {
    ok: true,
    patch: cor.patch,
    producto: cor.producto,
    stock_antes: antes,
    stock_despues: objetivo,
    fallbackJson: true,
    aviso: mov.error || null,
  };
}

/**
 * Cancela una carga en ruta: devuelve a CEDIS lo disponible (no vendido) y marca cancelada.
 */
export async function cancelarCargaRuta(supabase, {
  cargaId,
  usuarioNombre,
  rol,
  userId,
  motivo,
} = {}) {
  if (!puedeAccionVentaRuta(rol, userId, 'ruta_carga')) {
    return { ok: false, error: 'Sin privilegio para cancelar cargas de camión.' };
  }
  const id = String(cargaId || '').trim();
  if (!id) return { ok: false, error: 'Falta la carga.' };
  if (!supabase) return { ok: false, error: 'Sin conexión.' };

  const { data: carga, error: eCarga } = await supabase
    .from('ruta_cargas')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (eCarga && faltaTabla(eCarga)) return { ok: false, error: AVISO_FALTA_VENTA_RUTA };
  if (eCarga) return { ok: false, error: eCarga.message };
  if (!carga) return { ok: false, error: 'Carga no encontrada.' };

  const estado = String(carga.estado || '').toLowerCase();
  if (estado === 'cancelada') return { ok: false, error: 'Esta carga ya está cancelada.' };
  if (estado === 'liquidada') return { ok: false, error: 'No se puede cancelar una carga liquidada.' };

  const lin = await lineasDeCarga(supabase, id);
  if (lin.error) return { ok: false, error: lin.error };
  const lineas = lin.data || [];
  const vendidas = lineas.filter((l) => (Number(l.qty_vendida) || 0) > 0);
  if (vendidas.length) {
    return {
      ok: false,
      error: `Hay ventas en esta carga (${vendidas.length} producto(s)). No se puede cancelar; liquida o ajusta primero.`,
    };
  }

  const folio = carga.folio || id;
  const patches = [];
  for (const l of lineas) {
    const qty = disponibleEnLineaCarga(l);
    if (!(qty > 0)) continue;
    const prod = { id: l.producto_id, nombre: l.producto_nombre || l.producto_id };
    const mov = await devolverCedisDesdeCarga(supabase, {
      producto: prod,
      cantidad: qty,
      motivo: motivo || `Cancelación carga ${folio} · → CEDIS`,
      usuario: usuarioNombre || '—',
      folio,
    });
    if (!mov.ok) {
      return { ok: false, error: `CEDIS · ${prod.nombre}: ${mov.error}`, parcial: true, patches };
    }
    if (mov.patch) patches.push({ id: prod.id, ...mov.patch, nombre: prod.nombre });
    const { error: eUp } = await supabase
      .from('ruta_carga_lineas')
      .update({
        qty_devuelta: (Number(l.qty_devuelta) || 0) + qty,
      })
      .eq('id', l.id);
    if (eUp) return { ok: false, error: eUp.message, parcial: true, patches };
  }

  const notasExtra = [
    String(carga.notas || '').trim(),
    `Cancelada ${new Date().toISOString().slice(0, 16).replace('T', ' ')} · ${usuarioNombre || '—'}`,
    motivo ? `Motivo: ${motivo}` : null,
  ].filter(Boolean).join(' · ');

  const { data: updated, error: eUpd } = await supabase
    .from('ruta_cargas')
    .update({ estado: 'cancelada', notas: notasExtra || null })
    .eq('id', id)
    .select('*')
    .single();
  if (eUpd) return { ok: false, error: eUpd.message, parcial: true, patches };

  return { ok: true, carga: updated, patches };
}

/**
 * Reporte de ingresos a ruta (cargas desde CEDIS) con líneas de producto.
 * Es lo que se ve en Venta en Ruta → Consultas → Ingresos.
 */
export async function listarReporteIngresosCargaRuta(supabase, { limit = 40, estado = null } = {}) {
  // Preferir eventos por aplicación (ticket/aclaración). Fallback: cargas acumuladas.
  const ev = await listarEventosCargaRuta(supabase, { limit });
  if (!ev.error && (ev.data || []).length) {
    return {
      data: (ev.data || []).map((e) => ({
        ...e,
        // Compat UI Consultas (antes leía folio/vendedor_nombre/piezas de la carga)
        folio: e.folio,
        vendedor_nombre: e.vendedor_nombre,
        fecha: e.created_at ? String(e.created_at).slice(0, 10) : null,
        estado: e.reusada ? 'recarga' : 'nueva',
        lineas: (e.lineas || []).map((l, i) => ({
          id: l.id || `${e.id || e.folio}-l${i}`,
          producto_id: l.producto_id,
          producto_nombre: l.producto_nombre,
          qty_cargada: l.cantidad,
          qty_vendida: 0,
          qty_devuelta: 0,
          precio: l.precio,
        })),
        tipo_reporte: 'evento_carga',
        etiqueta: e.etiqueta || 'Aplicación de carga (CEDIS → camión)',
      })),
      aviso: ev.aviso || null,
    };
  }

  const r = await listarCargasRuta(supabase, { limit, estado: estado || undefined });
  if (r.error) return { data: [], error: r.error, aviso: r.aviso || ev.aviso };
  const cargas = r.data || [];
  const out = [];
  for (const c of cargas) {
    const lin = await lineasDeCarga(supabase, c.id);
    const lineas = lin.data || [];
    let piezas = 0;
    let total = 0;
    for (const l of lineas) {
      const q = Number(l.qty_cargada) || 0;
      piezas += q;
      total += round2((Number(l.precio) || 0) * q);
    }
    out.push({
      ...c,
      lineas,
      piezas,
      total: round2(total),
      tipo_reporte: 'ingreso_ruta',
      etiqueta: 'Ingreso a camión (salida CEDIS)',
      ticket: payloadTicketCargaCamion({
        folioEvento: c.folio,
        cargaFolio: c.folio,
        vendedorNombre: c.vendedor_nombre,
        lineas: lineas.map((l) => ({
          producto_id: l.producto_id,
          producto_nombre: l.producto_nombre,
          cantidad: l.qty_cargada,
          precio: l.precio,
        })),
        createdAt: c.created_at,
      }),
    });
  }
  return { data: out, aviso: r.aviso || ev.aviso || null };
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}
function round3(n) {
  return Math.round((Number(n) || 0) * 1000) / 1000;
}
function faltaTabla(error) {
  const msg = String(error?.message || error || '').toLowerCase();
  const code = String(error?.code || '');
  return (
    code === '42P01'
    || code === 'PGRST205'
    || msg.includes('schema cache')
    || msg.includes('does not exist')
    || msg.includes('could not find the table')
  );
}
function leerLS(key, fallback = []) {
  try {
    const j = JSON.parse(localStorage.getItem(key) || 'null');
    return j ?? fallback;
  } catch {
    return fallback;
  }
}
function guardarLS(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    /* quota */
  }
}
function uid(prefix = 'id') {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}
function folioCarga() {
  const d = new Date();
  const ymd = d.toISOString().slice(0, 10).replace(/-/g, '');
  return `CR-${ymd}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}${String(d.getSeconds()).padStart(2, '0')}`;
}
/** Folio del ticket/evento de cada aplicación de mercancía al camión. */
function folioEventoCarga() {
  const d = new Date();
  const ymd = d.toISOString().slice(0, 10).replace(/-/g, '');
  const hms = `${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}${String(d.getSeconds()).padStart(2, '0')}`;
  const rnd = Math.random().toString(36).slice(2, 5).toUpperCase();
  return `CI-${ymd}-${hms}-${rnd}`;
}
/** Folio VR con sufijo de pago: -E / -C / -M. */
function folioVenta(metodo = '') {
  const base = `VR-${Date.now().toString(36).toUpperCase()}`;
  return folioConSufijoPago(base, metodo) || base;
}

/**
 * Payload de ticket de carga al camión (impresión / reimpresión).
 */
export function payloadTicketCargaCamion({
  folioEvento,
  cargaFolio,
  camionEtiqueta,
  vendedorNombre,
  usuarioNombre,
  lineas,
  reusada,
  cargaCerradaPorVacia,
  createdAt,
} = {}) {
  const items = (lineas || []).map((l) => ({
    id: l.productoId || l.producto_id || '',
    nombre: l.nombre || l.producto_nombre || l.productoId || l.producto_id || '—',
    cantidad: Math.floor(Math.abs(Number(l.cantidad ?? l.qty_cargada) || 0)),
    precio: round2(l.precio),
    importe: round2((Number(l.precio) || 0) * Math.floor(Math.abs(Number(l.cantidad ?? l.qty_cargada) || 0))),
  }));
  const piezas = items.reduce((s, it) => s + (Number(it.cantidad) || 0), 0);
  const total = round2(items.reduce((s, it) => s + (Number(it.importe) || 0), 0));
  return {
    titulo: 'CARGA AL CAMIÓN',
    sucursal: ALMACEN_CENTRAL,
    folio: folioEvento || null,
    cargaFolio: cargaFolio || null,
    camion: camionEtiqueta || null,
    vendedor: vendedorNombre || null,
    usuario: usuarioNombre || null,
    reusada: Boolean(reusada),
    cargaCerradaPorVacia: Boolean(cargaCerradaPorVacia),
    fecha: createdAt || new Date().toISOString(),
    lineas: items,
    piezas,
    total,
  };
}

/**
 * Persiste un evento de aplicación de carga (ticket) para aclaraciones.
 * Nube append-only + respaldo local.
 */
export async function registrarEventoCargaRuta(supabase, {
  cargaId,
  cargaFolio,
  camionId,
  camionEtiqueta,
  vendedorId,
  vendedorNombre,
  usuarioId,
  usuarioNombre,
  reusada = false,
  cargaCerradaPorVacia = false,
  lineas = [],
  notas = null,
} = {}) {
  const items = (lineas || [])
    .map((l) => ({
      producto_id: String(l.productoId || l.producto_id || ''),
      producto_nombre: l.nombre || l.producto_nombre || '',
      cantidad: Math.floor(Math.abs(Number(l.cantidad ?? l.qty_cargada) || 0)),
      precio: round2(l.precio),
    }))
    .filter((l) => l.producto_id && l.cantidad > 0);
  if (!items.length) return { ok: false, error: 'Sin líneas para el registro de carga.' };

  const piezas = items.reduce((s, it) => s + it.cantidad, 0);
  const total = round2(items.reduce((s, it) => s + it.precio * it.cantidad, 0));
  const folio = folioEventoCarga();
  const createdAt = new Date().toISOString();
  const row = {
    id: uid('cie'),
    folio,
    carga_id: cargaId || null,
    carga_folio: cargaFolio || null,
    camion_id: camionId ? String(camionId) : null,
    camion_etiqueta: camionEtiqueta || null,
    vendedor_id: vendedorId ? String(vendedorId) : null,
    vendedor_nombre: vendedorNombre || null,
    usuario_id: usuarioId ? String(usuarioId) : null,
    usuario_nombre: usuarioNombre || null,
    reusada: Boolean(reusada),
    carga_cerrada_por_vacia: Boolean(cargaCerradaPorVacia),
    piezas,
    total,
    lineas: items,
    notas: notas || null,
    created_at: createdAt,
  };

  let aviso = null;
  let nubeOk = false;
  if (supabase) {
    const payloadNube = { ...row };
    delete payloadNube.id; // uuid lo genera la DB
    const { data, error } = await supabase
      .from('ruta_carga_eventos')
      .insert([payloadNube])
      .select('*')
      .single();
    if (error) {
      if (faltaTabla(error)) {
        aviso = AVISO_FALTA_CARGA_EVENTOS;
      } else {
        aviso = error.message || String(error);
      }
    } else if (data) {
      Object.assign(row, data);
      nubeOk = true;
    }
  }

  const prev = leerLS(LS_CARGA_EVENTOS, []);
  guardarLS(LS_CARGA_EVENTOS, [row, ...(Array.isArray(prev) ? prev : [])].slice(0, 400));

  const ticket = payloadTicketCargaCamion({
    folioEvento: row.folio,
    cargaFolio: row.carga_folio,
    camionEtiqueta: row.camion_etiqueta,
    vendedorNombre: row.vendedor_nombre,
    usuarioNombre: row.usuario_nombre,
    lineas: items,
    reusada: row.reusada,
    cargaCerradaPorVacia: row.carga_cerrada_por_vacia,
    createdAt: row.created_at,
  });

  return { ok: true, evento: row, ticket, aviso, nubeOk };
}

/**
 * Elimina un ingreso de Consultas (ticket/evento de aplicación de carga).
 * Solo borra el registro de aclaración; no revierte inventario CEDIS/camión.
 * Para devolver mercancía usa Cancelar carga en la pestaña Cargas.
 */
export async function eliminarIngresoCargaRuta(supabase, { id, folio } = {}) {
  const eid = id != null ? String(id) : '';
  const fol = folio != null ? String(folio).trim() : '';
  if (!eid && !fol) return { ok: false, error: 'Ingreso inválido.' };

  let borradoNube = false;
  if (supabase && eid) {
    const { error } = await supabase.from('ruta_carga_eventos').delete().eq('id', eid);
    if (error && !faltaTabla(error)) {
      return { ok: false, error: error.message };
    }
    if (!error) borradoNube = true;
  } else if (supabase && fol) {
    const { error } = await supabase.from('ruta_carga_eventos').delete().eq('folio', fol);
    if (error && !faltaTabla(error)) {
      return { ok: false, error: error.message };
    }
    if (!error) borradoNube = true;
  }

  const prev = leerLS(LS_CARGA_EVENTOS, []);
  const next = (Array.isArray(prev) ? prev : []).filter((e) => {
    if (eid && String(e.id) === eid) return false;
    if (fol && String(e.folio || '') === fol) return false;
    return true;
  });
  guardarLS(LS_CARGA_EVENTOS, next);

  if (!borradoNube && next.length === (Array.isArray(prev) ? prev : []).length && supabase) {
    return { ok: false, error: 'No se encontró el ingreso para eliminar.' };
  }
  return { ok: true, id: eid || null, folio: fol || null };
}

/**
 * Lista eventos de aplicación de carga (más recientes primero).
 * Preferido para Consultas → Ingresos / reimpresión de tickets.
 */
export async function listarEventosCargaRuta(supabase, { limit = 80 } = {}) {
  const lim = Math.max(1, Math.min(200, Number(limit) || 80));
  if (supabase) {
    const { data, error } = await supabase
      .from('ruta_carga_eventos')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(lim);
    if (!error) {
      return {
        data: (data || []).map((e) => ({
          ...e,
          tipo_reporte: 'evento_carga',
          etiqueta: 'Aplicación de carga (CEDIS → camión)',
          ticket: payloadTicketCargaCamion({
            folioEvento: e.folio,
            cargaFolio: e.carga_folio,
            camionEtiqueta: e.camion_etiqueta,
            vendedorNombre: e.vendedor_nombre,
            usuarioNombre: e.usuario_nombre,
            lineas: e.lineas || [],
            reusada: e.reusada,
            cargaCerradaPorVacia: e.carga_cerrada_por_vacia,
            createdAt: e.created_at,
          }),
        })),
        aviso: null,
      };
    }
    if (!faltaTabla(error)) {
      return { data: [], error: error.message, aviso: null };
    }
  }
  const local = (leerLS(LS_CARGA_EVENTOS, []) || [])
    .slice(0, lim)
    .map((e) => ({
      ...e,
      tipo_reporte: 'evento_carga',
      etiqueta: 'Aplicación de carga (CEDIS → camión · local)',
      ticket: payloadTicketCargaCamion({
        folioEvento: e.folio,
        cargaFolio: e.carga_folio,
        camionEtiqueta: e.camion_etiqueta,
        vendedorNombre: e.vendedor_nombre,
        usuarioNombre: e.usuario_nombre,
        lineas: e.lineas || [],
        reusada: e.reusada,
        cargaCerradaPorVacia: e.carga_cerrada_por_vacia,
        createdAt: e.created_at,
      }),
    }));
  return {
    data: local,
    aviso: supabase ? AVISO_FALTA_CARGA_EVENTOS : null,
  };
}

export function puedeAdministrarVentaRuta(rol) {
  const r = normalizarRol(rol);
  return r === 'Administrador' || r === 'Gerente';
}

/**
 * Usuarios activos con rol Repartidor (o plantilla Repartidor).
 */
export async function listarUsuariosRepartidores(supabase) {
  if (!supabase) return { data: [] };
  const { data, error } = await supabase
    .from('usuarios')
    .select('id, nombre, rol, sucursal_id, activo')
    .order('nombre')
    .limit(500);
  if (error) return { data: [], error: error.message };
  const list = (data || []).filter((u) => u?.activo !== false && esRolRepartidor(u.rol));
  return { data: list };
}

/**
 * Destinatarios de Carga de camión = recolectores activos del Panel RT.
 * Cada alta en Panel RT → Recolectores aparece aquí automáticamente.
 * Si el nombre coincide con un usuario POS, se enlaza (usuario_id).
 */
export async function listarRecolectoresCargaRuta(supabase) {
  if (!supabase) return { data: [], aviso: null };
  let rtList = [];
  try {
    rtList = await listarRepartidores(supabase);
  } catch (e) {
    return { data: [], error: e?.message || String(e) };
  }

  const { data: usuariosRaw, error: eUsu } = await supabase
    .from('usuarios')
    .select('id, nombre, rol, sucursal_id, activo')
    .order('nombre')
    .limit(500);
  if (eUsu) return { data: [], error: eUsu.message };

  const usuarios = (usuariosRaw || []).filter((u) => u?.activo !== false);
  const byName = new Map();
  for (const u of usuarios) {
    const k = normNombrePersona(u.nombre);
    if (k && !byName.has(k)) byName.set(k, u);
  }

  const out = (rtList || [])
    .filter((rt) => rt?.id && rt.activo !== false)
    .map((rt) => {
      const uMatch = byName.get(normNombrePersona(rt.nombre));
      const usuarioId = uMatch ? String(uMatch.id) : null;
      return {
        id: String(rt.id),
        nombre: rt.nombre || rt.id,
        rol: uMatch?.rol || 'Repartidor',
        sucursal_id: uMatch?.sucursal_id || null,
        fuente: usuarioId ? 'rt+usuario' : 'rt',
        usuario_id: usuarioId,
        repartidor_id: String(rt.id),
        etiqueta: usuarioId
          ? `${rt.nombre} · Panel RT`
          : `${rt.nombre} · Panel RT`,
      };
    })
    .sort((a, b) => String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es'));

  return { data: out };
}

/** @deprecated usar listarRecolectoresCargaRuta */
export async function listarUsuariosParaCargaRuta(supabase) {
  return listarRecolectoresCargaRuta(supabase);
}

/**
 * Vendedores para login POS: usuarios Repartidor + recolectores del Panel RT
 * (tabla repartidores), enlazados por nombre cuando hay usuario.
 */
export async function listarVendedoresSesionRuta(supabase) {
  if (!supabase) return { data: [], aviso: null };
  const [usuariosRes, rtList] = await Promise.all([
    supabase.from('usuarios').select('id, nombre, rol, sucursal_id, activo').order('nombre').limit(500),
    listarRepartidores(supabase).catch(() => []),
  ]);
  if (usuariosRes.error) return { data: [], error: usuariosRes.error.message };

  const usuarios = (usuariosRes.data || []).filter((u) => u?.activo !== false);
  const byName = new Map();
  for (const u of usuarios) {
    const k = normNombrePersona(u.nombre);
    if (k && !byName.has(k)) byName.set(k, u);
  }

  const out = [];
  const seen = new Set();

  for (const u of usuarios) {
    if (!esRolRepartidor(u.rol)) continue;
    const id = String(u.id);
    seen.add(id);
    out.push({
      id,
      nombre: u.nombre || id,
      rol: u.rol,
      sucursal_id: u.sucursal_id,
      fuente: 'usuario',
      usuario_id: id,
      repartidor_id: null,
      etiqueta: u.nombre || id,
    });
  }

  for (const rt of rtList || []) {
    if (!rt?.id || rt.activo === false) continue;
    const uMatch = byName.get(normNombrePersona(rt.nombre));
    const usuarioId = uMatch ? String(uMatch.id) : null;
    const id = usuarioId || `rt:${rt.id}`;
    if (seen.has(id) || (usuarioId && seen.has(usuarioId))) {
      // Ya listado como Repartidor: anotar vínculo RT
      const prev = out.find((x) => String(x.usuario_id) === String(usuarioId) || String(x.id) === String(usuarioId));
      if (prev) {
        prev.repartidor_id = String(rt.id);
        prev.etiqueta = `${prev.nombre} · RT`;
      }
      continue;
    }
    seen.add(id);
    out.push({
      id,
      nombre: rt.nombre || rt.id,
      rol: uMatch?.rol || 'Repartidor',
      sucursal_id: uMatch?.sucursal_id || null,
      fuente: usuarioId ? 'usuario+rt' : 'rt',
      usuario_id: usuarioId,
      repartidor_id: String(rt.id),
      etiqueta: usuarioId ? `${rt.nombre} · RT` : `${rt.nombre} · Panel RT`,
    });
  }

  out.sort((a, b) => String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es'));
  return { data: out };
}

/** Administradores / gerentes para autenticar el corte de caja de ruta. */
export async function listarAdministradoresCorteRuta(supabase) {
  if (!supabase) return { data: [] };
  const { data, error } = await supabase
    .from('usuarios')
    .select('id, nombre, rol, sucursal_id, activo')
    .order('nombre')
    .limit(500);
  if (error) return { data: [], error: error.message };
  const list = (data || []).filter((u) => {
    if (u?.activo === false) return false;
    const r = normalizarRol(u.rol);
    return r === 'Administrador' || r === 'Gerente';
  });
  return { data: list };
}

/**
 * PIN del vendedor para POS: acepta el PIN de `usuarios` y/o el del Panel RT
 * (`repartidores`), según cómo esté dado de alta el vendedor seleccionado.
 */
export async function verificarPinVendedorSesionRuta(supabase, {
  pin,
  vendedorId,
  sucursal,
  vendedores = null,
} = {}) {
  if (!supabase) return { ok: false, error: 'Sin conexión.' };
  const p = String(pin || '').trim();
  const idSel = String(vendedorId || '').trim();
  if (!p) return { ok: false, error: 'Ingresa el PIN del vendedor.' };
  if (!idSel) return { ok: false, error: 'Selecciona el vendedor.' };

  let lista = vendedores;
  if (!Array.isArray(lista)) {
    const r = await listarVendedoresSesionRuta(supabase);
    if (r.error) return { ok: false, error: r.error };
    lista = r.data || [];
  }
  const sel = lista.find((v) => String(v.id) === idSel);
  if (!sel) return { ok: false, error: 'Vendedor no encontrado.' };

  const uid = sel.usuario_id
    ? String(sel.usuario_id)
    : (String(sel.id).startsWith('rt:') ? null : String(sel.id));
  const rid = sel.repartidor_id ? String(sel.repartidor_id) : null;

  // 1) PIN del usuario POS (tabla usuarios) — comparar por id, no filtrar por pin
  //    (más fiable con RLS / duplicados de PIN entre sucursales).
  if (uid) {
    try {
      const { data: u, error } = await supabase
        .from('usuarios')
        .select('id, nombre, rol, pin, sucursal_id, activo')
        .eq('id', uid)
        .maybeSingle();
      if (!error && u && u.activo !== false && String(u.pin ?? '').trim() === p) {
        return {
          ok: true,
          user: {
            id: u.id,
            nombre: u.nombre,
            rol: u.rol,
            sucursal_id: u.sucursal_id,
            fuente: sel.fuente || 'usuario',
            usuario_id: u.id,
            repartidor_id: rid,
          },
        };
      }
      // Respaldo: login por PIN+sucursal (misma lógica de caja) si el select por id falló
      if (error || !u) {
        const auth = await buscarUsuarioPorPinYSucursal(supabase, p, sucursal, {
          aceptarPersonalCentral: true,
        });
        if (auth.user && String(auth.user.id) === uid) {
          return {
            ok: true,
            user: {
              id: auth.user.id,
              nombre: auth.user.nombre,
              rol: auth.user.rol,
              sucursal_id: auth.user.sucursal_id,
              fuente: sel.fuente || 'usuario',
              usuario_id: auth.user.id,
              repartidor_id: rid,
            },
          };
        }
      }
    } catch (e) {
      /* sigue a Panel RT */
    }
  }

  // 2) PIN del recolector Panel RT (tabla repartidores)
  if (rid) {
    try {
      const { data: rt, error } = await supabase
        .from('repartidores')
        .select('id, nombre, pin, activo')
        .eq('id', rid)
        .maybeSingle();
      if (error) return { ok: false, error: error.message };
      if (!rt || rt.activo === false) {
        if (!uid) return { ok: false, error: 'Recolector inactivo.' };
      } else if (String(rt.pin ?? '').trim() === p) {
        return {
          ok: true,
          user: {
            id: uid || sel.id,
            nombre: (uid ? sel.nombre : null) || rt.nombre || sel.nombre,
            rol: sel.rol || 'Repartidor',
            fuente: uid ? (sel.fuente || 'usuario+rt') : 'rt',
            usuario_id: uid,
            repartidor_id: String(rt.id),
            sucursal_id: sel.sucursal_id || null,
          },
        };
      }
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }

  // 3) Último intento: buscar por PIN en usuarios y exigir que sea el seleccionado
  if (uid) {
    const { data, error } = await supabase
      .from('usuarios')
      .select('id, nombre, rol, sucursal_id, activo, pin')
      .eq('pin', p)
      .limit(20);
    if (!error) {
      const match = (data || []).find(
        (u) => u?.activo !== false && String(u.id) === uid && String(u.pin ?? '').trim() === p,
      );
      if (match) {
        return {
          ok: true,
          user: {
            id: match.id,
            nombre: match.nombre,
            rol: match.rol,
            sucursal_id: match.sucursal_id,
            fuente: sel.fuente || 'usuario',
            usuario_id: match.id,
            repartidor_id: rid,
          },
        };
      }
      if ((data || []).some((u) => u?.activo !== false)) {
        return { ok: false, error: 'El PIN no corresponde al vendedor seleccionado.' };
      }
    }
  }

  return { ok: false, error: 'PIN incorrecto.' };
}

/**
 * PIN de administrador/gerente para abrir el corte de ruta.
 */
export async function verificarPinAdminCorteRuta(supabase, {
  pin,
  adminId,
  sucursal,
} = {}) {
  if (!supabase) return { ok: false, error: 'Sin conexión.' };
  const p = String(pin || '').trim();
  const idEsperado = String(adminId || '').trim();
  if (!p) return { ok: false, error: 'Ingresa el PIN del administrador.' };
  if (!idEsperado) return { ok: false, error: 'Selecciona el administrador.' };

  // Primero por id (fiable): el PIN debe ser del admin elegido
  try {
    const { data: u, error } = await supabase
      .from('usuarios')
      .select('id, nombre, rol, pin, sucursal_id, activo')
      .eq('id', idEsperado)
      .maybeSingle();
    if (!error && u && u.activo !== false && String(u.pin ?? '').trim() === p) {
      const r = normalizarRol(u.rol);
      if (r !== 'Administrador' && r !== 'Gerente') {
        return { ok: false, error: 'Solo Administrador o Gerente pueden hacer el corte de ruta.' };
      }
      return {
        ok: true,
        user: {
          id: u.id,
          nombre: u.nombre,
          rol: u.rol,
          sucursal_id: u.sucursal_id,
        },
      };
    }
  } catch {
    /* fallback abajo */
  }

  const auth = await buscarUsuarioPorPinYSucursal(supabase, p, sucursal, { aceptarPersonalCentral: true });
  if (auth.error) return { ok: false, error: auth.error };
  if (!auth.user) {
    return {
      ok: false,
      error: auth.avisoSucursal ? 'PIN no válido en esta sucursal.' : 'PIN incorrecto.',
    };
  }
  if (String(auth.user.id) !== idEsperado) {
    return { ok: false, error: 'El PIN no corresponde al administrador seleccionado.' };
  }
  const r = normalizarRol(auth.user.rol);
  if (r !== 'Administrador' && r !== 'Gerente') {
    return { ok: false, error: 'Solo Administrador o Gerente pueden hacer el corte de ruta.' };
  }
  if (auth.user.activo === false) return { ok: false, error: 'Usuario inactivo.' };
  return {
    ok: true,
    user: {
      id: auth.user.id,
      nombre: auth.user.nombre,
      rol: auth.user.rol,
      sucursal_id: auth.user.sucursal_id,
    },
  };
}

/** @deprecated usar verificarPinVendedorSesionRuta */
export async function verificarPinRepartidorRuta(supabase, opts = {}) {
  return verificarPinVendedorSesionRuta(supabase, {
    pin: opts.pin,
    vendedorId: opts.repartidorId || opts.vendedorId,
    sucursal: opts.sucursal,
  });
}

/** Precio especial de ruta (sin impuestos). */
export function precioRutaEspecial(producto) {
  const p = Number(producto?.precio_ruta);
  if (Number.isFinite(p) && p > 0) return round2(p);
  return null;
}

/**
 * Precio de compra del catálogo (sin IVA) para comparar vs precio de ruta.
 * No usa la regla «costo = precio ruta» de marcas Smoking/Marlboro.
 */
export function precioCompraCatalogo(producto) {
  const sin = Number(producto?.precio_compra_sin);
  if (Number.isFinite(sin) && sin > 0) return round2(sin);
  const con = Number(producto?.precio_compra_con);
  if (Number.isFinite(con) && con > 0) {
    const imp = Number(producto?.impuesto);
    const tasa = Number.isFinite(imp) && imp >= 0 ? imp : 8;
    return round2(con / (1 + tasa / 100));
  }
  const costo = Number(producto?.costo);
  if (Number.isFinite(costo) && costo > 0) return round2(costo);
  return null;
}

/** Ganancia $ por artículo = precio ruta − precio compra (ambos sin IVA). */
export function gananciaRutaMonto(producto, { compra = null, ruta = null } = {}) {
  const c = compra != null ? Number(compra) : precioCompraCatalogo(producto);
  const r = ruta != null ? Number(ruta) : precioRutaEspecial(producto);
  if (!(Number.isFinite(c) && c >= 0) || !(Number.isFinite(r) && r >= 0)) return null;
  return round2(r - c);
}

/** Ganancia % sobre compra (misma fórmula del catálogo tienda). */
export function gananciaRutaPct(producto, { compra = null, ruta = null } = {}) {
  const c = compra != null ? Number(compra) : precioCompraCatalogo(producto);
  const r = ruta != null ? Number(ruta) : precioRutaEspecial(producto);
  if (!(Number.isFinite(c) && c > 0) || !(Number.isFinite(r) && r >= 0)) return null;
  return gananciaDesdePrecios(c, r);
}

/** @deprecated alias */
export function precioCedisRuta(producto) {
  return precioRutaEspecial(producto);
}

export function listarDestinosVentaRuta(clientesExternos = []) {
  const propias = listarSucursalesOperativas().map((s) => ({
    tipo: 'sucursal',
    id: s,
    nombre: etiquetaTienda(s),
    propio: true,
  }));
  const externos = (clientesExternos || [])
    .filter((c) => c.activo !== false)
    .map((c) => ({
      tipo: 'externo',
      id: String(c.id),
      nombre: c.nombre,
      propio: false,
      credito_limite: Number(c.credito_limite) || 0,
    }));
  return [...propias, ...externos];
}

export function disponibleEnLineaCarga(lin) {
  return round3(
    Math.max(
      0,
      (Number(lin?.qty_cargada) || 0) - (Number(lin?.qty_vendida) || 0) - (Number(lin?.qty_devuelta) || 0),
    ),
  );
}

/** Suma de Disp. de todas las líneas (camión vacío = 0). */
export function disponibleTotalCarga(lineas) {
  return round3((lineas || []).reduce((s, l) => s + disponibleEnLineaCarga(l), 0));
}

/** Revierte qty_vendida al valor previo (compensación si falla la venta a medias). */
async function revertirQtyVendidaCamion(supabase, vendidoAntes, vendidoPorLinea) {
  if (!supabase || !vendidoAntes?.size) return;
  for (const [linId, qtyAdd] of vendidoPorLinea || []) {
    if (!vendidoAntes.has(linId)) continue;
    const antes = vendidoAntes.get(linId);
    await supabase.from('ruta_carga_lineas').update({ qty_vendida: antes }).eq('id', linId);
    void qtyAdd;
  }
}

/**
 * Une líneas de una o varias cargas en inventario de preinventario (1 fila por producto).
 * El teórico (`_disp_camion`) es la suma de disponible en todas las cargas.
 * @param {Array} lineas — filas ruta_carga_lineas (pueden venir de varias cargas)
 * @param {{ productoPorId?: Map, inventario?: Array }} [opts]
 */
export function inventarioCamionDesdeLineas(lineas, { productoPorId = null, inventario = [] } = {}) {
  const byId = new Map();
  for (const lin of lineas || []) {
    const pid = String(lin.producto_id || '');
    if (!pid) continue;
    const disp = disponibleEnLineaCarga(lin);
    const cargada = Number(lin.qty_cargada) || 0;
    const vendida = Number(lin.qty_vendida) || 0;
    const devuelta = Number(lin.qty_devuelta) || 0;
    const prev = byId.get(pid);
    if (!prev) {
      const base = productoPorId?.get(pid)
        || (inventario || []).find((p) => String(p.id) === pid)
        || {};
      byId.set(pid, {
        ...base,
        id: pid,
        nombre: lin.producto_nombre || base.nombre || pid,
        cat: base.cat || 'GENERAL',
        _qty_cargada: cargada,
        _qty_vendida: vendida,
        _qty_devuelta: devuelta,
        _disp_camion: disp,
        _num_cargas: 1,
      });
    } else {
      prev._qty_cargada += cargada;
      prev._qty_vendida += vendida;
      prev._qty_devuelta += devuelta;
      prev._disp_camion = round3(prev._disp_camion + disp);
      prev._num_cargas += 1;
      if (!prev.nombre && lin.producto_nombre) prev.nombre = lin.producto_nombre;
    }
  }
  return [...byId.values()];
}

/**
 * Carga líneas de varias cargas en paralelo y las consolida para preinventario.
 * @param {import('@supabase/supabase-js').SupabaseClient} supabase
 * @param {Array<{id:string}>} cargas
 */
export async function lineasDeVariasCargas(supabase, cargas) {
  const list = (cargas || []).filter((c) => c?.id);
  if (!list.length) return { data: [], porCarga: [] };
  const resultados = await Promise.all(
    list.map(async (c) => {
      const r = await lineasDeCarga(supabase, c.id);
      return {
        cargaId: c.id,
        folio: c.folio || '',
        lineas: r.data || [],
        aviso: r.aviso || null,
        error: r.error || null,
      };
    }),
  );
  const aviso = resultados.find((r) => r.aviso)?.aviso || null;
  const error = resultados.find((r) => r.error)?.error || null;
  const flat = resultados.flatMap((r) => r.lineas);
  return { data: flat, porCarga: resultados, aviso, error };
}

/**
 * Catálogo POS del camión: 1 fila por producto con existencia consolidada
 * (todas las cargas en ruta). El precio de venta en ruta vivo (`productos.precio_ruta`)
 * manda sobre el sello de la línea de carga, para que Precios de ruta impacte el POS.
 */
export function catalogoPosCamionDesdeLineas(lineas, { productoPorId = null, inventario = [] } = {}) {
  const inv = inventarioCamionDesdeLineas(lineas, { productoPorId, inventario });
  const precioPorId = new Map();
  for (const lin of lineas || []) {
    const pid = String(lin.producto_id || '');
    const pr = Number(lin.precio) || 0;
    if (!pid || !(pr > 0)) continue;
    const prev = precioPorId.get(pid);
    if (prev == null || pr > prev) precioPorId.set(pid, pr);
  }
  return inv
    .map((p) => {
      const base = productoPorId?.get(String(p.id))
        || (inventario || []).find((x) => String(x.id) === String(p.id))
        || {};
      const precioLin = precioPorId.get(String(p.id)) || 0;
      const precioLive = precioRutaEspecial(base);
      const precio = (precioLive != null && precioLive > 0)
        ? precioLive
        : (precioLin > 0 ? precioLin : 0);
      return {
        id: String(p.id),
        nombre: p.nombre || base.nombre || p.id,
        cat: p.cat || base.cat || 'GENERAL',
        foto_url: base.foto_url || base.foto || p.foto_url || null,
        precio: Number(precio) || 0,
        precio_compra: precioCompraCatalogo(base),
        disponible: Number(p._disp_camion) || 0,
      };
    })
    .filter((p) => p.disponible > 0 && p.precio > 0);
}

/**
 * Reparte una cantidad a vender entre líneas del mismo producto (FIFO del array).
 * @returns {{ ok: true, asignaciones: Array<{ linea, qty, cargaId }> } | { ok: false, error: string }}
 */
export function asignarVentaALineasProducto(lineasDelProducto, cantidad) {
  const need = Math.floor(Math.abs(Number(cantidad) || 0));
  if (!(need > 0)) return { ok: false, error: 'Cantidad inválida.' };
  let restante = need;
  const asignaciones = [];
  for (const lin of lineasDelProducto || []) {
    if (restante <= 0) break;
    const disp = disponibleEnLineaCarga(lin);
    if (!(disp > 0)) continue;
    const take = Math.min(Math.floor(disp), restante);
    if (!(take > 0)) continue;
    asignaciones.push({
      linea: lin,
      qty: take,
      cargaId: lin.carga_id || null,
    });
    restante -= take;
  }
  if (restante > 0) {
    const totalDisp = round3(
      (lineasDelProducto || []).reduce((s, l) => s + disponibleEnLineaCarga(l), 0),
    );
    return { ok: false, error: `En camión solo hay ${totalDisp}.` };
  }
  return { ok: true, asignaciones };
}

// ─── Clientes externos ────────────────────────────────────────────

export async function listarClientesRuta(supabase) {
  if (!supabase) return { data: leerLS(LS_CLIENTES, []) };
  const { data, error } = await supabase.from('ruta_clientes').select('*').order('nombre');
  if (error && faltaTabla(error)) return { data: leerLS(LS_CLIENTES, []), aviso: AVISO_FALTA_VENTA_RUTA };
  if (error) return { data: [], error: error.message };
  return { data: data || [] };
}

export async function guardarClienteRuta(supabase, row) {
  const payload = {
    nombre: String(row.nombre || '').trim(),
    direccion: row.direccion || null,
    telefono: row.telefono || null,
    credito_limite: round2(row.credito_limite),
    activo: row.activo !== false,
    notas: row.notas || null,
  };
  if (!payload.nombre) return { ok: false, error: 'Nombre requerido.' };
  if (!supabase) {
    const list = leerLS(LS_CLIENTES, []);
    if (row.id) {
      guardarLS(LS_CLIENTES, list.map((c) => (String(c.id) === String(row.id) ? { ...c, ...payload } : c)));
      return { ok: true, id: row.id, soloLocal: true };
    }
    const id = uid('cli');
    list.unshift({ ...payload, id, created_at: new Date().toISOString() });
    guardarLS(LS_CLIENTES, list);
    return { ok: true, id, soloLocal: true };
  }
  if (row.id) {
    const { error } = await supabase.from('ruta_clientes').update(payload).eq('id', row.id);
    if (error) return { ok: false, error: error.message };
    return { ok: true, id: row.id };
  }
  const { data, error } = await supabase.from('ruta_clientes').insert([payload]).select('id').single();
  if (error) return { ok: false, error: error.message };
  return { ok: true, id: data?.id };
}

// ─── Precios ruta (admin) ─────────────────────────────────────────

/**
 * Guarda precio de venta en ruta y/o precio de compra (sin IVA).
 * Compat: `guardarPrecioRutaProducto(sb, id, 12.5, opts)` sigue válido.
 */
export async function guardarPrecioRutaProducto(supabase, productoId, precioOPatch, opts = {}) {
  if (!puedeAccionVentaRuta(opts.rol, opts.userId, 'ruta_precios')) {
    return { ok: false, error: 'Sin privilegio para ajustar precios de ruta.' };
  }
  const pid = String(productoId || '');
  if (!pid) return { ok: false, error: 'Producto inválido.' };
  if (!supabase) return { ok: false, error: 'Sin conexión.' };

  const patchIn = (precioOPatch != null && typeof precioOPatch === 'object' && !Array.isArray(precioOPatch))
    ? precioOPatch
    : { precio_ruta: precioOPatch };

  const update = {};
  if (patchIn.precio_ruta != null && String(patchIn.precio_ruta).trim() !== '') {
    const p = round2(patchIn.precio_ruta);
    if (!(p >= 0) || !Number.isFinite(p)) return { ok: false, error: 'Precio de ruta inválido.' };
    update.precio_ruta = p;
  }
  if (patchIn.precio_compra_sin != null && String(patchIn.precio_compra_sin).trim() !== '') {
    const c = round2(patchIn.precio_compra_sin);
    if (!(c >= 0) || !Number.isFinite(c)) return { ok: false, error: 'Precio de compra inválido.' };
    const impRaw = Number(patchIn.impuesto ?? opts.impuesto);
    const impuesto = Number.isFinite(impRaw) && impRaw >= 0 ? impRaw : 8;
    update.precio_compra_sin = c;
    update.precio_compra_con = round2(conImpuesto(c, impuesto));
  }

  if (!Object.keys(update).length) {
    return { ok: false, error: 'Indica precio de compra y/o precio de ruta.' };
  }

  const { error } = await supabase.from('productos').update(update).eq('id', pid);
  if (error) return { ok: false, error: error.message };
  return {
    ok: true,
    precio: update.precio_ruta,
    precio_ruta: update.precio_ruta,
    precio_compra_sin: update.precio_compra_sin,
    precio_compra_con: update.precio_compra_con,
  };
}

// ─── Cargas (descuenta MAIN · CEDIS) ───────────────────────────────

export async function listarCargasRuta(supabase, { estado, vendedorId, camionId, limit = 80 } = {}) {
  if (!supabase) {
    let list = leerLS(LS_CARGAS, []);
    if (estado) list = list.filter((c) => c.estado === estado);
    if (camionId) list = list.filter((c) => String(c.camion_id) === String(camionId));
    else if (vendedorId) list = list.filter((c) => String(c.vendedor_id) === String(vendedorId));
    return { data: list.slice(0, limit) };
  }
  let q = supabase.from('ruta_cargas').select('*').order('created_at', { ascending: false }).limit(limit);
  if (estado) q = q.eq('estado', estado);
  if (camionId) q = q.eq('camion_id', String(camionId));
  else if (vendedorId) q = q.eq('vendedor_id', String(vendedorId));
  const { data, error } = await q;
  if (error && faltaTabla(error)) {
    let list = leerLS(LS_CARGAS, []);
    if (estado) list = list.filter((c) => c.estado === estado);
    if (camionId) list = list.filter((c) => String(c.camion_id) === String(camionId));
    else if (vendedorId) list = list.filter((c) => String(c.vendedor_id) === String(vendedorId));
    return { data: list.slice(0, limit), aviso: AVISO_FALTA_VENTA_RUTA };
  }
  // Columna camion_id aún no existe: caer a filtro por vendedor
  if (error && camionId && /camion_id|schema cache|column/i.test(String(error.message || ''))) {
    return listarCargasRuta(supabase, { estado, vendedorId, limit });
  }
  if (error) return { data: [], error: error.message };
  return { data: data || [] };
}

/**
 * Una sola carga abierta por camión (o por vendedor si no hay camión).
 * Si hay varias `en_ruta`, se usa la más antigua para ir sumando siempre ahí.
 */
export async function buscarCargaAbiertaCamionRuta(supabase, { camionId = null, vendedorId = null } = {}) {
  const cid = camionId ? String(camionId).trim() : '';
  const vid = vendedorId ? String(vendedorId).trim() : '';
  if (!cid && !vid) return { ok: true, carga: null };

  if (!supabase) {
    let list = leerLS(LS_CARGAS, []).filter((c) => c.estado === 'en_ruta');
    if (cid) list = list.filter((c) => String(c.camion_id || '') === cid);
    else list = list.filter((c) => String(c.vendedor_id || '') === vid);
    list.sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')));
    return { ok: true, carga: list[0] || null };
  }

  // listarCargas ordena desc; para «la misma» preferimos la más antigua
  const r = await listarCargasRuta(supabase, {
    estado: 'en_ruta',
    camionId: cid || undefined,
    vendedorId: cid ? undefined : vid || undefined,
    limit: 40,
  });
  if (r.error) return { ok: false, error: r.error, carga: null };
  const list = [...(r.data || [])].sort((a, b) =>
    String(a.created_at || '').localeCompare(String(b.created_at || '')),
  );
  // Con camión: quedarnos con ese camion_id cuando la columna exista en filas.
  const scoped = cid
    ? list.filter((c) => !c.camion_id || String(c.camion_id) === cid)
    : list.filter((c) => String(c.vendedor_id || '') === vid);
  return { ok: true, carga: (scoped.length ? scoped : list)[0] || null, aviso: r.aviso || null };
}

/**
 * Suma productos a una carga existente (misma línea = +qty_cargada).
 * No descuenta CEDIS: eso lo hace el llamador antes/después.
 */
export async function sumarLineasACargaRuta(supabase, cargaId, items) {
  if (!supabase || !cargaId) return { ok: false, error: 'Carga inválida.' };
  const list = (items || []).filter((it) => it?.productoId && it.cantidad > 0);
  if (!list.length) return { ok: false, error: 'Sin líneas.' };

  const prev = await lineasDeCarga(supabase, cargaId);
  if (prev.error) return { ok: false, error: prev.error };
  const byProd = new Map((prev.data || []).map((l) => [String(l.producto_id), l]));

  for (const it of list) {
    const existente = byProd.get(String(it.productoId));
    if (existente?.id) {
      const nuevaQty = (Number(existente.qty_cargada) || 0) + it.cantidad;
      const patch = {
        qty_cargada: nuevaQty,
        precio: it.precio > 0 ? it.precio : (Number(existente.precio) || 0),
        producto_nombre: it.nombre || existente.producto_nombre || it.productoId,
      };
      const { error: eUp } = await supabase
        .from('ruta_carga_lineas')
        .update(patch)
        .eq('id', existente.id);
      if (eUp) return { ok: false, error: eUp.message };
      Object.assign(existente, patch);
    } else {
      const row = {
        carga_id: cargaId,
        producto_id: it.productoId,
        producto_nombre: it.nombre,
        precio: it.precio,
        qty_cargada: it.cantidad,
        qty_vendida: 0,
        qty_devuelta: 0,
      };
      const { data: inserted, error: eLin } = await supabase
        .from('ruta_carga_lineas')
        .insert([row])
        .select('*')
        .single();
      if (eLin) return { ok: false, error: eLin.message };
      if (inserted) byProd.set(String(it.productoId), inserted);
    }
  }
  return { ok: true };
}

/**
 * Devuelve piezas de una línea de carga a CEDIS (corregir error al cargar).
 * - Si la línea no tiene ventas: baja `qty_cargada` (o elimina la línea si queda en 0).
 * - Si ya hay ventas: solo se puede devolver lo disponible → sube `qty_devuelta`.
 */
export async function devolverLineaCargaRuta(supabase, {
  cargaId,
  lineaId,
  cantidad,
  usuarioNombre,
  rol,
  userId,
  motivo,
} = {}) {
  if (!puedeAccionVentaRuta(rol, userId, 'ruta_carga')) {
    return { ok: false, error: 'Sin privilegio para corregir la carga del camión.' };
  }
  const cid = String(cargaId || '').trim();
  const lid = String(lineaId || '').trim();
  const qty = Math.floor(Math.abs(Number(cantidad) || 0));
  if (!cid || !lid) return { ok: false, error: 'Falta la carga o la línea.' };
  if (!(qty > 0)) return { ok: false, error: 'Indica cuántas piezas devolver a CEDIS.' };
  if (!supabase) return { ok: false, error: 'Sin conexión.' };

  const { data: carga, error: eCarga } = await supabase
    .from('ruta_cargas')
    .select('id, folio, estado')
    .eq('id', cid)
    .maybeSingle();
  if (eCarga && faltaTabla(eCarga)) return { ok: false, error: AVISO_FALTA_VENTA_RUTA };
  if (eCarga) return { ok: false, error: eCarga.message };
  if (!carga) return { ok: false, error: 'Carga no encontrada.' };
  if (String(carga.estado || '').toLowerCase() !== 'en_ruta') {
    return { ok: false, error: 'Solo se puede corregir una carga en ruta.' };
  }

  const { data: lin, error: eLin } = await supabase
    .from('ruta_carga_lineas')
    .select('*')
    .eq('id', lid)
    .maybeSingle();
  if (eLin) return { ok: false, error: eLin.message };
  if (!lin || String(lin.carga_id) !== cid) {
    return { ok: false, error: 'Línea no encontrada en esta carga.' };
  }

  const disp = disponibleEnLineaCarga(lin);
  if (qty > disp) {
    return {
      ok: false,
      error: `Solo hay ${disp} disponible en el camión (ya vendido: ${Number(lin.qty_vendida) || 0}).`,
    };
  }

  const folio = carga.folio || cid;
  const prod = { id: lin.producto_id, nombre: lin.producto_nombre || lin.producto_id };
  const mov = await devolverCedisDesdeCarga(supabase, {
    producto: prod,
    cantidad: qty,
    motivo: motivo || `Corrección carga ${folio} · → CEDIS`,
    usuario: usuarioNombre || '—',
    folio,
  });
  if (!mov.ok) return { ok: false, error: `CEDIS · ${prod.nombre}: ${mov.error}` };

  const vendida = Number(lin.qty_vendida) || 0;
  const cargada = Number(lin.qty_cargada) || 0;
  const devuelta = Number(lin.qty_devuelta) || 0;
  let patch;
  let eliminada = false;

  if (vendida <= 0) {
    const nuevaCargada = cargada - qty;
    if (nuevaCargada <= 0 && devuelta <= 0) {
      const { error: eDel } = await supabase.from('ruta_carga_lineas').delete().eq('id', lid);
      if (eDel) return { ok: false, error: eDel.message, parcial: true, patch: mov.patch };
      eliminada = true;
      patch = null;
    } else {
      patch = {
        qty_cargada: Math.max(0, nuevaCargada),
        producto_nombre: lin.producto_nombre,
      };
      const { error: eUp } = await supabase.from('ruta_carga_lineas').update(patch).eq('id', lid);
      if (eUp) return { ok: false, error: eUp.message, parcial: true, patch: mov.patch };
    }
  } else {
    patch = { qty_devuelta: devuelta + qty };
    const { error: eUp } = await supabase.from('ruta_carga_lineas').update(patch).eq('id', lid);
    if (eUp) return { ok: false, error: eUp.message, parcial: true, patch: mov.patch };
  }

  return {
    ok: true,
    eliminada,
    linea: eliminada ? null : { ...lin, ...patch },
    patchProducto: mov.patch ? { id: prod.id, ...mov.patch, nombre: prod.nombre } : null,
    aviso: mov.aviso || null,
  };
}

export async function lineasDeCarga(supabase, cargaId) {
  if (!cargaId) return { data: [] };
  if (!supabase) {
    return { data: leerLS(LS_LINEAS, []).filter((l) => String(l.carga_id) === String(cargaId)) };
  }
  const { data, error } = await supabase.from('ruta_carga_lineas').select('*').eq('carga_id', cargaId);
  if (error && faltaTabla(error)) {
    return {
      data: leerLS(LS_LINEAS, []).filter((l) => String(l.carga_id) === String(cargaId)),
      aviso: AVISO_FALTA_VENTA_RUTA,
    };
  }
  if (error) return { data: [], error: error.message };
  return { data: data || [] };
}

/**
 * Carga camión desde CEDIS.
 * Si el camión (o vendedor) ya tiene una carga `en_ruta`, **suma** productos a esa misma carga
 * (una sola carga abierta por camión → inventario y POS más simples).
 * Destinatario: recolector Panel RT (repartidor_id) y/o usuario POS enlazado.
 * @param {Array<{productoId, nombre, precio, cantidad}>} lineas
 */
export async function crearCargaRuta(supabase, {
  vendedorNombre,
  vendedorId,
  repartidorId,
  camionId,
  camionEtiqueta,
  notas,
  lineas,
  usuarioNombre,
  rol,
  userId,
  inventario = [],
} = {}) {
  if (!puedeAccionVentaRuta(rol, userId, 'ruta_carga')) {
    return { ok: false, error: 'Sin privilegio para cargar el camión desde CEDIS.' };
  }
  const rtId = String(repartidorId || '').trim();
  let repId = String(vendedorId || '').trim();
  let repNombre = String(vendedorNombre || '').trim();

  if (supabase && rtId) {
    try {
      const { data: rt, error: eRt } = await supabase
        .from('repartidores')
        .select('id, nombre, activo')
        .eq('id', rtId)
        .maybeSingle();
      if (eRt) return { ok: false, error: eRt.message };
      if (!rt || rt.activo === false) {
        return { ok: false, error: 'El recolector del Panel RT no existe o está inactivo.' };
      }
      if (!repNombre) repNombre = rt.nombre || rtId;
      // Preferir usuario POS enlazado por nombre; si no, usar id del recolector RT
      if (!repId || String(repId).startsWith('rt:')) {
        const { data: usuarios } = await supabase
          .from('usuarios')
          .select('id, nombre, activo')
          .order('nombre')
          .limit(500);
        const match = (usuarios || []).find(
          (u) => u?.activo !== false && normNombrePersona(u.nombre) === normNombrePersona(rt.nombre),
        );
        repId = match ? String(match.id) : String(rt.id);
        if (match?.nombre) repNombre = match.nombre;
      }
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  } else if (supabase && repId) {
    const { data: uRep, error: eRep } = await supabase
      .from('usuarios')
      .select('id, nombre, rol, activo')
      .eq('id', repId)
      .maybeSingle();
    if (eRep) return { ok: false, error: eRep.message };
    if (!uRep || uRep.activo === false) {
      // Puede ser id de Panel RT guardado directo
      const { data: rt } = await supabase
        .from('repartidores')
        .select('id, nombre, activo')
        .eq('id', repId)
        .maybeSingle();
      if (!rt || rt.activo === false) {
        return { ok: false, error: 'El recolector / usuario seleccionado no existe o está inactivo.' };
      }
      if (!repNombre) repNombre = rt.nombre || repId;
    } else if (!repNombre) {
      repNombre = uRep.nombre || repId;
    }
  }

  if (!repId || !repNombre) {
    return { ok: false, error: 'Selecciona el recolector / repartidor destinatario de la carga.' };
  }
  const items = (lineas || [])
    .map((l) => ({
      productoId: String(l.productoId || l.producto_id || ''),
      nombre: l.nombre || l.producto_nombre || '',
      precio: round2(l.precio),
      cantidad: Math.floor(Math.abs(Number(l.cantidad) || 0)),
    }))
    .filter((l) => l.productoId && l.cantidad > 0);
  if (!items.length) return { ok: false, error: 'Agrega al menos un producto a la carga.' };
  if (!supabase) return { ok: false, error: 'Se requiere conexión a Supabase para descontar CEDIS.' };

  const cid = camionId ? String(camionId).trim() : '';

  // Reutilizar la carga abierta del camión (o del vendedor) si existe.
  // Si ya no queda Disp. (todo vendido/devuelto), se LIQUIDA esa carga y se abre una nueva:
  // así el historial de Devuelta/Vendida no contamina la recarga.
  let abierta = await buscarCargaAbiertaCamionRuta(supabase, {
    camionId: cid || null,
    vendedorId: repId,
  });
  if (!abierta.ok) return { ok: false, error: abierta.error };

  let cargaCerradaPorVacia = false;
  if (abierta.carga?.id) {
    const linPrev = await lineasDeCarga(supabase, abierta.carga.id);
    if (linPrev.error) return { ok: false, error: linPrev.error };
    const dispTotal = disponibleTotalCarga(linPrev.data || []);
    if (!(dispTotal > 0)) {
      const cierre = await liquidarCargaRuta(supabase, {
        cargaId: abierta.carga.id,
        usuarioNombre,
        rol,
        userId,
        devolverRestante: false,
        motivo: 'Camión sin disponible · cierre automático al recargar',
      });
      if (!cierre.ok) {
        return {
          ok: false,
          error: cierre.error || 'No se pudo cerrar la carga vacía antes de recargar.',
        };
      }
      cargaCerradaPorVacia = true;
      abierta = { ok: true, carga: null, aviso: abierta.aviso };
    }
  }

  let row = abierta.carga || null;
  let reusada = Boolean(row?.id);
  let folio = row?.folio || folioCarga();

  if (!row) {
    const payloadCarga = {
      folio,
      vendedor_id: repId,
      vendedor_nombre: repNombre,
      fecha: new Date().toISOString().slice(0, 10),
      estado: 'en_ruta',
      notas: notas
        || (cargaCerradaPorVacia ? 'Nueva carga tras camión vacío (historial anterior liquidado)' : null),
    };
    if (cid) payloadCarga.camion_id = cid;

    let { data, error } = await supabase
      .from('ruta_cargas')
      .insert([payloadCarga])
      .select('*')
      .single();
    // Si aún no existe la columna camion_id, reintentar sin ella
    if (error && cid && /camion_id|schema cache|column/i.test(String(error.message || ''))) {
      delete payloadCarga.camion_id;
      ({ data, error } = await supabase
        .from('ruta_cargas')
        .insert([payloadCarga])
        .select('*')
        .single());
    }
    if (error && faltaTabla(error)) return { ok: false, error: AVISO_FALTA_VENTA_RUTA };
    if (error) return { ok: false, error: error.message };
    row = data;
    folio = row.folio || folio;
  }

  const cargaId = row.id;
  const porId = new Map((inventario || []).map((p) => [String(p.id), p]));
  const patches = [];
  const debitadosCedis = [];
  let aviso = abierta.aviso || null;

  const rollbackCedisDebitado = async (motivo) => {
    for (const it of debitadosCedis) {
      const prod = porId.get(it.productoId) || { id: it.productoId, nombre: it.nombre };
      await devolverCedisDesdeCarga(supabase, {
        producto: prod,
        cantidad: it.cantidad,
        motivo: motivo || `Rollback carga ${folio}`,
        usuario: usuarioNombre || '—',
        folio,
      });
    }
  };

  for (const it of items) {
    const prod = porId.get(it.productoId) || { id: it.productoId, nombre: it.nombre };
    const mov = await descontarCedisParaCarga(supabase, {
      producto: prod,
      cantidad: it.cantidad,
      motivo: `Carga camión ruta ${folio} · CEDIS → ${repNombre}`,
      usuario: usuarioNombre || '—',
      folio,
    });
    if (!mov.ok) {
      // Compensar ítems ya descontados (evita Smoking/otros saliendo de CEDIS sin subir al camión).
      await rollbackCedisDebitado(
        `Rollback carga ${folio} (falló CEDIS · ${it.nombre || it.productoId})`,
      );
      return { ok: false, error: `CEDIS · ${it.nombre || it.productoId}: ${mov.error}`, cargaId, folio, reusada };
    }
    debitadosCedis.push(it);
    if (mov.patch) patches.push({ id: it.productoId, ...mov.patch, nombre: it.nombre });
    if (mov.aviso || mov.fallbackJson) {
      aviso = mov.aviso || 'Stock CEDIS actualizado (modo respaldo). Ejecuta supabase/fix_stock_delta_atomico.sql.';
    }
  }

  const sum = await sumarLineasACargaRuta(supabase, cargaId, items);
  if (!sum.ok) {
    await rollbackCedisDebitado(`Rollback carga ${folio} (falló registrar líneas)`);
    return { ok: false, error: sum.error, cargaId, folio, reusada };
  }

  const registro = await registrarEventoCargaRuta(supabase, {
    cargaId,
    cargaFolio: folio,
    camionId: cid || null,
    camionEtiqueta: camionEtiqueta || null,
    vendedorId: repId,
    vendedorNombre: repNombre,
    usuarioId: userId,
    usuarioNombre,
    reusada,
    cargaCerradaPorVacia,
    lineas: items,
    notas: notas || null,
  });
  if (registro.aviso) {
    aviso = aviso ? `${aviso} · ${registro.aviso}` : registro.aviso;
  }

  return {
    ok: true,
    carga: row,
    patches,
    aviso,
    reusada,
    cargaCerradaPorVacia,
    evento: registro.evento || null,
    ticket: registro.ticket || null,
  };
}

// ─── Efectivo en tránsito: ver rutaTransito.js (reexport arriba) ───

// ─── Pedido en Compras (recepción en tienda) ─────────────────────

/** Crea pedido en Compras para que el cajero verifique y reciba la mercancía. */
export async function crearPedidoCompraDesdeVentaRuta(supabase, {
  sucursalId,
  folioVenta: folio,
  articulos,
  total,
  vendedorNombre,
  metodoPago = null,
  montoEfectivo = 0,
  montoCredito = 0,
} = {}) {
  if (!supabase) return { ok: false, error: 'Sin conexión.' };
  const suc = normalizarCodigoTienda(sucursalId);
  if (!suc || suc === 'MAIN' || suc === 'CEDIS') return { ok: false, error: 'Sucursal inválida para pedido.' };
  const items_pedido = (articulos || []).map((a) => ({
    id: a.producto_id || a.productoId,
    nombre: a.nombre,
    qty_pedido: Math.floor(Number(a.cantidad) || 0),
    costo_est: round2(a.precio),
    stock_teorico: 0,
  })).filter((i) => i.id && i.qty_pedido > 0);
  if (!items_pedido.length) return { ok: false, error: 'Sin artículos para el pedido.' };

  const mp = String(metodoPago || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const etiquetaMetodo = (mp === 'credito' || mp === 'mixto' || mp === 'efectivo')
    ? ` · metodo ${mp}`
    : '';
  // Mixto: embeber efe/cre para que al recibir el gasto use solo efectivo
  // aunque falle el lookup de ruta_ventas.
  let etiquetaMontos = '';
  if (mp === 'mixto') {
    const arts = Array.isArray(articulos) ? articulos : [];
    const mix = arts.find((a) => a && a._pago_mixto);
    const efe = round2(mix?.efectivo ?? montoEfectivo);
    const cre = round2(mix?.credito ?? montoCredito);
    if (efe + cre > 0) {
      etiquetaMontos = ` · efe ${efe.toFixed(2)} · cre ${cre.toFixed(2)}`;
    }
  }

  const { data, error } = await supabase
    .from('compras')
    .insert([{
      proveedor_id: null,
      sucursal_id: suc,
      total: round2(total),
      notas: `Venta en ruta ${folio} · ${vendedorNombre || ''}${etiquetaMetodo}${etiquetaMontos}`.trim(),
      estado: 'pedido',
      items_pedido,
      items: [],
    }])
    .select('id')
    .single();
  if (error) return { ok: false, error: error.message };
  return { ok: true, id: data?.id };
}

/**
 * Al presionar Recibir en Compras, carga el efectivo a RC/VentaRuta y el crédito a la cuenta.
 * Si la venta ya tenía esos cargos (pedidos anteriores), no los duplica.
 */
export async function liberarCargosVentaRutaAlRecibir(supabase, { compra, usuarioNombre } = {}) {
  if (!supabase || !compra?.id) return { ok: false, error: 'Sin compra.' };
  if (!esCompraVentaEnRuta(compra)) return { ok: true, omitido: 'no_ruta' };
  const venta = await resolverVentaRutaDeCompra(supabase, compra);
  if (!venta?.id) {
    return {
      ok: false,
      error: 'No se encontró la venta en ruta de este pedido. El inventario entró; el efectivo y el crédito no se cargaron.',
    };
  }

  const pago = montosPagoDesdeVentaRuta(venta);
  const avisos = [];
  let transitoId = venta.transito_id || null;

  if (pago.montoEfectivo > 0 && !transitoId) {
    const folioEfe = familiaFoliosPago(venta.folio, pago.metodo).efectivo || venta.folio;
    const ya = await supabase
      .from('transito_efectivo')
      .select('id')
      .eq('num_traspaso', folioEfe)
      .limit(1);
    if (ya.data?.[0]?.id) {
      transitoId = ya.data[0].id;
    } else {
      let vendedorId = '';
      let repartidorId = '';
      if (venta.carga_id) {
        const c = await supabase
          .from('ruta_cargas')
          .select('vendedor_id')
          .eq('id', venta.carga_id)
          .maybeSingle();
        const vid = String(c.data?.vendedor_id || '').trim();
        if (vid && !/^[0-9a-f-]{36}$/i.test(vid) && !vid.startsWith('rt:')) repartidorId = vid;
        else vendedorId = vid;
      }
      const tr = await registrarEfectivoTransitoVentaRuta(supabase, {
        sucursalOrigen: venta.cliente_id,
        monto: pago.montoEfectivo,
        folioVenta: folioEfe,
        vendedorId: vendedorId || undefined,
        vendedorNombre: venta.vendedor_nombre || usuarioNombre,
        repartidorId: repartidorId || undefined,
        nota: `Venta ruta ${venta.folio} · ${pago.metodo === 'mixto' ? `mixto efectivo ${pago.montoEfectivo}` : 'efectivo'} · recibida · ${venta.cliente_nombre || venta.cliente_id}`,
      });
      if (!tr.ok) return { ok: false, error: tr.error || 'No se registró el efectivo en RC/VentaRuta.' };
      transitoId = tr.id;
      avisos.push(`Efectivo ${pago.montoEfectivo.toFixed(2)} en RC/VentaRuta.`);
    }
  }

  if (pago.montoCredito > 0) {
    const ex = await supabase
      .from('ruta_cxc_movimientos')
      .select('id')
      .eq('venta_id', venta.id)
      .eq('tipo', 'cargo')
      .limit(1);
    if (!ex.data?.length) {
      const folioCre = familiaFoliosPago(venta.folio, pago.metodo).credito || venta.folio;
      const cxc = await registrarCargoCreditoRuta(supabase, {
        clienteTipo: venta.cliente_tipo || 'sucursal',
        clienteId: venta.cliente_id,
        clienteNombre: venta.cliente_nombre || venta.cliente_id,
        monto: pago.montoCredito,
        ventaId: venta.id,
        cargaId: venta.carga_id,
        folioVenta: folioCre,
        usuarioNombre: usuarioNombre || venta.vendedor_nombre,
        notas: pago.metodo === 'mixto'
          ? `Venta ${venta.folio} · mixto crédito ${pago.montoCredito} · recibida`
          : `Venta ${venta.folio}`,
      });
      if (!cxc.ok) {
        if (transitoId) {
          await supabase.from('ruta_ventas').update({ transito_id: String(transitoId) }).eq('id', venta.id);
        }
        return { ok: false, error: cxc.error || 'No se registró el crédito.', transitoId };
      }
      avisos.push(`Crédito ${pago.montoCredito.toFixed(2)} en la cuenta de la tienda.`);
    }
  }

  const patch = {};
  if (transitoId && String(transitoId) !== String(venta.transito_id || '')) {
    patch.transito_id = String(transitoId);
  }
  const estadoCre = String(venta.estado_credito || '').toLowerCase();
  if (pago.montoCredito > 0 && estadoCre !== 'pagado' && estadoCre !== 'anulado' && estadoCre !== 'pendiente') {
    patch.estado_credito = 'pendiente';
  }
  if (ventaPendienteRecepcion(venta)) {
    patch.articulos = quitarMarcaRecepcionPendiente(venta.articulos);
  }
  if (Object.keys(patch).length) {
    const { error } = await supabase.from('ruta_ventas').update(patch).eq('id', venta.id);
    if (error) return { ok: false, error: error.message, transitoId, avisos };
  }
  return {
    ok: true,
    transitoId,
    montoEfectivo: pago.montoEfectivo,
    montoCredito: pago.montoCredito,
    avisos,
  };
}

// ─── Ventas POS ───────────────────────────────────────────────────

export async function listarVentasRuta(supabase, { cargaId, limit = 200 } = {}) {
  if (!supabase) {
    let list = leerLS(LS_VENTAS, []);
    if (cargaId) list = list.filter((v) => String(v.carga_id) === String(cargaId));
    return { data: list.slice(0, limit) };
  }
  let q = supabase.from('ruta_ventas').select('*').order('created_at', { ascending: false }).limit(limit);
  if (cargaId) q = q.eq('carga_id', cargaId);
  const { data, error } = await q;
  if (error && faltaTabla(error)) {
    let list = leerLS(LS_VENTAS, []);
    if (cargaId) list = list.filter((v) => String(v.carga_id) === String(cargaId));
    return { data: list.slice(0, limit), aviso: AVISO_FALTA_VENTA_RUTA };
  }
  if (error) return { data: [], error: error.message };
  return { data: data || [] };
}

/**
 * Cierra una venta POS de ruta (un folio por sucursal/cliente).
 * Existencia = todo el camión (cargas en_ruta); `cargaId` es opcional (compat).
 * Sin cargaId se usa el inventario consolidado del repartidor / cargas activas.
 */
export async function registrarVentaRuta(supabase, {
  cargaId,
  vendedorId,
  repartidorId,
  clienteTipo,
  clienteId,
  clienteNombre,
  metodoPago,
  articulos,
  vendedorNombre,
  montoEfectivo: optsMontoEfectivo = 0,
  montoCredito: optsMontoCredito = 0,
} = {}) {
  if (!supabase) return { ok: false, error: 'Se requiere conexión.' };
  const mp = String(metodoPago || '').toLowerCase();
  if (mp !== 'efectivo' && mp !== 'credito' && mp !== 'mixto') {
    return { ok: false, error: 'Método: efectivo, crédito o mixto.' };
  }
  const tipoCli = String(clienteTipo || '') === 'externo' ? 'externo' : 'sucursal';
  if (!clienteId) return { ok: false, error: 'Elige sucursal o cliente.' };

  const arts = (articulos || [])
    .map((a) => ({
      producto_id: String(a.productoId || a.producto_id || ''),
      nombre: a.nombre || '',
      precio: round2(a.precio),
      cantidad: Math.floor(Math.abs(Number(a.cantidad) || 0)),
    }))
    .filter((a) => a.producto_id && a.cantidad > 0)
    .map((a) => ({ ...a, importe: round2(a.precio * a.cantidad) }));
  if (!arts.length) return { ok: false, error: 'Agrega productos a la venta.' };
  const total = round2(arts.reduce((s, a) => s + a.importe, 0));

  let montoEfe = round2(optsMontoEfectivo);
  let montoCre = round2(optsMontoCredito);
  if (mp === 'efectivo') {
    montoEfe = total;
    montoCre = 0;
  } else if (mp === 'credito') {
    montoEfe = 0;
    montoCre = total;
  } else {
    // mixto
    if (!(montoEfe >= 0) || !(montoCre >= 0)) {
      return { ok: false, error: 'En mixto indica montos de efectivo y crédito.' };
    }
    if (Math.abs(round2(montoEfe + montoCre) - total) > 0.02) {
      return { ok: false, error: `Mixto debe sumar ${total.toFixed(2)} (efectivo + crédito).` };
    }
    if (montoEfe <= 0 && montoCre <= 0) {
      return { ok: false, error: 'Mixto: al menos un monto debe ser mayor a 0.' };
    }
  }

  let lineas = [];
  let cargasList = [];
  const cargaFija = String(cargaId || '').trim();
  if (cargaFija) {
    const linRes = await lineasDeCarga(supabase, cargaFija);
    if (linRes.error) return { ok: false, error: linRes.error };
    lineas = linRes.data || [];
    cargasList = [{ id: cargaFija }];
  } else {
    const filtros = { estado: 'en_ruta', limit: 80 };
    // Cargas guardan vendedor_id = usuario POS o id Panel RT (repartidores.id).
    if (vendedorId) filtros.vendedorId = vendedorId;
    else if (repartidorId) filtros.vendedorId = String(repartidorId);
    const cRes = await listarCargasRuta(supabase, filtros);
    if (cRes.error) return { ok: false, error: cRes.error };
    cargasList = cRes.data || [];
    // Si filtró por usuario y no halló, reintentar con id Panel RT.
    if (!cargasList.length && vendedorId && repartidorId
      && String(vendedorId) !== String(repartidorId)) {
      const c2 = await listarCargasRuta(supabase, {
        estado: 'en_ruta',
        limit: 80,
        vendedorId: String(repartidorId),
      });
      if (!c2.error) cargasList = c2.data || [];
    }
    if (!cargasList.length) {
      return { ok: false, error: 'No hay mercancía en ruta. Carga el camión primero.' };
    }
    const lr = await lineasDeVariasCargas(supabase, cargasList);
    if (lr.error) return { ok: false, error: lr.error };
    lineas = lr.data || [];
  }

  const byProd = new Map();
  for (const l of lineas) {
    const pid = String(l.producto_id || '');
    if (!pid) continue;
    if (!byProd.has(pid)) byProd.set(pid, []);
    byProd.get(pid).push(l);
  }

  const allAsign = [];
  for (const a of arts) {
    const lines = byProd.get(a.producto_id) || [];
    if (!lines.length) {
      return { ok: false, error: `${a.nombre || a.producto_id} no está en el camión.` };
    }
    const asg = asignarVentaALineasProducto(lines, a.cantidad);
    if (!asg.ok) {
      return { ok: false, error: `${a.nombre || a.producto_id}: ${asg.error}` };
    }
    for (const x of asg.asignaciones) {
      allAsign.push(x);
    }
  }

  const primaryCargaId = cargaFija
    || String(allAsign[0]?.cargaId || cargasList[0]?.id || '').trim();
  if (!primaryCargaId) {
    return { ok: false, error: 'No se pudo asociar la venta a una carga en ruta.' };
  }

  const folio = folioVenta(mp);
  const foliosPago = familiaFoliosPago(folio, mp);
  // Guarda asignación exacta por línea de camión para poder revertir al cancelar.
  const lineasCamionMeta = allAsign.map((x) => ({
    lineaId: x.linea?.id || null,
    cargaId: x.cargaId || x.linea?.carga_id || null,
    productoId: String(x.linea?.producto_id || ''),
    qty: round3(x.qty),
  })).filter((x) => x.lineaId && x.qty > 0);
  const artsGuardar = [...arts];
  if (mp === 'mixto') {
    artsGuardar.push({
      _pago_mixto: true,
      efectivo: montoEfe,
      credito: montoCre,
      folio_efectivo: foliosPago.efectivo,
      folio_credito: foliosPago.credito,
    });
  }
  if (lineasCamionMeta.length) {
    artsGuardar.push({ _lineas_camion: lineasCamionMeta });
  }
  // Tienda: el dinero espera a que el cajero presione Recibir y confirme el inventario.
  const esperaRecepcion = tipoCli === 'sucursal';
  if (esperaRecepcion) {
    artsGuardar.push({ _recepcion_pendiente: true });
  }
  const ventaPayload = {
    carga_id: primaryCargaId,
    folio,
    cliente_tipo: tipoCli,
    cliente_id: String(clienteId),
    cliente_nombre: clienteNombre || String(clienteId),
    metodo_pago: mp,
    total,
    articulos: artsGuardar,
    vendedor_nombre: vendedorNombre || null,
    estado_credito: !esperaRecepcion && montoCre > 0 ? 'pendiente' : null,
  };

  const { data: ventaRow, error } = await supabase
    .from('ruta_ventas')
    .insert([ventaPayload])
    .select('*')
    .single();
  if (error && faltaTabla(error)) {
    // Schema viejo sin estado_credito
    const slim = { ...ventaPayload };
    delete slim.estado_credito;
    const retry = await supabase.from('ruta_ventas').insert([slim]).select('*').single();
    if (retry.error) return { ok: false, error: retry.error.message };
    Object.assign(ventaPayload, retry.data);
  } else if (error) {
    return { ok: false, error: error.message };
  }

  const venta = ventaRow || ventaPayload;

  // Descuenta existencia del camión (puede tocar varias líneas / cargas)
  const vendidoPorLinea = new Map();
  for (const asg of allAsign) {
    const id = asg.linea?.id;
    if (!id) continue;
    vendidoPorLinea.set(id, (vendidoPorLinea.get(id) || 0) + asg.qty);
  }
  const vendidoAntes = new Map();
  for (const [linId, qtyAdd] of vendidoPorLinea) {
    const lin = lineas.find((l) => String(l.id) === String(linId));
    if (!lin) continue;
    const antes = Number(lin.qty_vendida) || 0;
    vendidoAntes.set(linId, antes);
    const nueva = round3(antes + qtyAdd);
    // Condición anti–oversell: solo si qty_vendida no cambió desde la lectura
    const { data: upRows, error: eUp } = await supabase
      .from('ruta_carga_lineas')
      .update({ qty_vendida: nueva })
      .eq('id', linId)
      .eq('qty_vendida', antes)
      .select('id');
    if (eUp) {
      await revertirQtyVendidaCamion(supabase, vendidoAntes, vendidoPorLinea);
      return { ok: false, error: eUp.message };
    }
    if (!upRows?.length) {
      await revertirQtyVendidaCamion(supabase, vendidoAntes, vendidoPorLinea);
      return {
        ok: false,
        error: 'El inventario del camión cambió (otra venta concurrente). Reintenta.',
      };
    }
    lin.qty_vendida = nueva;
  }

  async function revertirSiFallaPostVenta() {
    await revertirQtyVendidaCamion(supabase, vendidoAntes, vendidoPorLinea);
  }

  let compraId = null;
  let traspasoId = null;
  let traspasoFolio = null;
  let transitoId = null;
  const avisos = [];

  async function enlazarVenta(extra = {}) {
    const patch = { ...extra };
    if (compraId) patch.compra_id = compraId;
    if (traspasoId) patch.traspaso_id = traspasoId;
    if (transitoId) patch.transito_id = String(transitoId);
    if (!Object.keys(patch).length) return;
    const { error: eLink } = await supabase.from('ruta_ventas').update(patch).eq('id', venta.id);
    if (eLink) {
      // Columna traspaso_id aún no migrada: reintentar sin ella.
      if (patch.traspaso_id && /traspaso_id/i.test(eLink.message || '')) {
        const { traspaso_id: _omit, ...sinTrp } = patch;
        if (Object.keys(sinTrp).length) {
          const r2 = await supabase.from('ruta_ventas').update(sinTrp).eq('id', venta.id);
          if (r2.error) avisos.push(`enlace venta: ${r2.error.message}`);
        }
        avisos.push('Ejecuta supabase/fix_ruta_ventas_traspaso.sql para guardar traspaso_id en la venta.');
      } else {
        avisos.push(`enlace venta: ${eLink.message}`);
        // Asegurar transito_id aunque falle el patch combinado (evita huérfanos en Pendientes).
        if (transitoId) {
          const r3 = await supabase
            .from('ruta_ventas')
            .update({ transito_id: String(transitoId) })
            .eq('id', venta.id);
          if (r3.error) avisos.push(`enlace transito_id: ${r3.error.message}`);
        }
      }
    }
  }

  // Sucursal propia → pedido en Compras (cajero verifica y recibe)
  if (tipoCli === 'sucursal') {
    const ped = await crearPedidoCompraDesdeVentaRuta(supabase, {
      sucursalId: clienteId,
      folioVenta: folio,
      articulos: arts,
      total,
      vendedorNombre,
      metodoPago: mp,
      montoEfectivo: montoEfe,
      montoCredito: montoCre,
    });
    if (!ped.ok) {
      await revertirSiFallaPostVenta();
      return { ok: false, error: ped.error || 'No se creó el pedido en Compras.' };
    }
    compraId = ped.id;
    await enlazarVenta();
  }

  if (!esperaRecepcion && montoEfe > 0) {
    // Efectivo → RC/VentaRuta (transito_efectivo tipo «Venta Ruta»).
    // Aparece en Pendientes por liquidar; NO va a RC Abarrotes (ese es corte de tienda).
    let ridTransito = repartidorId ? String(repartidorId) : '';
    if (!ridTransito) {
      for (const c of cargasList) {
        const vid = String(c?.vendedor_id || '').trim();
        if (vid && !/^[0-9a-f-]{36}$/i.test(vid) && !vid.startsWith('rt:')) {
          ridTransito = vid;
          break;
        }
      }
    }
    const folioEfe = foliosPago.efectivo || folio;
    const tr = await registrarEfectivoTransitoVentaRuta(supabase, {
      sucursalOrigen: tipoCli === 'sucursal' ? clienteId : ALMACEN_CENTRAL,
      monto: montoEfe,
      folioVenta: folioEfe,
      vendedorId,
      vendedorNombre,
      repartidorId: ridTransito || undefined,
      nota: `Venta ruta ${folio} · ${mp === 'mixto' ? `mixto efectivo ${montoEfe} · ${folioEfe}` : 'efectivo'} · ${clienteNombre || clienteId}`,
    });
    if (!tr.ok) {
      await enlazarVenta();
      return {
        ok: false,
        error: tr.error || 'No se registró el efectivo en RC/VentaRuta (tránsito).',
        compraId,
        traspasoId,
        traspasoFolio,
        venta: { ...venta, compra_id: compraId, traspaso_id: traspasoId },
        avisos: avisos.length ? avisos : undefined,
      };
    }
    transitoId = tr.id;
    avisos.push(`Efectivo ${montoEfe.toFixed(2)} en RC/VentaRuta · ${vendedorNombre || 'recolector'} (Pendientes).`);
  }

  if (!esperaRecepcion && montoCre > 0) {
    const folioCre = foliosPago.credito || folio;
    const cxc = await registrarCargoCreditoRuta(supabase, {
      clienteTipo: tipoCli,
      clienteId,
      clienteNombre: clienteNombre || String(clienteId),
      monto: montoCre,
      ventaId: venta.id,
      cargaId: primaryCargaId,
      folioVenta: folioCre,
      usuarioNombre: vendedorNombre,
      notas: mp === 'mixto'
        ? `Venta ${folio} · mixto crédito ${montoCre} · ${folioCre}`
        : `Venta ${folio}`,
    });
    if (!cxc.ok) {
      await enlazarVenta();
      return {
        ok: false,
        error: cxc.error || 'No se registró el crédito.',
        compraId,
        traspasoId,
        traspasoFolio,
        venta: { ...venta, compra_id: compraId, traspaso_id: traspasoId },
        avisos: avisos.length ? avisos : undefined,
      };
    }
  }

  if (esperaRecepcion && compraId) {
    avisos.push(
      'El efectivo, el crédito, el corte de abarrotes, la liquidación y RC/VentaRuta se cargan cuando la tienda presione Recibir.',
    );
  }

  await enlazarVenta();

  return {
    ok: true,
    esperaRecepcion: Boolean(esperaRecepcion && compraId),
    venta: {
      ...venta,
      compra_id: compraId,
      traspaso_id: traspasoId,
      transito_id: transitoId,
    },
    cuenta: mp === 'mixto' ? 'mixto' : mp === 'credito' ? 'credito' : 'efectivo',
    compraId,
    traspasoId,
    traspasoFolio,
    transitoId,
    montoEfectivo: montoEfe,
    montoCredito: montoCre,
    cargaId: primaryCargaId,
    avisos: avisos.length ? avisos : undefined,
  };
}

/**
 * Cierra una carga en ruta (estado → liquidada).
 * — Si queda mercancía disponible y `devolverRestante`, la regresa a CEDIS.
 * — Si queda disponible y no se pide devolver: error (hay que devolver o forzar vacío).
 * — Con ventas y sin resto: marca liquidada (ciclo camión → venta → cierre).
 */
export async function liquidarCargaRuta(supabase, {
  cargaId,
  usuarioNombre,
  rol,
  userId,
  devolverRestante = false,
  motivo,
} = {}) {
  if (!puedeAccionVentaRuta(rol, userId, 'ruta_carga')
    && !puedeAccionVentaRuta(rol, userId, 'ruta_liquidacion')
    && !puedeAccionVentaRuta(rol, userId, 'ruta_corte')) {
    return { ok: false, error: 'Sin privilegio para liquidar / cerrar la carga del camión.' };
  }
  const id = String(cargaId || '').trim();
  if (!id) return { ok: false, error: 'Falta la carga.' };
  if (!supabase) return { ok: false, error: 'Sin conexión.' };

  const { data: carga, error: eCarga } = await supabase
    .from('ruta_cargas')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (eCarga && faltaTabla(eCarga)) return { ok: false, error: AVISO_FALTA_VENTA_RUTA };
  if (eCarga) return { ok: false, error: eCarga.message };
  if (!carga) return { ok: false, error: 'Carga no encontrada.' };

  const estado = String(carga.estado || '').toLowerCase();
  if (estado === 'liquidada') {
    return { ok: true, carga, yaLiquidada: true };
  }
  if (estado === 'cancelada') {
    return { ok: false, error: 'Una carga cancelada no se liquida.' };
  }
  if (estado && estado !== 'en_ruta' && estado !== 'armada') {
    return { ok: false, error: `Estado «${estado}» no permite liquidar.` };
  }

  const lin = await lineasDeCarga(supabase, id);
  if (lin.error) return { ok: false, error: lin.error };
  const lineas = lin.data || [];
  const restante = round3(lineas.reduce((s, l) => s + disponibleEnLineaCarga(l), 0));
  const patches = [];
  const folio = carga.folio || id;

  if (restante > 0) {
    if (!devolverRestante) {
      return {
        ok: false,
        error: `Quedan ${restante} pza disponibles en el camión. Devuélvelas a CEDIS o marca «devolver restante» al liquidar.`,
        restante,
      };
    }
    for (const l of lineas) {
      const qty = disponibleEnLineaCarga(l);
      if (!(qty > 0)) continue;
      const prod = { id: l.producto_id, nombre: l.producto_nombre || l.producto_id };
      const mov = await devolverCedisDesdeCarga(supabase, {
        producto: prod,
        cantidad: qty,
        motivo: motivo || `Liquidación carga ${folio} · resto → CEDIS`,
        usuario: usuarioNombre || '—',
        folio,
      });
      if (!mov.ok) {
        return { ok: false, error: `CEDIS · ${prod.nombre}: ${mov.error}`, parcial: true, patches, restante };
      }
      if (mov.patch) patches.push({ id: prod.id, ...mov.patch, nombre: prod.nombre });
      const { error: eUp } = await supabase
        .from('ruta_carga_lineas')
        .update({ qty_devuelta: (Number(l.qty_devuelta) || 0) + qty })
        .eq('id', l.id);
      if (eUp) return { ok: false, error: eUp.message, parcial: true, patches };
    }
  }

  const ahora = new Date().toISOString();
  const notasExtra = [
    String(carga.notas || '').trim(),
    `Liquidada ${ahora.slice(0, 16).replace('T', ' ')} · ${usuarioNombre || '—'}`,
    motivo ? `Motivo: ${motivo}` : null,
  ].filter(Boolean).join(' · ');

  const patchCarga = {
    estado: 'liquidada',
    liquidada_at: ahora,
    notas: notasExtra || null,
  };
  let { data: updated, error: eUpd } = await supabase
    .from('ruta_cargas')
    .update(patchCarga)
    .eq('id', id)
    .select('*')
    .single();
  // Columna liquidada_at opcional en schemas viejos
  if (eUpd && /liquidada_at/i.test(String(eUpd.message || ''))) {
    const { liquidada_at: _omit, ...sinLiq } = patchCarga;
    ({ data: updated, error: eUpd } = await supabase
      .from('ruta_cargas')
      .update(sinLiq)
      .eq('id', id)
      .select('*')
      .single());
  }
  if (eUpd) return { ok: false, error: eUpd.message, parcial: true, patches };

  return {
    ok: true,
    carga: updated,
    patches,
    restanteDevuelto: restante > 0 ? restante : 0,
  };
}

export async function listarStockCedisRuta() {
  return { data: [], aviso: 'El almacén de ruta es MAIN · CEDIS. Usa Productos / inventario central.' };
}
export async function stockProductoCedisRuta() {
  return 0;
}
export async function moverStockCedisRuta() {
  return { ok: false, error: 'Usa carga de camión (descuenta MAIN) o Ajuste de inventario.' };
}

/** Compat: liquidaciones de capital antiguas (deprecado). */
export async function listarLiquidacionesRuta() {
  return { data: [] };
}
