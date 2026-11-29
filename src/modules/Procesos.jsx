import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Icon from '../components/Icon.jsx';
import {
  cargarOverridesRemotos,
  guardarMetaProceso,
  guardarPiezaOverride,
  listarProcesosDesdeStore,
  ocultarProceso,
  puedeGestionarProcesos,
  restaurarProcesoSemilla,
} from '../lib/procesosStore.js';

/**
 * Módulo Procesos: piezas cortas para leer en tienda.
 * Solo administradores pueden ocultar / editar / restaurar.
 * El documento completo (.docx) es para imprimir / descargar.
 */
export default function Procesos({ onNavigate, user = null, supabase = null }) {
  const esAdmin = puedeGestionarProcesos(user);
  const [overridesTick, setOverridesTick] = useState(0);
  const [modoAdmin, setModoAdmin] = useState(false);
  const [editPieza, setEditPieza] = useState(null);
  const [editMeta, setEditMeta] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState('');

  useEffect(() => {
    let cancel = false;
    (async () => {
      await cargarOverridesRemotos(supabase);
      if (!cancel) setOverridesTick((n) => n + 1);
    })();
    return () => {
      cancel = true;
    };
  }, [supabase]);

  const lista = useMemo(
    () => listarProcesosDesdeStore({ incluirOcultos: esAdmin && modoAdmin }),
    [overridesTick, esAdmin, modoAdmin],
  );
  const [procesoId, setProcesoId] = useState('');
  const proceso = useMemo(() => {
    const id = procesoId || lista[0]?.id;
    return lista.find((p) => p.id === id) || lista[0] || null;
  }, [procesoId, lista]);
  const [piezaAbierta, setPiezaAbierta] = useState(null);

  useEffect(() => {
    if (proceso && !lista.some((p) => p.id === proceso.id)) {
      setProcesoId(lista[0]?.id || '');
    }
  }, [lista, proceso]);

  const refrescar = useCallback(() => setOverridesTick((n) => n + 1), []);

  const conAviso = async (fn, okMsg) => {
    setGuardando(true);
    setAviso('');
    try {
      await fn();
      refrescar();
      setAviso(okMsg || 'Guardado.');
    } catch (e) {
      setAviso(e?.message || 'No se pudo guardar.');
    } finally {
      setGuardando(false);
    }
  };

  if (!proceso) {
    return (
      <div className="card">
        <p className="muted">Aún no hay procesos publicados.</p>
        {esAdmin ? (
          <p className="muted" style={{ fontSize: '0.85rem' }}>
            Activa «Administrar» si ocultaste todos, o restaura desde la semilla del POS.
          </p>
        ) : null}
      </div>
    );
  }

  const imprimirResumen = () => {
    window.print();
  };

  return (
    <div className="procesos-root">
      <header style={{ marginBottom: '0.85rem' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center', justifyContent: 'space-between' }}>
          <h2 style={{ margin: 0, color: 'var(--brand-blue)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Icon name="file" size={22} />
            Procesos
          </h2>
          {esAdmin ? (
            <button
              type="button"
              className={modoAdmin ? 'btn btn-gold btn-sm' : 'btn btn-ghost btn-sm'}
              onClick={() => setModoAdmin((v) => !v)}
            >
              {modoAdmin ? 'Salir de administrar' : 'Administrar'}
            </button>
          ) : null}
        </div>
        <p className="muted" style={{ margin: '0.35rem 0 0', fontSize: '0.9rem' }}>
          Piezas cortas adaptadas al POS. El documento completo es para imprimir.
          {!esAdmin ? ' Solo administradores pueden editar o eliminar procesos.' : null}
        </p>
        {aviso ? (
          <p style={{ margin: '0.4rem 0 0', fontSize: '0.85rem', color: 'var(--brand-blue)' }}>{aviso}</p>
        ) : null}
      </header>

      {lista.length > 1 || (esAdmin && modoAdmin) ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', marginBottom: '0.75rem' }}>
          {lista.map((p) => (
            <button
              key={p.id}
              type="button"
              className={p.id === proceso.id ? 'btn btn-primary btn-sm' : 'btn btn-ghost btn-sm'}
              style={p._oculto ? { opacity: 0.55, textDecoration: 'line-through' } : undefined}
              onClick={() => {
                setProcesoId(p.id);
                setPiezaAbierta(null);
                setEditPieza(null);
                setEditMeta(false);
              }}
            >
              {p.codigo} · {p.titulo}
              {p._oculto ? ' (oculto)' : ''}
            </button>
          ))}
        </div>
      ) : null}

      {esAdmin && modoAdmin ? (
        <div
          className="card"
          style={{
            padding: '0.75rem 0.85rem',
            marginBottom: '0.75rem',
            border: '1px dashed rgba(212,175,55,0.55)',
            background: 'rgba(212,175,55,0.06)',
          }}
        >
          <strong style={{ fontSize: '0.88rem' }}>Panel administrador</strong>
          <p className="muted" style={{ margin: '0.25rem 0 0.55rem', fontSize: '0.8rem' }}>
            Ocultar = no lo ven en tienda. Editar cambia la pieza en la app (el .docx original no se altera).
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={guardando}
              onClick={() =>
                conAviso(
                  () => ocultarProceso(supabase, user, proceso.id, !proceso._oculto),
                  proceso._oculto ? 'Proceso visible otra vez.' : 'Proceso oculto para tienda.',
                )
              }
            >
              {proceso._oculto ? 'Mostrar en tienda' : 'Ocultar / eliminar de tienda'}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={guardando}
              onClick={() => {
                setEditMeta((v) => !v);
                setEditPieza(null);
              }}
            >
              {editMeta ? 'Cerrar edición cabecera' : 'Editar cabecera'}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={guardando}
              onClick={() =>
                conAviso(
                  () => restaurarProcesoSemilla(supabase, user, proceso.id),
                  'Restaurado al texto semilla del POS.',
                )
              }
            >
              Restaurar original
            </button>
          </div>
          {editMeta ? (
            <MetaEditor
              proceso={proceso}
              disabled={guardando}
              onSave={(campos) =>
                conAviso(
                  async () => {
                    await guardarMetaProceso(supabase, user, proceso.id, campos);
                    setEditMeta(false);
                  },
                  'Cabecera actualizada.',
                )
              }
            />
          ) : null}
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
          const editando = editPieza === pz.id;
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
                  {esAdmin && modoAdmin ? (
                    <div>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setEditPieza(editando ? null : pz.id)}
                      >
                        {editando ? 'Cerrar edición' : 'Editar esta pieza'}
                      </button>
                      {editando ? (
                        <PiezaEditor
                          pieza={pz}
                          disabled={guardando}
                          onSave={(campos) =>
                            conAviso(
                              async () => {
                                await guardarPiezaOverride(supabase, user, proceso.id, pz.id, campos);
                                setEditPieza(null);
                              },
                              'Pieza actualizada.',
                            )
                          }
                        />
                      ) : null}
                    </div>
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

function MetaEditor({ proceso, onSave, disabled }) {
  const [titulo, setTitulo] = useState(proceso.titulo || '');
  const [resumen, setResumen] = useState(proceso.resumen || '');
  const [intro, setIntro] = useState(proceso.intro || '');
  return (
    <div style={{ marginTop: '0.65rem', display: 'grid', gap: '0.4rem' }}>
      <label style={{ fontSize: '0.78rem' }}>
        Título
        <input className="input" value={titulo} onChange={(e) => setTitulo(e.target.value)} disabled={disabled} />
      </label>
      <label style={{ fontSize: '0.78rem' }}>
        Resumen
        <textarea className="input" rows={2} value={resumen} onChange={(e) => setResumen(e.target.value)} disabled={disabled} />
      </label>
      <label style={{ fontSize: '0.78rem' }}>
        Intro
        <textarea className="input" rows={3} value={intro} onChange={(e) => setIntro(e.target.value)} disabled={disabled} />
      </label>
      <button
        type="button"
        className="btn btn-primary btn-sm"
        disabled={disabled}
        onClick={() => onSave({ titulo, resumen, intro })}
      >
        Guardar cabecera
      </button>
    </div>
  );
}

function PiezaEditor({ pieza, onSave, disabled }) {
  const [titulo, setTitulo] = useState(pieza.titulo || '');
  const [clave, setClave] = useState(pieza.clave || '');
  const [responsable, setResponsable] = useState(pieza.responsable || '');
  const [ref, setRef] = useState(pieza.ref || '');
  const [bulletsText, setBulletsText] = useState((pieza.bullets || []).join('\n'));
  return (
    <div style={{ marginTop: '0.55rem', display: 'grid', gap: '0.4rem' }}>
      <label style={{ fontSize: '0.78rem' }}>
        Título
        <input className="input" value={titulo} onChange={(e) => setTitulo(e.target.value)} disabled={disabled} />
      </label>
      <label style={{ fontSize: '0.78rem' }}>
        Clave (lo importante)
        <input className="input" value={clave} onChange={(e) => setClave(e.target.value)} disabled={disabled} />
      </label>
      <label style={{ fontSize: '0.78rem' }}>
        Responsable
        <input className="input" value={responsable} onChange={(e) => setResponsable(e.target.value)} disabled={disabled} />
      </label>
      <label style={{ fontSize: '0.78rem' }}>
        Ref.
        <input className="input" value={ref} onChange={(e) => setRef(e.target.value)} disabled={disabled} />
      </label>
      <label style={{ fontSize: '0.78rem' }}>
        Bullets (una línea cada uno)
        <textarea className="input" rows={4} value={bulletsText} onChange={(e) => setBulletsText(e.target.value)} disabled={disabled} />
      </label>
      <button
        type="button"
        className="btn btn-primary btn-sm"
        disabled={disabled}
        onClick={() =>
          onSave({
            titulo,
            clave,
            responsable,
            ref: ref || null,
            bullets: bulletsText.split('\n').map((s) => s.trim()).filter(Boolean),
          })
        }
      >
        Guardar pieza
      </button>
    </div>
  );
}
