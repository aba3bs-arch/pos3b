import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import FiltroPeriodo from './FiltroPeriodo.jsx';
import PortalFlotante from './PortalFlotante.jsx';
import { PRESETS_FECHA_PRODUCTO, rangoDesdePreset } from '../lib/consultasInventario.js';
import {
  cargarConsolidacionComprasInventario,
  fmtMonto,
  tiendasFiltroConsolidacionCompras,
} from '../lib/consolidacionComprasInventario.js';
import { armarTableroChecarTickets, rangoSemanaCompleta } from '../lib/checarTicketsCompra.js';
import { COLOR_LINEA, ETIQUETA_LINEA, lineasComparacionRevision } from '../lib/revisionCompras.js';
import { imprimirRecepcionCompra } from '../lib/impresion.js';
import {
  compraIdDeFilaTicket,
  comprasConFotoTicket,
  listarFotosTicketPendientes,
  marcarFotoTicketUsada,
  obtenerFotoTicketPorCompra,
} from '../lib/comprasTicketFoto.js';

const COLOR = '#0f766e';
const DRAG_THRESHOLD = 6;

function clampVentana(x, y, w, h) {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1200;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const pad = 8;
  const maxX = Math.max(pad, vw - Math.min(w, vw - pad * 2) - pad);
  const maxY = Math.max(pad, vh - 64);
  return {
    x: Math.min(maxX, Math.max(pad, x)),
    y: Math.min(maxY, Math.max(pad, y)),
  };
}

/** Ventana flotante independiente (arrastrable por el encabezado). */
function VentanaArrastrable({
  titulo,
  subtitulo,
  onCerrar,
  initialPos,
  width = 440,
  zIndex = 9010,
  children,
  footer,
}) {
  const [pos, setPos] = useState(() => initialPos || { x: 24, y: 24 });
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef(null);
  const posRef = useRef(pos);
  const panelRef = useRef(null);

  useEffect(() => {
    posRef.current = pos;
  }, [pos]);

  useEffect(() => {
    const onResize = () => setPos((p) => clampVentana(p.x, p.y, width, 200));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [width]);

  const onPointerDown = useCallback((e) => {
    if (e.button != null && e.button !== 0) return;
    if (e.target?.closest?.('button, a, input, select, textarea')) return;
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origX: posRef.current.x,
      origY: posRef.current.y,
      moved: false,
    };
  }, []);

  const onPointerMove = useCallback((e) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.moved && (Math.abs(dx) > DRAG_THRESHOLD || Math.abs(dy) > DRAG_THRESHOLD)) {
      d.moved = true;
      setDragging(true);
      try {
        e.currentTarget?.setPointerCapture?.(e.pointerId);
      } catch {
        /* ignore */
      }
    }
    if (!d.moved) return;
    e.preventDefault();
    setPos(clampVentana(d.origX + dx, d.origY + dy, width, 200));
  }, [width]);

  const onPointerUp = useCallback((e) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    dragRef.current = null;
    setDragging(false);
  }, []);

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label={titulo}
      className="card"
      style={{
        position: 'fixed',
        left: pos.x,
        top: pos.y,
        width: `min(${width}px, calc(100vw - 16px))`,
        maxHeight: 'calc(100vh - 24px)',
        zIndex,
        display: 'flex',
        flexDirection: 'column',
        borderTop: `4px solid ${COLOR}`,
        boxShadow: '0 18px 48px rgba(15, 23, 42, 0.28)',
        padding: 0,
        overflow: 'hidden',
        userSelect: dragging ? 'none' : undefined,
      }}
    >
      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          gap: '0.65rem',
          alignItems: 'flex-start',
          padding: '0.7rem 0.8rem',
          cursor: dragging ? 'grabbing' : 'grab',
          touchAction: 'none',
          background: 'linear-gradient(180deg, #f0fdfa 0%, #fff 100%)',
          borderBottom: '1px solid var(--border, #e2e8f0)',
        }}
      >
        <div style={{ minWidth: 0 }}>
          <h3 style={{ margin: 0, color: COLOR, fontSize: '1rem' }}>{titulo}</h3>
          {subtitulo ? (
            <p className="muted" style={{ margin: '0.2rem 0 0', fontSize: '0.78rem' }}>{subtitulo}</p>
          ) : null}
        </div>
        <button type="button" className="btn btn-ghost" style={{ flexShrink: 0 }} onClick={onCerrar}>
          Cerrar
        </button>
      </div>
      <div style={{ padding: '0.75rem 0.85rem', overflow: 'auto', flex: 1, minHeight: 0 }}>
        {children}
      </div>
      {footer ? (
        <div
          style={{
            padding: '0.55rem 0.85rem',
            borderTop: '1px solid var(--border, #e2e8f0)',
            display: 'flex',
            justifyContent: 'flex-end',
            gap: '0.5rem',
            flexWrap: 'wrap',
          }}
        >
          {footer}
        </div>
      ) : null}
    </div>
  );
}

const PRESETS = [
  { id: 'semana_completa', label: 'Semana (lun a dom)' },
  ...PRESETS_FECHA_PRODUCTO.filter((p) => p.id !== '6m' && p.id !== 'semana'),
];

const GASTO_META = {
  ingresado: { texto: 'Ingresado', color: '#15803d' },
  duplicado: { texto: 'Duplicado', color: '#b91c1c' },
  sin_gasto: { texto: 'Sin gasto', color: '#b45309' },
  credito: { texto: 'Crédito', color: '#0369a1' },
};

function Kpi({ label, value, accent, sub }) {
  return (
    <div className="card" style={{ padding: '0.75rem 0.85rem', borderTop: accent ? `3px solid ${accent}` : undefined }}>
      <div className="muted" style={{ fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
        {label}
      </div>
      <div style={{ fontSize: '1.25rem', fontWeight: 800, color: accent || COLOR, marginTop: '0.2rem' }}>{value}</div>
      {sub ? <div className="muted" style={{ fontSize: '0.75rem', marginTop: '0.2rem' }}>{sub}</div> : null}
    </div>
  );
}

function fechaCorta(ymd) {
  const partes = String(ymd || '').split('-');
  if (partes.length < 3 || !partes[2]) return '';
  return `${partes[2]}/${partes[1]}`;
}

function piezasTexto(n) {
  const v = Number(n) || 0;
  const txt = Number.isInteger(v) ? String(v) : v.toFixed(2);
  return `${txt} pzas`;
}

function itemsParaImprimir(fila) {
  const fuente = (fila?.lineas_ticket || []).length ? fila.lineas_ticket : (fila?.lineas_inventario || []);
  return fuente
    .map((l) => ({
      id: l.id || l.producto_id || '',
      nombre: l.nombre || l.producto_nombre || 'Producto',
      qty: Math.abs(Number(l.qty ?? l.cantidad) || 0),
      costo: Number(l.costo) || 0,
    }))
    .filter((l) => l.qty > 0);
}

function imprimirElectronico(fila) {
  const items = itemsParaImprimir(fila);
  if (!items.length) {
    alert('Este registro no trae productos para armar el ticket electrónico.');
    return;
  }
  imprimirRecepcionCompra({
    sucursal: fila.sucursal_id,
    proveedor: fila.proveedor,
    folio: fila.folio,
    items,
    total: Number(fila.monto_ticket) || Number(fila.monto_inventario) || 0,
    usuario: fila.gastos?.[0]?.usuario || '',
  });
}

function posInicialFoto() {
  return clampVentana(16, 56, 420, 200);
}

/** Foto del ticket con giro (tickets largos suelen verse de lado). */
function FotoTicketGirable({ src, alt, meta }) {
  const [rotacion, setRotacion] = useState(0);
  const [autoHecho, setAutoHecho] = useState(false);
  const rot = ((rotacion % 360) + 360) % 360;
  const deLado = rot === 90 || rot === 270;

  useEffect(() => {
    setRotacion(0);
    setAutoHecho(false);
  }, [src]);

  const onLoad = (e) => {
    if (autoHecho) return;
    const img = e.currentTarget;
    const w = img.naturalWidth || 0;
    const h = img.naturalHeight || 0;
    // Ticket físico: si viene apaisada, girar a vertical de una vez.
    if (w > h) setRotacion(90);
    setAutoHecho(true);
  };

  return (
    <div>
      <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginBottom: '0.55rem' }}>
        <button
          type="button"
          className="btn btn-ghost"
          style={{ padding: '0.35rem 0.65rem' }}
          onClick={() => setRotacion((r) => r - 90)}
        >
          Girar ←
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          style={{ padding: '0.35rem 0.65rem' }}
          onClick={() => setRotacion((r) => r + 90)}
        >
          Girar →
        </button>
        <button
          type="button"
          className="btn"
          style={{ padding: '0.35rem 0.65rem', background: COLOR, color: '#fff' }}
          onClick={() => setRotacion(90)}
          title="Forzar vertical"
        >
          Vertical
        </button>
      </div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          overflow: 'auto',
          background: '#0f172a',
          borderRadius: 8,
          border: '1px solid var(--border, #e2e8f0)',
          minHeight: deLado ? 320 : undefined,
          maxHeight: 'calc(100vh - 200px)',
          padding: deLado ? '0.5rem 0' : 0,
        }}
      >
        <img
          src={src}
          alt={alt}
          onLoad={onLoad}
          style={{
            display: 'block',
            transform: `rotate(${rot}deg)`,
            transformOrigin: 'center center',
            maxWidth: deLado ? 'min(72vh, 560px)' : '100%',
            maxHeight: deLado ? '100%' : 'calc(100vh - 220px)',
            width: deLado ? 'auto' : '100%',
            height: 'auto',
            objectFit: 'contain',
          }}
        />
      </div>
      {meta ? (
        <p className="muted" style={{ margin: '0.35rem 0 0', fontSize: '0.78rem' }}>{meta}</p>
      ) : null}
    </div>
  );
}

function posInicialDetalle() {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1200;
  const left = vw >= 980 ? Math.min(vw - 520, 500) : 28;
  return clampVentana(left, vw >= 980 ? 56 : 120, 500, 200);
}

function ModalTicket({ row, supabase, onCerrar, onFotoVinculada }) {
  const fila = row?.fuente;
  const lineas = useMemo(() => (fila ? lineasComparacionRevision(fila) : []), [fila]);
  const meta = GASTO_META[row?.gastoEstado] || GASTO_META.sin_gasto;
  const compraId = useMemo(() => compraIdDeFilaTicket(fila), [fila]);
  const [foto, setFoto] = useState(null);
  const [pendientes, setPendientes] = useState([]);
  const [cargandoFoto, setCargandoFoto] = useState(false);
  const [avisoFoto, setAvisoFoto] = useState('');
  const [vinculandoId, setVinculandoId] = useState(null);
  const [verFoto, setVerFoto] = useState(true);
  const [verDetalle, setVerDetalle] = useState(true);

  const metaFila = useMemo(
    () => [row?.tienda, row?.fecha_ymd, row?.folio && row.folio !== '—' ? `Folio ${row.folio}` : '']
      .filter(Boolean)
      .join(' · '),
    [row],
  );

  const cargarFoto = useCallback(async () => {
    if (!supabase || !compraId) {
      setFoto(null);
      setPendientes([]);
      setAvisoFoto(compraId ? '' : 'Este registro no tiene compra ligada para buscar la foto.');
      return;
    }
    setCargandoFoto(true);
    setAvisoFoto('');
    const [resFoto, resPend] = await Promise.all([
      obtenerFotoTicketPorCompra(supabase, compraId),
      listarFotosTicketPendientes(supabase, {
        sucursal: fila?.sucursal_id || row?.sucursal_id || '',
        limit: 12,
        incluirContenido: true,
      }),
    ]);
    setCargandoFoto(false);
    if (resFoto.aviso || resPend.aviso) setAvisoFoto(resFoto.aviso || resPend.aviso);
    else if (resFoto.error) setAvisoFoto(resFoto.error);
    setFoto(resFoto.data || null);
    setPendientes(resPend.data || []);
  }, [supabase, compraId, fila?.sucursal_id, row?.sucursal_id]);

  useEffect(() => {
    void cargarFoto();
  }, [cargarFoto]);

  useEffect(() => {
    if (!verFoto && !verDetalle) onCerrar();
  }, [verFoto, verDetalle, onCerrar]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onCerrar();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCerrar]);

  const vincularFoto = async (fotoId) => {
    if (!fotoId || !compraId) return;
    setVinculandoId(fotoId);
    const r = await marcarFotoTicketUsada(supabase, fotoId, { compraId });
    setVinculandoId(null);
    if (!r.ok) {
      alert(r.error || 'No se pudo ligar la foto a esta compra.');
      return;
    }
    onFotoVinculada?.(compraId);
    await cargarFoto();
  };

  if (!row || !fila) return null;

  return (
    <PortalFlotante>
      <div
        role="presentation"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 9000,
          background: 'rgba(15, 23, 42, 0.28)',
        }}
        onClick={onCerrar}
      />

      {verFoto ? (
        <VentanaArrastrable
          titulo={`Foto · ${row.proveedor}`}
          subtitulo={`${metaFila} · arrastra para comparar`}
          onCerrar={() => setVerFoto(false)}
          initialPos={posInicialFoto()}
          width={460}
          zIndex={9011}
        >
          {cargandoFoto ? (
            <p className="muted" style={{ margin: 0 }}>Cargando foto…</p>
          ) : foto?.contenido ? (
            <FotoTicketGirable
              src={foto.contenido}
              alt={`Ticket ${row.proveedor}`}
              meta={[foto.usuario_nombre, foto.usada_at || foto.created_at]
                .filter(Boolean)
                .map((v, i) => (i === 1 ? new Date(v).toLocaleString('es-MX') : v))
                .join(' · ')}
            />
          ) : (
            <div
              style={{
                padding: '0.85rem',
                borderRadius: 8,
                background: 'rgba(180, 83, 9, 0.08)',
                border: '1px solid rgba(180, 83, 9, 0.25)',
              }}
            >
              <p style={{ margin: 0, color: '#b45309', fontWeight: 700 }}>
                {avisoFoto || 'No hay foto ligada a esta compra.'}
              </p>
              <p className="muted" style={{ margin: '0.35rem 0 0', fontSize: '0.82rem' }}>
                Si ya la subiste desde el celular, elígela abajo para ligarla a este folio.
              </p>
              {pendientes.length ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', marginTop: '0.75rem' }}>
                  {pendientes.map((f) => (
                    <div
                      key={f.id}
                      style={{
                        display: 'flex',
                        gap: '0.65rem',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        padding: '0.45rem',
                        borderRadius: 8,
                        background: 'var(--card, #fff)',
                        border: '1px solid var(--border, #e2e8f0)',
                      }}
                    >
                      {f.contenido ? (
                        <img
                          src={f.contenido}
                          alt="Pendiente"
                          style={{ width: 72, height: 72, objectFit: 'cover', borderRadius: 6 }}
                        />
                      ) : null}
                      <div style={{ flex: 1, minWidth: 120 }}>
                        <div style={{ fontWeight: 700, fontSize: '0.85rem' }}>
                          {f.proveedor_nombre || 'Sin proveedor'}
                        </div>
                        <div className="muted" style={{ fontSize: '0.75rem' }}>
                          {[f.usuario_nombre, f.created_at ? new Date(f.created_at).toLocaleString('es-MX') : '']
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn"
                        style={{ background: COLOR, color: '#fff' }}
                        disabled={!compraId || vinculandoId === f.id}
                        onClick={() => void vincularFoto(f.id)}
                      >
                        {vinculandoId === f.id ? 'Ligando…' : 'Usar en este ticket'}
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="muted" style={{ margin: '0.55rem 0 0', fontSize: '0.82rem' }}>
                  No hay fotos pendientes. Captúrala en el teléfono con «Ticket recepción».
                </p>
              )}
            </div>
          )}
        </VentanaArrastrable>
      ) : null}

      {verDetalle ? (
        <VentanaArrastrable
          titulo={`Capturado · ${row.proveedor}`}
          subtitulo={metaFila}
          onCerrar={() => setVerDetalle(false)}
          initialPos={posInicialDetalle()}
          width={500}
          zIndex={9012}
          footer={(
            <>
              {!verFoto ? (
                <button type="button" className="btn btn-ghost" onClick={() => setVerFoto(true)}>
                  Mostrar foto
                </button>
              ) : null}
              <button
                type="button"
                className="btn"
                style={{ background: COLOR, color: '#fff' }}
                onClick={() => imprimirElectronico(fila)}
              >
                Imprimir detalle
              </button>
            </>
          )}
        >
          <p style={{ margin: '0 0 0.75rem', fontSize: '0.85rem' }}>
            Compara este detalle con la foto del ticket (ventana de al lado).
          </p>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
              gap: '0.5rem',
              marginBottom: '0.85rem',
            }}
          >
            <Kpi label="Piezas ingresadas" value={piezasTexto(row.piezas)} accent={COLOR} />
            <Kpi label="Piezas en ticket" value={piezasTexto(row.piezasTicket)} />
            <Kpi label="Total ticket" value={fmtMonto(row.montoTicket)} />
            <Kpi label="Gasto" value={row.montoGasto > 0 ? fmtMonto(row.montoGasto) : meta.texto} accent={meta.color} />
          </div>

          <div style={{ marginBottom: '0.85rem' }}>
            <div style={{ fontWeight: 700, marginBottom: '0.35rem' }}>Gasto de proveedor</div>
            {row.gastoEstado === 'sin_gasto' ? (
              <p style={{ margin: 0, color: '#b45309', fontWeight: 700 }}>
                No hay gasto de proveedor ligado a este ticket.
              </p>
            ) : row.gastoEstado === 'credito' ? (
              <p style={{ margin: 0, color: '#0369a1' }}>
                Compra a crédito: el gasto se registra hasta el cobro, no en este ticket.
              </p>
            ) : (
              <ul style={{ margin: 0, paddingLeft: '1.1rem' }}>
                {(row.gastos || []).map((g) => (
                  <li key={g.id} style={{ marginBottom: '0.25rem' }}>
                    <strong>{fmtMonto(g.monto)}</strong>
                    <span className="muted">
                      {' '}
                      · {[g.fecha_ymd, g.usuario, g.subcategoria].filter(Boolean).join(' · ') || 'sin detalle'}
                    </span>
                    {g.comentario ? (
                      <div className="muted" style={{ fontSize: '0.78rem' }}>{g.comentario}</div>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {!lineas.length ? (
            <p className="muted">Este registro no trae productos. Compara el total con la foto.</p>
          ) : (
            <div className="table-wrap">
              <table className="data" style={{ fontSize: '0.82rem' }}>
                <thead>
                  <tr>
                    <th>Producto</th>
                    <th style={{ textAlign: 'right' }}>Cant. ticket</th>
                    <th style={{ textAlign: 'right' }}>Cant. ingresada</th>
                    <th style={{ textAlign: 'right' }}>Diff</th>
                    <th>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {lineas.map((l) => (
                    <tr key={l.clave}>
                      <td>{l.nombre}</td>
                      <td style={{ textAlign: 'right', fontWeight: 700 }}>{l.qty_ticket}</td>
                      <td style={{ textAlign: 'right', fontWeight: 700 }}>{l.qty_inventario}</td>
                      <td style={{ textAlign: 'right', fontWeight: 700, color: l.qty_diff === 0 ? undefined : COLOR_LINEA[l.estado] }}>
                        {l.qty_diff > 0 ? `+${l.qty_diff}` : l.qty_diff}
                      </td>
                      <td style={{ color: COLOR_LINEA[l.estado] || '#64748b', fontWeight: 700 }}>
                        {ETIQUETA_LINEA[l.estado] || l.estado}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </VentanaArrastrable>
      ) : null}

      {!verDetalle && verFoto ? (
        <button
          type="button"
          className="btn"
          style={{
            position: 'fixed',
            right: 16,
            bottom: 16,
            zIndex: 9020,
            background: COLOR,
            color: '#fff',
            boxShadow: '0 8px 24px rgba(15, 23, 42, 0.25)',
          }}
          onClick={() => setVerDetalle(true)}
        >
          Mostrar capturado
        </button>
      ) : null}
    </PortalFlotante>
  );
}

function CeldaTicket({ row, ymd, onVer, tieneFoto }) {
  const celda = row.celdas?.[ymd];
  if (!celda) return <span className="muted">—</span>;
  const distinto = celda.piezasTicket > 0 && Math.abs(celda.piezas - celda.piezasTicket) > 0.001;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '0.28rem' }}>
      {celda.piezas > 0 ? (
        <strong>{piezasTexto(celda.piezas)}</strong>
      ) : (
        <strong style={{ color: '#b45309' }}>Sin ingreso</strong>
      )}
      {distinto ? (
        <span style={{ fontSize: '0.72rem', color: '#b45309', fontWeight: 700 }}>
          ticket {piezasTexto(celda.piezasTicket)}
        </span>
      ) : null}
      {celda.folio && celda.folio !== '—' ? (
        <code style={{ fontSize: '0.68rem' }}>{celda.folio}</code>
      ) : null}
      {tieneFoto ? (
        <span style={{ fontSize: '0.72rem', color: COLOR, fontWeight: 700 }}>Con foto</span>
      ) : null}
      <button
        type="button"
        className="btn"
        style={{ padding: '0.28rem 0.5rem', fontSize: '0.75rem', background: COLOR, color: '#fff' }}
        onClick={() => onVer(row)}
      >
        {tieneFoto ? 'Ver foto' : 'Ver ticket'}
      </button>
    </div>
  );
}

function CeldaGasto({ row, onVer }) {
  const meta = GASTO_META[row.gastoEstado] || GASTO_META.sin_gasto;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '0.2rem', minWidth: 108 }}>
      <strong style={{ color: meta.color }}>
        {row.montoGasto > 0 ? fmtMonto(row.montoGasto) : meta.texto}
      </strong>
      {row.montoGasto > 0 ? (
        <span style={{ fontSize: '0.72rem', fontWeight: 700, color: meta.color }}>
          {row.nGastos > 1 ? `${row.nGastos} gastos` : meta.texto}
          {row.gastos?.[0]?.fecha_ymd ? ` · ${fechaCorta(row.gastos[0].fecha_ymd)}` : ''}
        </span>
      ) : null}
      {!row.tieneTicket ? (
        <span style={{ fontSize: '0.72rem', color: '#7c3aed', fontWeight: 700 }}>Sin ticket</span>
      ) : null}
      {row.ticketFuera ? (
        <button
          type="button"
          className="btn"
          style={{ padding: '0.28rem 0.5rem', fontSize: '0.75rem', background: COLOR, color: '#fff' }}
          onClick={() => onVer(row)}
        >
          Ver ticket
        </button>
      ) : null}
    </div>
  );
}

export default function PanelChecarTickets({ supabase }) {
  const [preset, setPreset] = useState('semana_completa');
  const ini = rangoSemanaCompleta();
  const [desde, setDesde] = useState(ini.desde || '');
  const [hasta, setHasta] = useState(ini.hasta || '');
  const [tienda, setTienda] = useState('');
  const [filtro, setFiltro] = useState('todos');
  const [tablero, setTablero] = useState(null);
  const [fotosCompraIds, setFotosCompraIds] = useState(() => new Set());
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [abierto, setAbierto] = useState(null);

  const aplicarPreset = (id) => {
    setPreset(id);
    if (id === 'rango') return;
    if (id === 'semana_completa') {
      const sem = rangoSemanaCompleta();
      setDesde(sem.desde);
      setHasta(sem.hasta);
      return;
    }
    const r = rangoDesdePreset(id);
    if (r?.desde && r?.hasta) {
      setDesde(r.desde);
      setHasta(r.hasta);
    }
  };

  const cargar = useCallback(async () => {
    if (!supabase) return;
    setCargando(true);
    setError('');
    setAviso('');
    const res = await cargarConsolidacionComprasInventario(supabase, { desde, hasta, sucursal: tienda });
    const tab = armarTableroChecarTickets(res.filas || [], { desde, hasta });
    const compraIds = (tab.rows || []).map((r) => compraIdDeFilaTicket(r.fuente)).filter(Boolean);
    const fotos = await comprasConFotoTicket(supabase, compraIds);
    setCargando(false);
    if (res.error) setError(res.error);
    const avisos = [res.aviso, fotos.aviso].filter(Boolean);
    if (avisos.length) setAviso(avisos.join(' '));
    setFotosCompraIds(fotos.ids || new Set());
    setTablero(tab);
  }, [supabase, desde, hasta, tienda]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const tiendas = useMemo(() => tiendasFiltroConsolidacionCompras(), []);
  const dias = tablero?.dias || [];
  const rows = useMemo(() => {
    const list = tablero?.rows || [];
    if (filtro === 'sin_gasto') return list.filter((r) => r.gastoEstado === 'sin_gasto');
    if (filtro === 'sin_ticket') return list.filter((r) => !r.tieneTicket);
    if (filtro === 'con_ticket') return list.filter((r) => r.tieneTicket);
    return list;
  }, [tablero, filtro]);
  const resumen = tablero?.resumen;
  const piezasDia = useMemo(() => {
    const map = {};
    for (const d of dias) {
      map[d.ymd] = rows.reduce((a, r) => a + (Number(r.celdas?.[d.ymd]?.piezas) || 0), 0);
    }
    return map;
  }, [rows, dias]);
  const gastoVisible = rows.reduce((a, r) => a + (Number(r.montoGasto) || 0), 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div className="card" style={{ borderTop: `4px solid ${COLOR}` }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'flex-end' }}>
          <FiltroPeriodo
            preset={preset}
            onPresetChange={aplicarPreset}
            desde={desde}
            hasta={hasta}
            onDesdeChange={(v) => {
              setPreset('rango');
              setDesde(v);
            }}
            onHastaChange={(v) => {
              setPreset('rango');
              setHasta(v);
            }}
            presets={PRESETS}
          />
          <label className="muted" style={{ display: 'block', minWidth: 160 }}>
            Tienda
            <select className="select" style={{ marginTop: '0.35rem' }} value={tienda} onChange={(e) => setTienda(e.target.value)}>
              {tiendas.map((t) => (
                <option key={t.id || 'all'} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
          <label className="muted" style={{ display: 'block', minWidth: 160 }}>
            Ver
            <select className="select" style={{ marginTop: '0.35rem' }} value={filtro} onChange={(e) => setFiltro(e.target.value)}>
              <option value="todos">Todos</option>
              <option value="sin_gasto">Sin gasto</option>
              <option value="sin_ticket">Gasto sin ticket</option>
              <option value="con_ticket">Con ticket</option>
            </select>
          </label>
          <button type="button" className="btn" style={{ background: COLOR, color: '#fff' }} disabled={cargando} onClick={() => void cargar()}>
            {cargando ? 'Cargando…' : 'Actualizar'}
          </button>
        </div>
        {error ? <p style={{ color: '#b91c1c', margin: '0.65rem 0 0' }}>{error}</p> : null}
        {aviso ? <p className="muted" style={{ margin: '0.65rem 0 0' }}>{aviso}</p> : null}
        {tablero?.truncado ? (
          <p className="muted" style={{ margin: '0.65rem 0 0' }}>
            El tablero muestra los primeros {dias.length} días. Acorta el rango para ver el resto.
          </p>
        ) : null}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '0.65rem' }}>
        <Kpi label="Registros" value={resumen?.registros ?? 0} />
        <Kpi label="Piezas ingresadas" value={resumen ? piezasTexto(resumen.piezas) : '0 pzas'} accent={COLOR} />
        <Kpi label="Gastos ingresados" value={resumen?.gastos ?? 0} accent="#15803d" sub={resumen ? fmtMonto(resumen.montoGasto) : ''} />
        <Kpi label="Sin gasto" value={resumen?.sinGasto ?? 0} accent="#b45309" />
        <Kpi label="Gasto sin ticket" value={resumen?.sinTicket ?? 0} accent="#7c3aed" />
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        {!rows.length ? (
          <p className="muted" style={{ padding: '0.9rem' }}>
            {cargando ? 'Cargando…' : 'No hay tickets ni gastos de proveedores en este rango.'}
          </p>
        ) : (
          <div className="table-wrap table-wrap-sticky-head checar-tickets-wrap">
            <table className="data checar-tickets" style={{ fontSize: '0.8rem' }}>
              <thead>
                <tr>
                  <th className="checar-sticky checar-prov">Proveedor</th>
                  <th className="checar-sticky checar-gasto">Gasto ingresado</th>
                  {dias.map((d) => (
                    <th key={d.ymd} style={{ textAlign: 'left', minWidth: 108 }}>
                      {d.etiqueta}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={`${r.id}-${i}`}>
                    <td className="checar-sticky checar-prov">
                      <div style={{ fontWeight: 800 }}>{r.proveedor}</div>
                      {r.tienda ? <div className="muted" style={{ fontSize: '0.72rem' }}>{r.tienda}</div> : null}
                    </td>
                    <td
                      className="checar-sticky checar-gasto"
                      style={{ background: r.gastoEstado === 'sin_gasto' ? 'rgba(180, 83, 9, 0.1)' : undefined }}
                    >
                      <CeldaGasto row={r} onVer={setAbierto} />
                    </td>
                    {dias.map((d) => (
                      <td key={d.ymd} style={{ verticalAlign: 'top' }}>
                        <CeldaTicket
                          row={r}
                          ymd={d.ymd}
                          onVer={setAbierto}
                          tieneFoto={fotosCompraIds.has(compraIdDeFilaTicket(r.fuente))}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
                <tr>
                  <td className="checar-sticky checar-prov" style={{ fontWeight: 800 }}>Total</td>
                  <td className="checar-sticky checar-gasto" style={{ fontWeight: 800 }}>{fmtMonto(gastoVisible)}</td>
                  {dias.map((d) => (
                    <td key={d.ymd} style={{ fontWeight: 800 }}>
                      {(piezasDia[d.ymd] || 0) > 0 ? piezasTexto(piezasDia[d.ymd]) : '—'}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>

      {abierto ? (
        <ModalTicket
          row={abierto}
          supabase={supabase}
          onCerrar={() => setAbierto(null)}
          onFotoVinculada={(compraId) => {
            setFotosCompraIds((prev) => {
              const next = new Set(prev);
              if (compraId) next.add(String(compraId));
              return next;
            });
          }}
        />
      ) : null}

      <style>{`
        .checar-tickets { border-collapse: separate; border-spacing: 0; }
        .checar-tickets .checar-prov { width: 168px; min-width: 168px; max-width: 168px; left: 0; }
        .checar-tickets .checar-gasto { width: 132px; min-width: 132px; max-width: 132px; left: 168px; box-shadow: 1px 0 0 var(--border, #e2e8f0); }
        .checar-tickets .checar-sticky {
          position: sticky;
          z-index: 2;
          background: var(--card, #fff);
        }
        .checar-tickets-wrap table.checar-tickets thead th { z-index: 3; }
        .checar-tickets-wrap table.checar-tickets thead .checar-sticky {
          z-index: 4;
          background: linear-gradient(180deg, #faf6eb 0%, #f0ead8 100%);
        }
        .checar-tickets-wrap { max-height: min(72vh, 760px); }
      `}</style>
    </div>
  );
}
