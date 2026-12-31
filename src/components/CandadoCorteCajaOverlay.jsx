import React, { useCallback, useEffect, useState } from 'react';
import PortalFlotante from './PortalFlotante.jsx';
import {
  EVENTO_CORTE_CAJA_GUARDADO,
  consultarCandadoCorteCaja,
  debeAplicarCandadoCorteCaja,
} from '../lib/candadoCorteCajaPendiente.js';
import { EVENTO_TURNOS } from '../lib/turnos.js';

/**
 * Si el corte automático no pudo guardarse y el turno a entregar sigue sin
 * corte de caja, el cajero solo puede entrar a Corte de caja.
 */
export default function CandadoCorteCajaOverlay({
  supabase,
  user,
  sucursal,
  vista,
  onIrCorteCaja,
  onSalir,
}) {
  const aplica = debeAplicarCandadoCorteCaja({ user, sucursal });
  const [estado, setEstado] = useState(null);

  const revisar = useCallback(async () => {
    if (!aplica) {
      setEstado(null);
      return;
    }
    try {
      const { asegurarCorteCajaAutomatico } = await import('../lib/corteCajaAutomatico.js');
      await asegurarCorteCajaAutomatico(supabase, { user, sucursal });
    } catch {
      /* si el automático falla, el candado pide guardarlo a mano */
    }
    const r = await consultarCandadoCorteCaja(supabase, { user, sucursal });
    setEstado(r);
  }, [aplica, supabase, user, sucursal]);

  useEffect(() => {
    void revisar();
    if (!aplica) return undefined;
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void revisar();
    }, 12_000);
    const onEvt = () => { void revisar(); };
    window.addEventListener(EVENTO_CORTE_CAJA_GUARDADO, onEvt);
    window.addEventListener(EVENTO_TURNOS, onEvt);
    window.addEventListener('focus', onEvt);
    document.addEventListener('visibilitychange', onEvt);
    return () => {
      clearInterval(id);
      window.removeEventListener(EVENTO_CORTE_CAJA_GUARDADO, onEvt);
      window.removeEventListener(EVENTO_TURNOS, onEvt);
      window.removeEventListener('focus', onEvt);
      document.removeEventListener('visibilitychange', onEvt);
    };
  }, [aplica, revisar]);

  if (!aplica || !estado?.pendiente) return null;

  const enCorte = vista === 'Corte de caja';
  const mensaje = estado.mensaje || 'Falta guardar el corte de caja del turno anterior.';

  if (enCorte) {
    return (
      <PortalFlotante>
        <div
          role="status"
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            zIndex: 10020,
            padding: '0.65rem 1rem',
            background: '#9a3412',
            color: '#fff',
            fontWeight: 700,
            textAlign: 'center',
            boxShadow: '0 2px 8px rgba(0,0,0,0.25)',
          }}
        >
          {mensaje} Cuenta el efectivo y pulsa Guardar corte para continuar.
        </div>
      </PortalFlotante>
    );
  }

  return (
    <PortalFlotante>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Corte de caja pendiente"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 10020,
          background: 'rgba(15, 23, 42, 0.72)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '1rem',
        }}
      >
        <div
          className="card"
          style={{
            width: 'min(440px, 100%)',
            padding: '1.15rem 1.2rem 1.25rem',
            borderTop: '4px solid #c2410c',
          }}
        >
          <h3 style={{ margin: '0 0 0.45rem', color: '#9a3412' }}>Guarda el corte de caja</h3>
          <p style={{ margin: '0 0 0.55rem', lineHeight: 1.45 }}>
            {mensaje} El POS queda en espera hasta que ese corte quede guardado.
          </p>
          <p className="muted" style={{ margin: '0 0 1rem', fontSize: '0.88rem', lineHeight: 1.4 }}>
            Cuenta el efectivo, captura el arqueo y pulsa Guardar corte. Si el cajero saliente ya se fue, el relevo puede guardarlo.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
            <button type="button" className="btn btn-primary" onClick={onIrCorteCaja}>
              Ir a Corte de caja
            </button>
            <button type="button" className="btn btn-ghost" onClick={onSalir}>
              Salir
            </button>
          </div>
        </div>
      </div>
    </PortalFlotante>
  );
}
