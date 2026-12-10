import React, { useCallback, useEffect, useState } from 'react';
import { fmtCorte } from '../lib/corteContabilidad/useCorteContabilidad.js';
import {
  AVISO_FALTA_RECOLECCION_CUETE,
  pendienteCueteSucursal,
  puedeRecolectarCuete,
  recolectarCuete,
} from '../lib/recoleccionCuete.js';

/**
 * Recuadro bajo Caja chica: venta de cuete acumulada (precio de venta)
 * + botón Recolectar (admin / recolector).
 */
export default function RecoleccionCueteCorte({ supabase, sucursal, user, onRecolectado = null }) {
  const [pendiente, setPendiente] = useState(0);
  const [ventas, setVentas] = useState(0);
  const [recolectado, setRecolectado] = useState(0);
  const [cargando, setCargando] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const puede = puedeRecolectarCuete(user);

  const recargar = useCallback(async () => {
    if (!supabase || !sucursal) {
      setPendiente(0);
      setVentas(0);
      setRecolectado(0);
      return;
    }
    setCargando(true);
    const res = await pendienteCueteSucursal(supabase, sucursal);
    setCargando(false);
    if (res.faltaTabla) {
      setError(AVISO_FALTA_RECOLECCION_CUETE);
      setPendiente(0);
      setVentas(0);
      setRecolectado(0);
      return;
    }
    setError(res.ok ? '' : (res.error || ''));
    setPendiente(res.pendiente || 0);
    setVentas(res.ventas || 0);
    setRecolectado(res.recolectado || 0);
  }, [supabase, sucursal]);

  useEffect(() => {
    void recargar();
    if (!supabase || !sucursal) return undefined;
    const id = setInterval(() => { void recargar(); }, 60_000);
    const onFocus = () => { void recargar(); };
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(id);
      window.removeEventListener('focus', onFocus);
    };
  }, [recargar, supabase, sucursal]);

  const onRecolectar = async () => {
    if (!puede || busy) return;
    const max = pendiente;
    if (!(max > 0.001)) {
      window.alert('No hay acumulado de cuetes por recolectar.');
      return;
    }
    const raw = window.prompt(
      `Recolección de cuetes · ${sucursal}\n`
      + `Acumulado pendiente: $${max.toFixed(2)}\n\n`
      + '¿Cuánto recolectas? (parcial o total)',
      String(max),
    );
    if (raw === null) return;
    const monto = parseFloat(String(raw).replace(',', '.'));
    if (!(monto > 0)) {
      window.alert('Monto inválido.');
      return;
    }
    if (monto > max + 0.001) {
      window.alert(`No puedes recolectar más de $${max.toFixed(2)}.`);
      return;
    }
    if (!window.confirm(
      `¿Confirmar recolección de $${monto.toFixed(2)}?\n\n`
      + 'Se genera un gasto PROVEEDORES / CUETES en este corte de Abarrotes.',
    )) return;

    setBusy(true);
    try {
      const res = await recolectarCuete(supabase, { sucursal, monto, user });
      if (!res.ok) {
        window.alert(res.error || 'No se pudo recolectar.');
        return;
      }
      window.alert(res.mensaje);
      await recargar();
      if (typeof onRecolectado === 'function') await onRecolectado(res);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      style={{
        marginTop: '0.85rem',
        padding: '0.75rem 0.85rem',
        borderRadius: 12,
        border: '1px solid rgba(181, 166, 66, 0.45)',
        background: 'linear-gradient(180deg, rgba(181,166,66,0.12) 0%, rgba(255,255,255,0.55) 100%)',
        textAlign: 'center',
      }}
    >
      <div style={{ fontSize: '0.78rem', fontWeight: 800, letterSpacing: '0.04em', color: 'var(--brand-blue)' }}>
        CUETES · DESDE INVENTARIO (PRECIO VENTA)
      </div>
      <div
        style={{
          marginTop: '0.35rem',
          fontSize: '1.85rem',
          fontWeight: 900,
          color: pendiente > 0.001 ? '#b45309' : 'var(--brand-blue)',
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {cargando && !ventas && !recolectado ? '…' : fmtCorte(pendiente)}
      </div>
      <div className="muted" style={{ fontSize: '0.72rem', marginTop: '0.25rem' }}>
        Ventas desde inventario {fmtCorte(ventas)} − recolectado {fmtCorte(recolectado)}
      </div>

      {error ? (
        <p style={{ color: 'var(--brand-red)', fontSize: '0.75rem', margin: '0.45rem 0 0' }}>{error}</p>
      ) : null}

      {puede ? (
        <button
          type="button"
          className="btn btn-primary"
          style={{ marginTop: '0.55rem', minWidth: '8.5rem', fontWeight: 800 }}
          disabled={busy || !(pendiente > 0.001)}
          onClick={() => { void onRecolectar(); }}
        >
          {busy ? '…' : 'Recolectar'}
        </button>
      ) : (
        <div className="muted" style={{ fontSize: '0.72rem', marginTop: '0.45rem' }}>
          Solo admin o recolector pueden recolectar.
        </div>
      )}
    </div>
  );
}
