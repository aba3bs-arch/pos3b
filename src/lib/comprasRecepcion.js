import { codigosDeProducto, productoTieneCodigo } from './buscarProductoTexto.js';
import { empaqueSodaPiezas } from './empaqueSoda.js';

export function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/**
 * Piezas por caja/paquete para compras.
 * Usa campo explícito del producto o heurística Pepsi/Coca; si no, 1 (el costo es por pieza).
 */
export function empaqueCompraPiezas(producto) {
  const explicit = Number(
    producto?.piezas_paquete
      ?? producto?.piezas_empaque
      ?? producto?.empaque
      ?? producto?.unidades_caja,
  );
  if (Number.isFinite(explicit) && explicit >= 2) return Math.floor(explicit);
  const soda = empaqueSodaPiezas(producto);
  if (soda && soda >= 2) return soda;
  return 1;
}

/** Costo unitario (pieza) a partir del costo de caja/paquete. */
export function costoPiezaDesdePaquete(costoPaquete, empaque = 1) {
  const emp = Math.max(1, Number(empaque) || 1);
  return round2((Number(costoPaquete) || 0) / emp);
}

/** Costo de caja/paquete a partir del costo por pieza. */
export function costoPaqueteDesdePieza(costoPieza, empaque = 1) {
  const emp = Math.max(1, Number(empaque) || 1);
  return round2((Number(costoPieza) || 0) * emp);
}

/**
 * Suma de la recepción/pedido.
 * Por defecto `costo_est` es costo de caja/paquete: el importe de línea es
 * (costo_caja / empaque) × qty piezas.
 */
export function totalLineasCompra(lines, {
  qtyKey = 'qty_recibido',
  costoKey = 'costo_est',
  costoEsPaquete = true,
} = {}) {
  return round2(
    (lines || []).reduce((acc, l) => {
      const qty = Number(l?.[qtyKey]) || 0;
      if (!(qty > 0)) return acc;
      const costoRaw = Number(l?.[costoKey]) || 0;
      const emp = Math.max(1, Number(l.empaque) || 1);
      if (!costoEsPaquete) return acc + round2(qty * costoRaw);
      // Si la qty es múltiplo del empaque, usa cajas enteras (evita 334/12*12 = 333.96).
      if (emp > 1 && qty % emp === 0) {
        return acc + round2(costoRaw * (qty / emp));
      }
      return acc + round2(qty * (costoRaw / emp));
    }, 0),
  );
}

/** Interpreta el total del ticket escrito en el prompt (825, $825.00, 825,50). */
export function parseTotalTicket(raw) {
  let s = String(raw ?? '').trim();
  if (!s) return NaN;
  s = s.replace(/\$/g, '').replace(/\bMXN\b/gi, '').replace(/\s+/g, '').trim();
  if (!s) return NaN;
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s)) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (s.includes(',') && !s.includes('.')) {
    s = s.replace(',', '.');
  } else {
    s = s.replace(/,/g, '');
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

/**
 * Ajusta costos unitarios para que Σ(qty × costo) cuadre exactamente con el ticket.
 * El residuo de centavos se aplica a la línea de mayor importe.
 */
export function ajustarCostosAlTicket(items, totalTicket) {
  const total = round2(totalTicket);
  const base = (items || [])
    .map((it) => ({
      ...it,
      qty: Number(it.qty) || 0,
      costo: Number(it.costo) || 0,
    }))
    .filter((it) => it.qty > 0);

  if (!base.length) return { items: [], ajustado: false, suma: 0, total };

  const suma = round2(base.reduce((a, it) => a + round2(it.qty * it.costo), 0));
  if (Math.abs(suma - total) < 0.005) {
    return { items: base, ajustado: false, suma, total };
  }

  let adjusted;
  if (suma <= 0.005) {
    const unidades = base.reduce((a, it) => a + it.qty, 0);
    const unit = unidades > 0 ? total / unidades : 0;
    adjusted = base.map((it) => ({ ...it, costo: round2(unit) }));
  } else {
    const factor = total / suma;
    adjusted = base.map((it) => ({ ...it, costo: round2(it.costo * factor) }));
  }

  let nuevaSuma = round2(adjusted.reduce((a, it) => a + round2(it.qty * it.costo), 0));
  let diff = round2(total - nuevaSuma);
  if (Math.abs(diff) >= 0.01) {
    let best = 0;
    for (let i = 1; i < adjusted.length; i += 1) {
      const a = adjusted[i].qty * adjusted[i].costo;
      const b = adjusted[best].qty * adjusted[best].costo;
      if (a > b) best = i;
    }
    const line = adjusted[best];
    if (line.qty === 1) {
      adjusted[best] = { ...line, costo: round2(line.costo + diff) };
    } else {
      const sub = round2(line.qty * line.costo + diff);
      adjusted[best] = { ...line, costo: round2(sub / line.qty) };
      nuevaSuma = round2(adjusted.reduce((a, it) => a + round2(it.qty * it.costo), 0));
      diff = round2(total - nuevaSuma);
      if (Math.abs(diff) >= 0.01) {
        // Último centavo: preferir línea de qty 1 si existe
        const idx1 = adjusted.findIndex((it) => it.qty === 1);
        const idx = idx1 >= 0 ? idx1 : best;
        adjusted[idx] = {
          ...adjusted[idx],
          costo: round2(adjusted[idx].costo + diff),
        };
      }
    }
  }

  const sumaFinal = round2(adjusted.reduce((a, it) => a + round2(it.qty * it.costo), 0));
  return { items: adjusted, ajustado: true, suma, total, sumaFinal };
}

function normalizarCodigoBusqueda(v) {
  let s = String(v ?? '').trim();
  if (!s) return '';
  // Lectores a veces mandan sufijo Enter/tab o espacios raros
  s = s.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (/e[+-]/i.test(s)) {
    const n = Number(s);
    if (Number.isFinite(n)) s = String(Math.round(n));
  }
  if (/^\d+\.0+$/.test(s)) s = s.replace(/\.0+$/, '');
  return s;
}

/** Quita ceros a la izquierda solo para comparar códigos numéricos. */
function codigoSinCeros(v) {
  const s = String(v || '').trim();
  if (!/^\d+$/.test(s)) return s;
  const n = s.replace(/^0+/, '');
  return n || '0';
}

function codigoCoincideProducto(p, codigo, lower, codigoDigits) {
  for (const raw of codigosDeProducto(p)) {
    const id = String(raw || '').trim();
    if (!id) continue;
    if (id === codigo || id.toLowerCase() === lower) return true;
    if (/^\d+$/.test(id) && /^\d+$/.test(codigo) && codigoSinCeros(id) === codigoDigits) return true;
  }
  return false;
}

/** Busca producto por código de barras (principal o alterno) o, si hay un solo match por nombre, lo devuelve. */
export function buscarProductoInventario(inventario, codigoRaw) {
  const codigo = normalizarCodigoBusqueda(codigoRaw);
  if (!codigo) return { producto: null, ambiguo: false, candidatos: [] };

  const list = inventario || [];
  const lower = codigo.toLowerCase();
  const codigoDigits = codigoSinCeros(codigo);

  const exact = list.find((p) => codigoCoincideProducto(p, codigo, lower, codigoDigits));
  if (exact) return { producto: exact, ambiguo: false, candidatos: [exact] };

  // Compat: algunos flujos llaman con match exacto vía helper central.
  const porExactoAlt = list.find((p) => productoTieneCodigo(p, codigo));
  if (porExactoAlt) return { producto: porExactoAlt, ambiguo: false, candidatos: [porExactoAlt] };

  const porIdParcial = list.filter((p) => {
    for (const raw of codigosDeProducto(p)) {
      const id = String(raw || '');
      if (!id) continue;
      if (id.includes(codigo) || id.toLowerCase().includes(lower)) return true;
      if (/^\d+$/.test(id) && /^\d+$/.test(codigo)) {
        if (codigoSinCeros(id).includes(codigoDigits) || codigoDigits.includes(codigoSinCeros(id))) return true;
      }
    }
    return false;
  });
  if (porIdParcial.length === 1) return { producto: porIdParcial[0], ambiguo: false, candidatos: porIdParcial };
  if (porIdParcial.length > 1) return { producto: null, ambiguo: true, candidatos: porIdParcial.slice(0, 40) };

  const porNombre = list.filter((p) => String(p.nombre || '').toLowerCase().includes(lower));
  if (porNombre.length === 1) return { producto: porNombre[0], ambiguo: false, candidatos: porNombre };
  if (porNombre.length > 1) return { producto: null, ambiguo: true, candidatos: porNombre.slice(0, 40) };

  return { producto: null, ambiguo: false, candidatos: [] };
}

/** Líneas de conteo al abrir un pedido: cantidad recibida en cero, referencia del pedido. */
export function lineasInicialesDesdePedido(itemsPedido, inventario, costoFn) {
  const invById = new Map((inventario || []).map((p) => [String(p.id), p]));
  return (Array.isArray(itemsPedido) ? itemsPedido : []).map((x) => {
    const p = invById.get(String(x.id));
    const costoEst = Number(x.costo_est);
    return {
      id: x.id,
      nombre: x.nombre || p?.nombre || x.id,
      costo: costoEst > 0 ? costoEst : p && costoFn ? costoFn(p) : 0,
      qty: 0,
      qty_pedido: Number(x.qty_pedido) || 0,
      enPedido: true,
    };
  });
}

export function incrementarLineaRecibida(lineas, producto, { costoDefault = 0, qtyPedidoRef = 0, enPedido = false } = {}) {
  const id = producto.id;
  const idx = lineas.findIndex((l) => String(l.id) === String(id));
  if (idx >= 0) {
    const next = [...lineas];
    next[idx] = { ...next[idx], qty: (Number(next[idx].qty) || 0) + 1 };
    return next;
  }
  return [
    ...lineas,
    {
      id: producto.id,
      nombre: producto.nombre,
      costo: costoDefault,
      qty: 1,
      qty_pedido: qtyPedidoRef,
      enPedido,
    },
  ];
}

export function estadoLinea(l) {
  if (!l.enPedido) return 'extra';
  const q = Number(l.qty) || 0;
  const p = Number(l.qty_pedido) || 0;
  if (q === 0) return 'pendiente';
  if (q < p) return 'corto';
  if (q > p) return 'sobre';
  return 'ok';
}

export function resumenRecepcion(lineas) {
  const activas = (lineas || []).filter((l) => Number(l.qty) > 0 || l.enPedido);
  const conPedido = activas.filter((l) => l.enPedido);
  const completas = conPedido.filter((l) => estadoLinea(l) === 'ok');
  const cortas = conPedido.filter((l) => estadoLinea(l) === 'corto');
  const sobres = conPedido.filter((l) => estadoLinea(l) === 'sobre');
  const sinContar = conPedido.filter((l) => estadoLinea(l) === 'pendiente');
  const fueraPedido = activas.filter((l) => !l.enPedido && Number(l.qty) > 0);
  const unidadesRecibidas = activas.reduce((a, l) => a + (Number(l.qty) || 0), 0);
  return {
    completas: completas.length,
    totalPedido: conPedido.length,
    cortas,
    sobres,
    sinContar,
    fueraPedido,
    unidadesRecibidas,
    hayDiferencias: cortas.length + sobres.length + fueraPedido.length > 0,
  };
}

export function lineasParaInventario(lineas) {
  return (lineas || [])
    .filter((l) => Number(l.qty) > 0)
    .map((l) => ({
      id: l.id,
      nombre: l.nombre,
      costo: Number(l.costo) || 0,
      qty: Number(l.qty) || 0,
    }));
}
