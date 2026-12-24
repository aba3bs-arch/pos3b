import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Icon from '../components/Icon.jsx';
import EstatusContratacionAdmin from '../components/EstatusContratacionAdmin.jsx';
import RevisionPostulacionModal from '../components/RevisionPostulacionModal.jsx';
import { etiquetaEtapaActual } from '../lib/contratacionEstatus.js';
import { esAdministradorPrincipal } from '../lib/adminPrincipal.js';
import {
  AVISO_FALTA_CONTRATACION,
  DOC_EVALUACION_CONTRATACION,
  ESTADOS_CONTRATACION,
  TIPOS_CONTRATACION,
  agregarSeguimientoContratacion,
  enviarABolsaDeTrabajo,
  etiquetaEstadoContratacion,
  etiquetaTipoContratacion,
  guardarVacantesAbiertasContratacion,
  leerVacantesAbiertasContratacion,
  listarAdminsParaRedirigir,
  listarSolicitudesContratacion,
  nombreCompletoAspirante,
  opcionesSucursalesContratacion,
  puedeGestionarContratacion,
  redirigirSolicitudContratacion,
  sucursalesInteresLabels,
  urlPortalContratacion,
  urlQrContratacion,
  formRhDesdeSolicitudContratacion,
  fotosChecadorDeSolicitud,
} from '../lib/contratacion.js';

/**
 * Bandeja de contratación: admin principal ve todo;
 * otros admins solo lo que les redirigieron.
 */
export default function Contratacion({ supabase, user, onNavigate }) {
  const esPrincipal = esAdministradorPrincipal(user);
  const puede = puedeGestionarContratacion(user);
  const [lista, setLista] = useState([]);
  const [aviso, setAviso] = useState('');
  const [error, setError] = useState('');
  const [filtroEstado, setFiltroEstado] = useState('todas');
  const [filtroTipo, setFiltroTipo] = useState('todas');
  const [sel, setSel] = useState(null);
  const [nota, setNota] = useState('');
  const [admins, setAdmins] = useState([]);
  const [adminDestinoId, setAdminDestinoId] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const [revisionAbierta, setRevisionAbierta] = useState(false);
  const [vacantesAbiertas, setVacantesAbiertas] = useState(() => leerVacantesAbiertasContratacion());
  const sucursalesOpts = useMemo(() => opcionesSucursalesContratacion(), []);
  /** Evita que un fetch viejo pise la selección actual al cambiar de aspirante. */
  const selIdRef = useRef(null);
  const cargarGenRef = useRef(0);
  selIdRef.current = sel?.id ?? null;

  const enlace = useMemo(
    () => urlPortalContratacion(undefined, { sucursales: vacantesAbiertas }),
    [vacantesAbiertas],
  );
  const qrUrl = useMemo(() => urlQrContratacion(`${enlace}&qr=1`), [enlace]);

  const toggleVacante = (id) => {
    setVacantesAbiertas((prev) => {
      const set = new Set(prev || []);
      if (set.has(id)) set.delete(id);
      else set.add(id);
      const next = [...set];
      guardarVacantesAbiertasContratacion(next);
      return next;
    });
  };

  const cargar = useCallback(async () => {
    if (!supabase || !puede) return;
    const gen = ++cargarGenRef.current;
    const res = await listarSolicitudesContratacion(supabase, user, {
      estado: filtroEstado,
      tipo: filtroTipo,
    });
    if (gen !== cargarGenRef.current) return;
    if (res.aviso) setAviso(res.aviso);
    if (res.error) setError(res.error);
    else setError('');
    setLista(res.data || []);
    const idActual = selIdRef.current;
    if (idActual) {
      const fresh = (res.data || []).find((r) => r.id === idActual);
      setSel(fresh || null);
    }
  }, [supabase, user, puede, filtroEstado, filtroTipo]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  useEffect(() => {
    if (!esPrincipal || !supabase) return;
    listarAdminsParaRedirigir(supabase, user).then((r) => setAdmins(r.data || []));
  }, [esPrincipal, supabase, user]);

  const copiarEnlace = async () => {
    try {
      await navigator.clipboard.writeText(enlace);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1600);
    } catch {
      prompt('Copia este enlace:', enlace);
    }
  };

  const guardarSeguimiento = async (estado = null) => {
    if (!sel) return;
    setGuardando(true);
    try {
      const res = await agregarSeguimientoContratacion(supabase, sel, user, nota, estado);
      if (!res.ok) return alert(res.error);
      setNota('');
      await cargar();
      if (res.solicitud) setSel(res.solicitud);
    } finally {
      setGuardando(false);
    }
  };

  const redirigir = async () => {
    if (!sel || !adminDestinoId) return alert('Elige un administrador.');
    const dest = admins.find((a) => String(a.id) === String(adminDestinoId));
    if (!dest) return alert('Administrador no encontrado.');
    setGuardando(true);
    try {
      const res = await redirigirSolicitudContratacion(supabase, sel, user, dest, nota || `Redirigida a ${dest.nombre}`);
      if (!res.ok) return alert(res.error);
      setNota('');
      setAdminDestinoId('');
      await cargar();
      if (res.solicitud) setSel(res.solicitud);
    } finally {
      setGuardando(false);
    }
  };

  const aBolsa = async () => {
    if (!sel) return;
    setGuardando(true);
    try {
      const res = await enviarABolsaDeTrabajo(supabase, sel, user, nota || 'Enviado a bolsa de trabajo');
      if (!res.ok) return alert(res.error);
      setNota('');
      await cargar();
      if (res.solicitud) setSel(res.solicitud);
    } finally {
      setGuardando(false);
    }
  };

  if (!puede) {
    return (
      <div>
        <p className="muted">Solo administradores pueden abrir Contratación.</p>
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'flex-start', marginBottom: '1rem' }}>
        <div style={{ flex: '1 1 220px' }}>
          <h2 style={{ margin: '0 0 0.35rem' }}>Contratación</h2>
          <p className="muted" style={{ margin: 0, fontSize: '0.85rem' }}>
            {esPrincipal
              ? 'Tu bandeja personal de aspirantes. Da seguimiento o redirige a otro admin.'
              : 'Postulaciones que el admin principal te asignó.'}
          </p>
        </div>
      </div>

      {esPrincipal && (
        <div
          className="card"
          style={{
            padding: '0.85rem',
            marginBottom: '1rem',
            display: 'flex',
            flexWrap: 'wrap',
            gap: '1rem',
            alignItems: 'center',
          }}
        >
          <div style={{ flex: '1 1 200px' }}>
            <strong style={{ display: 'block', marginBottom: '0.35rem' }}>Enlace / QR para aspirantes</strong>
            <p className="muted" style={{ margin: '0 0 0.45rem', fontSize: '0.82rem' }}>
              Marca las tiendas con <strong>vacante abierta</strong>. El portal solo mostrará esas
              (con enlace a Maps). Las demás quedan ocultas.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginBottom: '0.55rem' }}>
              {sucursalesOpts.map((s) => {
                const on = vacantesAbiertas.includes(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    className={`btn btn-sm ${on ? 'btn-gold' : 'btn-ghost'}`}
                    onClick={() => toggleVacante(s.id)}
                  >
                    {s.label}{on ? ' · vacante' : ''}
                  </button>
                );
              })}
            </div>
            <p className="muted" style={{ margin: '0 0 0.45rem', fontSize: '0.78rem' }}>
              {vacantesAbiertas.length
                ? `${vacantesAbiertas.length} vacante(s) en el enlace. Copia o imprime el QR actualizado.`
                : 'Sin vacantes marcadas: el aspirante no verá tiendas. Marca al menos una.'}
            </p>
            <code style={{ fontSize: '0.78rem', wordBreak: 'break-all' }}>{enlace}</code>
            <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.5rem', flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-gold btn-sm" onClick={copiarEnlace} disabled={!vacantesAbiertas.length}>
                {copiado ? 'Copiado' : 'Copiar enlace'}
              </button>
              <a className="btn btn-ghost btn-sm" href={enlace} target="_blank" rel="noreferrer">
                Abrir portal
              </a>
            </div>
          </div>
          <img
            src={qrUrl}
            alt="QR postulación"
            width={120}
            height={120}
            style={{ borderRadius: 8, background: '#fff', border: '1px solid var(--border, #ddd)' }}
          />
        </div>
      )}

      {(aviso || error) && (
        <p style={{ color: error ? 'var(--danger, #b91c1c)' : 'inherit' }} className="muted">
          {error || aviso || AVISO_FALTA_CONTRATACION}
        </p>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}>
        <select className="input" value={filtroEstado} onChange={(e) => setFiltroEstado(e.target.value)} style={{ width: 'auto' }}>
          <option value="todas">Todos los estados</option>
          {ESTADOS_CONTRATACION.map((e) => (
            <option key={e.id} value={e.id}>{e.label}</option>
          ))}
        </select>
        <select className="input" value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value)} style={{ width: 'auto' }}>
          <option value="todas">Planta y CT</option>
          {TIPOS_CONTRATACION.map((t) => (
            <option key={t.id} value={t.id}>{t.label}</option>
          ))}
        </select>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => void cargar()}>
          <Icon name="refresh" size={14} /> Actualizar
        </button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(220px, 1fr) minmax(280px, 1.4fr)', gap: '0.75rem' }}>
        <div className="card" style={{ padding: 0, maxHeight: '70vh', overflow: 'auto' }}>
          {!lista.length && (
            <p className="muted" style={{ padding: '0.85rem' }}>Sin postulaciones en este filtro.</p>
          )}
          {lista.map((row) => {
            const activo = sel?.id === row.id;
            return (
              <button
                key={row.id}
                type="button"
                onClick={() => {
                  setRevisionAbierta(false);
                  setSel(row);
                }}
                style={{
                  display: 'block',
                  width: '100%',
                  textAlign: 'left',
                  padding: '0.7rem 0.85rem',
                  border: 'none',
                  borderBottom: '1px solid var(--border, #eee)',
                  background: activo ? 'rgba(212,175,55,0.12)' : 'transparent',
                  cursor: 'pointer',
                }}
              >
                <strong style={{ display: 'block' }}>{nombreCompletoAspirante(row)}</strong>
                <span className="muted" style={{ fontSize: '0.78rem' }}>
                  {etiquetaTipoContratacion(row.tipo)} · {etiquetaEstadoContratacion(row.estado)}
                  {` · ${etiquetaEtapaActual(row)}`}
                  {row.edad != null ? ` · ${row.edad} años` : ''}
                  {row.evaluacion_pct != null ? ` · ${row.evaluacion_pct}%` : ''}
                </span>
              </button>
            );
          })}
        </div>

        <div className="card" style={{ padding: '0.85rem' }}>
          {!sel ? (
            <p className="muted">Selecciona una postulación.</p>
          ) : (
            <div style={{ display: 'grid', gap: '0.55rem' }}>
              <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-start' }}>
                {fotosChecadorDeSolicitud(sel).length > 0 && (
                  <div style={{ display: 'flex', gap: '0.35rem', flexShrink: 0 }}>
                    {fotosChecadorDeSolicitud(sel).map((f, i) => (
                      <img
                        key={i}
                        src={f}
                        alt={`Foto ${i + 1}`}
                        title={`Foto ${i + 1} para checador`}
                        width={72}
                        height={96}
                        style={{
                          objectFit: 'cover',
                          borderRadius: 8,
                          border: '1px solid var(--border, #ddd)',
                          background: '#f3f4f6',
                        }}
                      />
                    ))}
                  </div>
                )}
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', alignItems: 'flex-start', justifyContent: 'space-between' }}>
                    <div style={{ minWidth: 0 }}>
                      <h3 style={{ margin: 0 }}>{nombreCompletoAspirante(sel)}</h3>
                      <p className="muted" style={{ margin: '0.25rem 0 0', fontSize: '0.85rem' }}>
                        {etiquetaTipoContratacion(sel.tipo)} · {etiquetaEstadoContratacion(sel.estado)}
                        {sel.asignado_a_nombre ? ` · Asignado: ${sel.asignado_a_nombre}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-gold btn-sm"
                      title="Lee la postulación completa, perfil laboral y evaluación FA3B-003"
                      onClick={() => setRevisionAbierta(true)}
                    >
                      <Icon name="file" size={14} /> Revisión
                    </button>
                  </div>
                </div>
              </div>

              <dl style={{ margin: 0, display: 'grid', gap: '0.35rem', fontSize: '0.88rem' }}>
                <div><strong>Tel:</strong> {sel.telefono}{sel.telefono_alt ? ` / ${sel.telefono_alt}` : ''}</div>
                {sel.email && <div><strong>Email:</strong> {sel.email}</div>}
                <div><strong>Dirección:</strong> {[sel.direccion, sel.colonia, sel.ciudad, sel.estado_mx, sel.cp].filter(Boolean).join(', ')}</div>
                <div><strong>Estudios:</strong> {sel.grado_estudios}{sel.carrera ? ` · ${sel.carrera}` : ''}</div>
                <div><strong>Experiencia:</strong> {sel.anios_experiencia || 0} años — {sel.experiencia || '—'}</div>
                {sel.puestos_anteriores && <div><strong>Puestos:</strong> {sel.puestos_anteriores}</div>}
                <div><strong>Turno:</strong> {sel.disponibilidad_turno}</div>
                <div><strong>Sucursales:</strong> {sucursalesInteresLabels(sel.sucursales_interes)}</div>
                <div>
                  <strong>Extras:</strong>{' '}
                  {[
                    sel.disponibilidad_inmediata ? 'inmediata' : null,
                    sel.tiene_transporte ? 'transporte' : null,
                    sel.licencia_conducir ? 'licencia' : null,
                    sel.expectativa_sueldo ? `sueldo ${sel.expectativa_sueldo}` : null,
                  ].filter(Boolean).join(' · ') || '—'}
                </div>
                {sel.motivacion && <div><strong>Motivación:</strong> {sel.motivacion}</div>}
                {sel.referencias && <div><strong>Referencias:</strong> {sel.referencias}</div>}
                {sel.curp && <div><strong>CURP:</strong> {sel.curp}</div>}
                {sel.acepta_privacidad != null && (
                  <div>
                    <strong>Privacidad:</strong>{' '}
                    {sel.acepta_privacidad
                      ? `Aceptada${sel.privacidad_aceptada_at ? ` · ${new Date(sel.privacidad_aceptada_at).toLocaleString('es-MX')}` : ''}`
                      : 'No aceptada'}
                  </div>
                )}
              </dl>

              {(sel.evaluacion_pct != null || sel.evaluacion) && (
                <div
                  style={{
                    padding: '0.65rem',
                    borderRadius: 8,
                    background: sel.evaluacion_califica ? 'rgba(34,197,94,0.08)' : 'rgba(185,28,28,0.06)',
                    border: '1px solid var(--border, #eee)',
                    fontSize: '0.85rem',
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: '0.45rem',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <div style={{ minWidth: 0, flex: '1 1 180px' }}>
                    <strong>{DOC_EVALUACION_CONTRATACION}:</strong>{' '}
                    {sel.evaluacion_pct != null ? `${sel.evaluacion_pct}%` : '—'}
                    {' · '}
                    {sel.evaluacion_califica ? 'Califica' : 'No califica'}
                    {sel.evaluacion?.primeras5_todas_mal ? ' · primeras 5 mal' : ''}
                    {sel.evaluacion?.primeras5_correctas != null
                      ? ` · primeras 5: ${sel.evaluacion.primeras5_correctas}/5`
                      : ''}
                    {sel.evaluacion?.motivo ? (
                      <div className="muted" style={{ marginTop: '0.25rem', fontSize: '0.8rem' }}>{sel.evaluacion.motivo}</div>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setRevisionAbierta(true)}
                  >
                    Ver evaluación completa
                  </button>
                </div>
              )}

              {sel.perfil_laboral && typeof sel.perfil_laboral === 'object' && (
                <div style={{ fontSize: '0.85rem' }}>
                  <strong>Perfil laboral:</strong>{' '}
                  {sel.perfil_laboral.cumple === false
                    ? `No cumple${Array.isArray(sel.perfil_laboral.fallos) && sel.perfil_laboral.fallos[0] ? ` — ${sel.perfil_laboral.fallos[0]}` : ''}`
                    : sel.perfil_laboral.cumple
                      ? 'Cumple'
                      : '—'}
                  <ul style={{ margin: '0.35rem 0 0', paddingLeft: '1.1rem', fontSize: '0.8rem' }} className="muted">
                    <li>Horario: {sel.perfil_laboral.disponibilidad_horario ? 'sí' : 'no'}</li>
                    <li>Celular: {sel.perfil_laboral.tiene_celular ? 'sí' : 'no'}</li>
                    <li>Casado(a): {sel.perfil_laboral.casado ? 'sí' : 'no'}
                      {sel.perfil_laboral.casado ? ` · deberes OK: ${sel.perfil_laboral.deberes_permiten_turno ? 'sí' : 'no'}` : ''}
                    </li>
                    <li>Sin drogas: {sel.perfil_laboral.sin_drogas ? 'sí' : 'no'}</li>
                    <li>Sin juego: {sel.perfil_laboral.sin_vicio_juego ? 'sí' : 'no'}</li>
                    <li>Fin de semana: {sel.perfil_laboral.dispuesto_fin_semana ? 'sí' : 'no'}</li>
                    <li>Computadora: {sel.perfil_laboral.sabe_computadora ? 'sí' : 'no'}</li>
                    {sel.perfil_laboral.permiso_padres != null && (
                      <li>Permiso padres: {sel.perfil_laboral.permiso_padres ? 'sí' : 'no'}</li>
                    )}
                  </ul>
                </div>
              )}

              {Array.isArray(sel.seguimiento) && sel.seguimiento.length > 0 && (
                <div>
                  <strong style={{ fontSize: '0.85rem' }}>Seguimiento</strong>
                  <ul style={{ margin: '0.35rem 0 0', paddingLeft: '1.1rem', fontSize: '0.82rem' }}>
                    {[...sel.seguimiento].reverse().map((s, i) => (
                      <li key={`${s.at}-${i}`}>
                        <span className="muted">{s.at ? new Date(s.at).toLocaleString('es-MX') : ''}</span>
                        {' · '}{s.por}{s.estado ? ` (${etiquetaEstadoContratacion(s.estado)})` : ''}
                        {s.texto ? `: ${s.texto}` : ''}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <label className="muted" style={{ fontSize: '0.85rem' }}>
                Nota de seguimiento
                <textarea
                  className="input"
                  rows={2}
                  value={nota}
                  onChange={(e) => setNota(e.target.value)}
                  style={{ marginTop: '0.3rem', resize: 'vertical' }}
                />
              </label>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                <button type="button" className="btn btn-gold btn-sm" disabled={guardando} onClick={() => void guardarSeguimiento()}>
                  Guardar seguimiento
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={guardando || sel.estado === 'bolsa_de_trabajo'}
                  title={sel.evaluacion_califica === false ? 'Solo si la evaluación califica' : 'Prospecto calificado'}
                  onClick={() => void aBolsa()}
                >
                  Bolsa de trabajo
                </button>
                <button type="button" className="btn btn-ghost btn-sm" disabled={guardando} onClick={() => void guardarSeguimiento('entrevista')}>
                  Marcar entrevista
                </button>
                <button type="button" className="btn btn-ghost btn-sm" disabled={guardando} onClick={() => void guardarSeguimiento('aceptada')}>
                  Aceptar
                </button>
                <button type="button" className="btn btn-ghost btn-sm" disabled={guardando} onClick={() => void guardarSeguimiento('rechazada')}>
                  Rechazar
                </button>
                <button type="button" className="btn btn-ghost btn-sm" disabled={guardando} onClick={() => void guardarSeguimiento('no_califica')}>
                  No califica
                </button>
                {typeof onNavigate === 'function' && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={guardando}
                    title="Abre RH ABA3B → Alta de empleado con los datos de esta solicitud"
                    onClick={() => {
                      const alta = formRhDesdeSolicitudContratacion(sel);
                      if (!alta?.nombre) return alert('La solicitud no tiene nombre para el alta.');
                      if (sel.estado !== 'aceptada') {
                        const ok = confirm(
                          'Esta solicitud aún no está marcada como aceptada.\n\n¿Abrir igual el alta en RH ABA3B con estos datos?',
                        );
                        if (!ok) return;
                      }
                      onNavigate('RH ABA3B', { alta });
                    }}
                  >
                    Dar de alta en RH ABA3B
                  </button>
                )}
              </div>

              <div style={{ borderTop: '1px solid var(--border, #eee)', paddingTop: '0.65rem', marginTop: '0.25rem' }}>
                <EstatusContratacionAdmin
                  supabase={supabase}
                  user={user}
                  solicitud={sel}
                  onCambio={(fila) => {
                    setSel(fila);
                    setLista((prev) => prev.map((r) => (r.id === fila.id ? fila : r)));
                  }}
                  onEliminada={() => {
                    setLista((prev) => prev.filter((r) => r.id !== sel.id));
                    setSel(null);
                  }}
                />
              </div>

              {esPrincipal && (
                <div style={{ borderTop: '1px solid var(--border, #eee)', paddingTop: '0.65rem', marginTop: '0.25rem' }}>
                  <strong style={{ fontSize: '0.85rem' }}>Redirigir a otro admin</strong>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginTop: '0.4rem' }}>
                    <select
                      className="input"
                      value={adminDestinoId}
                      onChange={(e) => setAdminDestinoId(e.target.value)}
                      style={{ width: 'auto', minWidth: 160 }}
                    >
                      <option value="">Elegir admin…</option>
                      {admins.map((a) => (
                        <option key={a.id} value={a.id}>{a.nombre}</option>
                      ))}
                    </select>
                    <button type="button" className="btn btn-ghost btn-sm" disabled={guardando || !adminDestinoId} onClick={() => void redirigir()}>
                      Redirigir
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <RevisionPostulacionModal
        abierto={revisionAbierta && Boolean(sel)}
        solicitud={sel}
        onCerrar={() => setRevisionAbierta(false)}
      />
    </div>
  );
}
