import React, { useCallback, useEffect, useState } from 'react';
import { fmtMonto } from '../lib/controlEfectivo.js';
import { imprimirPagare } from '../lib/impresionContabilidad.js';
import {
  AVISO_FALTA_PAGARES,
  abonarPagare,
  cancelarPagare,
  etiquetaEstadoPagare,
  etiquetaPagarALas3b,
  liquidarPagare,
  listarPagaresCedisParaRcRuta,
  montoPendienteRecoleccion,
  pagareEnTransito,
  pagarePendienteCajero,
  pagarePendienteRecoleccion,
  puedeAbonarLiquidarPagare,
  puedeEliminarPagare,
  puedeRecibirPagare,
  puedeRecolectarPagare,
  recolectarPagare,
  recibirPagare,
  saldoPagare,
} from '../lib/pagares.js';

/**
 * Pagarés generados en CEDIS: se atienden aquí (RC/VentaRuta), no en corte de tienda.
 */
export default function PagaresCedisRcRuta({ supabase, user }) {
  const [pagares, setPagares] = useState([]);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);

  const puedeAccionesCaja = puedeAbonarLiquidarPagare(user?.rol, user);
  const puedeRecolectar = puedeRecolectarPagare(user);
  const puedeRecibir = puedeRecibirPagare(user);
  const puedeEliminar = puedeEliminarPagare(user);

  const recargar = useCallback(async () => {
    if (!supabase) {
      setPagares([]);
      return;
    }
    setCargando(true);
    const res = await listarPagaresCedisParaRcRuta(supabase);
    setCargando(false);
    if (!res.ok) {
      setPagares([]);
      setError(res.faltaTabla ? AVISO_FALTA_PAGARES : (res.error || 'No se pudieron cargar los pagarés de CEDIS.'));
      return;
    }
    setError('');
    setPagares(res.data || []);
  }, [supabase]);

  useEffect(() => {
    void recargar();
  }, [recargar]);

  const total = pagares.reduce((n, p) => {
    if (pagarePendienteRecoleccion(p) || pagareEnTransito(p)) return n + montoPendienteRecoleccion(p);
    return n + saldoPagare(p);
  }, 0);

  const run = async (id, fn) => {
    setBusyId(id);
    try {
      const res = await fn();
      if (!res.ok) {
        window.alert(res.error || 'No se pudo completar la acción.');
        return;
      }
      if (res.mensaje) window.alert(res.mensaje);
      await recargar();
    } finally {
      setBusyId(null);
    }
  };

  const onAbonar = (p) => {
    const saldo = saldoPagare(p);
    const raw = window.prompt(
      `Abonar pagaré CEDIS ${p.folio || ''}\nSaldo: $${saldo.toFixed(2)}\n\n¿Cuánto abonas?`,
      String(saldo),
    );
    if (raw === null) return;
    const monto = parseFloat(String(raw).replace(',', '.'));
    if (!(monto > 0)) {
      window.alert('Monto inválido.');
      return;
    }
    void run(p.id, () => abonarPagare(supabase, p, monto, {
      nombreActor: user?.nombre,
      rolActor: user?.rol,
      user,
    }));
  };

  const onLiquidar = (p) => {
    const saldo = saldoPagare(p);
    if (!window.confirm(
      `¿Liquidar pagaré CEDIS ${p.folio || ''} por $${saldo.toFixed(2)}?\n\n`
      + 'Quedará pendiente de recolección en esta misma pestaña.',
    )) return;
    void run(p.id, () => liquidarPagare(supabase, p, {
      nombreActor: user?.nombre,
      rolActor: user?.rol,
      user,
    }));
  };

  const onRecolectar = (p) => {
    if (!window.confirm(`¿Recolectar pagaré CEDIS ${p.folio || ''}? Quedará en tránsito.`)) return;
    void run(p.id, () => recolectarPagare(supabase, p, {
      nombreActor: user?.nombre,
      user,
    }));
  };

  const onRecibir = (p) => {
    if (!window.confirm(`¿Recibir pagaré CEDIS ${p.folio || ''} en central?`)) return;
    void run(p.id, () => recibirPagare(supabase, p, {
      nombreActor: user?.nombre,
      user,
    }));
  };

  const onEliminar = (p) => {
    if (!window.confirm(`¿Eliminar/rechazar pagaré CEDIS ${p.folio || ''}?`)) return;
    void run(p.id, () => cancelarPagare(supabase, p, {
      nombreActor: user?.nombre,
      user,
    }));
  };

  return (
    <div className="card" style={{ marginTop: '0.25rem' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'baseline', justifyContent: 'space-between' }}>
        <h4 style={{ margin: 0, color: 'var(--brand-blue)' }}>Pagaré · CEDIS</h4>
        <span className="muted" style={{ fontSize: '0.82rem' }}>
          {pagares.length} activo(s)
          {total > 0.001 ? ` · ${fmtMonto(total)}` : ''}
        </span>
      </div>
      <p className="muted" style={{ margin: '0.45rem 0 0.75rem', fontSize: '0.82rem' }}>
        Los pagarés del centro de distribución se atienden aquí (RC/VentaRuta), no en el corte de tienda ni en MAIN.
        Flujo: Abonar / Liquidar → Recolectar → Recibir.
      </p>

      {error ? (
        <p style={{ color: 'var(--brand-red)', fontSize: '0.85rem', margin: '0 0 0.75rem' }}>{error}</p>
      ) : null}

      {cargando && !pagares.length ? (
        <p className="muted" style={{ margin: 0 }}>Cargando pagarés de CEDIS…</p>
      ) : !pagares.length ? (
        <p className="muted" style={{ margin: 0 }}>
          Sin pagarés activos de CEDIS. Genera uno en Vales → Pagaré eligiendo sucursal CEDIS.
        </p>
      ) : (
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Folio</th>
                <th>Pagar a</th>
                <th>Cajero</th>
                <th>Monto</th>
                <th>Estado</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {pagares.map((p) => {
                const pendienteCajero = pagarePendienteCajero(p);
                const pendienteRec = pagarePendienteRecoleccion(p);
                const enTransito = pagareEnTransito(p);
                const monto = (pendienteRec || enTransito)
                  ? montoPendienteRecoleccion(p)
                  : saldoPagare(p);
                const busy = busyId === p.id;
                return (
                  <tr key={p.id || p.folio}>
                    <td>{p.folio || '—'}</td>
                    <td style={{ fontSize: '0.82rem' }}>{etiquetaPagarALas3b(p)}</td>
                    <td>
                      {p.cajero_nombre || '—'}
                      {p.turno_nombre ? <span className="muted"> · {p.turno_nombre}</span> : null}
                    </td>
                    <td style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 700 }}>{fmtMonto(monto)}</td>
                    <td>{etiquetaEstadoPagare(p)}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        style={{ fontSize: '0.78rem', padding: '0.2rem 0.4rem' }}
                        onClick={() => {
                          try { imprimirPagare(p, { copias: 2 }); } catch { /* ignore */ }
                        }}
                      >
                        Ticket ×2
                      </button>
                      {puedeAccionesCaja && pendienteCajero ? (
                        <>
                          <button
                            type="button"
                            className="btn btn-ghost"
                            style={{ fontSize: '0.78rem', padding: '0.2rem 0.4rem', marginLeft: '0.2rem' }}
                            disabled={Boolean(busyId)}
                            onClick={() => onAbonar(p)}
                          >
                            {busy ? '…' : 'Abonar'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-primary"
                            style={{ fontSize: '0.78rem', padding: '0.2rem 0.4rem', marginLeft: '0.2rem' }}
                            disabled={Boolean(busyId)}
                            onClick={() => onLiquidar(p)}
                          >
                            {busy ? '…' : 'Liquidar'}
                          </button>
                        </>
                      ) : null}
                      {puedeRecolectar && pendienteRec ? (
                        <button
                          type="button"
                          className="btn btn-gold"
                          style={{ fontSize: '0.78rem', padding: '0.2rem 0.45rem', marginLeft: '0.2rem' }}
                          disabled={Boolean(busyId)}
                          onClick={() => onRecolectar(p)}
                        >
                          {busy ? '…' : 'Recolectar'}
                        </button>
                      ) : null}
                      {puedeRecibir && enTransito ? (
                        <button
                          type="button"
                          className="btn btn-gold"
                          style={{ fontSize: '0.78rem', padding: '0.2rem 0.45rem', marginLeft: '0.2rem' }}
                          disabled={Boolean(busyId)}
                          onClick={() => onRecibir(p)}
                        >
                          {busy ? '…' : 'Recibir'}
                        </button>
                      ) : null}
                      {puedeEliminar ? (
                        <button
                          type="button"
                          className="btn btn-ghost"
                          style={{
                            fontSize: '0.78rem',
                            padding: '0.2rem 0.4rem',
                            color: 'var(--danger)',
                            border: '1px solid var(--danger)',
                            marginLeft: '0.2rem',
                          }}
                          disabled={Boolean(busyId)}
                          onClick={() => onEliminar(p)}
                        >
                          {busy ? '…' : 'Eliminar'}
                        </button>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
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

/** Contador ligero para el botón de pestaña (mismo criterio que la lista). */
export function useContadorPagaresCedis(supabase, { enabled = true } = {}) {
  const [n, setN] = useState(0);
  const recargar = useCallback(async () => {
    if (!enabled || !supabase) {
      setN(0);
      return;
    }
    const res = await listarPagaresCedisParaRcRuta(supabase, { limit: 50 });
    setN(res.ok ? (res.data || []).length : 0);
  }, [enabled, supabase]);

  useEffect(() => {
    void recargar();
    if (!enabled || !supabase) return undefined;
    const id = setInterval(() => { void recargar(); }, 45_000);
    return () => clearInterval(id);
  }, [recargar, enabled, supabase]);

  return { n, recargar };
}
