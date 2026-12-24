import React, { useEffect } from 'react';
import { VentanaFlotante } from './PortalFlotante.jsx';
import {
  DOC_EVALUACION_CONTRATACION,
  PERFIL_LABORAL_ITEMS,
  detalleRevisionEvaluacion,
  etiquetaEstadoContratacion,
  etiquetaTipoContratacion,
  fotosChecadorDeSolicitud,
  nombreCompletoAspirante,
  sucursalesInteresLabels,
} from '../lib/contratacion.js';
import { etiquetaEtapaActual } from '../lib/contratacionEstatus.js';

function siNo(v) {
  if (v === true) return 'Sí';
  if (v === false) return 'No';
  return '—';
}

function Seccion({ titulo, children }) {
  return (
    <section style={{ marginTop: '1rem' }}>
      <h4 style={{ margin: '0 0 0.45rem', fontSize: '0.95rem', color: 'var(--brand-blue, #1e3a5f)' }}>
        {titulo}
      </h4>
      {children}
    </section>
  );
}

/**
 * Modal de revisión: postulación completa + perfil laboral + FA3B-003 pregunta por pregunta.
 */
export default function RevisionPostulacionModal({ abierto, solicitud, onCerrar }) {
  useEffect(() => {
    if (!abierto) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onCerrar?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [abierto, onCerrar]);

  if (!solicitud) return null;

  const nombre = nombreCompletoAspirante(solicitud);
  const evalRev = detalleRevisionEvaluacion(solicitud);
  const perfil = solicitud.perfil_laboral && typeof solicitud.perfil_laboral === 'object'
    ? solicitud.perfil_laboral
    : null;

  return (
    <VentanaFlotante
      abierto={abierto}
      onClose={onCerrar}
      labelledBy="revision-postulacion-titulo"
      panelClassName="card ventana-flotante-panel"
      panelStyle={{ width: 'min(820px, 100%)', maxHeight: 'min(92vh, 880px)', padding: '1rem 1.1rem 1.15rem' }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem', alignItems: 'flex-start' }}>
        <div style={{ minWidth: 0 }}>
          <p className="muted" style={{ margin: 0, fontSize: '0.75rem', fontWeight: 700, letterSpacing: 0.3 }}>
            Revisión de postulación
          </p>
          <h2 id="revision-postulacion-titulo" style={{ margin: '0.2rem 0 0', fontSize: '1.2rem' }}>
            {nombre}
          </h2>
          <p className="muted" style={{ margin: '0.3rem 0 0', fontSize: '0.82rem' }}>
            {etiquetaTipoContratacion(solicitud.tipo)} · {etiquetaEstadoContratacion(solicitud.estado)}
            {` · ${etiquetaEtapaActual(solicitud)}`}
            {solicitud.asignado_a_nombre ? ` · Asignado: ${solicitud.asignado_a_nombre}` : ''}
          </p>
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={onCerrar}
          style={{ flexShrink: 0 }}
        >
          Cerrar
        </button>
      </div>

      <div style={{ display: 'flex', gap: '0.85rem', alignItems: 'flex-start', marginTop: '0.85rem' }}>
        {fotosChecadorDeSolicitud(solicitud).length > 0 && (
          <div style={{ display: 'grid', gap: '0.35rem', flexShrink: 0 }}>
            {fotosChecadorDeSolicitud(solicitud).map((f, i) => (
              <img
                key={i}
                src={f}
                alt={`Foto ${i + 1}`}
                title={`Foto ${i + 1} para checador`}
                width={88}
                height={118}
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
        <dl style={{ margin: 0, display: 'grid', gap: '0.3rem', fontSize: '0.86rem', minWidth: 0 }}>
          <div><strong>Tel:</strong> {solicitud.telefono}{solicitud.telefono_alt ? ` / ${solicitud.telefono_alt}` : ''}</div>
          {solicitud.email && <div><strong>Email:</strong> {solicitud.email}</div>}
          <div>
            <strong>Dirección:</strong>{' '}
            {[solicitud.direccion, solicitud.colonia, solicitud.ciudad, solicitud.estado_mx, solicitud.cp]
              .filter(Boolean)
              .join(', ') || '—'}
          </div>
          {solicitud.edad != null && <div><strong>Edad:</strong> {solicitud.edad} años</div>}
          {solicitud.fecha_nacimiento && <div><strong>Nacimiento:</strong> {solicitud.fecha_nacimiento}</div>}
          {solicitud.curp && <div><strong>CURP:</strong> {solicitud.curp}</div>}
        </dl>
      </div>

      <Seccion titulo="Datos laborales y disponibilidad">
        <dl style={{ margin: 0, display: 'grid', gap: '0.3rem', fontSize: '0.86rem' }}>
          <div>
            <strong>Estudios:</strong> {solicitud.grado_estudios || '—'}
            {solicitud.carrera ? ` · ${solicitud.carrera}` : ''}
          </div>
          <div>
            <strong>Experiencia:</strong> {solicitud.anios_experiencia || 0} años — {solicitud.experiencia || '—'}
          </div>
          {solicitud.puestos_anteriores && (
            <div><strong>Puestos:</strong> {solicitud.puestos_anteriores}</div>
          )}
          <div><strong>Turno:</strong> {solicitud.disponibilidad_turno || '—'}</div>
          <div><strong>Sucursales:</strong> {sucursalesInteresLabels(solicitud.sucursales_interes)}</div>
          <div>
            <strong>Extras:</strong>{' '}
            {[
              solicitud.disponibilidad_inmediata ? 'inmediata' : null,
              solicitud.tiene_transporte ? 'transporte' : null,
              solicitud.licencia_conducir ? 'licencia' : null,
              solicitud.expectativa_sueldo ? `sueldo ${solicitud.expectativa_sueldo}` : null,
            ].filter(Boolean).join(' · ') || '—'}
          </div>
          {solicitud.motivacion && <div><strong>Motivación:</strong> {solicitud.motivacion}</div>}
          {solicitud.referencias && <div><strong>Referencias:</strong> {solicitud.referencias}</div>}
          {solicitud.acepta_privacidad != null && (
            <div>
              <strong>Privacidad:</strong>{' '}
              {solicitud.acepta_privacidad
                ? `Aceptada${solicitud.privacidad_aceptada_at ? ` · ${new Date(solicitud.privacidad_aceptada_at).toLocaleString('es-MX')}` : ''}`
                : 'No aceptada'}
            </div>
          )}
          {solicitud.created_at && (
            <div className="muted">
              Enviada: {new Date(solicitud.created_at).toLocaleString('es-MX')}
            </div>
          )}
        </dl>
      </Seccion>

      <Seccion titulo="Perfil laboral">
        {!perfil ? (
          <p className="muted" style={{ margin: 0, fontSize: '0.85rem' }}>Sin checklist de perfil laboral.</p>
        ) : (
          <>
            <p style={{ margin: '0 0 0.45rem', fontSize: '0.85rem' }}>
              <strong>Resultado:</strong>{' '}
              {perfil.cumple === false
                ? `No cumple${Array.isArray(perfil.fallos) && perfil.fallos[0] ? ` — ${perfil.fallos[0]}` : ''}`
                : perfil.cumple
                  ? 'Cumple'
                  : '—'}
            </p>
            <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.84rem', display: 'grid', gap: '0.25rem' }}>
              {PERFIL_LABORAL_ITEMS.map((item) => {
                const val = perfil[item.id];
                if (val == null && item.id === 'permiso_padres') return null;
                if (val == null && item.id === 'deberes_permiten_turno' && !perfil.casado) return null;
                return (
                  <li key={item.id}>
                    <span className="muted">{item.label}</span>
                    {' · '}
                    <strong style={{ color: val === false ? 'var(--danger, #b91c1c)' : 'inherit' }}>
                      {siNo(val)}
                    </strong>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Seccion>

      <Seccion titulo={`Evaluación ${DOC_EVALUACION_CONTRATACION}`}>
        {evalRev.sinDatos ? (
          <p className="muted" style={{ margin: 0, fontSize: '0.85rem' }}>
            Esta postulación no tiene evaluación registrada.
          </p>
        ) : (
          <>
            <div
              style={{
                padding: '0.65rem',
                borderRadius: 8,
                background: evalRev.califica ? 'rgba(34,197,94,0.08)' : 'rgba(185,28,28,0.06)',
                border: '1px solid var(--border, #eee)',
                fontSize: '0.85rem',
                marginBottom: '0.65rem',
              }}
            >
              <strong>
                {evalRev.pct != null ? `${evalRev.pct}%` : '—'}
              </strong>
              {' · '}
              {evalRev.califica ? 'Califica' : 'No califica'}
              {evalRev.correctas != null && evalRev.total != null
                ? ` · ${evalRev.correctas}/${evalRev.total} correctas`
                : ''}
              {evalRev.primeras5_correctas != null
                ? ` · primeras 5: ${evalRev.primeras5_correctas}/5`
                : ''}
              {evalRev.primeras5_todas_mal ? ' · primeras 5 mal' : ''}
              {evalRev.motivo ? (
                <div className="muted" style={{ marginTop: '0.25rem', fontSize: '0.8rem' }}>
                  {evalRev.motivo}
                </div>
              ) : null}
            </div>

            {evalRev.sinRespuestas ? (
              <p className="muted" style={{ margin: 0, fontSize: '0.85rem' }}>
                Solo hay resumen de calificación; no se guardaron las respuestas pregunta por pregunta.
              </p>
            ) : (
              <div style={{ display: 'grid', gap: '0.85rem' }}>
                {evalRev.secciones.map((sec) => (
                  <div key={sec.id}>
                    <strong style={{ display: 'block', fontSize: '0.84rem', marginBottom: '0.35rem' }}>
                      {sec.titulo}
                      {sec.gate ? ' (filtro)' : ''}
                    </strong>
                    <ol style={{ margin: 0, paddingLeft: '1.15rem', display: 'grid', gap: '0.45rem', fontSize: '0.82rem' }}>
                      {sec.items.map((it) => (
                        <li key={it.id}>
                          <div>{it.texto}</div>
                          <div style={{ marginTop: '0.15rem' }}>
                            <span className="muted">Respuesta:</span>{' '}
                            <strong
                              style={{
                                color: it.ok ? 'var(--success, #15803d)' : 'var(--danger, #b91c1c)',
                              }}
                            >
                              {it.respuestaTexto}
                            </strong>
                            {' · '}
                            <span className="muted">{it.ok ? 'Correcta' : 'Incorrecta / no preferida'}</span>
                          </div>
                        </li>
                      ))}
                    </ol>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </Seccion>

      {Array.isArray(solicitud.seguimiento) && solicitud.seguimiento.length > 0 && (
        <Seccion titulo="Seguimiento">
          <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.82rem' }}>
            {[...solicitud.seguimiento].reverse().map((s, i) => (
              <li key={`${s.at}-${i}`}>
                <span className="muted">{s.at ? new Date(s.at).toLocaleString('es-MX') : ''}</span>
                {' · '}{s.por}{s.estado ? ` (${etiquetaEstadoContratacion(s.estado)})` : ''}
                {s.texto ? `: ${s.texto}` : ''}
              </li>
            ))}
          </ul>
        </Seccion>
      )}

      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1.1rem' }}>
        <button type="button" className="btn btn-gold btn-sm" onClick={onCerrar}>
          Cerrar revisión
        </button>
      </div>
    </VentanaFlotante>
  );
}
