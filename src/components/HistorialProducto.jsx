import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { etiquetaDepartamento } from '../lib/departamentos.js';
import {
  FILTROS_EVENTO_PRODUCTO,
  etiquetaTipoMovimiento,
  cargarReporteMovimientosInventario,
  rangoDesdePreset,
  resumenCuadreHistorialProducto,
  timelineProducto,
} from '../lib/consultasInventario.js';
import FiltroPeriodo from '../components/FiltroPeriodo.jsx';
import { esAlmacenCentral, stockEnUbicacionReal, stockVisible } from '../lib/inventarioMultitienda.js';

function fmtFecha(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('es-MX');
}

function badgeTipo(tipo, modo) {
  const colors = {
    entrada: { bg: 'rgba(34,197,94,0.15)', c: 'var(--brand-green)' },
    retiro: { bg: 'rgba(211,47,47,0.12)', c: 'var(--brand-red)' },
    traspaso: { bg: 'rgba(59,105,181,0.12)', c: 'var(--brand-blue)' },
    venta: { bg: 'rgba(225,153,41,0.2)', c: '#b45309' },
    cambio_precio: { bg: 'rgba(124,58,237,0.12)', c: '#6d28d9' },
  };
  const s = colors[tipo] || { bg: 'var(--surface)', c: 'var(--muted)' };
  return (
    <span className="badge" style={{ background: s.bg, color: s.c, fontSize: '0.72rem' }}>
      {etiquetaTipoMovimiento(tipo, modo)}
    </span>
  );
}

/** Salida de inventario que no viene de una venta de mostrador. */
function esSalidaNoVenta(e) {
  const esSalida = e?.tipo === 'retiro'
    || e?.tipo === 'venta'
    || e?.modo === 'venta'
    || (e?.tipo === 'traspaso' && Number(e.stock_despues) < Number(e.stock_antes));
  if (!esSalida) return false;
  const esVenta = e?.modo === 'venta' || e?.tipo === 'venta' || e?.origen === 'ventas';
  return !esVenta;
}

export default function HistorialProducto({ supabase, producto, sucursal, onVolver, embebido = false, verNegativos = true, onRefrescarProducto }) {
  const [presetFecha, setPresetFecha] = useState('7d');
  const [desde, setDesde] = useState(() => rangoDesdePreset('7d').desde);
  const [hasta, setHasta] = useState(() => rangoDesdePreset('7d').hasta);
  const [filtroEvento, setFiltroEvento] = useState('todos');
  const [movimientos, setMovimientos] = useState([]);
  const [aviso, setAviso] = useState('');
  const [cargando, setCargando] = useState(false);
  const refrescarRef = useRef(onRefrescarProducto);
  refrescarRef.current = onRefrescarProducto;

  const cambiarPreset = (preset) => {
    setPresetFecha(preset);
    if (preset !== 'rango') {
      const r = rangoDesdePreset(preset);
      if (r) {
        setDesde(r.desde);
        setHasta(r.hasta);
      }
    }
  };

  const cargar = useCallback(async () => {
    if (!producto?.id) {
      setMovimientos([]);
      return;
    }
    setCargando(true);
    setAviso('');
    try {
      const r = await cargarReporteMovimientosInventario(supabase, {
        desde,
        hasta,
        productoId: producto.id,
        sucursal: sucursal || null,
      });
      setMovimientos(r.data || []);
      setAviso((r.avisos || []).join(' · '));
      void refrescarRef.current?.();
    } catch (e) {
      setMovimientos([]);
      setAviso(`Error: ${e?.message || e}`);
    } finally {
      setCargando(false);
    }
  }, [supabase, producto?.id, desde, hasta, sucursal]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const timelineSinFiltro = useMemo(() => {
    if (!producto?.id) return [];
    return timelineProducto(producto.id, [], movimientos, 'todos');
  }, [producto?.id, movimientos]);

  const timeline = useMemo(() => {
    if (!producto?.id) return [];
    return timelineProducto(producto.id, [], movimientos, filtroEvento);
  }, [producto?.id, movimientos, filtroEvento]);

  /** Misma base que «Salidas · venta» para que Vendido y Salidas no mientan distinto. */
  const historialVentas = useMemo(
    () =>
      timelineSinFiltro
        .filter((e) => e.modo === 'venta' || e.origen === 'ventas' || e.tipo === 'venta')
        .map((e) => ({
          id: e.id,
          created_at: e.created_at,
          cantidad: e.cantidad,
          subtotal: Number(e.subtotal) || 0,
          usuario: e.usuario,
          motivo: e.motivo,
        })),
    [timelineSinFiltro],
  );

  const salidasNoVenta = useMemo(
    () => timelineSinFiltro.filter(esSalidaNoVenta),
    [timelineSinFiltro],
  );

  const stockPisoActual = useMemo(() => {
    if (!producto) return null;
    if (sucursal) return stockEnUbicacionReal(producto, sucursal, 'piso', sucursal);
    return Number(producto.stock);
  }, [producto, sucursal]);

  const totales = useMemo(() => {
    const ingresos = historialVentas.reduce((a, v) => a + Number(v.subtotal || 0), 0);
    const cuadre = resumenCuadreHistorialProducto(timelineSinFiltro, stockPisoActual);
    return {
      vendido: cuadre.salidasVenta,
      ingresos,
      entradas: cuadre.entradas,
      salidas: cuadre.salidas,
      salidasOtras: cuadre.salidasOtras,
      cuadre,
    };
  }, [historialVentas, timelineSinFiltro, stockPisoActual]);

  if (!producto) return null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {!embebido && (
        <div className="card" style={{ borderTop: '4px solid var(--brand-blue)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap', alignItems: 'flex-start' }}>
            <div>
              <strong style={{ fontSize: '1.15rem', color: 'var(--brand-blue)' }}>{producto.nombre}</strong>
              <div className="muted" style={{ marginTop: '0.25rem', fontSize: '0.85rem' }}>
                Código {producto.id} · {etiquetaDepartamento(producto.cat)} · IVA {Number(producto.impuesto ?? 8)}%
                {esAlmacenCentral(sucursal) ? ` · Ganancia ${Number(producto.ganancia_pct ?? 30)}%` : ''}
              </div>
              <div style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--brand-red)', marginTop: '0.5rem' }}>
                ${Math.round(Number(producto.precio) || 0)}
              </div>
              <div style={{ marginTop: '0.35rem' }}>
                Existencia:{' '}
                <strong style={verNegativos && Number(producto.stock) < 0 ? { color: 'var(--brand-red)' } : undefined}>
                  {stockVisible(producto.stock, verNegativos)}
                </strong>{' '}
                piso ·{' '}
                <strong style={verNegativos && Number(producto.stock_cedis) < 0 ? { color: 'var(--brand-red)' } : undefined}>
                  {stockVisible(producto.stock_cedis, verNegativos)}
                </strong>{' '}
                CEDIS
              </div>
            </div>
            {onVolver && (
              <button type="button" className="btn btn-ghost" onClick={onVolver}>
                Volver al catálogo
              </button>
            )}
          </div>
        </div>
      )}

      <div className="card">
        <h3 style={{ margin: '0 0 0.75rem', color: 'var(--brand-blue)' }}>Rango de fechas</h3>
        <FiltroPeriodo
          preset={presetFecha}
          onPresetChange={cambiarPreset}
          desde={desde}
          hasta={hasta}
          onDesdeChange={setDesde}
          onHastaChange={setHasta}
        />
        <button type="button" className="btn btn-primary" style={{ marginTop: '0.75rem' }} onClick={() => void cargar()} disabled={cargando}>
          {cargando ? 'Actualizando…' : 'Actualizar historial'}
        </button>
        {aviso && (
          <p className="muted" style={{ margin: '0.65rem 0 0', fontSize: '0.8rem', color: 'var(--brand-gold-dark)' }}>
            {aviso}
          </p>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: '0.75rem' }}>
        <div className="card" style={{ padding: '0.75rem' }}>
          <div className="muted" style={{ fontSize: '0.72rem' }}>Vendido</div>
          <div style={{ fontWeight: 800, fontSize: '1.2rem' }}>{totales.vendido} uds.</div>
          <div className="muted" style={{ fontSize: '0.65rem', marginTop: 2 }}>salidas por venta (ticket+retiro unidos)</div>
        </div>
        <div className="card" style={{ padding: '0.75rem' }}>
          <div className="muted" style={{ fontSize: '0.72rem' }}>Ingresos</div>
          <div style={{ fontWeight: 800, fontSize: '1.2rem', color: 'var(--brand-red)' }}>${totales.ingresos.toFixed(2)}</div>
        </div>
        <div className="card" style={{ padding: '0.75rem' }}>
          <div className="muted" style={{ fontSize: '0.72rem' }}>Entradas</div>
          <div style={{ fontWeight: 800, fontSize: '1.2rem', color: 'var(--brand-green)' }}>{totales.entradas}</div>
        </div>
        <div className="card" style={{ padding: '0.75rem' }}>
          <div className="muted" style={{ fontSize: '0.72rem' }}>Salidas</div>
          <div style={{ fontWeight: 800, fontSize: '1.2rem' }}>{totales.salidas}</div>
          <div className="muted" style={{ fontSize: '0.65rem', marginTop: 2 }}>
            {totales.salidasOtras > 0
              ? `venta ${totales.vendido} + otras ${totales.salidasOtras}`
              : 'solo ventas'}
          </div>
          {salidasNoVenta.length > 0 && (
            <button
              type="button"
              className="btn btn-ghost"
              style={{ marginTop: '0.35rem', padding: '0.2rem 0.45rem', fontSize: '0.72rem' }}
              onClick={() => {
                setFiltroEvento('salidas');
                const el = document.getElementById('historial-salidas-no-venta');
                el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
            >
              Ver retiro(s) no venta ↓
            </button>
          )}
        </div>
        <div className="card" style={{ padding: '0.75rem' }}>
          <div className="muted" style={{ fontSize: '0.72rem' }}>Stock inicial</div>
          <div style={{
            fontWeight: 800,
            fontSize: '1.2rem',
            color: totales.cuadre.stockInicial != null && totales.cuadre.stockInicial < 0 ? 'var(--brand-red)' : undefined,
          }}>
            {totales.cuadre.stockInicial == null ? '—' : totales.cuadre.stockInicial}
          </div>
          <div className="muted" style={{ fontSize: '0.65rem', marginTop: 2 }}>antes del 1.er movimiento</div>
        </div>
        <div className="card" style={{ padding: '0.75rem' }}>
          <div className="muted" style={{ fontSize: '0.72rem' }}>Esperado ahora</div>
          <div style={{ fontWeight: 800, fontSize: '1.2rem' }}>
            {totales.cuadre.esperado == null ? '—' : totales.cuadre.esperado}
          </div>
          <div className="muted" style={{ fontSize: '0.65rem', marginTop: 2 }}>
            PZA actual {totales.cuadre.stockActual == null ? '—' : totales.cuadre.stockActual}
            {totales.cuadre.descuadre != null && Math.abs(totales.cuadre.descuadre) >= 0.001
              ? ` · Δ ${totales.cuadre.descuadre > 0 ? '+' : ''}${totales.cuadre.descuadre}`
              : ''}
          </div>
        </div>
      </div>
      {(totales.cuadre.avisos || []).map((txt) => (
        <p key={txt} className="muted" style={{ margin: 0, fontSize: '0.82rem', color: 'var(--brand-gold-dark)' }}>
          {txt}
        </p>
      ))}
      {totales.cuadre.stockInicial != null && (
        <p className="muted" style={{ margin: 0, fontSize: '0.78rem' }}>
          Cuadre del periodo: inicial {totales.cuadre.stockInicial} + entradas {totales.entradas} − salidas {totales.salidas}
          {' = '}{totales.cuadre.esperadoPorCantidad}
          {totales.cuadre.stockActual != null ? ` · PZA ${totales.cuadre.stockActual}` : ''}.
          {' '}No compares solo Entradas − Salidas: eso asume inicio en 0.
        </p>
      )}

      {salidasNoVenta.length > 0 && (
        <div
          id="historial-salidas-no-venta"
          className="card"
          style={{ borderTop: '3px solid var(--brand-red)', background: 'rgba(211,47,47,0.04)' }}
        >
          <h3 style={{ margin: '0 0 0.35rem', color: 'var(--brand-red)' }}>
            Salidas que no son venta ({salidasNoVenta.length})
          </h3>
          <p className="muted" style={{ margin: '0 0 0.75rem', fontSize: '0.8rem' }}>
            Explican la diferencia Vendido vs Salidas: retiro manual, ajuste/conteo o traspaso de salida.
          </p>
          <div className="table-wrap" style={{ maxHeight: '220px' }}>
            <table className="data">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Tipo</th>
                  <th>Cant.</th>
                  <th>Stock</th>
                  <th>Motivo / detalle</th>
                  <th>Usuario</th>
                </tr>
              </thead>
              <tbody>
                {salidasNoVenta.map((e) => (
                  <tr key={`noventa-${e.id}`} style={{ background: 'rgba(211,47,47,0.07)' }}>
                    <td style={{ fontSize: '0.82rem' }}>{fmtFecha(e.created_at)}</td>
                    <td>{badgeTipo(e.tipo, e.modo)}</td>
                    <td style={{ fontWeight: 800 }}>{e.cantidad}</td>
                    <td style={{ fontSize: '0.8rem' }}>
                      {e.stock_antes != null ? `${e.stock_antes} → ${e.stock_despues}` : '—'}
                    </td>
                    <td style={{ fontSize: '0.85rem' }}>
                      {e.detalle || e.producto_nombre || '—'}
                      {e.motivo && (
                        <span className="muted" style={{ display: 'block', fontSize: '0.75rem' }}>{e.motivo}</span>
                      )}
                      {e.sucursal && (
                        <span className="muted" style={{ display: 'block', fontSize: '0.72rem' }}>
                          Sucursal {e.sucursal}
                        </span>
                      )}
                    </td>
                    <td style={{ fontSize: '0.8rem', fontWeight: 700 }}>{e.usuario || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="card">
        <h3 style={{ margin: '0 0 0.75rem', color: 'var(--brand-blue)' }}>Ventas ({historialVentas.length})</h3>
        <div className="table-wrap" style={{ maxHeight: '260px' }}>
          <table className="data">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Cant.</th>
                <th>Subtotal</th>
                <th>Vendedor</th>
                <th>Pago</th>
              </tr>
            </thead>
            <tbody>
              {historialVentas.length === 0 ? (
                <tr>
                  <td colSpan={5} className="muted">
                    Sin ventas en el rango seleccionado.
                  </td>
                </tr>
              ) : (
                historialVentas.map((v) => (
                  <tr key={v.id}>
                    <td style={{ fontSize: '0.82rem' }}>{fmtFecha(v.created_at)}</td>
                    <td>{v.cantidad}</td>
                    <td>{v.subtotal ? `$${Number(v.subtotal).toFixed(2)}` : '—'}</td>
                    <td>{v.usuario}</td>
                    <td style={{ fontSize: '0.8rem' }}>{v.motivo}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
          <h3 style={{ margin: 0, color: 'var(--brand-blue)' }}>Movimientos ({timeline.length})</h3>
          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
            {FILTROS_EVENTO_PRODUCTO.map((f) => (
              <button
                key={f.id}
                type="button"
                className={filtroEvento === f.id ? 'btn btn-primary' : 'btn btn-ghost'}
                style={{ padding: '0.3rem 0.55rem', fontSize: '0.78rem' }}
                onClick={() => setFiltroEvento(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
        <div className="table-wrap" style={{ maxHeight: '360px' }}>
          <table className="data">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Tipo</th>
                <th>Cant.</th>
                <th>Stock</th>
                <th>Detalle</th>
                <th>Usuario</th>
              </tr>
            </thead>
            <tbody>
              {timeline.length === 0 ? (
                <tr>
                  <td colSpan={6} className="muted">
                    Sin movimientos en el rango. Incluye ventas, compras, cancelaciones y ajustes sincronizados.
                  </td>
                </tr>
              ) : (
                timeline.map((e) => {
                  const noVenta = esSalidaNoVenta(e);
                  const neg = Number(e.stock_despues) < 0 || Number(e.stock_antes) < 0;
                  return (
                  <tr
                    key={e.id}
                    style={{
                      background: noVenta
                        ? 'rgba(211,47,47,0.1)'
                        : (neg ? 'rgba(211,47,47,0.06)' : undefined),
                      outline: noVenta ? '1px solid rgba(211,47,47,0.35)' : undefined,
                    }}
                  >
                    <td style={{ fontSize: '0.82rem' }}>{fmtFecha(e.created_at)}</td>
                    <td>
                      {badgeTipo(e.tipo, e.modo)}
                      {noVenta && (
                        <span className="badge" style={{ marginLeft: 4, background: 'rgba(211,47,47,0.15)', color: 'var(--brand-red)', fontSize: '0.65rem' }}>
                          no venta
                        </span>
                      )}
                    </td>
                    <td>{e.cantidad}</td>
                    <td style={{ fontSize: '0.8rem' }}>{e.stock_antes != null ? `${e.stock_antes} → ${e.stock_despues}` : '—'}</td>
                    <td style={{ fontSize: '0.85rem' }}>
                      {e.detalle || e.producto_nombre}
                      {e.motivo && <span className="muted" style={{ display: 'block', fontSize: '0.75rem' }}>{e.motivo}</span>}
                    </td>
                    <td className="muted" style={{ fontSize: '0.8rem' }}>
                      {e.usuario || '—'}
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
