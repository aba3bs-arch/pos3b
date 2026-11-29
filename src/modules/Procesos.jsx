import React, { useMemo, useState } from 'react';
import Icon from '../components/Icon.jsx';
import { listarProcesos, obtenerProceso } from '../lib/procesosCatalogo.js';

/**
 * Módulo Procesos: piezas cortas para leer en tienda.
 * El documento completo (.docx) es para imprimir / descargar.
 */
export default function Procesos({ onNavigate }) {
  const lista = useMemo(() => listarProcesos(), []);
  const [procesoId, setProcesoId] = useState(lista[0]?.id || '');
  const proceso = useMemo(() => obtenerProceso(procesoId) || lista[0] || null, [procesoId, lista]);
  const [piezaAbierta, setPiezaAbierta] = useState(null);

  if (!proceso) {
    return (
      <div className="card">
        <p className="muted">Aún no hay procesos publicados. Pronto se agregarán más.</p>
      </div>
    );
  }

  const imprimirResumen = () => {
    window.print();
  };

  return (
    <div className="procesos-root">
      <header style={{ marginBottom: '0.85rem' }}>
        <h2 style={{ margin: 0, color: 'var(--brand-blue)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <Icon name="file" size={22} />
          Procesos
        </h2>
        <p className="muted" style={{ margin: '0.35rem 0 0', fontSize: '0.9rem' }}>
          Piezas cortas para leer en turno. Lo importante primero. El documento completo es para imprimir.
        </p>
      </header>

      {lista.length > 1 ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', marginBottom: '0.75rem' }}>
          {lista.map((p) => (
            <button
              key={p.id}
              type="button"
              className={p.id === proceso.id ? 'btn btn-primary btn-sm' : 'btn btn-ghost btn-sm'}
              onClick={() => {
                setProcesoId(p.id);
                setPiezaAbierta(null);
              }}
            >
              {p.codigo} · {p.titulo}
            </button>
          ))}
        </div>
      ) : null}

      <div className="card procesos-hero" style={{ padding: '1rem', marginBottom: '0.75rem' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'flex-start', justifyContent: 'space-between' }}>
          <div style={{ minWidth: 0, flex: '1 1 220px' }}>
            <div className="muted" style={{ fontSize: '0.78rem', fontWeight: 700 }}>{proceso.codigo}</div>
            <h3 style={{ margin: '0.15rem 0 0.35rem', color: '#8a7a2a' }}>{proceso.titulo}</h3>
            <p style={{ margin: 0, fontSize: '0.92rem', lineHeight: 1.45 }}>{proceso.resumen}</p>
            {Array.isArray(proceso.tags) && proceso.tags.length ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginTop: '0.55rem' }}>
                {proceso.tags.map((t) => (
                  <span
                    key={t}
                    className="badge"
                    style={{ background: 'rgba(212,175,55,0.15)', color: 'var(--brand-blue)', fontSize: '0.72rem' }}
                  >
                    {t}
                  </span>
                ))}
              </div>
            ) : null}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
            {proceso.documentoUrl ? (
              <a
                className="btn btn-ghost btn-sm"
                href={proceso.documentoUrl}
                download={proceso.documentoNombre || undefined}
                target="_blank"
                rel="noreferrer"
              >
                Descargar completo
              </a>
            ) : null}
            <button type="button" className="btn btn-ghost btn-sm" onClick={imprimirResumen}>
              Imprimir resumen
            </button>
            {proceso.moduloRelacionado && typeof onNavigate === 'function' ? (
              <button
                type="button"
                className="btn btn-gold btn-sm"
                onClick={() => onNavigate(proceso.moduloRelacionado)}
              >
                Ir a {proceso.moduloRelacionado}
              </button>
            ) : null}
          </div>
        </div>
        {proceso.intro ? (
          <p
            className="muted"
            style={{
              margin: '0.75rem 0 0',
              padding: '0.65rem 0.75rem',
              borderRadius: 8,
              background: 'rgba(212,175,55,0.1)',
              border: '1px solid rgba(212,175,55,0.28)',
              fontSize: '0.86rem',
              lineHeight: 1.45,
            }}
          >
            {proceso.intro}
          </p>
        ) : null}
      </div>

      <div className="procesos-piezas" style={{ display: 'grid', gap: '0.55rem' }}>
        {(proceso.piezas || []).map((pz) => {
          const abierta = piezaAbierta === pz.id;
          return (
            <section
              key={pz.id}
              className="card"
              style={{
                padding: 0,
                overflow: 'hidden',
                borderLeft: '4px solid var(--brand-gold, #d4af37)',
              }}
            >
              <button
                type="button"
                onClick={() => setPiezaAbierta(abierta ? null : pz.id)}
                style={{
                  display: 'block',
                  width: '100%',
                  textAlign: 'left',
                  border: 'none',
                  background: abierta ? 'rgba(212,175,55,0.08)' : 'transparent',
                  padding: '0.75rem 0.85rem',
                  cursor: 'pointer',
                }}
              >
                <div style={{ display: 'flex', gap: '0.65rem', alignItems: 'flex-start' }}>
                  <span
                    style={{
                      flexShrink: 0,
                      width: 28,
                      height: 28,
                      borderRadius: 8,
                      background: 'var(--brand-blue)',
                      color: '#fff',
                      fontWeight: 800,
                      fontSize: '0.85rem',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {pz.numero}
                  </span>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <strong style={{ display: 'block', fontSize: '0.98rem' }}>{pz.titulo}</strong>
                    <span style={{ display: 'block', marginTop: 2, fontSize: '0.88rem', color: 'var(--brand-blue)', fontWeight: 650 }}>
                      {pz.clave}
                    </span>
                    {pz.responsable ? (
                      <span className="muted" style={{ display: 'block', marginTop: 4, fontSize: '0.78rem' }}>
                        Responsable: {pz.responsable}
                      </span>
                    ) : null}
                  </div>
                  <span className="muted" style={{ fontSize: '0.8rem', flexShrink: 0 }}>{abierta ? '▲' : '▼'}</span>
                </div>
              </button>
              {abierta ? (
                <div style={{ padding: '0 0.85rem 0.85rem', display: 'grid', gap: '0.4rem' }}>
                  <ul style={{ margin: 0, paddingLeft: '1.15rem', fontSize: '0.88rem', lineHeight: 1.45 }}>
                    {(pz.bullets || []).map((b) => (
                      <li key={b}>{b}</li>
                    ))}
                  </ul>
                  {pz.ref ? (
                    <p className="muted" style={{ margin: 0, fontSize: '0.78rem' }}>
                      Ref. {pz.ref}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </section>
          );
        })}
      </div>

      <style>{`
        @media print {
          .app-sidebar, .app-header, .mobile-bottom-nav, .btn, button { display: none !important; }
          .procesos-root { padding: 0 !important; }
          .procesos-piezas .card > div { display: block !important; }
        }
      `}</style>
    </div>
  );
}
