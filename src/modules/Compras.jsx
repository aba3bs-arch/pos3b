import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { consultarVentasPaginadas } from '../lib/ventasQuery.js';
import { imprimirPedidoCompra, imprimirRecepcionCompra } from '../lib/impresion.js';
import {
  costoEstimadoProducto,
  etiquetaDiaCorto,
  sugerirQtyPedido,
  ultimosDias,
  ventasPorProductoDesdeVentas,
  ventasPorProductoPorDia,
} from '../lib/comprasPedido.js';
import CampoCodigo from '../components/CampoCodigo.jsx';
import FiltroPeriodo from '../components/FiltroPeriodo.jsx';
import { rangoDesdePreset } from '../lib/consultasInventario.js';
import { enRangoYmd, parseYmd, toYmd } from '../lib/fechas.js';
import { productoIdsDesdeProveedor } from '../lib/proveedorCatalogo.js';
import {
  aplicarDeltaStockAtomico,
  aplicarMovimientoInventario,
  folioDesdeCompraId,
  leerProductoInventarioFresco,
  siguienteFolioMovimiento,
} from '../lib/inventarioMovimientos.js';
import { stockEnUbicacionReal, ubicacionEntradaDefault } from '../lib/inventarioMultitienda.js';
import { folioCompraConPago, folioVisibleCompra } from '../lib/foliosInventario.js';
import { metodoPagoDesdeNotasCompra } from '../lib/compraGastoCorte.js';
import { pedirFolioEditado, renombrarFolioInventario } from '../lib/folioInventarioEditar.js';
import { etiquetaTienda, esSucursalNoVenta, normalizarCodigoTienda } from '../constants/sucursales.js';
import {
  ajustarCostosAlTicket,
  aplicarEscaneoLineasCompra,
  costoPaqueteDesdePieza,
  costoPiezaDesdePaquete,
  empaqueCompraPiezas,
  parseTotalTicket,
  totalLineasCompra,
} from '../lib/comprasRecepcion.js';
import { parseMultiplicadorBusqueda } from '../lib/buscarProductoTexto.js';
import {
  descartarFotoTicket,
  listarFotosTicketPendientes,
  marcarFotoTicketUsada,
  suscribirFotoTicketRecepcion,
} from '../lib/comprasTicketFoto.js';
import {
  MODOS_COMPRA_PROVEEDOR,
  etiquetaModoCompraProveedor,
  normalizarModoCompraProveedor,
  proveedorUsaEntregaDirecta,
} from '../lib/comprasProveedor.js';
import { filtrarProveedoresPorAmbito, listarProveedoresPorAmbito } from '../lib/proveedoresAmbito.js';
import {
  armarPayloadTicketRecepcionAsync,
  cargarGastoCompraACorteAbarrotes,
  esCompraVentaEnRuta,
} from '../lib/compraGastoCorte.js';
import { liberarCargosVentaRutaAlRecibir } from '../lib/ventaEnRuta.js';
import {
  DIAS_HISTORIAL_COMPRAS,
  archivarComprasHistorial,
  excluirArchivados,
} from '../lib/archivo.js';
import { normalizarRol } from '../lib/roles.js';
import { diaSemanaDesdeFecha, listarEntregasProveedores } from '../lib/proveedorEntregas.js';
import {
  ORDENES_COMPRA,
  UMBRAL_ALTA_FRECUENCIA,
  descripcionFrecuencia,
  diasParaPromedio,
  etiquetaDiaSemana,
  frecuenciaVentas,
  horizonteDesdeCalendario,
  ordenarLineasCompra,
  recomendarPedido,
  textoRecomendacion,
} from '../lib/comprasRecomendacion.js';
import VisorTutorialModal from '../components/VisorTutorialModal.jsx';
import { TUTORIAL_COMPRAS } from '../content/tutorialCompras.js';
import {
  capturarLineasBorrador,
  fusionarBorradorEnLineas,
  guardarBorradorPedidoCompra,
  leerBorradorPedidoCompra,
  limpiarBorradorPedidoCompra,
  listarBorradoresPedidoCompra,
} from '../lib/comprasBorradorPedidoPersistencia.js';

/** ¿Ya hay entrada de compra con este folio+producto? Evita doble toque / doble recepción. */
async function yaAplicoCompraProducto(supabase, folio, productoId) {
  if (!supabase || !folio || !productoId) return false;
  try {
    const { data, error } = await supabase
      .from('movimientos_inventario')
      .select('id')
      .eq('producto_id', String(productoId))
      .eq('modo', 'compra')
      .eq('tipo', 'entrada')
      .filter('meta->>folio', 'eq', String(folio))
      .limit(1);
    if (error) return false;
    return Array.isArray(data) && data.length > 0;
  } catch {
    return false;
  }
}

/**
 * Tras el RPC, relee piso/CEDIS y completa el faltante si otra caja pisó el JSON
 * (lost-update). Caso Sting CMP-5-581F5C26-E: movimiento 7→13 pero el piso volvió a 7.
 */
async function asegurarStockTrasCompra(supabase, { productoId, sucursal, esperado, productoNombre }) {
  const ubi = ubicacionEntradaDefault(sucursal);
  const fresco = await leerProductoInventarioFresco(supabase, productoId);
  if (!fresco.ok) return { ok: false, error: fresco.error };
  const actual = stockEnUbicacionReal(fresco.producto, sucursal, ubi, sucursal);
  const goal = Math.floor(Number(esperado) || 0);
  if (actual >= goal) {
    return { ok: true, producto: fresco.producto, reparado: false, actual };
  }
  const faltante = goal - actual;
  const top = await aplicarDeltaStockAtomico(supabase, {
    productoId,
    sucursal,
    ubicacion: ubi,
    delta: faltante,
  });
  if (!top.ok) {
    return {
      ok: false,
      error: `${productoNombre || productoId}: el ingreso se registró pero el piso quedó en ${actual} (esperado ${goal}). ${top.error}`,
    };
  }
  return {
    ok: true,
    producto: { ...fresco.producto, ...(top.patch || {}), ...(top.producto || {}) },
    reparado: true,
    actual: top.despues,
    faltante,
  };
}

async function aplicarInventarioCompra(supabase, items, motivoBase, { sucursal, user, folio }) {
  const errores = [];
  const avisos = [];
  const productos = [];
  let aplicados = 0;
  let pendientesNube = 0;
  let reparados = 0;
  const folioCompra =
    (folio && String(folio).trim()) ||
    (await siguienteFolioMovimiento(supabase, 'entrada', sucursal));
  for (const l of items) {
    if (await yaAplicoCompraProducto(supabase, folioCompra, l.id)) {
      avisos.push(`${l.nombre || l.id}: ya tenía entrada con folio ${folioCompra} (se omitió duplicado).`);
      continue;
    }
    const r = await aplicarMovimientoInventario(supabase, {
      tipo: 'entrada',
      modo: 'compra',
      productoOrigen: { id: l.id, nombre: l.nombre },
      cantidad: l.qty,
      motivo: motivoBase,
      usuario: user?.nombre || '—',
      sucursal,
      sucursalOperacion: sucursal,
      folio: folioCompra,
      meta: {
        folio: folioCompra,
        compra: true,
        precio: Number(l.costo ?? l.costo_est) || null,
        subtotal: (Number(l.qty) || 0) * (Number(l.costo ?? l.costo_est) || 0) || null,
      },
    });
    if (!r.ok) {
      errores.push(`${l.nombre || l.id}: ${r.error}`);
      if (r.faltaRpc) {
        return {
          aplicados,
          errores,
          avisos,
          pendientesNube,
          productos,
          reparados,
          folio: folioCompra,
          faltaRpc: true,
          error: r.error,
        };
      }
      continue;
    }
    const verify = await asegurarStockTrasCompra(supabase, {
      productoId: l.id,
      sucursal,
      esperado: r.stock_despues,
      productoNombre: l.nombre || l.id,
    });
    if (!verify.ok) {
      errores.push(verify.error);
    } else if (verify.reparado) {
      reparados += 1;
      avisos.push(
        `${l.nombre || l.id}: se reparó el piso (+${verify.faltante}) porque otra operación lo había dejado corto.`,
      );
    }
    aplicados += 1;
    if (r.pendienteNube) pendientesNube += 1;
    if (r.aviso) avisos.push(r.aviso);
    const prodFinal = verify.ok && verify.producto ? verify.producto : r.producto;
    if (prodFinal) productos.push(prodFinal);
    else if (r.patch && l.id) productos.push({ id: l.id, ...r.patch });
  }
  return {
    aplicados,
    errores,
    avisos,
    pendientesNube,
    productos,
    reparados,
    folio: folioCompra,
    faltaRpc: false,
  };
}

function totalPedido(lines) {
  return totalLineasCompra(lines, { qtyKey: 'qty_pedido', costoKey: 'costo_est' });
}

function totalRecibidoCalc(lines) {
  return totalLineasCompra(lines, { qtyKey: 'qty_recibido', costoKey: 'costo_est' });
}

function alertSqlCompras(error) {
  const msg = String(error?.message || error || '');
  if (msg.includes('items') || msg.includes('estado') || msg.includes('items_pedido') || msg.includes('schema cache')) {
    alert('Falta actualizar la tabla compras. En Supabase → SQL Editor ejecuta: supabase/fix_compras_items.sql');
    return true;
  }
  return false;
}

function CeldaRecomendacion({ rec, cargando, onUsar }) {
  const base = {
    background: '#fffbeb',
    borderLeft: '2px solid #f59e0b',
    borderRight: '2px solid #f59e0b',
    textAlign: 'center',
    whiteSpace: 'nowrap',
  };
  if (cargando || !rec) {
    return <td style={{ ...base, color: 'var(--muted)' }}>…</td>;
  }
  const { principal, detalle } = textoRecomendacion(rec);
  const pedir = rec.accion === 'pedir';
  return (
    <td style={base}>
      <button
        type="button"
        onClick={() => onUsar(rec.pedir)}
        title={
          `Necesario ${rec.necesario} pz${rec.sinVentas ? '' : ' según la venta diaria'} · clic para poner ${rec.pedir} en Pedido`
        }
        style={{
          border: 'none',
          cursor: 'pointer',
          borderRadius: '999px',
          padding: '0.2rem 0.65rem',
          fontWeight: 800,
          fontSize: '0.8rem',
          background: pedir ? '#16a34a' : '#e5e7eb',
          color: pedir ? '#fff' : '#374151',
        }}
      >
        {principal}
      </button>
      {detalle ? <div style={{ fontSize: '0.7rem', color: '#78716c', marginTop: '0.15rem' }}>{detalle}</div> : null}
    </td>
  );
}

export default function Compras({
  supabase,
  sucursal,
  inventario,
  cargarDatos,
  fusionarProducto,
  onNavigate,
  user,
  compraIdInicial = null,
  onCompraInicialConsumida,
}) {
  const [pestana, setPestana] = useState('herramienta');
  const [tutorialAbierto, setTutorialAbierto] = useState(false);
  const [proveedores, setProveedores] = useState([]);
  const [historial, setHistorial] = useState([]);
  const [pedidosPendientes, setPedidosPendientes] = useState([]);
  const [err, setErr] = useState('');
  const [eliminandoCompraId, setEliminandoCompraId] = useState(null);
  const recibiendoRef = useRef(false);

  const rolNorm = normalizarRol(user?.rol);
  const puedeEliminarRecibida = rolNorm === 'Administrador' || rolNorm === 'Gerente';

  const [proveedorId, setProveedorId] = useState('');
  const [herramientaAbierta, setHerramientaAbierta] = useState(false);
  const [compraActiva, setCompraActiva] = useState(null);
  const [modoRecepcion, setModoRecepcion] = useState(false);
  const [modoEntregaDirecta, setModoEntregaDirecta] = useState(false);
  const [precargarRecepcionPedido, setPrecargarRecepcionPedido] = useState(false);

  const [umbralCatalogo, setUmbralCatalogo] = useState(8);
  const [verTodoInventario, setVerTodoInventario] = useState(false);
  const [verDetalleVentas, setVerDetalleVentas] = useState(false);
  const [notasPedido, setNotasPedido] = useState('');
  const [lineas, setLineas] = useState([]);
  const [vinculoProductoIds, setVinculoProductoIds] = useState([]);
  const [codigoRecepcion, setCodigoRecepcion] = useState('');
  const [lineaResaltadaId, setLineaResaltadaId] = useState('');
  const [avisoBorrador, setAvisoBorrador] = useState('');
  const [fotosTicket, setFotosTicket] = useState([]);
  const [fotoTicketActivaId, setFotoTicketActivaId] = useState(null);
  const [avisoFotosTicket, setAvisoFotosTicket] = useState('');
  const [ventasPorProducto, setVentasPorProducto] = useState({});
  const [ventasPorDia, setVentasPorDia] = useState({});
  const [ventasListas, setVentasListas] = useState(false);
  const [entregasProv, setEntregasProv] = useState([]);
  const [diasCubrirManual, setDiasCubrirManual] = useState('');
  const [colchonDias, setColchonDias] = useState(0);
  const [soloRecomendados, setSoloRecomendados] = useState(false);
  const [ordenTabla, setOrdenTabla] = useState('frecuencia');
  const [presetVentasCompras, setPresetVentasCompras] = useState('14d');
  const [ventasDesde, setVentasDesde] = useState('');
  const [ventasHasta, setVentasHasta] = useState('');
  const [presetHistCompras, setPresetHistCompras] = useState('8d');
  const [histDesde, setHistDesde] = useState('');
  const [histHasta, setHistHasta] = useState('');
  const diasDetalle = useMemo(() => ultimosDias(7), []);
  const pedidoInputRefs = useRef({});
  const recepcionInputRefs = useRef({});
  const filaLineaRefs = useRef({});
  const resalteTimerRef = useRef(null);
  const lineasRef = useRef([]);
  const notasPedidoRef = useRef('');
  const proveedorIdRef = useRef('');
  const modoEntregaDirectaRef = useRef(false);
  const borradorPendienteRef = useRef(null);
  const borradorRestauradoRef = useRef(false);

  const PRESETS_VENTAS_COMPRAS = [
    { id: '7d', label: 'Últimos 7 días' },
    { id: '14d', label: 'Últimos 14 días' },
    { id: 'mes', label: 'Mes actual' },
    { id: 'rango', label: 'Rango de fechas' },
  ];

  const PRESETS_HIST_COMPRAS = [
    { id: '8d', label: `Últimos ${DIAS_HISTORIAL_COMPRAS} días` },
    { id: '14d', label: 'Últimos 14 días' },
    { id: 'mes', label: 'Mes actual' },
    { id: 'rango', label: 'Rango de fechas' },
  ];

  const rangoVentasCompras = useMemo(() => {
    if (presetVentasCompras === 'rango' && ventasDesde) {
      return {
        desde: parseYmd(ventasDesde) || new Date(),
        hasta: parseYmd(ventasHasta) || new Date(),
      };
    }
    if (presetVentasCompras === '14d') {
      const hasta = new Date();
      const desde = new Date();
      desde.setDate(desde.getDate() - 14);
      desde.setHours(0, 0, 0, 0);
      return { desde, hasta };
    }
    const ymd = rangoDesdePreset(presetVentasCompras);
    if (ymd) {
      return {
        desde: parseYmd(ymd.desde) || new Date(),
        hasta: parseYmd(ymd.hasta) || new Date(),
      };
    }
    const hasta = new Date();
    const desde = new Date();
    desde.setDate(desde.getDate() - 14);
    desde.setHours(0, 0, 0, 0);
    return { desde, hasta };
  }, [presetVentasCompras, ventasDesde, ventasHasta]);

  /** Solo pedidos pendientes (aún no recibidos) — tab Por recibir. */
  const porRecibirFiltrado = useMemo(() => {
    const vivos = (historial || []).filter(
      (c) => String(c.estado || '').toLowerCase() === 'pedido',
    );
    if (presetHistCompras === 'rango' && histDesde && histHasta) {
      return vivos.filter((c) => enRangoYmd(toYmd(c.created_at), histDesde, histHasta));
    }
    if (presetHistCompras === '8d' || presetHistCompras === '14d') {
      const dias = presetHistCompras === '8d' ? DIAS_HISTORIAL_COMPRAS : 14;
      const hasta = new Date();
      const desde = new Date();
      desde.setDate(desde.getDate() - dias);
      desde.setHours(0, 0, 0, 0);
      const dYmd = toYmd(desde);
      const hYmd = toYmd(hasta);
      return vivos.filter((c) => enRangoYmd(toYmd(c.created_at), dYmd, hYmd));
    }
    const r = rangoDesdePreset(presetHistCompras);
    if (!r) return vivos;
    return vivos.filter((c) => enRangoYmd(toYmd(c.created_at), r.desde, r.hasta));
  }, [historial, presetHistCompras, histDesde, histHasta]);

  /** Recepciones ya hechas — tab Historial (no se confunde con «por recibir»). */
  const historialRecibidasFiltrado = useMemo(() => {
    const vivos = (historial || []).filter((c) => {
      const est = String(c.estado || '').toLowerCase();
      return est === 'recibida' || est === 'recibido' || est === 'cerrada';
    });
    if (presetHistCompras === 'rango' && histDesde && histHasta) {
      return vivos.filter((c) => enRangoYmd(toYmd(c.created_at), histDesde, histHasta));
    }
    if (presetHistCompras === '8d' || presetHistCompras === '14d') {
      const dias = presetHistCompras === '8d' ? DIAS_HISTORIAL_COMPRAS : 14;
      const hasta = new Date();
      const desde = new Date();
      desde.setDate(desde.getDate() - dias);
      desde.setHours(0, 0, 0, 0);
      return vivos.filter((c) => enRangoYmd(toYmd(c.created_at), toYmd(desde), toYmd(hasta)));
    }
    const r = rangoDesdePreset(presetHistCompras);
    if (!r) return vivos;
    return vivos.filter((c) => enRangoYmd(toYmd(c.created_at), r.desde, r.hasta));
  }, [historial, presetHistCompras, histDesde, histHasta]);

  const cambiarPresetVentasCompras = (preset) => {
    setPresetVentasCompras(preset);
    if (preset !== 'rango' && preset !== '14d') {
      const r = rangoDesdePreset(preset);
      if (r) {
        setVentasDesde(r.desde);
        setVentasHasta(r.hasta);
      }
    }
  };

  const cambiarPresetHistCompras = (preset) => {
    setPresetHistCompras(preset);
    if (preset === 'rango') return;
    if (preset === '8d' || preset === '14d') {
      const dias = preset === '8d' ? DIAS_HISTORIAL_COMPRAS : 14;
      const hasta = new Date();
      const desde = new Date();
      desde.setDate(desde.getDate() - dias);
      desde.setHours(0, 0, 0, 0);
      setHistDesde(toYmd(desde));
      setHistHasta(toYmd(hasta));
      return;
    }
    const r = rangoDesdePreset(preset);
    if (r) {
      setHistDesde(r.desde);
      setHistHasta(r.hasta);
    }
  };

  const loadProveedoresYHistorial = async () => {
    if (!supabase) return;
    // Historial operativo 8 días → Archivo
    try {
      await archivarComprasHistorial(supabase, { user, dias: DIAS_HISTORIAL_COMPRAS });
    } catch {
      /* no bloquear carga */
    }
    let qCompras = supabase
      .from('compras')
      .select('*, proveedores(nombre)')
      .order('created_at', { ascending: false })
      .limit(120);
    qCompras = excluirArchivados(qCompras);
    if (sucursal && !esSucursalNoVenta(sucursal)) qCompras = qCompras.eq('sucursal_id', sucursal);
    const [pr, co] = await Promise.all([
      listarProveedoresPorAmbito(supabase, sucursal, { select: '*' }),
      qCompras,
    ]);
    if (pr.error) {
      const fallback = await supabase.from('proveedores').select('*').order('nombre');
      if (!fallback.error) setProveedores(filtrarProveedoresPorAmbito(fallback.data || [], sucursal));
    } else {
      setProveedores(pr.data || []);
    }
    if (!co.error) {
      setHistorial(co.data || []);
      setErr('');
    } else if (/archived_at/i.test(String(co.error.message || ''))) {
      // Sin SQL de archivo aún: cargar sin filtro
      let q2 = supabase
        .from('compras')
        .select('*, proveedores(nombre)')
        .order('created_at', { ascending: false })
        .limit(120);
      if (sucursal && !esSucursalNoVenta(sucursal)) q2 = q2.eq('sucursal_id', sucursal);
      const co2 = await q2;
      if (!co2.error) {
        setHistorial(co2.data || []);
        setErr('');
      } else setErr(co2.error.message);
    } else setErr(co.error.message);
  };

  const loadPedidosPendientes = async () => {
    if (!supabase) return;
    const { data, error } = await supabase
      .from('compras')
      .select('*, proveedores(nombre)')
      .eq('estado', 'pedido')
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) {
      setPedidosPendientes([]);
      if (!alertSqlCompras(error)) setErr(error.message);
      return;
    }
    setPedidosPendientes(data || []);
    setErr('');
  };

  const editarFolioHistorial = async (compra) => {
    const sucDoc = compra.sucursal_id || sucursal;
    const actual = folioVisibleCompra(compra);
    const pedido = pedirFolioEditado({ folioActual: actual, sucursal: sucDoc, etiqueta: 'compra' });
    if (!pedido.ok) {
      if (pedido.error) alert(pedido.error);
      return;
    }
    const r = await renombrarFolioInventario(supabase, {
      sucursal: sucDoc,
      folioOld: actual,
      folioNew: pedido.folioNew,
      compraId: compra.id,
    });
    if (!r.ok) {
      alert(r.error || 'No se pudo cambiar el folio.');
      return;
    }
    alert(
      `Folio actualizado: ${r.folio}` +
        (r.aviso ? `\n\n${r.aviso}` : '') +
        '\n\nYa puedes usar este folio en el gasto de esta tienda.',
    );
    await loadProveedoresYHistorial();
  };

  const compraYaRecibida = (c) => {
    const est = String(c?.estado || '').toLowerCase();
    return est === 'recibida' || est === 'recibido' || est === 'cerrada';
  };

  /**
   * Elimina un registro de Por recibir / historial.
   * Solo quita el registro de Compras: NO descuenta inventario ni anula gastos.
   * (Revertir mercancía de una venta en ruta va por Cancelación / Devolución.)
   */
  const eliminarCompraHistorial = async (compra) => {
    if (!supabase || !compra?.id || eliminandoCompraId) return;
    const folio = folioVisibleCompra(compra);
    const recibida = compraYaRecibida(compra);
    const est = String(compra.estado || 'pedido').toLowerCase();

    if (est === 'cancelada') {
      alert('Ese registro ya está cancelado.');
      return;
    }

    if (recibida && !puedeEliminarRecibida) {
      alert('Solo administrador o gerente puede eliminar una compra ya recibida del historial.');
      return;
    }

    const msg = recibida
      ? `¿Quitar del historial la recepción ${folio}?\n\n`
        + 'Solo desaparece de Por recibir / historial.\n'
        + 'NO se mueve inventario ni se anula el gasto de corte.\n'
        + '(Si necesitas devolver mercancía de una venta en ruta, usa Cancelación / Devolución.)'
      : `¿Eliminar pedido ${folio}?\n\n`
        + 'Desaparecerá de Por recibir. No afecta inventario (aún no se había recibido).';

    if (!confirm(msg)) return;

    setEliminandoCompraId(String(compra.id));
    try {
      const { error: eDel } = await supabase.from('compras').delete().eq('id', compra.id);
      if (eDel) {
        const { error: eUp } = await supabase
          .from('compras')
          .update({
            estado: 'cancelada',
            notas: `${compra.notas || ''} · Eliminada desde Por recibir (solo historial)`.trim(),
          })
          .eq('id', compra.id);
        if (eUp) {
          if (!alertSqlCompras(eDel)) alert(eDel.message || eUp.message);
          return;
        }
        alert('Compra marcada como cancelada (historial). Inventario sin cambios.');
      } else {
        alert('Compra eliminada del historial. Inventario sin cambios.');
      }

      if (compraActiva && String(compraActiva.id) === String(compra.id)) {
        setHerramientaAbierta(false);
        setCompraActiva(null);
        setModoRecepcion(false);
        setLineas([]);
      }
      await loadPedidosPendientes();
      await loadProveedoresYHistorial();
    } finally {
      setEliminandoCompraId(null);
    }
  };

  useEffect(() => {
    loadProveedoresYHistorial();
    loadPedidosPendientes();
  }, [supabase, sucursal]);

  useEffect(() => {
    lineasRef.current = lineas;
  }, [lineas]);
  useEffect(() => {
    notasPedidoRef.current = notasPedido;
  }, [notasPedido]);
  useEffect(() => {
    proveedorIdRef.current = proveedorId;
  }, [proveedorId]);
  useEffect(() => {
    modoEntregaDirectaRef.current = modoEntregaDirecta;
  }, [modoEntregaDirecta]);

  /** Al volver a Compras: restaura el último borrador de pedido / entrega directa. */
  useEffect(() => {
    if (borradorRestauradoRef.current) return;
    if (compraIdInicial) {
      borradorRestauradoRef.current = true;
      return;
    }
    if (!proveedores.length) return;
    borradorRestauradoRef.current = true;
    const lista = listarBorradoresPedidoCompra(sucursal, user?.id);
    if (!lista.length) return;
    const draft = lista[0];
    const existeProv = proveedores.some((p) => String(p.id) === String(draft.proveedorId));
    if (!existeProv) return;
    borradorPendienteRef.current = draft;
    setProveedorId(draft.proveedorId);
    setNotasPedido(draft.notasPedido || '');
    setCompraActiva(null);
    setModoRecepcion(false);
    setModoEntregaDirecta(draft.modo === 'entrega_directa');
    setPestana('herramienta');
    setAvisoBorrador(
      draft.modo === 'entrega_directa'
        ? 'Se restauró el borrador de entrega directa. Puedes seguir capturando o cerrar para descartarlo.'
        : 'Se restauró el borrador del pedido. Puedes seguir capturando o cerrar para descartarlo.',
    );
    if (draft.herramientaAbierta !== false) setHerramientaAbierta(true);
  }, [proveedores, sucursal, user?.id, compraIdInicial]);

  /** Persiste captura al editar y al salir del módulo (unmount). */
  useEffect(() => {
    if (!herramientaAbierta || modoRecepcion || !proveedorId) return undefined;
    const payload = {
      modo: modoEntregaDirecta ? 'entrega_directa' : 'pedido',
      herramientaAbierta: true,
      notasPedido,
      lineasCaptura: capturarLineasBorrador(lineas),
    };
    guardarBorradorPedidoCompra(sucursal, user?.id, proveedorId, payload);
    return () => {
      const pid = proveedorIdRef.current;
      if (!pid) return;
      guardarBorradorPedidoCompra(sucursal, user?.id, pid, {
        modo: modoEntregaDirectaRef.current ? 'entrega_directa' : 'pedido',
        herramientaAbierta: true,
        notasPedido: notasPedidoRef.current,
        lineasCaptura: capturarLineasBorrador(lineasRef.current),
      });
    };
  }, [lineas, notasPedido, herramientaAbierta, modoRecepcion, modoEntregaDirecta, proveedorId, sucursal, user?.id]);

  /** Abre recepción del pedido creado por venta en ruta (o compraId pasado por navegación). */
  useEffect(() => {
    if (!compraIdInicial || !supabase) return undefined;
    let cancel = false;
    void (async () => {
      const id = String(compraIdInicial);
      let compra =
        (pedidosPendientes || []).find((c) => String(c.id) === id)
        || (historial || []).find((c) => String(c.id) === id)
        || null;
      if (!compra) {
        const { data, error } = await supabase
          .from('compras')
          .select('*, proveedores(nombre)')
          .eq('id', id)
          .maybeSingle();
        if (cancel) return;
        if (error || !data) {
          onCompraInicialConsumida?.();
          return;
        }
        compra = data;
      }
      if (cancel) return;
      if (String(compra.estado || '').toLowerCase() !== 'pedido') {
        onCompraInicialConsumida?.();
        return;
      }
      const sucCompra = String(compra.sucursal_id || '').toUpperCase();
      const sucAct = String(sucursal || '').toUpperCase();
      if (sucCompra && sucAct && sucCompra !== sucAct) {
        // Esperar a que App cambie la sucursal (sucursalRecepcion); no consumir aún.
        return;
      }
      setPestana('herramienta');
      setProveedorId(compra.proveedor_id || '');
      setPrecargarRecepcionPedido(true);
      setCompraActiva(compra);
      setModoRecepcion(true);
      setModoEntregaDirecta(false);
      setHerramientaAbierta(true);
      onCompraInicialConsumida?.();
    })();
    return () => {
      cancel = true;
    };
    // Solo al llegar compraIdInicial / cambio de sucursal tras navegación
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compraIdInicial, supabase, sucursal]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!supabase || !herramientaAbierta) return;
      const { desde, hasta } = rangoVentasCompras;
      setVentasListas(false);
      const { data, error } = await consultarVentasPaginadas(supabase, { desde, hasta, sucursal });
      if (cancelled) return;
      setVentasPorProducto(ventasPorProductoDesdeVentas(data));
      setVentasPorDia(ventasPorProductoPorDia(data));
      setVentasListas(!error);
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase, sucursal, herramientaAbierta, rangoVentasCompras]);

  useEffect(() => {
    if (!supabase || !herramientaAbierta) return undefined;
    let cancelled = false;
    void (async () => {
      const { data } = await listarEntregasProveedores(supabase);
      if (!cancelled) setEntregasProv(data || []);
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase, herramientaAbierta]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!supabase || !proveedorId) {
        setVinculoProductoIds([]);
        return;
      }
      const ids = await productoIdsDesdeProveedor(supabase, proveedorId);
      if (!cancelled) {
        setVinculoProductoIds(ids);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase, proveedorId]);

  const proveedorNombre = useMemo(() => proveedores.find((p) => p.id === proveedorId)?.nombre || '', [proveedores, proveedorId]);
  const proveedorSeleccionado = useMemo(() => proveedores.find((p) => p.id === proveedorId) || null, [proveedores, proveedorId]);
  const proveedorEsDirecta = useMemo(() => proveedorUsaEntregaDirecta(proveedorSeleccionado), [proveedorSeleccionado]);

  const imprimirTicketRecepcion = useCallback(async (compra, extras = {}) => {
    if (!compra && !extras.items?.length) return;
    const payload = await armarPayloadTicketRecepcionAsync(supabase, {
      compra: compra || null,
      sucursal: extras.sucursal || compra?.sucursal_id || sucursal,
      proveedor: extras.proveedor
        || compra?.proveedores?.nombre
        || proveedorNombre
        || null,
      items: extras.items || compra?.items || [],
      total: extras.total != null ? extras.total : Number(compra?.total) || 0,
      usuario: user?.nombre || null,
      folio: extras.folio || null,
    });
    await imprimirRecepcionCompra(payload);
  }, [supabase, sucursal, proveedorNombre, user?.nombre]);

  const construirLineas = useCallback(
    (pedidoExistente = null) => {
      const idsSet = new Set(vinculoProductoIds);
      let base = inventario || [];
      if (proveedorId && !verTodoInventario) {
        base = idsSet.size > 0 ? base.filter((p) => idsSet.has(String(p.id))) : [];
      }

      const pedidoMap = new Map();
      if (pedidoExistente?.items_pedido) {
        for (const x of pedidoExistente.items_pedido) pedidoMap.set(String(x.id), x);
      }

      const rows = base.map((p) => {
        const ref = pedidoMap.get(String(p.id));
        const vendido14 = Number(ventasPorProducto[String(p.id)] || 0);
        const sugerido = sugerirQtyPedido(p, umbralCatalogo, vendido14);
        return {
          id: p.id,
          nombre: p.nombre,
          precio: Number(p.precio) || 0,
          teorico: Number(p.stock) || 0,
          sugerido,
          vendido14,
          // costo_est = importe del lote/caja del ticket. Pieza = ese importe ÷ qty.
          empaque: empaqueCompraPiezas(p),
          costo_est: (() => {
            const emp = empaqueCompraPiezas(p);
            const qtyPed = ref ? Number(ref.qty_pedido) || 0 : 0;
            const piezasLote = qtyPed > 0 ? qtyPed : emp;
            const livePieza = costoEstimadoProducto(p, {
              proveedorNombre,
              catalogo: inventario || [],
            });
            if (ref && Number(ref.costo_est) > 0) {
              const frozen = Number(ref.costo_est) || 0;
              // Pedidos viejos: a veces guardaban costo por pieza.
              if (frozen > 0 && frozen < (Number(p.precio) || 0) * 2.5 && piezasLote > 1) {
                return costoPaqueteDesdePieza(frozen, piezasLote);
              }
              return frozen;
            }
            if (livePieza > 0) return costoPaqueteDesdePieza(livePieza, piezasLote);
            return 0;
          })(),
          qty_pedido: ref ? Number(ref.qty_pedido) || 0 : 0,
          qty_recibido: 0,
        };
      });

      if (pedidoExistente?.items_pedido) {
        const invIds = new Set(rows.map((r) => String(r.id)));
        for (const x of pedidoExistente.items_pedido) {
          if (!invIds.has(String(x.id))) {
            const emp = Math.max(1, Number(x.empaque) || 1);
            rows.push({
              id: x.id,
              nombre: x.nombre || x.id,
              precio: 0,
              teorico: x.stock_teorico ?? 0,
              sugerido: 0,
              vendido14: 0,
              empaque: emp,
              costo_est: Number(x.costo_est) || 0,
              qty_pedido: Number(x.qty_pedido) || 0,
              qty_recibido: 0,
            });
          }
        }
      }

      return rows;
    },
    [inventario, vinculoProductoIds, verTodoInventario, proveedorId, umbralCatalogo, ventasPorProducto, proveedorNombre],
  );

  useEffect(() => {
    if (!herramientaAbierta) return;
    let rows = construirLineas(modoRecepcion ? compraActiva : null);
    if (modoRecepcion && precargarRecepcionPedido) {
      rows = rows.map((r) => {
        const ped = Number(r.qty_pedido) || 0;
        if (!(ped > 0)) return r;
        return { ...r, qty_recibido: ped };
      });
    }
    // Recepción / entrega: costo caja en 0 para que el cajero capture el del ticket
    // (no el estimado del catálogo, que confunde).
    if (modoRecepcion || modoEntregaDirecta) {
      rows = rows.map((r) => ({ ...r, costo_est: 0 }));
    }
    // Pedido / entrega: conservar cantidades del cajero (y borrador) al refrescar catálogo/ventas.
    if (!modoRecepcion) {
      rows = fusionarBorradorEnLineas(rows, {
        lineasCaptura: capturarLineasBorrador(lineasRef.current),
      });
      if (borradorPendienteRef.current) {
        rows = fusionarBorradorEnLineas(rows, borradorPendienteRef.current);
        borradorPendienteRef.current = null;
      }
    }
    setLineas(rows);
  }, [herramientaAbierta, construirLineas, modoRecepcion, modoEntregaDirecta, compraActiva, precargarRecepcionPedido]);

  const refrescarFotosTicket = useCallback(async () => {
    if (!modoRecepcion) {
      setFotosTicket([]);
      setFotoTicketActivaId(null);
      setAvisoFotosTicket('');
      return;
    }
    // Toda la tienda: el celular puede haber entrado con otro PIN del mismo turno.
    const { data, aviso, error } = await listarFotosTicketPendientes(supabase, {
      sucursal,
      limit: 12,
      incluirContenido: true,
    });
    if (aviso) setAvisoFotosTicket(aviso);
    else if (error) setAvisoFotosTicket(error);
    else setAvisoFotosTicket('');
    setFotosTicket(data || []);
    setFotoTicketActivaId((prev) => {
      if (prev && (data || []).some((f) => String(f.id) === String(prev))) return prev;
      return data?.[0]?.id || null;
    });
  }, [modoRecepcion, supabase, sucursal, user?.id]);

  useEffect(() => {
    void refrescarFotosTicket();
  }, [refrescarFotosTicket, herramientaAbierta, compraActiva?.id]);

  useEffect(() => {
    if (!modoRecepcion || !supabase || !user?.id) return undefined;
    return suscribirFotoTicketRecepcion(supabase, {
      sucursal,
      userId: user.id,
      onFoto: () => {
        void refrescarFotosTicket();
      },
    });
  }, [modoRecepcion, supabase, sucursal, user?.id, refrescarFotosTicket]);

  const fotoTicketActiva = useMemo(
    () => (fotosTicket || []).find((f) => String(f.id) === String(fotoTicketActivaId)) || null,
    [fotosTicket, fotoTicketActivaId],
  );

  const mostrarRecomendacion = herramientaAbierta && !modoRecepcion && !modoEntregaDirecta;

  const diasVisitaProveedor = useMemo(() => {
    const suc = normalizarCodigoTienda(sucursal);
    return (entregasProv || [])
      .filter((e) => String(e.proveedor_id) === String(proveedorId) && normalizarCodigoTienda(e.sucursal_id) === suc)
      .map((e) => Number(e.dia_semana));
  }, [entregasProv, proveedorId, sucursal]);

  const horizonteCompra = useMemo(
    () => horizonteDesdeCalendario(diasVisitaProveedor, diaSemanaDesdeFecha(new Date())),
    [diasVisitaProveedor, herramientaAbierta],
  );
  const diasACubrir = Number(diasCubrirManual) > 0 ? Math.floor(Number(diasCubrirManual)) : horizonteCompra.diasACubrir;

  const diasPromedioVentas = useMemo(
    () => diasParaPromedio(toYmd(rangoVentasCompras.desde), toYmd(rangoVentasCompras.hasta), toYmd(new Date())),
    [rangoVentasCompras],
  );

  const metricasVentas = useMemo(() => {
    if (!herramientaAbierta || !ventasListas) return {};
    const out = {};
    for (const l of lineas) out[l.id] = frecuenciaVentas(ventasPorDia[l.id], diasPromedioVentas);
    return out;
  }, [herramientaAbierta, ventasListas, lineas, ventasPorDia, diasPromedioVentas]);

  const recomendaciones = useMemo(() => {
    if (!mostrarRecomendacion || !ventasListas) return {};
    const out = {};
    for (const l of lineas) {
      out[l.id] = recomendarPedido({
        stock: l.teorico,
        ventaDiaria: metricasVentas[l.id]?.ventaDiaria || 0,
        diasACubrir,
        colchonDias,
        sugerido: l.sugerido,
      });
    }
    return out;
  }, [mostrarRecomendacion, ventasListas, lineas, metricasVentas, diasACubrir, colchonDias]);

  const resumenRecomendacion = useMemo(() => {
    let productosPedir = 0;
    let piezasRec = 0;
    let piezasSug = 0;
    for (const l of lineas) {
      const r = recomendaciones[l.id];
      if (!r) continue;
      piezasRec += r.pedir;
      piezasSug += Number(l.sugerido) || 0;
      if (r.pedir > 0) productosPedir += 1;
    }
    return { productosPedir, piezasRec, piezasSug, evitadas: Math.max(0, piezasSug - piezasRec) };
  }, [lineas, recomendaciones]);

  const aplicarRecomendaciones = () => {
    if (!Object.keys(recomendaciones).length) return;
    const hayCapturado = lineas.some((l) => Number(l.qty_pedido) > 0);
    if (hayCapturado && !confirm('Esto reemplaza las cantidades de la columna Pedido por las recomendadas. ¿Continuar?')) return;
    setLineas((rows) =>
      rows.map((l) => (recomendaciones[l.id] ? { ...l, qty_pedido: recomendaciones[l.id].pedir } : l)),
    );
  };

  const lineasVisibles = useMemo(() => {
    let filtradas;
    if (verTodoInventario) filtradas = lineas;
    else if (modoEntregaDirecta) filtradas = lineas.filter((l) => l.sugerido > 0 || Number(l.qty_pedido) > 0);
    else if (modoRecepcion) filtradas = lineas.filter((l) => Number(l.qty_pedido) > 0 || Number(l.qty_recibido) > 0);
    else if (mostrarRecomendacion && soloRecomendados) {
      filtradas = lineas.filter((l) => (recomendaciones[l.id]?.pedir || 0) > 0 || Number(l.qty_pedido) > 0);
    } else {
      filtradas = lineas.filter(
        (l) => l.sugerido > 0 || Number(l.qty_pedido) > 0 || (recomendaciones[l.id]?.pedir || 0) > 0,
      );
    }
    if (!ventasListas) return filtradas;
    return ordenarLineasCompra(filtradas, { modo: ordenTabla, metricas: metricasVentas, recomendaciones });
  }, [
    lineas, verTodoInventario, modoRecepcion, modoEntregaDirecta, mostrarRecomendacion, soloRecomendados,
    recomendaciones, ventasListas, ordenTabla, metricasVentas,
  ]);

  const pedidosDelProveedor = useMemo(
    () => pedidosPendientes.filter((p) => String(p.proveedor_id || '') === String(proveedorId || '')),
    [pedidosPendientes, proveedorId],
  );

  const abrirHerramientaNueva = () => {
    if (!proveedorId) return alert('Selecciona primero un proveedor.');
    if (!vinculoProductoIds.length) {
      return alert('Este proveedor no tiene productos en su catálogo ni vinculados. Ve a Proveedores → edita el proveedor, agrega productos al catálogo y regístralos en inventario.');
    }
    const draft = leerBorradorPedidoCompra(sucursal, user?.id, proveedorId);
    setCompraActiva(null);
    setModoRecepcion(false);
    setModoEntregaDirecta(false);
    lineasRef.current = [];
    if (draft && draft.modo !== 'entrega_directa') {
      borradorPendienteRef.current = draft;
      setNotasPedido(draft.notasPedido || '');
      setAvisoBorrador('Se restauró el borrador del pedido para este proveedor.');
    } else {
      borradorPendienteRef.current = null;
      setNotasPedido('');
      setAvisoBorrador('');
    }
    setHerramientaAbierta(true);
  };

  const abrirEntregaDirecta = () => {
    if (!proveedorId) return alert('Selecciona primero un proveedor.');
    if (!vinculoProductoIds.length) {
      return alert('Este proveedor no tiene productos vinculados. Regístralos en Proveedores → catálogo.');
    }
    const draft = leerBorradorPedidoCompra(sucursal, user?.id, proveedorId);
    setCompraActiva(null);
    setModoRecepcion(false);
    setModoEntregaDirecta(true);
    lineasRef.current = [];
    if (draft && draft.modo === 'entrega_directa') {
      borradorPendienteRef.current = draft;
      setNotasPedido(draft.notasPedido || '');
      setAvisoBorrador('Se restauró el borrador de entrega directa para este proveedor.');
    } else {
      borradorPendienteRef.current = null;
      setNotasPedido('');
      setAvisoBorrador('');
    }
    setHerramientaAbierta(true);
  };

  const abrirHerramientaRecepcion = (compra) => {
    if (!compra) return;
    // Pedidos de venta en ruta vienen sin proveedor_id: no heredar el
    // proveedor que estuviera seleccionado (p. ej. Smoking), o el gasto
    // al corte se clasifica mal y puede rechazarse.
    setProveedorId(compra.proveedor_id || '');
    setCompraActiva(compra);
    setModoRecepcion(true);
    setModoEntregaDirecta(false);
    setPrecargarRecepcionPedido(false);
    setHerramientaAbierta(true);
  };

  const setLinea = (id, patch) => {
    setLineas((rows) => rows.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  };

  const enfocarLineaEscaneada = useCallback((lineaId) => {
    const id = String(lineaId || '');
    if (!id) return;
    if (resalteTimerRef.current) window.clearTimeout(resalteTimerRef.current);
    setLineaResaltadaId(id);
    resalteTimerRef.current = window.setTimeout(() => setLineaResaltadaId(''), 2500);
    window.requestAnimationFrame(() => {
      filaLineaRefs.current[id]?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
      if (modoRecepcion) recepcionInputRefs.current[id]?.focus?.();
      else pedidoInputRefs.current[id]?.focus?.();
    });
  }, [modoRecepcion]);

  useEffect(() => () => {
    if (resalteTimerRef.current) window.clearTimeout(resalteTimerRef.current);
  }, []);

  /** Escáner USB/cámara: suma cantidad y agrega el producto si no estaba en la lista del proveedor. */
  const escanearProductoCompra = (raw) => {
    const texto = String(raw ?? codigoRecepcion).trim();
    if (!texto) return;
    const { qty, codigo, soloMultiplicador } = parseMultiplicadorBusqueda(texto);
    if (soloMultiplicador || !codigo) {
      setCodigoRecepcion(texto.endsWith('*') ? texto : `${qty}*`);
      return;
    }

    const modo = modoRecepcion ? 'recepcion' : modoEntregaDirecta ? 'entrega' : 'pedido';
    const res = aplicarEscaneoLineasCompra(lineas, inventario, codigo, {
      modo,
      qty,
      costoCajaCero: modo !== 'pedido',
    });

    if (!res.ok) {
      if (res.ambiguo) {
        alert(`Varios productos coinciden con «${codigo}». Escribe más del nombre o escanea el código de barras.`);
      } else {
        alert(`Producto no encontrado en inventario: ${codigo}`);
      }
      setCodigoRecepcion('');
      return;
    }

    let next = res.lineas;
    if (res.agregada && modo === 'pedido') {
      const prod = (inventario || []).find((p) => String(p.id) === String(res.lineaId));
      if (prod) {
        const v14 = Number(ventasPorProducto[String(prod.id)] || 0);
        const sug = sugerirQtyPedido(prod, umbralCatalogo, v14);
        const emp = empaqueCompraPiezas(prod);
        const livePieza = costoEstimadoProducto(prod, { proveedorNombre, catalogo: inventario || [] });
        const costo = livePieza > 0 ? costoPaqueteDesdePieza(livePieza, emp) : 0;
        next = next.map((l) => (
          String(l.id) === String(res.lineaId)
            ? { ...l, sugerido: sug, vendido14: v14, costo_est: costo || l.costo_est }
            : l
        ));
      }
    }

    setLineas(next);
    setCodigoRecepcion('');
    enfocarLineaEscaneada(res.lineaId);
  };

  const onPedidoKeyDown = (e, line, index) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (!modoRecepcion) {
        const qty = line.qty_pedido > 0 ? line.qty_pedido : line.sugerido;
        setLinea(line.id, { qty_pedido: qty });
        const next = lineasVisibles[index + 1];
        if (next) pedidoInputRefs.current[next.id]?.focus();
      }
    }
  };

  const generarPedido = async () => {
    if (!supabase || !proveedorId) return;
    const items_pedido = lineas
      .filter((l) => Number(l.qty_pedido) > 0)
      .map((l) => ({
        id: l.id,
        nombre: l.nombre,
        stock_teorico: l.teorico,
        qty_pedido: Number(l.qty_pedido),
        // costo_est = costo de caja/paquete; empaque = piezas por caja
        empaque: Math.max(1, Number(l.empaque) || 1),
        costo_est: Number(l.costo_est) || 0,
        costo_pieza: costoPiezaDesdePaquete(l.costo_est, l.qty_pedido),
      }));
    if (!items_pedido.length) return alert('Captura cantidades en la columna Pedido (Enter acepta la sugerida).');
    const total = totalPedido(lineas.filter((l) => Number(l.qty_pedido) > 0));
    const { data, error } = await supabase
      .from('compras')
      .insert([
        {
          proveedor_id: proveedorId,
          sucursal_id: sucursal,
          total,
          notas: notasPedido || `Pedido ${proveedorNombre}`,
          estado: 'pedido',
          items_pedido,
          items: [],
        },
      ])
      .select('*, proveedores(nombre)')
      .single();
    if (error) {
      if (!alertSqlCompras(error)) alert(error.message);
      return;
    }
    await imprimirPedidoCompra(
      {
        sucursal,
        usuario: user?.nombre || null,
        proveedor: data.proveedores?.nombre || proveedorNombre,
        folio: data.id,
        notas: notasPedido,
        items: items_pedido,
        total,
      },
      { forzar: true },
    );
    alert(
      `Pedido guardado en «Por recibir» (${items_pedido.length} producto(s)).\n` +
        'Cuando llegue la mercancía: Por recibir → Recibir. Al confirmar pasa a Historial de compras.',
    );
    limpiarBorradorPedidoCompra(sucursal, user?.id, proveedorId);
    setAvisoBorrador('');
    setHerramientaAbierta(false);
    setCompraActiva(null);
    setModoRecepcion(false);
    setModoEntregaDirecta(false);
    setLineas([]);
    setNotasPedido('');
    await loadProveedoresYHistorial();
    await loadPedidosPendientes();
    setPestana('por_recibir');
  };

  const recibirMercancia = async () => {
    if (!supabase || !compraActiva) return alert('No hay un pedido activo para recibir.');
    if (recibiendoRef.current) return;
    recibiendoRef.current = true;
    try {
    // Evita doble recepción (doble toque / dos cajas): si ya está recibida, no volver a sumar piso.
    const { data: compraFresh } = await supabase
      .from('compras')
      .select('id,estado')
      .eq('id', compraActiva.id)
      .maybeSingle();
    if (String(compraFresh?.estado || '').toLowerCase() === 'recibida') {
      alert('Esta compra ya estaba recibida. No se volvió a sumar inventario.');
      setHerramientaAbierta(false);
      setCompraActiva(null);
      setModoRecepcion(false);
      await loadPedidosPendientes();
      await loadProveedoresYHistorial();
      setPestana('historial');
      return;
    }

    let items = lineas
      .filter((l) => Number(l.qty_recibido) > 0)
      .map((l) => {
        const qty = Number(l.qty_recibido) || 0;
        const emp = Math.max(1, Number(l.empaque) || 1);
        return {
          id: l.id,
          nombre: l.nombre,
          // Inventario: costo por pieza = importe del lote ÷ piezas recibidas
          costo: costoPiezaDesdePaquete(l.costo_est, qty),
          empaque: emp,
          costo_paquete: Number(l.costo_est) || 0,
          qty,
        };
      });
    if (!items.length) return alert('Anota las cantidades recibidas en la columna Recepción.');
    const calculado = totalRecibidoCalc(lineas.filter((l) => Number(l.qty_recibido) > 0));
    const ticketRaw = prompt(
      `Total calculado por líneas: $${calculado.toFixed(2)} MXN\n\n¿Cuál es el total del ticket del proveedor?`,
      calculado.toFixed(2),
    );
    if (ticketRaw === null) return;
    const totalTicket = parseTotalTicket(ticketRaw);
    if (Number.isNaN(totalTicket) || totalTicket < 0) return alert('Total del ticket no válido.');

    if (Math.abs(totalTicket - calculado) >= 0.01) {
      const okAjuste = window.confirm(
        `El ticket ($${totalTicket.toFixed(2)}) difiere del cálculo por líneas ($${calculado.toFixed(2)}).\n\n`
          + 'Se ajustarán los costos por pieza (y el costo de caja/lote) para que cuadren con el ticket.\n\n'
          + '¿Continuar?',
      );
      if (!okAjuste) return;
      const adj = ajustarCostosAlTicket(items, totalTicket);
      items = adj.items.map((it) => ({
        ...it,
        costo_paquete: costoPaqueteDesdePieza(it.costo, it.qty),
      }));
      const porId = new Map(items.map((it) => [String(it.id), it]));
      setLineas((prev) => prev.map((l) => {
        const it = porId.get(String(l.id));
        if (!it) return l;
        return { ...l, costo_est: it.costo_paquete ?? costoPaqueteDesdePieza(it.costo, it.qty) };
      }));
    }

    const errores = [];
    let aplicados = 0;
    const motivoBase = `Compra/recepción · ${compraActiva.id}${compraActiva.notas ? ` · ${compraActiva.notas}` : ''}`;
    const metodoPagoRec = metodoPagoDesdeNotasCompra(compraActiva.notas) || 'efectivo';
    // Ticket: CMP-…-E / -C / -M (mixto → padre -M; partes -ME/-MC en CxC/RC).
    const folioCompra = folioCompraConPago(compraActiva.id, sucursal, metodoPagoRec);

    const inv = await aplicarInventarioCompra(supabase, items, motivoBase, {
      sucursal,
      user,
      folio: folioCompra,
    });
    if (inv.faltaRpc) {
      alert(inv.error);
      return;
    }
    aplicados = inv.aplicados;
    errores.push(...inv.errores);

    if (!aplicados) {
      alert(`No se pudo actualizar inventario:\n${errores.join('\n') || 'Sin productos aplicables.'}`);
      return;
    }

    const { data: compraUpd, error } = await supabase
      .from('compras')
      .update({
        estado: 'recibida',
        items,
        total: totalTicket,
        notas: `${compraActiva.notas || ''} · Ticket proveedor: $${totalTicket.toFixed(2)} · Folio inv ${folioCompra}`.trim(),
      })
      .eq('id', compraActiva.id)
      .eq('estado', 'pedido')
      .select('id');
    if (error) {
      if (!alertSqlCompras(error)) alert(error.message);
      return;
    }
    if (!compraUpd?.length) {
      alert(
        `Inventario aplicado (${aplicados} producto(s)), pero la compra ya no estaba en estado «pedido» `
          + '(otra caja la recibió al mismo tiempo). Revisa el historial para no duplicar.',
      );
    }

    const gastoRes = await cargarGastoCompraACorteAbarrotes(supabase, {
      compra: { ...compraActiva, total: totalTicket },
      sucursal: compraActiva.sucursal_id || sucursal,
      folioCompra,
      totalTicket,
      // Ruta: no pasar proveedor de la UI (puede ser Smoking de otra recepción).
      proveedorNombre: esCompraVentaEnRuta(compraActiva)
        ? ''
        : (compraActiva.proveedores?.nombre || proveedorNombre),
      usuarioNombre: user?.nombre || null,
      rolActor: user?.rol || null,
    });
    const cargoRes = await liberarCargosVentaRutaAlRecibir(supabase, {
      compra: { ...compraActiva, total: totalTicket },
      usuarioNombre: user?.nombre || null,
    });
    const msgCargo = !cargoRes.ok
      ? `\n\n⚠ Inventario OK, pero no se cargó el efectivo o el crédito:\n${cargoRes.error || 'Error desconocido.'}`
      : (cargoRes.avisos || []).length
        ? `\n\n${cargoRes.avisos.join(' ')}`
        : '';
    const msgGasto = !gastoRes.ok
      ? `\n\n⚠ Inventario OK, pero no se cargó el gasto al corte Abarrotes:\n${gastoRes.error || 'Error desconocido.'}`
      : gastoRes.omitido === 'credito'
        ? `\n\nCrédito: sin gasto en corte. Se cargará al cobrar el crédito (Cobranza ruta).`
        : gastoRes.omitido
          ? `\n\nSin gasto en corte (${gastoRes.omitido}).`
          : gastoRes.yaExistia
            ? `\n\nGasto ya estaba en Corte Abarrotes (${folioCompra}).`
            : gastoRes.montoCredito > 0
              ? `\n\nGasto efectivo $${Number(gastoRes.montoEfectivo || 0).toFixed(2)} a Corte Abarrotes · ${folioCompra}. Crédito $${Number(gastoRes.montoCredito).toFixed(2)} pendiente de cobro.`
              : `\n\nGasto $${Number(gastoRes.montoEfectivo ?? totalTicket).toFixed(2)} cargado a Corte Abarrotes · ${folioCompra}.`;

    const msgExtra = errores.length
      ? `\n\nAdvertencia: ${errores.length} línea(s) no entraron al inventario:\n${errores.join('\n')}`
      : '';
    const msgAvisos =
      (inv.avisos || []).length > 0
        ? `\n\n${(inv.avisos || []).slice(0, 6).join('\n')}${(inv.avisos || []).length > 6 ? '\n…' : ''}`
        : '';
    const msgNube =
      inv.pendientesNube > 0
        ? `\n\n⚠ ${inv.pendientesNube} movimiento(s) quedaron pendientes de subir a la nube. El stock ya cambió; se reintentarán al abrir Consultas → Inventario. No borres la caché local.`
        : '';
    alert(
      `Mercancía recibida. Folio ${folioCompra}. Ticket: $${totalTicket.toFixed(2)} MXN. Inventario actualizado (${aplicados} producto(s)).${msgGasto}${msgCargo}${msgExtra}${msgAvisos}${msgNube}`,
    );
    await imprimirTicketRecepcion(
      { ...compraActiva, total: totalTicket, items, proveedores: compraActiva.proveedores },
      {
        sucursal,
        proveedor: compraActiva.proveedores?.nombre || proveedorNombre,
        items,
        total: totalTicket,
        folio: folioCompra,
      },
    );
    if (fotoTicketActivaId) {
      await marcarFotoTicketUsada(supabase, fotoTicketActivaId, {
        compraId: compraActiva.id,
        usadaPor: user?.nombre || null,
      });
    }
    setFotosTicket([]);
    setFotoTicketActivaId(null);
    setHerramientaAbierta(false);
    setCompraActiva(null);
    setModoRecepcion(false);
    setModoEntregaDirecta(false);
    setPrecargarRecepcionPedido(false);
    setLineas([]);
    for (const p of inv.productos || []) fusionarProducto?.(p);
    cargarDatos();
    await loadProveedoresYHistorial();
    await loadPedidosPendientes();
    setPestana('historial');
    } finally {
      recibiendoRef.current = false;
    }
  };

  const registrarEntregaDirecta = async () => {
    if (!supabase || !proveedorId) return;
    let items = lineas
      .filter((l) => Number(l.qty_pedido) > 0)
      .map((l) => {
        const qty = Number(l.qty_pedido) || 0;
        const emp = Math.max(1, Number(l.empaque) || 1);
        return {
          id: l.id,
          nombre: l.nombre,
          costo: costoPiezaDesdePaquete(l.costo_est, qty),
          empaque: emp,
          costo_paquete: Number(l.costo_est) || 0,
          qty,
        };
      });
    if (!items.length) return alert('Captura las cantidades entregadas en la columna Cantidad.');
    const calculado = totalLineasCompra(
      lineas.filter((l) => Number(l.qty_pedido) > 0),
      { qtyKey: 'qty_pedido', costoKey: 'costo_est' },
    );
    const ticketRaw = prompt(
      `Entrega directa · Total calculado: $${calculado.toFixed(2)} MXN\n\n¿Total del ticket / nota del proveedor?`,
      calculado.toFixed(2),
    );
    if (ticketRaw === null) return;
    const totalTicket = parseTotalTicket(ticketRaw);
    if (Number.isNaN(totalTicket) || totalTicket < 0) return alert('Total no válido.');

    if (Math.abs(totalTicket - calculado) >= 0.01) {
      const okAjuste = window.confirm(
        `El ticket ($${totalTicket.toFixed(2)}) difiere del cálculo ($${calculado.toFixed(2)}).\n\n`
          + 'Se ajustarán los costos por pieza (y el costo de caja/lote) para que cuadren con el ticket.\n\n¿Continuar?',
      );
      if (!okAjuste) return;
      const adj = ajustarCostosAlTicket(items, totalTicket);
      items = adj.items.map((it) => ({
        ...it,
        costo_paquete: costoPaqueteDesdePieza(it.costo, it.qty),
      }));
      const porId = new Map(items.map((it) => [String(it.id), it]));
      setLineas((prev) => prev.map((l) => {
        const it = porId.get(String(l.id));
        if (!it) return l;
        return { ...l, costo_est: it.costo_paquete ?? costoPaqueteDesdePieza(it.costo, it.qty) };
      }));
    }

    const notas = `Entrega directa · metodo efectivo · ${notasPedido || proveedorNombre}`.trim();
    const folioCompra = await siguienteFolioMovimiento(supabase, 'entrada', sucursal);
    const invPreview = await aplicarInventarioCompra(supabase, items, `${notas} · ${folioCompra}`, {
      sucursal,
      user,
      folio: folioCompra,
    });
    if (invPreview.faltaRpc) {
      alert(invPreview.error);
      return;
    }
    if (!invPreview.aplicados) {
      alert(`No se pudo actualizar inventario:\n${invPreview.errores.join('\n') || 'Sin productos aplicables.'}`);
      return;
    }

    const items_pedido = items.map((l) => ({
      id: l.id,
      nombre: l.nombre,
      stock_teorico: lineas.find((x) => x.id === l.id)?.teorico ?? 0,
      qty_pedido: l.qty,
      empaque: Math.max(1, Number(l.empaque) || 1),
      costo_est: l.costo_paquete ?? costoPaqueteDesdePieza(l.costo, l.qty),
      costo_pieza: l.costo,
    }));

    const { data, error } = await supabase
      .from('compras')
      .insert([
        {
          proveedor_id: proveedorId,
          sucursal_id: sucursal,
          total: totalTicket,
          notas: `${notas} · Folio inv ${folioCompra}`,
          estado: 'recibida',
          items_pedido,
          items,
        },
      ])
      .select('*, proveedores(nombre)')
      .single();
    if (error) {
      if (!alertSqlCompras(error)) alert(error.message);
      return;
    }

    const gastoRes = await cargarGastoCompraACorteAbarrotes(supabase, {
      compra: { ...data, notas: `${notas} · Folio inv ${folioCompra}`, total: totalTicket },
      sucursal: data.sucursal_id || sucursal,
      folioCompra,
      totalTicket,
      proveedorNombre: data.proveedores?.nombre || proveedorNombre,
      usuarioNombre: user?.nombre || null,
      rolActor: user?.rol || null,
    });
    const msgGasto = !gastoRes.ok
      ? `\n\n⚠ Inventario OK, pero no se cargó el gasto al corte Abarrotes:\n${gastoRes.error || 'Error desconocido.'}`
      : gastoRes.omitido === 'credito'
        ? `\n\nCrédito: sin gasto en corte. Se cargará al cobrar el crédito (Cobranza ruta).`
        : gastoRes.omitido
          ? `\n\nSin gasto en corte (${gastoRes.omitido}).`
          : gastoRes.yaExistia
            ? `\n\nGasto ya estaba en Corte Abarrotes (${folioCompra}).`
            : gastoRes.montoCredito > 0
              ? `\n\nGasto efectivo $${Number(gastoRes.montoEfectivo || 0).toFixed(2)} a Corte Abarrotes · ${folioCompra}. Crédito $${Number(gastoRes.montoCredito).toFixed(2)} pendiente de cobro.`
              : `\n\nGasto $${Number(gastoRes.montoEfectivo ?? totalTicket).toFixed(2)} cargado a Corte Abarrotes · ${folioCompra}.`;

    const msgExtra = invPreview.errores.length
      ? `\n\nAdvertencia: ${invPreview.errores.length} línea(s) no entraron:\n${invPreview.errores.join('\n')}`
      : '';
    const msgNube =
      invPreview.pendientesNube > 0
        ? `\n\n⚠ ${invPreview.pendientesNube} movimiento(s) quedaron pendientes de subir a la nube. El stock ya cambió; se reintentarán al abrir Consultas → Inventario. No borres la caché local.`
        : '';
    alert(
      `Entrega directa registrada. Folio ${folioCompra}. Inventario actualizado (${invPreview.aplicados} producto(s)). Ticket: $${totalTicket.toFixed(2)} MXN.${msgGasto}${msgExtra}${msgNube}`,
    );
    await imprimirTicketRecepcion(data, {
      sucursal,
      proveedor: data.proveedores?.nombre || proveedorNombre,
      items,
      total: totalTicket,
      folio: folioCompra,
    });
    limpiarBorradorPedidoCompra(sucursal, user?.id, proveedorId);
    setAvisoBorrador('');
    setHerramientaAbierta(false);
    setModoEntregaDirecta(false);
    setLineas([]);
    setNotasPedido('');
    for (const p of invPreview.productos || []) fusionarProducto?.(p);
    cargarDatos();
    await loadProveedoresYHistorial();
    await loadPedidosPendientes();
    setPestana('historial');
  };

  const cerrarHerramienta = () => {
    if (herramientaAbierta && !modoRecepcion) {
      if (!confirm('¿Cerrar la herramienta? Se descartará el borrador local de este pedido.')) return;
      limpiarBorradorPedidoCompra(sucursal, user?.id, proveedorId);
      setAvisoBorrador('');
    } else if (herramientaAbierta && !confirm('¿Cerrar la herramienta de compra? Los cambios no guardados se perderán.')) {
      return;
    }
    setHerramientaAbierta(false);
    setCompraActiva(null);
    setModoRecepcion(false);
    setModoEntregaDirecta(false);
    setLineas([]);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {err && (
        <div className="card" style={{ borderColor: 'rgba(211,47,47,0.4)', background: '#fff5f5' }}>
          <strong>Nota:</strong> <span className="muted">{err}</span>
        </div>
      )}

      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
        <button type="button" className={pestana === 'herramienta' ? 'btn btn-primary' : 'btn btn-ghost'} onClick={() => setPestana('herramienta')}>
          Herramienta de compra
        </button>
        <button type="button" className={pestana === 'por_recibir' ? 'btn btn-primary' : 'btn btn-ghost'} onClick={() => setPestana('por_recibir')}>
          Por recibir
        </button>
        <button type="button" className={pestana === 'historial' ? 'btn btn-primary' : 'btn btn-ghost'} onClick={() => setPestana('historial')}>
          Historial de compras
        </button>
        <button type="button" className="btn btn-gold" style={{ marginLeft: 'auto' }} onClick={() => setTutorialAbierto(true)}>
          Tutorial de compras
        </button>
      </div>

      {pestana === 'herramienta' && (
        <>
          {avisoBorrador ? (
            <div
              className="card"
              style={{
                borderColor: 'rgba(245, 158, 11, 0.55)',
                background: '#fffbeb',
                display: 'flex',
                flexWrap: 'wrap',
                gap: '0.75rem',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <p style={{ margin: 0, fontSize: '0.9rem' }}>{avisoBorrador}</p>
              <button type="button" className="btn btn-ghost" onClick={() => setAvisoBorrador('')}>
                Entendido
              </button>
            </div>
          ) : null}
          <div className="card" style={{ borderTop: '4px solid var(--brand-gold)' }}>
            <h3 style={{ margin: '0 0 0.5rem', color: 'var(--brand-blue)' }}>Proveedor</h3>
            <p className="muted" style={{ marginTop: 0, fontSize: '0.85rem' }}>
              <strong>Pedido + recepción:</strong> mayorista (pedido pendiente, inventario al recibir).
              <strong style={{ marginLeft: '0.35rem' }}>Entrega directa:</strong> preventa / repartidor (inventario al registrar la entrega).
            </p>
            {proveedorId && proveedorEsDirecta && !herramientaAbierta && (
              <p className="muted" style={{ margin: '0.5rem 0 0', fontSize: '0.82rem', color: 'var(--brand-blue)' }}>
                Este proveedor está configurado como <strong>entrega directa</strong>.
              </p>
            )}
            <div className="grid-2" style={{ marginTop: '0.75rem' }}>
              <label className="muted">
                Proveedor
                <select
                  className="select"
                  style={{ marginTop: '0.35rem' }}
                  value={proveedorId}
                  onChange={(e) => {
                    const next = e.target.value;
                    if (herramientaAbierta && !modoRecepcion && proveedorId) {
                      guardarBorradorPedidoCompra(sucursal, user?.id, proveedorId, {
                        modo: modoEntregaDirecta ? 'entrega_directa' : 'pedido',
                        herramientaAbierta: true,
                        notasPedido,
                        lineasCaptura: capturarLineasBorrador(lineas),
                      });
                    }
                    setProveedorId(next);
                    setHerramientaAbierta(false);
                    setCompraActiva(null);
                    setModoRecepcion(false);
                    setModoEntregaDirecta(false);
                    setAvisoBorrador('');
                  }}
                  disabled={herramientaAbierta && (modoRecepcion || modoEntregaDirecta)}
                >
                  <option value="">— Elige proveedor —</option>
                  {proveedores.map((pr) => (
                    <option key={pr.id} value={pr.id}>
                      {pr.nombre}
                    </option>
                  ))}
                </select>
              </label>
              <label className="muted">
                Pedido pendiente (recepción)
                <select
                  className="select"
                  style={{ marginTop: '0.35rem' }}
                  value={compraActiva?.id || ''}
                  onChange={(e) => {
                    const c = pedidosDelProveedor.find((x) => String(x.id) === String(e.target.value));
                    if (c) abrirHerramientaRecepcion(c);
                  }}
                  disabled={!proveedorId || herramientaAbierta}
                >
                  <option value="">— Nuevo pedido —</option>
                  {pedidosDelProveedor.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.created_at ? new Date(c.created_at).toLocaleDateString('es-MX') : '—'} · $
                      {Number(c.total || 0).toFixed(2)} · {(c.items_pedido || []).length} prod.
                    </option>
                  ))}
                </select>
                {proveedorId && !herramientaAbierta && (
                  <span className="muted" style={{ display: 'block', marginTop: '0.35rem', fontSize: '0.8rem' }}>
                    {pedidosDelProveedor.length
                      ? `${pedidosDelProveedor.length} pedido(s) pendiente(s) de recepción`
                      : 'Sin pedidos pendientes para este proveedor'}
                  </span>
                )}
              </label>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.75rem' }}>
              {!herramientaAbierta ? (
                <>
                  <button type="button" className="btn btn-primary" disabled={!proveedorId} onClick={abrirHerramientaNueva}>
                    Pedido (recepción después)
                  </button>
                  <button
                    type="button"
                    className={proveedorEsDirecta ? 'btn btn-success' : 'btn btn-gold'}
                    disabled={!proveedorId}
                    onClick={abrirEntregaDirecta}
                  >
                    Entrega directa a inventario
                  </button>
                </>
              ) : (
                <button type="button" className="btn btn-ghost" onClick={cerrarHerramienta}>
                  Cerrar herramienta
                </button>
              )}
              {typeof onNavigate === 'function' && (
                <button type="button" className="btn btn-gold" onClick={() => onNavigate('Proveedores')}>
                  Gestionar proveedores
                </button>
              )}
            </div>
          </div>

          {!herramientaAbierta && (
            <div className="card">
              <p className="muted" style={{ margin: 0 }}>
                Elige un proveedor y abre <strong>Pedido</strong> o <strong>Entrega directa</strong>, o selecciona un pedido pendiente para recibir.
                Si sales a otro módulo a mitad del pedido, al volver se restaura el borrador capturado.
              </p>
            </div>
          )}

          {herramientaAbierta && (
            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.75rem' }}>
                <div>
                  <h3 style={{ margin: 0, color: 'var(--brand-blue)' }}>
                    {modoEntregaDirecta
                      ? 'Entrega directa'
                      : modoRecepcion
                        ? 'Recepción de mercancía'
                        : 'Nuevo pedido'}{' '}
                    · {proveedorNombre}
                  </h3>
                  <p className="muted" style={{ margin: '0.35rem 0 0', fontSize: '0.85rem' }}>
                    {modoEntregaDirecta
                      ? 'Preventa / repartidor: captura lo entregado y entra directo al inventario (CEDIS en MAIN, piso en tiendas).'
                      : modoRecepcion
                        ? 'Columna Pedido = lo ordenado. Columna Recepción = lo entregado. «Recibir mercancía» suma al inventario.'
                        : 'En Pedido: Enter acepta la sugerida. El inventario no cambia hasta recibir la mercancía.'}
                  </p>
                </div>
                <div style={{ fontWeight: 800, color: 'var(--brand-blue)', textAlign: 'right' }}>
                  {modoEntregaDirecta && <>Entrega: ${totalPedido(lineas).toFixed(2)}</>}
                  {!modoRecepcion && !modoEntregaDirecta && <>Pedido: ${totalPedido(lineas).toFixed(2)}</>}
                  {modoRecepcion && <>Recibido: ${totalRecibidoCalc(lineas).toFixed(2)}</>}
                </div>
              </div>

              {modoRecepcion && (
                <div
                  className="card"
                  style={{
                    marginBottom: '0.85rem',
                    padding: '0.75rem',
                    background: '#f8fafc',
                    border: '1px solid var(--border)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
                    <div>
                      <strong style={{ color: 'var(--brand-blue)' }}>Ticket desde el celular</strong>
                      <p className="muted" style={{ margin: '0.25rem 0 0', fontSize: '0.85rem' }}>
                        Abre <strong>Ticket recepción</strong> en el teléfono (mismo PIN). La foto aparece aquí para comparar al recibir.
                      </p>
                    </div>
                    <button type="button" className="btn btn-ghost" onClick={() => void refrescarFotosTicket()}>
                      Actualizar fotos
                    </button>
                  </div>
                  {avisoFotosTicket && (
                    <p style={{ margin: '0.5rem 0 0', color: '#b45309', fontSize: '0.85rem' }}>{avisoFotosTicket}</p>
                  )}
                  {(fotosTicket || []).length === 0 ? (
                    <p className="muted" style={{ margin: '0.65rem 0 0', fontSize: '0.85rem' }}>
                      Sin fotos pendientes.
                    </p>
                  ) : (
                    <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', marginTop: '0.65rem', alignItems: 'flex-start' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', minWidth: 120 }}>
                        {(fotosTicket || []).map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            className="btn btn-ghost"
                            style={{
                              justifyContent: 'flex-start',
                              border: String(f.id) === String(fotoTicketActivaId) ? '2px solid var(--brand-blue)' : undefined,
                              fontWeight: String(f.id) === String(fotoTicketActivaId) ? 700 : 500,
                            }}
                            onClick={() => setFotoTicketActivaId(f.id)}
                          >
                            {f.created_at
                              ? new Date(f.created_at).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })
                              : 'Foto'}
                          </button>
                        ))}
                      </div>
                      {fotoTicketActiva?.contenido ? (
                        <div style={{ flex: '1 1 220px', maxWidth: 420 }}>
                          <img
                            src={fotoTicketActiva.contenido}
                            alt="Ticket del proveedor"
                            style={{
                              width: '100%',
                              maxHeight: 320,
                              objectFit: 'contain',
                              borderRadius: 8,
                              border: '1px solid var(--border)',
                              background: '#fff',
                            }}
                          />
                          <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem', flexWrap: 'wrap' }}>
                            <a
                              className="btn btn-ghost"
                              href={fotoTicketActiva.contenido}
                              target="_blank"
                              rel="noreferrer"
                            >
                              Ampliar
                            </a>
                            <button
                              type="button"
                              className="btn btn-ghost"
                              onClick={async () => {
                                const r = await descartarFotoTicket(supabase, fotoTicketActiva.id);
                                if (!r.ok) return alert(r.error || 'No se descartó.');
                                await refrescarFotosTicket();
                              }}
                            >
                              Descartar foto
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  )}
                </div>
              )}

              <FiltroPeriodo
                labelPeriodo="Ventas para sugerencia de pedido"
                presets={PRESETS_VENTAS_COMPRAS}
                preset={presetVentasCompras}
                onPresetChange={cambiarPresetVentasCompras}
                desde={ventasDesde}
                hasta={ventasHasta}
                onDesdeChange={setVentasDesde}
                onHastaChange={setVentasHasta}
                style={{ marginBottom: '0.75rem' }}
              />

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center', marginBottom: '0.75rem', padding: '0.65rem', borderRadius: '10px', background: 'var(--surface)' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', cursor: 'pointer' }} className="muted">
                  <input type="checkbox" checked={verDetalleVentas} onChange={(e) => setVerDetalleVentas(e.target.checked)} />
                  <strong>Detalle</strong> ventas por día (últimos 7 días)
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', cursor: 'pointer' }} className="muted">
                  <input type="checkbox" checked={verTodoInventario} onChange={(e) => setVerTodoInventario(e.target.checked)} />
                  Ver todo el catálogo
                </label>
                {vinculoProductoIds.length > 0 && (
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', cursor: 'pointer' }} className="muted">
                    <input type="checkbox" checked={verTodoInventario} onChange={(e) => setVerTodoInventario(e.target.checked)} />
                    Ver catálogo completo
                  </label>
                )}
                {proveedorId && vinculoProductoIds.length === 0 && !verTodoInventario && (
                  <span className="muted" style={{ fontSize: '0.8rem' }}>Sin vínculos — ve a Proveedores</span>
                )}
                <label className="muted" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                  Orden
                  <select
                    className="select"
                    style={{ padding: '0.3rem 0.4rem' }}
                    value={ordenTabla}
                    onChange={(e) => setOrdenTabla(e.target.value)}
                  >
                    {ORDENES_COMPRA.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>
                <span className="muted" style={{ fontSize: '0.78rem' }}>
                  <span style={{ color: '#d97706', fontWeight: 800 }}>★</span> alta frecuencia: vende en al menos{' '}
                  {Math.round(UMBRAL_ALTA_FRECUENCIA * 100)}% de los días del periodo
                </span>
                <label className="muted" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                  Umbral
                  <input type="number" min={1} className="input" style={{ width: '64px', padding: '0.35rem' }} value={umbralCatalogo} onChange={(e) => setUmbralCatalogo(parseInt(e.target.value, 10) || 8)} />
                </label>
              </div>

              {mostrarRecomendacion && (
                <div
                  style={{
                    marginBottom: '0.75rem',
                    padding: '0.65rem 0.8rem',
                    borderRadius: '10px',
                    background: '#fffbeb',
                    border: '1.5px solid #f59e0b',
                  }}
                >
                  <div style={{ fontWeight: 800, color: '#92400e', marginBottom: '0.3rem' }}>Recomendación de pedido</div>
                  <p className="muted" style={{ margin: '0 0 0.5rem', fontSize: '0.82rem' }}>
                    {horizonteCompra.proximaVisita ? (
                      <>
                        Próxima visita de <strong>{proveedorNombre || 'el proveedor'}</strong>:{' '}
                        <strong>{etiquetaDiaSemana(horizonteCompra.proximaVisita.diaSemana, true)}</strong> (en{' '}
                        {horizonteCompra.proximaVisita.dias} {horizonteCompra.proximaVisita.dias === 1 ? 'día' : 'días'}).
                      </>
                    ) : (
                      <>
                        Sin calendario de visitas para este proveedor en esta sucursal (Proveedores → matriz de entregas):
                        se cubren {horizonteCompra.diasACubrir} días por defecto.
                      </>
                    )}{' '}
                    Se calcula con la venta diaria promedio del periodo (sin contar hoy) y el inventario teórico:
                    {' '}<strong>pedir = venta diaria × días a cubrir − teórico</strong>.
                  </p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
                    <label className="muted" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                      Días a cubrir
                      <input
                        type="number"
                        min={1}
                        className="input"
                        style={{ width: '64px', padding: '0.35rem' }}
                        value={diasCubrirManual}
                        placeholder={String(horizonteCompra.diasACubrir)}
                        onChange={(e) => setDiasCubrirManual(e.target.value)}
                        title="Vacío = calculado con el calendario de visitas"
                      />
                    </label>
                    <label className="muted" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                      Colchón (días)
                      <input
                        type="number"
                        min={0}
                        className="input"
                        style={{ width: '64px', padding: '0.35rem' }}
                        value={colchonDias}
                        onChange={(e) => setColchonDias(Math.max(0, parseInt(e.target.value, 10) || 0))}
                      />
                    </label>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', cursor: 'pointer' }} className="muted">
                      <input type="checkbox" checked={soloRecomendados} onChange={(e) => setSoloRecomendados(e.target.checked)} />
                      Ocultar los «No pedir»
                    </label>
                    <button type="button" className="btn btn-gold" disabled={!ventasListas} onClick={aplicarRecomendaciones}>
                      Aplicar recomendación al Pedido
                    </button>
                  </div>
                  <p style={{ margin: '0.5rem 0 0', fontSize: '0.85rem' }}>
                    {ventasListas ? (
                      <>
                        Cubriendo <strong>{diasACubrir + colchonDias} día(s)</strong>: pedir{' '}
                        <strong>{resumenRecomendacion.piezasRec} pieza(s)</strong> en{' '}
                        <strong>{resumenRecomendacion.productosPedir} producto(s)</strong>; el Sugerido sumaba{' '}
                        {resumenRecomendacion.piezasSug}
                        {resumenRecomendacion.evitadas > 0 ? (
                          <> → <strong style={{ color: '#15803d' }}>{resumenRecomendacion.evitadas} pieza(s) de compra innecesaria evitadas</strong></>
                        ) : null}
                        .
                      </>
                    ) : (
                      <span className="muted">Calculando ventas del periodo…</span>
                    )}
                  </p>
                </div>
              )}

              <div style={{ marginBottom: '0.75rem' }}>
                <CampoCodigo
                  value={codigoRecepcion}
                  onChange={(e) => setCodigoRecepcion(e.target.value)}
                  onEscanear={escanearProductoCompra}
                  onKeyDown={(e) => e.key === 'Enter' && escanearProductoCompra()}
                  beepAlEnter
                  placeholder={
                    modoEntregaDirecta
                      ? 'Escanear o 12*código → suma a cantidad entregada (agrega el producto si no estaba)…'
                      : modoRecepcion
                        ? 'Escanear o 12*código → suma a recepción (agrega el producto si no estaba)…'
                        : 'Escanear o 12*código → suma al Pedido (ej. Coca fuera del catálogo del proveedor)…'
                  }
                  tituloCamara={
                    modoEntregaDirecta
                      ? 'Entrega directa'
                      : modoRecepcion
                        ? 'Recepción de mercancía'
                        : 'Pedido de compra'
                  }
                />
                <p className="muted" style={{ margin: '0.35rem 0 0', fontSize: '0.78rem' }}>
                  Si el producto no aparece en la tabla (p. ej. Coca), escánelo: se agrega solo y queda resaltado.
                </p>
              </div>

              <div className="table-wrap" style={{ maxHeight: '520px' }}>
                <table className="data" style={{ fontSize: '0.88rem' }}>
                  <thead>
                    <tr>
                      <th>Código</th>
                      <th>Descripción</th>
                      <th>Precio</th>
                      <th>Teórico</th>
                      <th>Sugerido</th>
                      {mostrarRecomendacion && (
                        <th
                          style={{
                            background: '#fef3c7',
                            borderLeft: '2px solid #f59e0b',
                            borderRight: '2px solid #f59e0b',
                            color: '#92400e',
                            whiteSpace: 'nowrap',
                          }}
                          title="Cuánto pedir realmente: venta diaria × días a cubrir − inventario teórico"
                        >
                          Recomendación
                        </th>
                      )}
                      {verDetalleVentas &&
                        diasDetalle.map((d) => (
                          <th key={d} title={d} style={{ fontSize: '0.72rem', whiteSpace: 'nowrap' }}>
                            {etiquetaDiaCorto(d)}
                          </th>
                        ))}
                      <th>{modoEntregaDirecta ? 'Cantidad entregada' : 'Pedido'}</th>
                      {!modoEntregaDirecta ? <th>Recepción</th> : null}
                      <th title="Importe del paquete/lote según el ticket del proveedor">Costo caja</th>
                      <th title="Precio de compra por pieza = costo caja ÷ piezas (pedido o recepción)">Costo pieza</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lineasVisibles.length === 0 ? (
                      <tr>
                        <td colSpan={7 + (verDetalleVentas ? diasDetalle.length : 0) + (modoEntregaDirecta ? 0 : 1) + (mostrarRecomendacion ? 1 : 0)} className="muted">
                          Sin productos. Regístralos desde Proveedores → catálogo, o activa “Ver todo el catálogo”.
                        </td>
                      </tr>
                    ) : (
                      lineasVisibles.map((l, idx) => (
                        <tr
                          key={l.id}
                          ref={(el) => {
                            filaLineaRefs.current[l.id] = el;
                          }}
                          style={
                            String(lineaResaltadaId) === String(l.id)
                              ? { background: '#fef3c7', outline: '2px solid #f59e0b' }
                              : undefined
                          }
                        >
                          <td style={{ fontFamily: 'monospace', fontSize: '0.8rem' }}>{l.id}</td>
                          <td>
                            {metricasVentas[l.id]?.altaFrecuencia ? (
                              <span
                                title={`Alta frecuencia · ${descripcionFrecuencia(metricasVentas[l.id])}`}
                                style={{ color: '#d97706', fontWeight: 800, marginRight: '0.3rem', cursor: 'help' }}
                              >
                                ★
                              </span>
                            ) : null}
                            {l.nombre}
                          </td>
                          <td>${Number(l.precio).toFixed(2)}</td>
                          <td>{l.teorico}</td>
                          <td style={{ fontWeight: 700, color: l.sugerido > 0 ? 'var(--brand-blue)' : 'var(--muted)' }}>{l.sugerido}</td>
                          {mostrarRecomendacion && (
                            <CeldaRecomendacion
                              rec={recomendaciones[l.id]}
                              cargando={!ventasListas}
                              onUsar={(n) => setLinea(l.id, { qty_pedido: n })}
                            />
                          )}
                          {verDetalleVentas &&
                            diasDetalle.map((d) => (
                              <td key={d} style={{ textAlign: 'center', fontSize: '0.8rem' }}>
                                {ventasPorDia[l.id]?.[d] || '·'}
                              </td>
                            ))}
                          <td>
                            <input
                              ref={(el) => {
                                pedidoInputRefs.current[l.id] = el;
                              }}
                              type="number"
                              min={0}
                              className="input"
                              style={{
                                width: '72px',
                                padding: '0.35rem',
                                ...(modoEntregaDirecta ? { background: '#f0fdf4' } : {}),
                              }}
                              value={l.qty_pedido}
                              readOnly={modoRecepcion}
                              disabled={modoRecepcion}
                              onChange={(e) => setLinea(l.id, { qty_pedido: Math.max(0, parseInt(e.target.value, 10) || 0) })}
                              onKeyDown={(e) => onPedidoKeyDown(e, l, idx)}
                              title={
                                modoRecepcion
                                  ? 'Pedido ya registrado'
                                  : modoEntregaDirecta
                                    ? 'Piezas entregadas (entra al inventario al registrar)'
                                    : 'Enter = cantidad sugerida'
                              }
                            />
                          </td>
                          {!modoEntregaDirecta ? (
                            <td>
                              <input
                                ref={(el) => {
                                  recepcionInputRefs.current[l.id] = el;
                                }}
                                type="number"
                                min={0}
                                className="input"
                                style={{ width: '72px', padding: '0.35rem', background: modoRecepcion ? '#f0fdf4' : undefined }}
                                value={l.qty_recibido}
                                disabled={!modoRecepcion}
                                onChange={(e) => setLinea(l.id, { qty_recibido: Math.max(0, parseInt(e.target.value, 10) || 0) })}
                                title={modoRecepcion ? 'Cantidad recibida del proveedor' : 'Disponible al recibir mercancía'}
                              />
                            </td>
                          ) : null}
                          <td>
                            <input
                              type="number"
                              step="0.01"
                              className="input"
                              style={{ width: '80px', padding: '0.35rem' }}
                              value={l.costo_est}
                              onChange={(e) => setLinea(l.id, { costo_est: parseFloat(e.target.value) || 0 })}
                              title="Importe del paquete/lote en el ticket (no el costo unitario)"
                            />
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 700, whiteSpace: 'nowrap' }} title="Precio de compra por pieza">
                            {(() => {
                              const qty = modoEntregaDirecta
                                ? (Number(l.qty_pedido) || 0)
                                : modoRecepcion
                                  ? (Number(l.qty_recibido) || 0)
                                  : (Number(l.qty_pedido) || 0);
                              if (!(qty > 0)) return '—';
                              const pieza = costoPiezaDesdePaquete(l.costo_est, qty);
                              return (
                                <>
                                  {`$${pieza.toFixed(2)}`}
                                  <div className="muted" style={{ fontSize: '0.68rem', fontWeight: 600 }}>
                                    ÷{qty}
                                  </div>
                                </>
                              );
                            })()}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {!modoRecepcion && !modoEntregaDirecta && (
                <>
                  <label className="muted" style={{ display: 'block', marginTop: '0.75rem' }}>
                    Notas al proveedor
                    <textarea className="input" style={{ marginTop: '0.35rem', minHeight: '56px' }} value={notasPedido} onChange={(e) => setNotasPedido(e.target.value)} />
                  </label>
                  <button type="button" className="btn btn-primary" style={{ marginTop: '0.75rem' }} onClick={generarPedido}>
                    Generar pedido (sin tocar inventario)
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ marginTop: '0.75rem', marginLeft: '0.5rem' }}
                    onClick={() =>
                      imprimirPedidoCompra({
                        sucursal,
                        proveedor: proveedorNombre,
                        notas: notasPedido,
                        items: lineas.filter((l) => Number(l.qty_pedido) > 0).map((l) => ({
                          id: l.id,
                          nombre: l.nombre,
                          qty_pedido: l.qty_pedido,
                          empaque: Math.max(1, Number(l.empaque) || 1),
                          costo_est: l.costo_est,
                          costo_paquete: Number(l.costo_est) || 0,
                          costo: costoPiezaDesdePaquete(l.costo_est, l.qty_pedido),
                        })),
                        total: totalPedido(lineas),
                      })
                    }
                  >
                    Imprimir pedido
                  </button>
                </>
              )}

              {modoEntregaDirecta && (
                <>
                  <label className="muted" style={{ display: 'block', marginTop: '0.75rem' }}>
                    Notas de la entrega
                    <textarea className="input" style={{ marginTop: '0.35rem', minHeight: '56px' }} value={notasPedido} onChange={(e) => setNotasPedido(e.target.value)} />
                  </label>
                  <button type="button" className="btn btn-success" style={{ marginTop: '0.75rem' }} onClick={registrarEntregaDirecta}>
                    Registrar entrega e inventario
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ marginTop: '0.75rem', marginLeft: '0.5rem' }}
                    onClick={() =>
                      void imprimirTicketRecepcion(null, {
                        sucursal,
                        proveedor: proveedorNombre,
                        items: lineas
                          .filter((l) => Number(l.qty_pedido) > 0)
                          .map((l) => ({
                            id: l.id,
                            nombre: l.nombre,
                            qty: l.qty_pedido,
                            empaque: Math.max(1, Number(l.empaque) || 1),
                            costo: costoPiezaDesdePaquete(l.costo_est, l.qty_pedido),
                            costo_paquete: Number(l.costo_est) || 0,
                          })),
                        total: totalPedido(lineas),
                      })
                    }
                  >
                    Imprimir entrega
                  </button>
                </>
              )}

              {modoRecepcion && (
                <>
                  <button type="button" className="btn btn-success" style={{ marginTop: '0.75rem' }} onClick={recibirMercancia}>
                    Recibir mercancía
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ marginTop: '0.75rem', marginLeft: '0.5rem' }}
                    onClick={() =>
                      imprimirPedidoCompra({
                        sucursal,
                        proveedor: compraActiva?.proveedores?.nombre || proveedorNombre,
                        folio: compraActiva?.id,
                        notas: compraActiva?.notas || notasPedido,
                        items: (compraActiva?.items_pedido || lineas.filter((l) => Number(l.qty_pedido) > 0)).map((l) => ({
                          id: l.id,
                          nombre: l.nombre,
                          qty_pedido: l.qty_pedido,
                          empaque: Math.max(1, Number(l.empaque) || 1),
                          costo_est: l.costo_est,
                          costo_paquete: Number(l.costo_est) || 0,
                          costo: costoPiezaDesdePaquete(l.costo_est, l.qty_pedido),
                        })),
                        total: totalPedido(
                          (compraActiva?.items_pedido || []).length
                            ? compraActiva.items_pedido
                            : lineas.filter((l) => Number(l.qty_pedido) > 0),
                        ),
                      })
                    }
                  >
                    Imprimir pedido
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ marginTop: '0.75rem', marginLeft: '0.5rem' }}
                    onClick={() =>
                      void imprimirTicketRecepcion(compraActiva, {
                        sucursal,
                        proveedor: compraActiva?.proveedores?.nombre || proveedorNombre,
                        folio: compraActiva?.id,
                        items: lineas
                          .filter((l) => Number(l.qty_recibido) > 0)
                          .map((l) => ({
                            id: l.id,
                            nombre: l.nombre,
                            qty: l.qty_recibido,
                            empaque: Math.max(1, Number(l.empaque) || 1),
                            costo: costoPiezaDesdePaquete(l.costo_est, l.qty_recibido),
                            costo_paquete: Number(l.costo_est) || 0,
                          })),
                        total: totalRecibidoCalc(lineas),
                      })
                    }
                  >
                    Imprimir recepción
                  </button>
                </>
              )}
            </div>
          )}
        </>
      )}

      {(pestana === 'por_recibir' || pestana === 'historial') && (
        <div className="card">
          <h3 style={{ margin: '0 0 0.35rem', color: 'var(--brand-blue)' }}>
            {pestana === 'por_recibir' ? 'Por recibir' : 'Historial de compras'}
          </h3>
          <p className="muted" style={{ margin: '0 0 0.75rem', fontSize: '0.85rem' }}>
            {pestana === 'por_recibir' ? (
              <>
                Pedidos pendientes de mercancía. Al <strong>Recibir</strong>, pasan a{' '}
                <strong>Historial de compras</strong> y se actualiza inventario.
                Puedes <strong>reimprimir el ticket del pedido</strong>. Eliminar cancela el pedido sin mover stock.
              </>
            ) : (
              <>
                Recepciones ya aplicadas. Se conservan {DIAS_HISTORIAL_COMPRAS} días; después pasan a{' '}
                <strong>Contabilidad → Archivo</strong>.
                Puedes <strong>reimprimir el ticket de recepción</strong>. Eliminar solo quita el registro (no descuenta inventario).
              </>
            )}
          </p>
          <FiltroPeriodo
            preset={presetHistCompras}
            onPresetChange={cambiarPresetHistCompras}
            desde={histDesde}
            hasta={histHasta}
            onDesdeChange={setHistDesde}
            onHastaChange={setHistHasta}
            presets={PRESETS_HIST_COMPRAS}
            style={{ marginBottom: '0.75rem' }}
          />
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Folio</th>
                  <th>Estado</th>
                  <th>Proveedor</th>
                  <th>Total</th>
                  <th>Notas</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {(pestana === 'por_recibir' ? porRecibirFiltrado : historialRecibidasFiltrado).length === 0 ? (
                  <tr>
                    <td colSpan={7} className="muted">
                      {pestana === 'por_recibir' ? 'Sin pedidos pendientes.' : 'Sin recepciones en el periodo.'}
                    </td>
                  </tr>
                ) : (
                  (pestana === 'por_recibir' ? porRecibirFiltrado : historialRecibidasFiltrado).map((c) => (
                    <tr key={c.id}>
                      <td>{c.created_at ? new Date(c.created_at).toLocaleString('es-MX') : '—'}</td>
                      <td>
                        <div style={{ fontWeight: 700 }}>{folioVisibleCompra(c)}</div>
                        {esSucursalNoVenta(sucursal) && c.sucursal_id ? (
                          <div className="muted" style={{ fontSize: '0.75rem' }}>
                            {etiquetaTienda(c.sucursal_id)}
                          </div>
                        ) : null}
                      </td>
                      <td>
                        <span className="badge">{c.estado || 'pedido'}</span>
                      </td>
                      <td>{c.proveedores?.nombre || '—'}</td>
                      <td>${Number(c.total || 0).toFixed(2)}</td>
                      <td>{c.notas}</td>
                      <td>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                          {compraYaRecibida(c) && (
                            <button
                              type="button"
                              className="btn btn-ghost"
                              style={{ fontSize: '0.8rem' }}
                              onClick={() => editarFolioHistorial(c)}
                            >
                              Editar folio
                            </button>
                          )}
                          {c.estado === 'pedido' && (
                            <button
                              type="button"
                              className="btn btn-ghost"
                              style={{ fontSize: '0.8rem' }}
                              onClick={() => {
                                setPestana('herramienta');
                                abrirHerramientaRecepcion(c);
                              }}
                            >
                              Recibir
                            </button>
                          )}
                          {pestana === 'por_recibir'
                            && Array.isArray(c.items_pedido) && c.items_pedido.length > 0 && (
                            <button
                              type="button"
                              className="btn btn-ghost"
                              style={{ fontSize: '0.8rem' }}
                              title="Reimprimir ticket del pedido"
                              onClick={() =>
                                imprimirPedidoCompra({
                                  sucursal: c.sucursal_id || sucursal,
                                  proveedor: c.proveedores?.nombre || '—',
                                  folio: c.id,
                                  notas: c.notas,
                                  items: c.items_pedido || [],
                                  total: totalPedido(c.items_pedido || []),
                                })
                              }
                            >
                              Reimprimir ticket
                            </button>
                          )}
                          {pestana === 'historial'
                            && compraYaRecibida(c)
                            && Array.isArray(c.items) && c.items.length > 0 && (
                            <button
                              type="button"
                              className="btn btn-ghost"
                              style={{ fontSize: '0.8rem' }}
                              title="Reimprimir ticket de recepción"
                              onClick={() =>
                                void imprimirTicketRecepcion(c, {
                                  sucursal: c.sucursal_id || sucursal,
                                  proveedor: c.proveedores?.nombre || '—',
                                  items: c.items,
                                  total: Number(c.total) || 0,
                                })
                              }
                            >
                              Reimprimir ticket
                            </button>
                          )}
                          {String(c.estado || '').toLowerCase() !== 'cancelada' && (
                            <button
                              type="button"
                              className="btn btn-ghost"
                              style={{
                                fontSize: '0.8rem',
                                color: '#b91c1c',
                                borderColor: '#fecaca',
                              }}
                              disabled={
                                eliminandoCompraId === String(c.id)
                                || (compraYaRecibida(c) && !puedeEliminarRecibida)
                              }
                              title={
                                compraYaRecibida(c)
                                  ? (puedeEliminarRecibida
                                    ? 'Quitar del historial (no mueve inventario)'
                                    : 'Solo admin/gerente puede quitar recepciones del historial')
                                  : 'Eliminar pedido pendiente (no mueve inventario)'
                              }
                              onClick={() => void eliminarCompraHistorial(c)}
                            >
                              {eliminandoCompraId === String(c.id) ? '…' : 'Eliminar'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <VisorTutorialModal
        abierto={tutorialAbierto}
        tutorial={TUTORIAL_COMPRAS}
        onCerrar={() => setTutorialAbierto(false)}
      />
    </div>
  );
}
