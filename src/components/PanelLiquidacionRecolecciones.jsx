import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { normalizarRol } from '../lib/roles.js';
import { createSubmitLock } from '../lib/submitLock.js';
import {
  fmtFechaClave,
  fmtMonto,
  filtrarMovimientosPorFecha,
  hoyClaveNogales,
  liquidarMovimientos,
  listarMercanciaEnTransitoPorRepartidor,
  listarGastosActivosParaLiquidacion,
  listarRepartidores,
  reporteRecoleccionTiendaFecha,
  resumenMercanciaEnTransitoPorRepartidor,
  calcularNetosLiquidacion,
  armarAcreditacionesLiquidacion,
} from '../lib/controlEfectivo.js';
import {
  CUENTAS_RT_LIQUIDACION,
  cuentaRtMercanciaPorDefecto,
  etiquetaCuentaRt,
} from '../lib/rtCuentas.js';
import { separarCreditosYEfectivo } from '../lib/recoleccionTipos.js';
import { repararTransitosCancelacionesAprobadas } from '../lib/rutaCancelaciones.js';
import { PRESETS_FECHA_PRODUCTO, rangoDesdePreset } from '../lib/consultasInventario.js';
import FiltroPeriodo from './FiltroPeriodo.jsx';
import SelectorCalendario from './SelectorCalendario.jsx';
import HistorialLiquidacionesGlobal from './HistorialLiquidacionesGlobal.jsx';
import PanelFondoServicios from './PanelFondoServicios.jsx';
import PagaresCedisRcRuta, { useContadorPagaresCedis } from './PagaresCedisRcRuta.jsx';
import PanelRecoleccionCueteRuta from './PanelRecoleccionCueteRuta.jsx';
import PendientesRecolectorTiendas from './PendientesRecolectorTiendas.jsx';
import InventarioCamionRecolector, { useInventariosCamion } from './InventarioCamionRecolector.jsx';
import TableroCamionRc from './TableroCamionRc.jsx';

const PRESETS_PENDIENTE = [
  { id: 'todos', label: 'Todos los pendientes' },
  ...PRESETS_FECHA_PRODUCTO,
];

let ultimaReparacionTransito = 0;
const REPARACION_TRANSITO_MS = 5 * 60 * 1000;

/** Liquidación en oficina — administrador / gerente. */
export default function PanelLiquidacionRecolecciones({ supabase, user, embedded = false }) {
  const rol = normalizarRol(user?.rol);
  const [repartidores, setRepartidores] = useState([]);
  const [repLiq, setRepLiq] = useState('');
  const [resumenReps, setResumenReps] = useState([]);
  const [enTransito, setEnTransito] = useState([]);
  const [gastosActivos, setGastosActivos] = useState([]);
  const [selIds, setSelIds] = useState({});
  const [vista, setVista] = useState('recolectores');
  const [tiendaAbierta, setTiendaAbierta] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const submitLock = useRef(createSubmitLock()).current;
  const [error, setError] = useState(null);
  const [modoConsulta, setModoConsulta] = useState('pendiente');
  const [presetFecha, setPresetFecha] = useState('todos');
  const [filtroDesde, setFiltroDesde] = useState('');
  const [filtroHasta, setFiltroHasta] = useState('');
  const [fechaSellado, setFechaSellado] = useState(() => hoyClaveNogales());
  const [cuentaRtMercancia, setCuentaRtMercancia] = useState(() => cuentaRtMercanciaPorDefecto(user?.nombre));
  /** Al abrir Pagaré CEDIS desde la alerta, el desglose arranca expandido. */
  const [pagareDesgloseInicial, setPagareDesgloseInicial] = useState(false);

  const esHistorial = modoConsulta === 'historial';
  const esFondo = modoConsulta === 'fondo';
  const esPagare = modoConsulta === 'pagare';
  const esCuete = modoConsulta === 'cuete';
  const esSoloPanel = esFondo || esPagare || esCuete;
  const { n: nPagaresCedis } = useContadorPagaresCedis(supabase, { enabled: true });
  const inventariosCamion = useInventariosCamion(supabase, !esHistorial && !esFondo && !esPagare && !esCuete && vista === 'recolectores');
  const fechaLiquidacion = useMemo(() => fmtFechaClave(fechaSellado), [fechaSellado]);
  const repNombre = useMemo(() => repartidores.find((r) => r.id === repLiq)?.nombre || '', [repartidores, repLiq]);

  const cambiarPresetFecha = (preset) => {
    setPresetFecha(preset);
    if (preset === 'todos') {
      setFiltroDesde('');
      setFiltroHasta('');
      return;
    }
    if (preset !== 'rango') {
      const r = rangoDesdePreset(preset);
      if (r) {
        setFiltroDesde(r.desde);
        setFiltroHasta(r.hasta);
      }
    }
  };

  const cambiarModoConsulta = (modo, { abrirDesglosePagare = false } = {}) => {
    setModoConsulta(modo);
    setPagareDesgloseInicial(modo === 'pagare' && abrirDesglosePagare);
    if (modo === 'pendiente') {
      setVista('recolectores');
      setTiendaAbierta(null);
    }
    if (modo === 'historial') {
      cambiarPresetFecha('mes');
    } else {
      cambiarPresetFecha('todos');
    }
  };

  useEffect(() => {
    setCuentaRtMercancia(cuentaRtMercanciaPorDefecto(user?.nombre));
  }, [user?.nombre]);

  const cargaMovs = !esHistorial && vista !== 'recolectores';

  const cargaSeq = useRef(0);

  const cargar = useCallback(async () => {
    if (!supabase || esHistorial || esPagare || esCuete) return;
    const seq = ++cargaSeq.current;
    const vigente = () => seq === cargaSeq.current;
    setError(null);
    setCargando(true);
    try {
      const reps = await listarRepartidores(supabase);
      if (!vigente()) return;
      setRepartidores(reps);

      if (!cargaMovs) {
        const resumen = await resumenMercanciaEnTransitoPorRepartidor(supabase, reps);
        if (!vigente()) return;
        setResumenReps(resumen);
        return;
      }

      const repId = repLiq || reps[0]?.id || '';
      if (!repId) {
        setResumenReps([]);
        return;
      }

      const desde = presetFecha === 'todos' ? '' : filtroDesde;
      const hasta = presetFecha === 'todos' ? '' : filtroHasta;

      const [movs, gastos] = await Promise.all([
        listarMercanciaEnTransitoPorRepartidor(supabase, repId).then((rows) =>
          filtrarMovimientosPorFecha(rows, { desde, hasta, diaDe: 'recoleccion' }),
        ),
        listarGastosActivosParaLiquidacion(supabase, repId),
      ]);
      if (!vigente()) return;
      setEnTransito(movs);
      setGastosActivos(gastos);
      setSelIds(Object.fromEntries(movs.map((m) => [m.id, true])));

      // Cancelaciones aprobadas que dejaron efectivo en Pendientes: se limpian en segundo plano
      // (antes bloqueaba la pantalla con decenas de consultas en cada cambio de filtro).
      const ahora = Date.now();
      if (ahora - ultimaReparacionTransito > REPARACION_TRANSITO_MS) {
        ultimaReparacionTransito = ahora;
        repararTransitosCancelacionesAprobadas(supabase, { limit: 80 })
          .then((r) => {
            if (r?.limpiados > 0 && vigente()) cargarRef.current?.();
          })
          .catch(() => {
            /* no bloquear liquidación si falla la reparación */
          });
      }
    } catch (e) {
      if (!vigente()) return;
      setError(e.message?.includes('repartidores') ? 'Ejecuta supabase/control_efectivo.sql en Supabase.' : e.message);
    } finally {
      if (vigente()) setCargando(false);
    }
  }, [supabase, repLiq, esHistorial, esPagare, esCuete, cargaMovs, presetFecha, filtroDesde, filtroHasta]);

  const cargarRef = useRef(cargar);
  cargarRef.current = cargar;

  useEffect(() => {
    cargar();
  }, [cargar]);

  const reporte = useMemo(() => reporteRecoleccionTiendaFecha(enTransito, { diaDe: 'recoleccion' }), [enTransito]);

  const seleccionados = useMemo(() => enTransito.filter((m) => selIds[m.id]), [enTransito, selIds]);
  const totalGastosActivos = useMemo(
    () => gastosActivos.reduce((a, m) => a + Number(m.monto || 0), 0),
    [gastosActivos],
  );
  const desglosePendiente = useMemo(() => separarCreditosYEfectivo(enTransito), [enTransito]);

  const imprimirReporte = () => {
    const rep = repNombre || 'Recolector';
    const filasHtml = reporte.filas
      .map(
        (f) =>
          `<tr><td><strong>${f.tienda}</strong></td>${reporte.dias
            .map((dia) => {
              const c = f.porDia[dia];
              return `<td style="text-align:right">${c?.count ? fmtMonto(c.total) : '—'}</td>`;
            })
            .join('')}<td style="text-align:right"><strong>${fmtMonto(f.totalTienda)}</strong></td></tr>`,
      )
      .join('');
    const headDias = reporte.dias.map((d) => `<th>${fmtFechaClave(d)}</th>`).join('');
    const totDia = reporte.dias
      .map((d) => `<td style="text-align:right"><strong>${fmtMonto(reporte.totalesPorDia[d])}</strong></td>`)
      .join('');

    const win = window.open('', '_blank', 'width=900,height=700');
    if (!win) return alert('Permite ventanas emergentes para imprimir.');
    win.document.write(`<!DOCTYPE html><html><head><title>Reporte recolección</title>
      <style>body,body *{font-family:Arial,Helvetica,sans-serif;padding:0;color:#000!important;font-weight:800!important;font-size:13px;line-height:1.35}
      body{padding:1.5rem} table{border-collapse:collapse;width:100%;margin-top:1rem}
      th,td{border:1.5px solid #000;padding:6px 8px} th{background:#eee;font-weight:900}
      h1{font-size:1.2rem;margin:0;font-weight:900} .muted{color:#000;font-size:12px;font-weight:800}</style></head><body>
      <h1>Reporte de recolección en tránsito</h1>
      <p class="muted">Recolector: ${rep} · Fecha sellado: ${fechaLiquidacion} · Total: ${fmtMonto(reporte.granTotal)}</p>
      <table><thead><tr><th>Tienda</th>${headDias}<th>Total tienda</th></tr></thead>
      <tbody>${filasHtml}<tr style="background:#f9f9f9"><td><strong>Total por día</strong></td>${totDia}<td><strong>${fmtMonto(reporte.granTotal)}</strong></td></tr></tbody></table>
      <p class="muted" style="margin-top:1rem">Créditos cobrados: ${fmtMonto(desglosePendiente.totalCreditos)} · Efectivo por mercancía vendida: ${fmtMonto(desglosePendiente.totalEfectivo)} · Gastos: −${fmtMonto(totalGastosActivos)}</p>
      <script>window.onload=function(){window.print();}</script></body></html>`);
    win.document.close();
  };

  const confirmarLiquidacion = async (items = seleccionados, alcance = '') => {
    if (!submitLock.tryBegin()) return;
    setGuardando(true);
    try {
      const ids = items.map((m) => m.id);
      if (!ids.length) return alert('Selecciona al menos un movimiento para liquidar.');
      const netos = calcularNetosLiquidacion(items, totalGastosActivos);
      if (!cuentaRtMercancia && netos.netoMercancia > 0) {
        return alert('Selecciona la cuenta RT para mercancía.');
      }
      const { acreditaciones } = armarAcreditacionesLiquidacion({
        seleccionados: items,
        totalGastos: totalGastosActivos,
        cuentaRtMercancia,
        cuentaRtServicios: null,
        repartidorNombre: repNombre,
      });
      // Solo mercancía aquí; cobros de servicio se liquidan en RC Servicios.
      const acredMerc = acreditaciones.filter((a) => a.tipoPartida === 'mercancia');
      if (!acredMerc.length) return alert('No hay monto neto de mercancía para acreditar. Los servicios van en RC Servicios.');
      const { totalCreditos, totalEfectivo } = separarCreditosYEfectivo(items);
      const lineasCuentas = acredMerc
        .map((a) => `${etiquetaCuentaRt(a.cuentaRtId)}: ${fmtMonto(a.monto)}`)
        .join('\n');
      if (
        !window.confirm(
          `¿Sellar liquidación ${alcance ? `de ${alcance} ` : ''}del ${fechaLiquidacion}?\n\n` +
            `Créditos cobrados: ${fmtMonto(totalCreditos)}\n` +
            `Efectivo por mercancía vendida: ${fmtMonto(totalEfectivo)}\n` +
            `Gastos aceptados: −${fmtMonto(totalGastosActivos)}\n\n` +
            `Acreditar:\n${lineasCuentas}\n\n` +
            `Total neto: ${fmtMonto(netos.netoMercancia)} (${ids.length} movimiento(s))\n\n` +
            'Los cobros de servicio (CFE) se liquidan en la pestaña RC Servicios.',
        )
      )
        return;
      const res = await liquidarMovimientos(supabase, {
        ids,
        adminNombre: user?.nombre || rol,
        repartidorNombre: repNombre,
        acreditaciones: acredMerc,
        montoLiquidacion: netos.netoMercancia,
      });
      if (!res.ok) return alert(res.error);
      alert(
        `✅ Liquidación sellada (${res.count} registros) · ${fmtMonto(res.montoTotal || netos.netoMercancia)} acreditados` +
          (acreditaciones.length > 1
            ? ` (${acreditaciones.map((a) => `${etiquetaCuentaRt(a.cuentaRtId)} ${fmtMonto(a.monto)}`).join(' · ')})`
            : ` a ${etiquetaCuentaRt(acreditaciones[0]?.cuentaRtId)}`) +
          (totalGastosActivos > 0 ? `. Gastos descontados de mercancía: ${fmtMonto(totalGastosActivos)}.` : '.'),
      );
      setTiendaAbierta(null);
      cargar();
    } finally {
      submitLock.end();
      setGuardando(false);
    }
  };

  const esFlujoPendiente = !esHistorial && !esSoloPanel;
  const enRecolectores = esFlujoPendiente && vista === 'recolectores';
  const enTiendas = esFlujoPendiente && vista !== 'recolectores';

  const abrirRecolector = (id) => {
    setRepLiq(id);
    setTiendaAbierta(null);
    setVista('tiendas');
  };

  const volverARecolectores = () => {
    setTiendaAbierta(null);
    setVista('recolectores');
  };

  const bloqueGastos = gastosActivos.length > 0 && (
    <div
      style={{
        marginTop: '1rem',
        padding: '0.85rem',
        borderRadius: '10px',
        background: 'rgba(220,38,38,0.06)',
        border: '1px solid rgba(220,38,38,0.28)',
      }}
    >
      <strong style={{ color: 'var(--brand-red)' }}>Gastos (descontar al recolectar)</strong>
      <p className="muted" style={{ margin: '0.35rem 0 0.5rem', fontSize: '0.8rem' }}>
        Panel RT (aceptados) o registrados en Venta en Ruta → Gastos con foto. Se restan del efectivo en tránsito.
      </p>
      <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.85rem' }}>
        {gastosActivos.map((g) => {
          const evid = g.evidencia_url && String(g.evidencia_url).startsWith('data:image')
            ? g.evidencia_url
            : null;
          return (
            <li key={g.id} style={{ marginBottom: '0.35rem', display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
              {evid ? (
                <a href={evid} target="_blank" rel="noreferrer" title="Ver evidencia">
                  <img
                    src={evid}
                    alt=""
                    style={{
                      width: 36,
                      height: 36,
                      objectFit: 'cover',
                      borderRadius: 6,
                      display: 'block',
                      border: '1px solid rgba(0,0,0,0.12)',
                    }}
                  />
                </a>
              ) : null}
              <span>
                {g.descripcion_gasto || g.num_traspaso || 'Gasto'} · {g.sucursal_origen || '—'} ·{' '}
                <strong style={{ color: 'var(--brand-red)' }}>−{fmtMonto(g.monto)}</strong>
              </span>
            </li>
          );
        })}
      </ul>
      <p style={{ margin: '0.5rem 0 0', fontWeight: 700, color: 'var(--brand-red)' }}>
        Total gastos: −{fmtMonto(totalGastosActivos)}
      </p>
    </div>
  );

  const selectorCuentaRt = (
    <label className="muted" style={{ display: 'block' }}>
      Cuenta RT — Mercancía (traspasos, crédito cobrado)
      <select className="select" style={{ marginTop: '0.35rem', maxWidth: 360 }} value={cuentaRtMercancia} onChange={(e) => setCuentaRtMercancia(e.target.value)}>
        {CUENTAS_RT_LIQUIDACION.map((c) => (
          <option key={c.id} value={c.id}>
            {c.nombre}
          </option>
        ))}
      </select>
      <span style={{ display: 'block', fontSize: '0.78rem', marginTop: '0.25rem' }}>
        Solo mercancía / créditos. Los cobros de servicio (CFE) se liquidan en la pestaña <strong>RC Servicios</strong>.
      </span>
    </label>
  );

  const inner = (
    <>
      {!embedded && (
        <>
          <h3 style={{ margin: '0 0 0.5rem', color: 'var(--brand-blue)' }}>Liquidación de recolecciones</h3>
          <p className="muted" style={{ marginTop: 0, fontSize: '0.85rem' }}>
            Elige un recolector, abre una tienda y liquida por tienda o todo el efectivo en tránsito.
          </p>
        </>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem', alignItems: 'center' }}>
        <button
          type="button"
          className={`btn ${modoConsulta === 'pendiente' ? 'btn-primary' : 'btn-ghost'}`}
          style={{ fontSize: '0.85rem' }}
          onClick={() => cambiarModoConsulta('pendiente')}
        >
          Pendientes por liquidar
        </button>
        <button
          type="button"
          className={`btn ${esHistorial ? 'btn-primary' : 'btn-ghost'}`}
          style={{ fontSize: '0.85rem' }}
          onClick={() => cambiarModoConsulta('historial')}
        >
          Liquidaciones pasadas
        </button>
        <button
          type="button"
          className={`btn ${esFondo ? 'btn-primary' : 'btn-ghost'}`}
          style={{ fontSize: '0.85rem' }}
          onClick={() => cambiarModoConsulta('fondo')}
        >
          RC Servicios
        </button>
        <button
          type="button"
          className={`btn ${esCuete ? 'btn-primary' : 'btn-ghost'}`}
          style={{ fontSize: '0.85rem', marginLeft: 'auto' }}
          onClick={() => cambiarModoConsulta('cuete')}
          title="Recolecciones de cuetes por tienda"
        >
          Cuetes
        </button>
        <button
          type="button"
          className={`btn ${esPagare ? 'btn-primary' : 'btn-ghost'}`}
          style={{
            fontSize: '0.85rem',
            border: nPagaresCedis > 0 ? '2px solid var(--brand-gold-dark, #b45309)' : undefined,
          }}
          onClick={() => cambiarModoConsulta('pagare')}
          title="Pagarés generados en CEDIS"
        >
          Pagaré CEDIS{nPagaresCedis > 0 ? ` (${nPagaresCedis})` : ''}
        </button>
      </div>

      {esFondo && <PanelFondoServicios supabase={supabase} user={user} />}
      {esCuete && <PanelRecoleccionCueteRuta supabase={supabase} user={user} />}
      {esPagare && (
        <PagaresCedisRcRuta
          supabase={supabase}
          user={user}
          expandidoInicial={pagareDesgloseInicial}
        />
      )}

      {/* Alerta en Pendientes (recuadro a la derecha de las pestañas): toca → desglose */}
      {modoConsulta === 'pendiente' && nPagaresCedis > 0 && (
        <div style={{ maxWidth: 420, margin: '0 0 0.85rem auto' }}>
          <PagaresCedisRcRuta
            supabase={supabase}
            user={user}
            soloAlerta
            onAbrirDesglose={() => cambiarModoConsulta('pagare', { abrirDesglosePagare: true })}
          />
        </div>
      )}

      {error && !esSoloPanel && <p style={{ color: 'var(--brand-red)', fontSize: '0.85rem' }}>{error}</p>}

      {enRecolectores && (
        <div style={{ marginBottom: '0.85rem' }}>
          <p className="muted" style={{ margin: '0 0 0.45rem', fontSize: '0.8rem' }}>
            Efectivo en tránsito por recolector (toca una casilla para liquidar)
          </p>
          <p className="muted" style={{ margin: '0 0 0.65rem', fontSize: '0.72rem' }}>
            Inventario a precio de venta en ruta · Actualización al recibir cambios y consulta de respaldo cada 15 segundos.
          </p>
          {!resumenReps.length ? (
            <p className="muted" style={{ margin: 0 }}>{cargando ? 'Cargando recolectores…' : 'Sin recolectores activos.'}</p>
          ) : (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))',
                gap: '0.55rem',
              }}
            >
              {resumenReps.map((r) => {
                const totalCasilla = Math.round((((r.venta || 0) + (r.credito || 0) + (r.servicio || 0)) * 100)) / 100;
                const conMonto = totalCasilla > 0;
                return (
                  <div key={r.id} style={{ border: '1px solid rgba(15, 23, 42, 0.12)', borderRadius: '10px', overflow: 'hidden' }}>
                  <button
                    type="button"
                    onClick={() => abrirRecolector(r.id)}
                    style={{
                      textAlign: 'left',
                      width: '100%',
                      padding: '0.7rem 0.85rem',
                      border: 'none',
                      background: conMonto ? 'rgba(225, 153, 41, 0.08)' : 'rgba(148, 163, 184, 0.08)',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--brand-blue)' }}>
                      {r.nombre}
                    </div>
                    <div
                      style={{
                        marginTop: '0.25rem',
                        fontSize: '1.15rem',
                        fontWeight: 800,
                        color: conMonto ? 'var(--brand-gold-dark, #b45309)' : 'var(--muted)',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {fmtMonto(totalCasilla)}
                    </div>
                    <div className="muted" style={{ marginTop: '0.15rem', fontSize: '0.72rem' }}>
                      {conMonto || r.servicioN
                        ? `${r.count + (r.servicioN || 0)} mov. en tránsito (${r.ventaN || 0} rc)`
                        : 'Sin tránsito'}
                    </div>
                    <div className="muted" style={{ marginTop: '0.1rem', fontSize: '0.68rem' }}>
                      ventas {r.ventaN || 0} rc / créditos por cobrar {r.creditoN || 0} rc / servicios {r.servicioN || 0}
                    </div>
                  </button>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.35rem', padding: '0.45rem' }}>
                    {[
                      ['Rc/venta', r.venta, '#15803d'],
                      ['Rc/créditos por cobrar', r.credito, '#1d4ed8'],
                      ['Rc/servicios', r.servicio, '#9a3412'],
                    ].map(([label, monto, color]) => (
                      <button
                        key={label}
                        type="button"
                        onClick={() => abrirRecolector(r.id)}
                        style={{
                          border: 'none',
                          borderRadius: 8,
                          background: color,
                          color: '#fff',
                          padding: '0.4rem 0.25rem',
                          cursor: 'pointer',
                          textAlign: 'center',
                        }}
                      >
                        <div style={{ fontSize: '0.62rem', fontWeight: 700, lineHeight: 1.15 }}>{label}</div>
                        <div style={{ fontSize: '0.82rem', fontWeight: 800, marginTop: 2 }}>{fmtMonto(monto || 0)}</div>
                      </button>
                    ))}
                  </div>
                  <InventarioCamionRecolector
                    datos={inventariosCamion.porRecolector[r.id]}
                    cargando={inventariosCamion.cargando}
                    error={inventariosCamion.error}
                  />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {enTiendas && (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.6rem', marginBottom: '0.75rem' }}>
            <button type="button" className="btn btn-ghost" style={{ fontSize: '0.85rem' }} onClick={volverARecolectores}>
              ← Recolectores
            </button>
            <strong style={{ color: 'var(--brand-blue)' }}>{repNombre || 'Recolector'}</strong>
          </div>

          <TableroCamionRc
            supabase={supabase}
            repId={repLiq}
            repNombre={repNombre}
            inventario={inventariosCamion.porRecolector[repLiq]}
            guardando={guardando}
            onLiquidar={() => confirmarLiquidacion(enTransito, repNombre || 'este recolector')}
          />

          <div className="grid-2" style={{ gap: '0.75rem' }}>
            <div>
              <SelectorCalendario
                label="Fecha de sellado"
                value={fechaSellado}
                onChange={setFechaSellado}
                max={hoyClaveNogales()}
              />
              <p className="muted" style={{ margin: '0.35rem 0 0', fontSize: '0.78rem' }}>
                Día en que recibes el efectivo del recolector.
              </p>
            </div>
            {selectorCuentaRt}
          </div>

          <FiltroPeriodo
            presets={PRESETS_PENDIENTE}
            preset={presetFecha}
            onPresetChange={cambiarPresetFecha}
            desde={filtroDesde}
            hasta={filtroHasta}
            onDesdeChange={setFiltroDesde}
            onHastaChange={setFiltroHasta}
            labelPeriodo="Filtrar por fecha de recolección"
            style={{ marginTop: '0.75rem' }}
            mostrarResumen={presetFecha !== 'todos'}
          />

          {cargando && !enTransito.length ? (
            <p className="muted" style={{ marginTop: '1rem' }}>Cargando efectivo en tránsito…</p>
          ) : !enTransito.length ? (
            <p className="muted" style={{ marginTop: '1rem' }}>
              Sin movimientos en tránsito para este recolector en el filtro actual.
            </p>
          ) : (
            <>
              <PendientesRecolectorTiendas
                movimientos={enTransito}
                selIds={selIds}
                setSelIds={setSelIds}
                tiendaAbierta={tiendaAbierta}
                setTiendaAbierta={setTiendaAbierta}
                totalGastos={totalGastosActivos}
                cuentaRtLabel={etiquetaCuentaRt(cuentaRtMercancia)}
                guardando={guardando}
                onLiquidar={confirmarLiquidacion}
                onImprimir={imprimirReporte}
                bloqueGastos={bloqueGastos}
              />
            </>
          )}
        </>
      )}

      {esHistorial && <HistorialLiquidacionesGlobal supabase={supabase} />}
    </>
  );

  if (embedded) {
    return <div className="card">{inner}</div>;
  }

  return (
    <div className="card" id="liquidacion-recolecciones" style={{ borderTop: '4px solid #0d9488' }}>
      {inner}
    </div>
  );
}
