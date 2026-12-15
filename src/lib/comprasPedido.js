import {
  debeUsarCostoPrecioRuta,
  familiaMarcaPrecioRuta,
  precioRutaEfectivoParaCosto,
  TARIFA_CEDIS_POR_MARCA,
} from './proveedoresCostoRuta.js';

/** Cantidad sugerida según stock actual y mínimo configurado. */
export function sugerirQtyPedido(p, umbralCatalogo, vendidoPeriodo = 0) {
  const stock = Number(p.stock) || 0;
  const min =
    p.stock_minimo != null && !Number.isNaN(Number(p.stock_minimo))
      ? Math.max(0, Number(p.stock_minimo))
      : Math.max(1, Number(umbralCatalogo) || 8);

  const ventasBoost = vendidoPeriodo > 0 ? Math.ceil(vendidoPeriodo * 0.35) : 0;
  const objetivoBase = Math.max(min * 2, min + 6, Number(umbralCatalogo) + 4);
  const objetivo = objetivoBase + ventasBoost;

  if (stock >= min && stock >= objetivo * 0.85) return 0;
  return Math.max(1, Math.round(objetivo - stock));
}

/**
 * Costo estimado para pedidos/recepción.
 * Precio Venta en Ruta solo para marcas CEDIS/cigarros o proveedores configurados.
 * Bebidas (Coca, etc.) usan precio_compra_con aunque tengan precio_ruta del camión.
 */
export function costoEstimadoProducto(p, opts = {}) {
  if (debeUsarCostoPrecioRuta(p, opts)) {
    const ruta = precioRutaEfectivoParaCosto(p, opts.catalogo || []);
    if (ruta != null) return ruta;
    // Nunca caer en precio_compra ($5.25) para Smoking/Marlboro/Pall Mall.
    const fam = familiaMarcaPrecioRuta(p?.nombre || p?.producto_nombre);
    const fija = fam ? TARIFA_CEDIS_POR_MARCA[fam] : null;
    if (fija != null && fija > 0) return Math.round(fija * 100) / 100;
    if (/(SMOKING)/i.test(String(opts.proveedorNombre || ''))) {
      return Math.round(TARIFA_CEDIS_POR_MARCA.SMOKING * 100) / 100;
    }
  }
  const compraCon = Number(p?.precio_compra_con || p?.costo) || 0;
  if (compraCon > 0) return Math.round(compraCon * 100) / 100;
  const compraSin = Number(p?.precio_compra_sin) || 0;
  if (compraSin > 0) return Math.round(compraSin * 100) / 100;
  const pr = Number(p?.precio) || 0;
  return Math.round(pr * 0.7 * 100) / 100;
}

/** Suma unidades vendidas por producto.id en un listado de ventas. */
export function ventasPorProductoDesdeVentas(ventas) {
  const map = {};
  for (const v of ventas || []) {
    const arts = Array.isArray(v.articulos) ? v.articulos : [];
    for (const a of arts) {
      const id = a.id ?? a.codigo ?? a.producto_id;
      if (!id) continue;
      const key = String(id);
      const q = Number(a.qty ?? a.cantidad ?? 1) || 1;
      map[key] = (map[key] || 0) + q;
    }
  }
  return map;
}

/** Ventas por producto y por día (YYYY-MM-DD). */
export function ventasPorProductoPorDia(ventas) {
  const map = {};
  for (const v of ventas || []) {
    const day = v.created_at ? String(v.created_at).slice(0, 10) : 'sin-fecha';
    for (const a of v.articulos || []) {
      const id = a.id ?? a.codigo ?? a.producto_id;
      if (!id) continue;
      const key = String(id);
      if (!map[key]) map[key] = {};
      const q = Number(a.qty ?? a.cantidad ?? 1) || 1;
      map[key][day] = (map[key][day] || 0) + q;
    }
  }
  return map;
}

/** Últimos N días calendario (más reciente al final). */
export function ultimosDias(n = 7) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

export function etiquetaDiaCorto(iso) {
  if (!iso || iso === 'sin-fecha') return '—';
  const d = new Date(`${iso}T12:00:00`);
  return d.toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric' });
}
