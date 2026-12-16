import React, { useCallback, useEffect, useRef, useState } from 'react';
import { esAdministradorPrincipal } from '../lib/adminPrincipal.js';
import {
  actualizacionPospuesta,
  aplicarActualizacionApp,
  checarActualizacionApp,
  decidirActualizacion,
  enDesarrolloLocal,
  EVENTO_APP_UPDATE,
  leerBuildLiberado,
  liberarBuild,
  marcarBuildAceptado,
  posponerActualizacion,
} from '../lib/appActualizacion.js';
import { EVENTO_COBRO_EN_CURSO, hayCobroEnCurso } from '../lib/cobroEnCurso.js';
import PortalFlotante from './PortalFlotante.jsx';

/**
 * El administrador principal suelta la versión.
 * En sucursal y en los demás administradores entra sola.
 * Si hay un cobro abierto, espera a que terminen.
 */
export default function ActualizacionPendienteOverlay({ user, supabase }) {
  const [info, setInfo] = useState(null);
  const [aplicando, setAplicando] = useState(false);
  const [error, setError] = useState('');
  const [actualizando, setActualizando] = useState(false);
  const enCurso = useRef(false);

  const entrar = useCallback(async (remota) => {
    if (enCurso.current || !remota) return;
    enCurso.current = true;
    setActualizando(true);
    setInfo(null);
    try {
      await aplicarActualizacionApp(remota);
    } catch {
      window.location.reload();
    }
  }, []);

  const evaluar = useCallback(async () => {
    if (enCurso.current) return;
    const principal = esAdministradorPrincipal(user);
    if (principal && actualizacionPospuesta()) return;
    const r = await checarActualizacionApp();
    if (!r.pendiente || !r.remota?.buildId) {
      remotaLista.current = null;
      setInfo(null);
      return;
    }
    if (r.motivo === 'changelog_pendiente') {
      marcarBuildAceptado(r.remota.buildId);
      setInfo(null);
      return;
    }
    const lib = await leerBuildLiberado(supabase);
    const decision = decidirActualizacion({
      buildLocal: r.actual,
      buildRemoto: r.remota.buildId,
      buildLiberado: lib.buildId,
      sinLiberacion: lib.sinLiberacion,
      esPrincipal: principal,
      cobroEnCurso: hayCobroEnCurso(),
      enDesarrollo: enDesarrolloLocal(),
    });
    if (decision.accion === 'pedir_aplicar') {
      setInfo(r);
      setError('');
      return;
    }
    if (decision.accion === 'aplicar') {
      await entrar(r.remota);
      return;
    }
    setInfo(null);
  }, [user, supabase, entrar]);

  useEffect(() => {
    evaluar();
    const t = window.setInterval(evaluar, 20_000);
    const onFocus = () => evaluar();
    const onVisible = () => {
      if (document.visibilityState === 'visible') evaluar();
    };
    const onCobro = (ev) => {
      if (ev?.detail?.activo) return;
      evaluar();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener(EVENTO_APP_UPDATE, onFocus);
    window.addEventListener(EVENTO_COBRO_EN_CURSO, onCobro);
    return () => {
      window.clearInterval(t);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener(EVENTO_APP_UPDATE, onFocus);
      window.removeEventListener(EVENTO_COBRO_EN_CURSO, onCobro);
    };
  }, [evaluar]);

  const aplicar = async () => {
    if (!info?.remota || aplicando) return;
    setAplicando(true);
    setError('');
    const res = await liberarBuild(supabase, info.remota.buildId, user?.nombre);
    if (!res.ok) {
      setError(res.error || 'No se pudo soltar la actualización.');
      setAplicando(false);
      return;
    }
    await entrar(info.remota);
  };

  const masTarde = () => {
    posponerActualizacion(20);
    setInfo(null);
  };

  if (actualizando) {
    return (
      <PortalFlotante>
        <div className="anuncio-pos-backdrop app-update-backdrop" role="status">
          <div className="anuncio-pos-modal card app-update-modal" style={{ maxWidth: 'min(94vw, 420px)' }}>
            <div className="app-update-badge">Actualización</div>
            <h2 style={{ margin: '0.5rem 0 0', color: 'var(--brand-blue)' }}>Actualizando el sistema</h2>
            <p className="muted" style={{ margin: '0.5rem 0 0', fontSize: '0.9rem' }}>
              Entrando a la nueva versión. Si pide el PIN, vuelve a entrar.
            </p>
          </div>
        </div>
      </PortalFlotante>
    );
  }

  if (!info?.remota) return null;

  const remota = info.remota;
  const cambios = Array.isArray(remota.changes) ? remota.changes.filter(Boolean).slice(0, 8) : [];

  return (
    <PortalFlotante>
      <div className="anuncio-pos-backdrop app-update-backdrop" role="dialog" aria-modal="true" aria-labelledby="app-update-titulo">
        <div className="anuncio-pos-modal card app-update-modal" style={{ maxWidth: 'min(94vw, 560px)' }}>
          <div className="app-update-badge">Actualización</div>
          <h2 id="app-update-titulo" style={{ margin: '0.5rem 0 0', color: 'var(--brand-blue)' }}>
            {remota.title || 'Hay una nueva versión'}
          </h2>
          <p className="muted" style={{ margin: '0.5rem 0 0', fontSize: '0.9rem' }}>
            Al aplicarla entra sola en las sucursales y en los demás administradores.
            Si un cajero está cobrando, entra cuando termine ese cobro.
          </p>
          <p className="muted" style={{ margin: '0.45rem 0 0', fontSize: '0.78rem' }}>
            Versión {remota.version || '—'}
            {remota.buildId ? ` · build ${remota.buildId}` : ''}
          </p>
          {cambios.length > 0 ? (
            <div className="app-update-changes">
              <div className="app-update-changes-title">Qué cambió</div>
              <ul>
                {cambios.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {error ? (
            <p style={{ margin: '0.75rem 0 0', color: 'var(--danger, #b91c1c)', fontSize: '0.85rem' }}>{error}</p>
          ) : null}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '1.15rem' }}>
            <button type="button" className="btn btn-primary" onClick={aplicar} disabled={aplicando}>
              {aplicando ? 'Aplicando…' : 'Aplicar actualización'}
            </button>
            <button type="button" className="btn btn-ghost" onClick={masTarde} disabled={aplicando}>
              Más tarde
            </button>
          </div>
        </div>
      </div>
    </PortalFlotante>
  );
}
