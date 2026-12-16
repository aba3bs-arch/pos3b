/**
 * Al aceptar/recibir una compra (herramienta Compras / venta en ruta),
 * carga el gasto PROVEEDORES al corte de Abarrotes de esa tienda.
 *
 * Excepción: Venta en Ruta a CRÉDITO (o la parte crédito de MIXTO) NO genera gasto
 * al recibir inventario. El gasto «CREDITO RUTA · LIQUIDADO» solo nace al cobro
 * (pagarCreditosRutaConPin). Recolecciones CREDITO ya usa «Entrega Crédito» (no Gasto).
 */
import { normalizarCodigoTienda } from '../constants/sucursales.js';
import { agregarGastoTurno } from './corteContabilidad/store.js';
import { familiaFoliosPago, folioConSufijoPago, leerSufijoPagoFolio } from './foliosPago.js';

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/** Pedidos nacidos del POS Venta en Ruta (notas «Venta en ruta …»). */
export function esCompraVentaEnRuta(compra) {
  return /venta\s+en\s+ruta/i.test(String(compra?.notas || ''));
}

/**
 * La venta ya salió del camión, pero la tienda aún no presionó Recibir.
 * Hasta entonces no entra a abarrotes, liquidación, crédito ni RC/VentaRuta.
 */
export function ventaPendienteRecepcion(venta) {
  const arts = venta?.articulos;
  if (typeof arts === 'string') {
    try {
      return ventaPendienteRecepcion({ ...venta, articulos: JSON.parse(arts) });
    } catch {
      return false;
    }
  }
  if (!Array.isArray(arts)) return false;
  return arts.some((a) => a && (a._recepcion_pendiente === true || a._recepcion_pendiente === 1 || a._recepcion_pendiente === 'true'));
}

export function quitarMarcaRecepcionPendiente(articulos) {
  let arts = articulos;
  if (typeof arts === 'string') {
    try {
      arts = JSON.parse(arts);
    } catch {
      return articulos;
    }
  }
  if (!Array.isArray(arts)) return arts;
  return arts.filter((a) => !(a && (a._recepcion_pendiente === true || a._recepcion_pendiente === 1 || a._recepcion_pendiente === 'true')));
}

/** Extrae folio VR-… de las notas del pedido/compra. */
export function folioVentaRutaDesdeNotas(notas) {
  const m = String(notas || '').match(/\b(VR-[A-Z0-9-]+)\b/i);
  return m ? String(m[1]).toUpperCase() : null;
}

/**
 * Lee método de pago embebido en notas (`· metodo credito|efectivo|mixto`).
 * Compat con pedidos viejos sin esa etiqueta.
 */
export function metodoPagoDesdeNotasCompra(notas) {
  const texto = String(notas || '');
  // Crédito de fin de año se deja en la tienda; no es una compra de contado.
  if (/cr[eé]dito\s+fin\s+de\s+a[nñ]o/i.test(texto)) return 'credito';
  const m = texto.match(/\bmetodo\s*[:=]?\s*(credito|crédito|efectivo|mixto)\b/i);
  if (!m) return null;
  const v = String(m[1] || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (v === 'credito') return 'credito';
  if (v === 'mixto') return 'mixto';
  if (v === 'efectivo') return 'efectivo';
  return null;
}

/**
 * Desglose mixto embebido en notas del pedido:
 * `· metodo mixto · efe 300 · cre 60` (también acepta efectivo/crédito).
 * @returns {{ efectivo: number, credito: number }|null}
 */
export function montosMixtoDesdeNotasCompra(notas) {
  const blob = String(notas || '');
  const efeM = blob.match(/\befe\s*[:=]?\s*\$?\s*([0-9]+(?:[.,][0-9]+)?)/i)
    || blob.match(/\befectivo\s*[:=]?\s*\$?\s*([0-9]+(?:[.,][0-9]+)?)/i);
  const creM = blob.match(/\bcre\s*[:=]?\s*\$?\s*([0-9]+(?:[.,][0-9]+)?)/i)
    || blob.match(/\bcr[eé]dito\s*[:=]?\s*\$?\s*([0-9]+(?:[.,][0-9]+)?)/i);
  if (!efeM && !creM) return null;
  const efectivo = efeM ? round2(String(efeM[1]).replace(',', '.')) : 0;
  const credito = creM ? round2(String(creM[1]).replace(',', '.')) : 0;
  if (efectivo + credito <= 0) return null;
  return { efectivo, credito };
}

/** Normaliza articulos (array o JSON string) y encuentra meta `_pago_mixto`. */
export function metaPagoMixtoDesdeArticulos(articulos) {
  let arts = articulos;
  if (typeof arts === 'string') {
    try {
      arts = JSON.parse(arts);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(arts)) return null;
  const mix = arts.find((a) => a && (a._pago_mixto === true || a._pago_mixto === 1 || a._pago_mixto === 'true'));
  if (!mix) return null;
  return {
    efectivo: round2(mix.efectivo ?? mix.monto_efectivo ?? 0),
    credito: round2(mix.credito ?? mix.monto_credito ?? 0),
  };
}

/**
 * Montos efectivo/crédito desde la venta de ruta (o notas).
 * Mixto sin desglose: NO asume todo efectivo (eso cobraba de más el crédito).
 * @returns {{ metodo: string, montoEfectivo: number, montoCredito: number, venta: object|null }}
 */
export function montosPagoDesdeVentaRuta(venta, totalFallback = 0) {
  const total = round2(venta?.total ?? totalFallback);
  const mpRaw = String(venta?.metodo_pago || '').toLowerCase();
  const mp = mpRaw || metodoPagoDesdeNotasCompra(venta?.notas) || '';
  const fromNotasMontos = montosMixtoDesdeNotasCompra(venta?.notas);

  if (mp === 'credito') {
    return { metodo: 'credito', montoEfectivo: 0, montoCredito: total, venta: venta || null };
  }
  if (mp === 'efectivo') {
    return { metodo: 'efectivo', montoEfectivo: total, montoCredito: 0, venta: venta || null };
  }
  if (mp === 'mixto') {
    const mix = metaPagoMixtoDesdeArticulos(venta?.articulos);
    let efe = round2(mix?.efectivo ?? venta?.monto_efectivo ?? 0);
    let cre = round2(mix?.credito ?? venta?.monto_credito ?? 0);
    if (efe + cre <= 0 && fromNotasMontos) {
      efe = fromNotasMontos.efectivo;
      cre = fromNotasMontos.credito;
    }
    if (efe + cre <= 0 && total > 0) {
      // Sin desglose: no cargar el total como efectivo (el crédito se cobraría dos veces).
      // Si hay CxC pendiente, tratar como crédito; si no, omitir gasto hasta resolver.
      if (String(venta?.estado_credito || '').toLowerCase() === 'pendiente') {
        return { metodo: 'mixto', montoEfectivo: 0, montoCredito: total, venta: venta || null };
      }
      return { metodo: 'mixto', montoEfectivo: 0, montoCredito: total, venta: venta || null };
    }
    return { metodo: 'mixto', montoEfectivo: efe, montoCredito: cre, venta: venta || null };
  }
  const fromNotas = metodoPagoDesdeNotasCompra(venta?.notas);
  if (fromNotas === 'credito') {
    return { metodo: 'credito', montoEfectivo: 0, montoCredito: total, venta: venta || null };
  }
  if (fromNotas === 'mixto') {
    if (fromNotasMontos) {
      return {
        metodo: 'mixto',
        montoEfectivo: fromNotasMontos.efectivo,
        montoCredito: fromNotasMontos.credito,
        venta: venta || null,
      };
    }
    return { metodo: 'mixto', montoEfectivo: 0, montoCredito: total, venta: venta || null };
  }
  return { metodo: mp || 'efectivo', montoEfectivo: total, montoCredito: 0, venta: venta || null };
}

// ruta_ventas no tiene columna notas. Pedirla hacía fallar la consulta
// (el reintento mínimo también la pedía) y Recibir no encontraba la venta:
// el inventario sí entraba, pero el efectivo y el crédito no se cargaban.
const SELECT_VENTA_RUTA_FULL = [
  'id',
  'folio',
  'metodo_pago',
  'total',
  'articulos',
  'estado_credito',
  'compra_id',
  'carga_id',
  'cliente_tipo',
  'cliente_id',
  'cliente_nombre',
  'transito_id',
  'vendedor_nombre',
].join(', ');
const SELECT_VENTA_RUTA_MIN = 'id, folio, metodo_pago, total, articulos';

function columnaInexistente(error) {
  const msg = String(error?.message || '');
  const m = msg.match(/column\s+[\w."]+\.(\w+)\s+does not exist/i);
  return m ? m[1] : null;
}

async function fetchVentaRutaRow(supabase, filterCol, filterVal) {
  let cols = SELECT_VENTA_RUTA_FULL.split(',').map((s) => s.trim()).filter(Boolean);
  const vistos = new Set();
  while (cols.length && !vistos.has(cols.join(','))) {
    const select = cols.join(', ');
    vistos.add(select);
    const q = await supabase
      .from('ruta_ventas')
      .select(select)
      .eq(filterCol, filterVal)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!q.error) return q.data || null;
    const falta = columnaInexistente(q.error);
    if (falta && cols.includes(falta)) {
      cols = cols.filter((c) => c !== falta);
      continue;
    }
    const min = SELECT_VENTA_RUTA_MIN.split(',').map((s) => s.trim());
    if (cols.join(',') !== min.join(',')) {
      cols = min;
      continue;
    }
    return null;
  }
  return null;
}

/** Busca la venta en ruta ligada a la compra (compra_id o folio en notas). */
export async function resolverVentaRutaDeCompra(supabase, compra) {
  if (!supabase || !compra) return null;
  const compraId = compra.id != null ? String(compra.id) : null;
  if (compraId) {
    const byCompra = await fetchVentaRutaRow(supabase, 'compra_id', compraId);
    if (byCompra) return byCompra;
  }
  const folio = folioVentaRutaDesdeNotas(compra.notas);
  if (folio) {
    const byFolio = await fetchVentaRutaRow(supabase, 'folio', folio);
    if (byFolio) return byFolio;
  }
  return null;
}

/**
 * Decide si al recibir la compra debe ir gasto al corte y por cuánto.
 * Crédito puro → sin gasto. Mixto → solo efectivo. Efectivo / compra normal → total.
 */
export function decidirGastoRecepcionCompra({ compra, totalTicket, venta = null } = {}) {
  const total = round2(totalTicket);
  const notas = String(compra?.notas || '');
  if (/cr[eé]dito\s+fin\s+de\s+a[nñ]o/i.test(notas)) {
    return {
      cargar: false,
      monto: 0,
      motivo: 'credito',
      metodo: 'credito',
      montoCredito: total,
      montoEfectivo: 0,
    };
  }
  const esRuta = esCompraVentaEnRuta(compra);
  if (!esRuta) {
    return { cargar: true, monto: total, motivo: 'compra_normal' };
  }

  const metodoNotas = metodoPagoDesdeNotasCompra(compra?.notas);
  // Preferir venta; si no hay, usar notas del pedido (incl. efe/cre de mixto).
  const pago = venta
    ? montosPagoDesdeVentaRuta(
      {
        ...venta,
        // Notas de la compra suelen traer efe/cre aunque la venta no resuelva meta.
        notas: [venta?.notas, compra?.notas].filter(Boolean).join(' · '),
      },
      total,
    )
    : montosPagoDesdeVentaRuta(
      { metodo_pago: metodoNotas || 'efectivo', total, notas: compra?.notas },
      total,
    );

  if (pago.metodo === 'credito' || (pago.montoCredito > 0 && pago.montoEfectivo <= 0.001)) {
    return {
      cargar: false,
      monto: 0,
      motivo: 'credito',
      metodo: 'credito',
      montoCredito: pago.montoCredito || total,
      montoEfectivo: 0,
    };
  }

  if (pago.metodo === 'mixto') {
    const efe = round2(pago.montoEfectivo);
    if (efe <= 0.001) {
      return {
        cargar: false,
        monto: 0,
        motivo: 'credito',
        metodo: 'mixto',
        montoCredito: pago.montoCredito,
        montoEfectivo: 0,
      };
    }
    return {
      cargar: true,
      monto: efe,
      motivo: 'mixto_efectivo',
      metodo: 'mixto',
      montoCredito: pago.montoCredito,
      montoEfectivo: efe,
    };
  }

  return {
    cargar: true,
    monto: total,
    motivo: 'efectivo',
    metodo: pago.metodo || 'efectivo',
    montoEfectivo: total,
    montoCredito: 0,
  };
}

/**
 * Proveedor que queda al abrir la recepción.
 * El pedido manda: si no trae proveedor (venta en ruta), no se conserva el que esté elegido en Compras.
 */
export function proveedorIdAlAbrirRecepcion(compra) {
  const propio = compra?.proveedor_id;
  return propio ? String(propio) : '';
}

/**
 * Nombre para el gasto y el ticket.
 * Una compra de venta en ruta no es entrega de Pepsi ni de otro proveedor de Compras,
 * aunque ese nombre siga seleccionado en pantalla.
 */
export function etiquetaProveedorCompra(compra, proveedorSeleccionado = '') {
  if (esCompraVentaEnRuta(compra)) return 'Venta en ruta';
  const propio = String(compra?.proveedores?.nombre || '').trim();
  if (propio) return propio;
  return String(proveedorSeleccionado || '').trim();
}

/**
 * Arma el payload de gasto para el corte Abarrotes.
 * Incluye el folio CMP en comentario (y folios_inventario) para consolidación / Smoking.
 */
export function payloadGastoDesdeCompra({
  compra,
  folioCompra,
  totalTicket,
  proveedorNombre,
  usuarioNombre,
  comentarioExtra = null,
} = {}) {
  const esRuta = esCompraVentaEnRuta(compra);
  const prov = esRuta
    ? ''
    : String(proveedorNombre || compra?.proveedores?.nombre || '').trim();
  const subcategoria = (prov || (esRuta ? 'VENTA EN RUTA' : 'MERCANCIA')).toUpperCase();
  const folio = String(folioCompra || '').trim();
  const partes = [
    esRuta ? 'COMPRA VENTA EN RUTA' : 'COMPRA RECIBIDA',
    folio || null,
    prov || null,
    comentarioExtra || null,
  ].filter(Boolean);
  const comentario = partes.join(' · ');
  return {
    categoria: 'PROVEEDORES',
    subcategoria,
    comentario,
    monto: round2(totalTicket),
    usuario_nombre: usuarioNombre || null,
    folios_inventario: folio || undefined,
  };
}

/**
 * Inserta el gasto de la compra en cortes_contabilidad_gastos (módulo abarrotes, turno abierto).
 * Idempotente por folio CMP en comentario.
 * Omite crédito (gasto solo al cobro de crédito).
 */
export async function cargarGastoCompraACorteAbarrotes(supabase, {
  compra,
  sucursal,
  folioCompra,
  totalTicket,
  proveedorNombre,
  usuarioNombre,
  rolActor,
} = {}) {
  if (!supabase) return { ok: false, error: 'Sin conexión.' };
  const sid = normalizarCodigoTienda(sucursal || compra?.sucursal_id) || 'MAIN';
  const folio = String(folioCompra || '').trim();
  const montoTicket = round2(totalTicket);
  if (!(montoTicket > 0)) return { ok: false, error: 'Monto del ticket inválido para el gasto.' };
  if (!folio) return { ok: false, error: 'Falta folio de inventario de la compra.' };

  let venta = null;
  if (esCompraVentaEnRuta(compra)) {
    try {
      venta = await resolverVentaRutaDeCompra(supabase, compra);
    } catch {
      venta = null;
    }
  }

  const decision = decidirGastoRecepcionCompra({
    compra,
    totalTicket: montoTicket,
    venta,
  });

  if (!decision.cargar) {
    return {
      ok: true,
      omitido: decision.motivo || 'credito',
      metodo: decision.metodo || 'credito',
      montoCredito: decision.montoCredito || montoTicket,
      sucursalId: sid,
      aviso:
        'Recepción a crédito: inventario OK. El gasto irá al corte solo al cobrar el crédito (Cobranza ruta).',
    };
  }

  const monto = round2(decision.monto);
  if (!(monto > 0)) {
    return { ok: true, omitido: 'monto_cero', sucursalId: sid };
  }

  // Evitar duplicar si ya se cargó este folio al corte.
  const { data: prev, error: errPrev } = await supabase
    .from('cortes_contabilidad_gastos')
    .select('id, comentario, monto, cerrado')
    .eq('sucursal_id', sid)
    .eq('modulo', 'abarrotes')
    .ilike('comentario', `%${folio}%`)
    .limit(5);
  if (errPrev && errPrev.code !== '42P01') {
    return { ok: false, error: errPrev.message };
  }
  const ya = (prev || []).find((g) => {
    const com = String(g.comentario || '');
    return com.toUpperCase().includes(String(folio).toUpperCase());
  });
  if (ya) {
    return { ok: true, yaExistia: true, data: ya, sucursalId: sid };
  }

  const extra =
    decision.motivo === 'mixto_efectivo'
      ? `efectivo mixto $${monto.toFixed(2)}`
      : null;

  const gasto = payloadGastoDesdeCompra({
    compra,
    folioCompra: folio,
    totalTicket: monto,
    proveedorNombre,
    usuarioNombre,
    comentarioExtra: extra,
  });

  const res = await agregarGastoTurno(supabase, sid, 'abarrotes', gasto, {
    nombreActor: usuarioNombre || null,
    rolActor: rolActor || null,
    folioCompraPropio: folio,
  });
  if (!res.ok) {
    if (res.duplicado) {
      return {
        ok: true,
        yaExistia: true,
        data: res.duplicados?.[0] || null,
        sucursalId: sid,
        aviso: res.error || null,
      };
    }
    return { ok: false, error: res.error || 'No se pudo cargar el gasto al corte de abarrotes.' };
  }
  return {
    ok: true,
    data: Array.isArray(res.data) ? res.data[res.data.length - 1] : res.data,
    sucursalId: sid,
    modulo: 'abarrotes',
    metodo: decision.metodo || null,
    montoEfectivo: decision.montoEfectivo ?? monto,
    montoCredito: decision.montoCredito || 0,
  };
}

/**
 * Datos de pago para ticket de recepción (notas del pedido y/o venta en ruta).
 */
export function pagoTicketRecepcionCompra(compra, venta = null, totalFallback = 0) {
  const total = round2(totalFallback || compra?.total || 0);
  const notas = [venta?.notas, compra?.notas].filter(Boolean).join(' · ');
  if (venta) {
    return montosPagoDesdeVentaRuta({ ...venta, notas }, total);
  }
  const metodo = metodoPagoDesdeNotasCompra(compra?.notas) || 'efectivo';
  return montosPagoDesdeVentaRuta(
    { metodo_pago: metodo, total, notas: compra?.notas || '' },
    total,
  );
}

/**
 * Payload listo para imprimirRecepcionCompra (CREDITO grande / desglose mixto / descripciones).
 * Folio del ticket lleva sufijo -E / -C / -M (y familia -ME/-MC en mixto).
 */
export function armarPayloadTicketRecepcion({
  compra = null,
  venta = null,
  sucursal = null,
  proveedor = null,
  items = null,
  total = null,
  usuario = null,
  folio = null,
} = {}) {
  const lineas = (items
    || compra?.items
    || [])
    .filter((l) => Number(l.qty || l.qty_recibido) > 0)
    .map((l) => {
      const qty = Number(l.qty ?? l.qty_recibido) || 0;
      const emp = Math.max(1, Number(l.empaque) || 1);
      const costoPaquete = l.costo_paquete != null
        ? Number(l.costo_paquete) || 0
        : (Number(l.costo_est) || 0);
      const costoPieza = Number(l.costo) || (qty > 0 && costoPaquete > 0 ? costoPaquete / qty : 0);
      return {
        id: l.id || l.producto_id,
        nombre: l.nombre || l.descripcion || l.id,
        descripcion: l.nombre || l.descripcion || l.id,
        qty,
        empaque: emp,
        costo: round2(costoPieza),
        costo_paquete: costoPaquete > 0 ? round2(costoPaquete) : round2(costoPieza * Math.max(1, qty)),
      };
    });
  const totalTicket = round2(total != null ? total : (compra?.total || 0));
  const pago = pagoTicketRecepcionCompra(compra, venta, totalTicket);
  const folioVr = folioVentaRutaDesdeNotas(compra?.notas) || venta?.folio || null;
  const folioNotas = (String(compra?.notas || '').match(/Folio inv\s+([A-Z0-9-]+)/i) || [])[1] || '';
  const folioBase = folio || folioNotas || folioVr || null;
  let folioTicket = folioBase;
  let folioEfectivo = null;
  let folioCredito = null;
  if (folioBase) {
    const fam = familiaFoliosPago(
      folioBase,
      leerSufijoPagoFolio(folioBase) ? '' : (pago.metodo || ''),
    );
    // Si el folio ya trae -E/-C/-M, familiaFoliosPago con metodo '' deja operacion=base;
    // re-derivar con el método de pago para obtener -ME/-MC en mixto.
    const famPago = familiaFoliosPago(folioBase, pago.metodo || '');
    folioTicket = famPago.operacion
      || folioConSufijoPago(folioBase, pago.metodo)
      || fam.operacion
      || folioBase;
    folioEfectivo = famPago.efectivo || null;
    folioCredito = famPago.credito || null;
  }
  return {
    sucursal: sucursal || compra?.sucursal_id || null,
    proveedor: esCompraVentaEnRuta(compra)
      ? 'Venta en ruta'
      : (proveedor || compra?.proveedores?.nombre || '—'),
    folio: folioTicket || compra?.id || null,
    folioVenta: folioVr,
    folio_efectivo: folioEfectivo,
    folio_credito: folioCredito,
    items: lineas,
    total: totalTicket,
    usuario: usuario || null,
    metodo_pago: pago.metodo,
    monto_efectivo: pago.montoEfectivo,
    monto_credito: pago.montoCredito,
    esVentaRuta: esCompraVentaEnRuta(compra),
  };
}

/** Resuelve venta (si aplica) y arma el ticket de recepción. */
export async function armarPayloadTicketRecepcionAsync(supabase, opts = {}) {
  const compra = opts.compra || null;
  let venta = opts.venta || null;
  if (!venta && supabase && compra && esCompraVentaEnRuta(compra)) {
    try {
      venta = await resolverVentaRutaDeCompra(supabase, compra);
    } catch {
      venta = null;
    }
  }
  return armarPayloadTicketRecepcion({ ...opts, venta });
}
