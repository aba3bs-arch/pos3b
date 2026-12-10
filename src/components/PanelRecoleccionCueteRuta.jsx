import React, { useCallback, useEffect, useState } from 'react';
import { fmtMonto } from '../lib/controlEfectivo.js';
import {
  AVISO_FALTA_RECOLECCION_CUETE,
  puedeRecolectarCuete,
  recolectarCuete,
  resumenRecoleccionesCuetePorTienda,
} from '../lib/recoleccionCuete.js';

/**
 * RC/VentaRuta → pestaña Cuetes: desglose de recolecciones por tienda.
 */
export default function PanelRecoleccionCueteRuta({ supabase, user }) {
  const [tiendas, setTiendas] = useState([]);
  const [abierta, setAbierta] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const [busySuc, setBusySuc] = useState('');

  const puede = puedeRecolectarCuete(user);

  const recargar = useCallback(async () => {
    if (!supabase) {
      setTiendas([]);
      return;
    }
    setCargando(true);
    const res = await resumenRecoleccionesCuetePorTienda(supabase);
    setCargando(false);
    if (res.faltaTabla) {
      setError(AVISO_FALTA_RECOLECCION_CUETE);
      setTiendas([]);
      return;
    }
    setError(res.error || '');
    setTiendas(res.tiendas || []);
  }, [supabase]);

  useEffect(() => {
    void recargar();
  }, [recargar]);

  const onRecolectarTienda = async (sucursalId, pendiente) => {
    if (!puede || busySuc) return;
    if (!(pendiente > 0.001)) {
      window.alert('Esta tienda no tiene acumulado pendiente.');
      return;
    }
    const raw = window.prompt(
      `Recolección de cuetes · ${sucursalId}\nPendiente: $${pendiente.toFixed(2)}\n\n¿Cuánto recolectas?`,
      String(pendiente),
    );
    if (raw === null) return;
    const monto = parseFloat(String(raw).replace(',', '.'));
    if (!(monto > 0) || monto > pendiente + 0.001) {
      window.alert('Monto inválido.');
      return;
    }
    if (!window.confirm(
      `¿Recolectar $${monto.toFixed(2)} en ${sucursalId}?\nSe genera gasto PROVEEDORES / CUETES en Corte Abarrotes.`,
    )) return;

    setBusySuc(sucursalId);
    try {
      const res = await recolectarCuete(supabase, { sucursal: sucursalId, monto, user });
      if (!res.ok) {
        window.alert(res.error);
        return;
      }
      window.alert(res.mensaje);
      await recargar();
    } finally {
      setBusySuc('');
    }
  };

  const totalPend = tiendas.reduce((n, t) => n + (Number(t.pendiente) || 0), 0);
  const totalRec = tiendas.reduce((n, t) => n + (Number(t.recolectado) || 0), 0);

  return (
    <div className="card" style={{ marginTop: '0.25rem' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <h4 style={{ margin: 0, color: 'var(--brand-blue)' }}>Cuetes · recolecciones por tienda</h4>
        <span className="muted" style={{ fontSize: '0.82rem' }}>
          Pendiente {fmtMonto(totalPend)} · recolectado {fmtMonto(totalRec)}
        </span>
      </div>
      <p className="muted" style={{ margin: '0.45rem 0 0.75rem', fontSize: '0.82rem' }}>
        Acumulado = ventas de cuetes desde que se agregó inventario − recolecciones de esa sucursal.
        Cada recolección deja registro de quién recolectó y carga gasto <strong>PROVEEDORES / CUETES</strong> en Abarrotes.
      </p>

      {error ? (
        <p style={{ color: 'var(--brand-red)', fontSize: '0.85rem' }}>{error}</p>
      ) : null}

      {cargando && !tiendas.length ? (
        <p className="muted">Cargando…</p>
      ) : !tiendas.length ? (
        <p className="muted" style={{ margin: 0 }}>Aún no hay ventas ni recolecciones de cuetes en tiendas.</p>
      ) : (
        <div style={{ display: 'grid', gap: '0.55rem' }}>
          {tiendas.map((t) => {
            const open = abierta === t.sucursal_id;
            const recs = t.recolecciones || [];
            return (
              <div
                key={t.sucursal_id}
                style={{ border: '1px solid rgba(15,23,42,0.12)', borderRadius: 10, overflow: 'hidden' }}
              >
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{
                    width: '100%',
                    justifyContent: 'space-between',
                    borderRadius: 0,
                    padding: '0.7rem 0.85rem',
                    fontWeight: 700,
                  }}
                  onClick={() => setAbierta(open ? null : t.sucursal_id)}
                >
                  <span>{t.nombre}</span>
                  <span className="muted" style={{ fontWeight: 600, fontSize: '0.82rem' }}>
                    Pendiente {fmtMonto(t.pendiente)}
                    {recs.length ? ` · ${recs.length} rec.` : ''}
                  </span>
                </button>
                {open ? (
                  <div style={{ padding: '0 0.85rem 0.85rem' }}>
                    <div className="muted" style={{ fontSize: '0.78rem', marginBottom: '0.45rem' }}>
                      Ventas {fmtMonto(t.ventas)} − recolectado {fmtMonto(t.recolectado)}
                    </div>
                    {puede ? (
                      <button
                        type="button"
                        className="btn btn-primary"
                        style={{ fontSize: '0.82rem', marginBottom: '0.55rem' }}
                        disabled={Boolean(busySuc) || !(t.pendiente > 0.001)}
                        onClick={() => { void onRecolectarTienda(t.sucursal_id, t.pendiente); }}
                      >
                        {busySuc === t.sucursal_id ? '…' : `Recolectar${t.pendiente > 0 ? ` · ${fmtMonto(t.pendiente)}` : ''}`}
                      </button>
                    ) : null}
                    {!recs.length ? (
                      <p className="muted" style={{ margin: 0, fontSize: '0.82rem' }}>Sin recolecciones registradas.</p>
                    ) : (
                      <div className="table-wrap">
                        <table className="data">
                          <thead>
                            <tr>
                              <th>Folio</th>
                              <th>Fecha</th>
                              <th>Monto</th>
                              <th>Recolectó</th>
                              <th>Pend. después</th>
                            </tr>
                          </thead>
                          <tbody>
                            {recs.map((r) => (
                              <tr key={r.id || r.folio}>
                                <td>{r.folio || '—'}</td>
                                <td className="muted" style={{ fontSize: '0.78rem' }}>
                                  {r.created_at ? String(r.created_at).slice(0, 16).replace('T', ' ') : '—'}
                                </td>
                                <td style={{ fontWeight: 700 }}>{fmtMonto(r.monto)}</td>
                                <td>{r.recolector_nombre || '—'}</td>
                                <td>{fmtMonto(r.pendiente_despues)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      <div style={{ marginTop: '0.65rem' }}>
        <button type="button" className="btn btn-ghost" style={{ fontSize: '0.82rem' }} onClick={() => { void recargar(); }}>
          Recargar
        </button>
      </div>
    </div>
  );
}
