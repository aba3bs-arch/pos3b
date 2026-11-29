import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import BrandLogo from '../components/BrandLogo.jsx';
import PortalFlotante from '../components/PortalFlotante.jsx';
import ContratacionEstatus from './ContratacionEstatus.jsx';
import { esModoConsultaEstatus, urlEstatusContratacion } from '../lib/contratacionEstatus.js';
import { leerNombreNegocio } from '../lib/branding.js';
import { leerImagenProductoComoDataUrl } from '../lib/imagenProducto.js';
import {
  DISPONIBILIDAD_TURNO,
  DOC_EVALUACION_CONTRATACION,
  EDAD_MAYORIA,
  EDAD_MIN_CUBRE,
  EVALUACION_MIN_PCT,
  EVALUACION_SEGUNDOS_POR_PREGUNTA,
  FORM_CONTRATACION_VACIO,
  GRADOS_ESTUDIOS,
  NOTA_HONESTIDAD_EVALUACION,
  AVISO_PRIVACIDAD_CONTRATACION,
  TEXTO_CASILLA_PRIVACIDAD,
  TIPOS_CONTRATACION,
  edadEfectivaAspirante,
  enviarSolicitudContratacion,
  listarPreguntasEvaluacionFa3b003,
  leerSucursalVacanteDesdeUrl,
  leerSucursalesVacanteDesdeUrl,
  mensajeGraciasPostulacion,
  opcionesSucursalesContratacion,
  textoSucursalVacante,
  validarAceptacionPrivacidad,
  validarFiltroInicial,
  validarFotoAspirante,
  validarFormularioContratacion,
  validarPerfilLaboral,
  validarRespuestasEvaluacion,
} from '../lib/contratacion.js';

function formatoMmSs(segundos) {
  const s = Math.max(0, Math.floor(Number(segundos) || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

/**
 * Portal público de postulación (enlace / QR).
 * Pasos: tipo/edad/colonia → datos → foto → perfil laboral → evaluación FA3B-003 → ok
 */
export default function ContratacionPublica({ supabase }) {
  if (esModoConsultaEstatus()) return <ContratacionEstatus supabase={supabase} />;
  return <FormularioPostulacion supabase={supabase} />;
}

function FormularioPostulacion({ supabase }) {
  const brand = leerNombreNegocio();
  const vacantesUrl = useMemo(() => leerSucursalesVacanteDesdeUrl(), []);
  const sucursalVacante = useMemo(
    () => vacantesUrl[0] || leerSucursalVacanteDesdeUrl(),
    [vacantesUrl],
  );
  const sucursalVacanteLabel = useMemo(
    () => (vacantesUrl.length > 1
      ? vacantesUrl.map((id) => textoSucursalVacante(id)).filter(Boolean).join(', ')
      : textoSucursalVacante(sucursalVacante)),
    [vacantesUrl, sucursalVacante],
  );
  const [paso, setPaso] = useState(1);
  const [form, setForm] = useState({
    ...FORM_CONTRATACION_VACIO,
    perfil_laboral: { ...FORM_CONTRATACION_VACIO.perfil_laboral },
    evaluacion_respuestas: {},
    sucursales_interes: vacantesUrl.length ? [...vacantesUrl] : [],
  });
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const [resultado, setResultado] = useState(null);
  const [fotoBusy, setFotoBusy] = useState(false);
  const [infoAbierta, setInfoAbierta] = useState(false);
  const [evalIdx, setEvalIdx] = useState(0);
  const [evalSegundos, setEvalSegundos] = useState(EVALUACION_SEGUNDOS_POR_PREGUNTA);
  const [evalListo, setEvalListo] = useState(false);
  const fileRef = useRef(null);
  const evalAvanceLock = useRef(false);
  const preguntasEval = useMemo(() => listarPreguntasEvaluacionFa3b003(), []);
  // Solo tiendas con vacante (las del enlace). Las demás se ocultan.
  const sucursales = useMemo(
    () => opcionesSucursalesContratacion({ ids: vacantesUrl }),
    [vacantesUrl],
  );

  useEffect(() => {
    if (!vacantesUrl.length) return;
    setForm((f) => {
      const set = new Set(f.sucursales_interes || []);
      let changed = false;
      for (const id of vacantesUrl) {
        if (!set.has(id)) {
          set.add(id);
          changed = true;
        }
      }
      // Quitar tiendas que ya no están en vacantes del enlace.
      for (const id of [...set]) {
        if (!vacantesUrl.includes(id)) {
          set.delete(id);
          changed = true;
        }
      }
      return changed ? { ...f, sucursales_interes: [...set] } : f;
    });
  }, [vacantesUrl]);

  const edadN = edadEfectivaAspirante(form);
  const esMenorCubre =
    form.tipo === 'cubre_turno' && edadN != null && edadN >= EDAD_MIN_CUBRE && edadN < EDAD_MAYORIA;

  const setCampo = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const setPerfil = (k, v) =>
    setForm((f) => ({
      ...f,
      perfil_laboral: { ...f.perfil_laboral, [k]: v },
    }));
  const setEval = (qid, v) =>
    setForm((f) => ({
      ...f,
      evaluacion_respuestas: { ...f.evaluacion_respuestas, [qid]: v },
    }));

  const iniciarEvaluacion = () => {
    setError('');
    const r = validarPerfilLaboral(form.perfil_laboral, { tipo: form.tipo, edad: edadEfectivaAspirante(form) });
    if (r.incompleto) {
      setError(r.error);
      return;
    }
    // Aunque no cumpla, dejamos enviar: el sistema marcará no_califica.
    setForm((f) => ({ ...f, evaluacion_respuestas: {} }));
    setEvalIdx(0);
    setEvalSegundos(EVALUACION_SEGUNDOS_POR_PREGUNTA);
    setEvalListo(false);
    evalAvanceLock.current = false;
    setPaso(5);
  };

  const avanzarEval = useCallback(() => {
    if (evalAvanceLock.current) return;
    evalAvanceLock.current = true;
    setEvalIdx((i) => {
      if (i >= preguntasEval.length - 1) {
        queueMicrotask(() => setEvalListo(true));
        return i;
      }
      return i + 1;
    });
    window.setTimeout(() => {
      evalAvanceLock.current = false;
    }, 40);
  }, [preguntasEval.length]);

  useEffect(() => {
    if (paso !== 5 || evalListo) return undefined;
    setEvalSegundos(EVALUACION_SEGUNDOS_POR_PREGUNTA);
    const started = Date.now();
    const id = window.setInterval(() => {
      const left = EVALUACION_SEGUNDOS_POR_PREGUNTA - Math.floor((Date.now() - started) / 1000);
      if (left <= 0) {
        setEvalSegundos(0);
        window.clearInterval(id);
        avanzarEval();
      } else {
        setEvalSegundos(left);
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [paso, evalListo, evalIdx, avanzarEval]);

  const toggleSucursal = (id) => {
    setForm((f) => {
      const set = new Set(f.sucursales_interes || []);
      if (set.has(id)) set.delete(id);
      else set.add(id);
      return { ...f, sucursales_interes: [...set] };
    });
  };

  const continuarFiltro = () => {
    setError('');
    const r = validarFiltroInicial(form);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    const priv = validarAceptacionPrivacidad(form);
    if (!priv.ok) {
      setError(priv.error);
      return;
    }
    if (r.edad != null) setCampo('edad', r.edad);
    setForm((f) => ({
      ...f,
      edad: r.edad != null ? r.edad : f.edad,
      privacidad_aceptada_at: f.privacidad_aceptada_at || new Date().toISOString(),
    }));
    setPaso(2);
  };

  const continuarDatos = () => {
    setError('');
    const r = validarFormularioContratacion(form);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    if (r.edad != null) setCampo('edad', r.edad);
    setPaso(3);
  };

  const continuarFoto = () => {
    setError('');
    const r = validarFotoAspirante(form.foto_url);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    setPaso(4);
  };

  const onElegirFoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setFotoBusy(true);
    try {
      const dataUrl = await leerImagenProductoComoDataUrl(file, { maxSide: 640, quality: 0.72 });
      setCampo('foto_url', dataUrl);
    } catch (err) {
      setError(err?.message || 'No se pudo procesar la foto.');
    } finally {
      setFotoBusy(false);
    }
  };

  const enviar = async () => {
    setError('');
    const ev = validarRespuestasEvaluacion(form.evaluacion_respuestas);
    if (!ev.ok) {
      setError(ev.error);
      return;
    }
    setEnviando(true);
    try {
      const origen = (() => {
        try {
          const q = new URLSearchParams(window.location.search);
          return q.get('qr') === '1' ? 'qr' : 'enlace';
        } catch {
          return 'enlace';
        }
      })();
      const res = await enviarSolicitudContratacion(supabase, form, { origen });
      if (!res.ok) {
        setError(res.error || 'No se pudo enviar.');
        return;
      }
      setResultado({
        estado: res.solicitud?.estado || res.decision?.estado,
        pct: res.solicitud?.evaluacion_pct,
        motivo: res.decision?.motivo,
        codigo: res.solicitud?.codigo_seguimiento || '',
        telefono: form.telefono,
      });
      setPaso(6);
    } finally {
      setEnviando(false);
    }
  };

  const SiNo = ({ value, onChange }) => (
    <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.35rem' }}>
      <button
        type="button"
        className={`btn btn-sm ${value === true ? 'btn-gold' : 'btn-ghost'}`}
        onClick={() => onChange(true)}
      >
        Sí
      </button>
      <button
        type="button"
        className={`btn btn-sm ${value === false ? 'btn-gold' : 'btn-ghost'}`}
        onClick={() => onChange(false)}
      >
        No
      </button>
    </div>
  );

  return (
    <div className="contratacion-publica" style={{ minHeight: '100vh', padding: '1.25rem', maxWidth: 560, margin: '0 auto' }}>
      <header style={{ textAlign: 'center', marginBottom: '1.25rem' }}>
        <BrandLogo alt={brand} maxHeight={72} style={{ margin: '0 auto' }} />
        <h1 style={{ margin: '0.65rem 0 0.25rem', fontSize: '1.35rem' }}>{brand}</h1>
        <p className="muted" style={{ margin: 0, fontSize: '0.9rem' }}>Postulación de empleo</p>
        {sucursalVacanteLabel && (
          <div
            role="status"
            style={{
              marginTop: '0.75rem',
              padding: '0.65rem 0.85rem',
              borderRadius: 10,
              background: 'rgba(212,175,55,0.14)',
              border: '1px solid rgba(212,175,55,0.45)',
              textAlign: 'left',
            }}
          >
            <strong style={{ display: 'block', fontSize: '0.82rem', marginBottom: '0.15rem' }}>
              {vacantesUrl.length > 1 ? 'Estamos ocupando en' : 'Estamos ocupando en'}
            </strong>
            <span style={{ fontSize: '1.02rem', fontWeight: 600 }}>{sucursalVacanteLabel}</span>
            <p className="muted" style={{ margin: '0.35rem 0 0', fontSize: '0.78rem' }}>
              {vacantesUrl.length > 1
                ? 'Estas son las sucursales con vacante abierta. Abajo puedes ver su ubicación.'
                : 'Esta vacante es para el área / sucursal indicada. Así sabes dónde te ocuparían.'}
            </p>
            {sucursales.some((s) => s.mapsUrl) && (
              <div style={{ marginTop: '0.45rem', display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                {sucursales.filter((s) => s.mapsUrl).map((s) => (
                  <a
                    key={s.id}
                    href={s.mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-ghost btn-sm"
                    style={{ fontSize: '0.78rem' }}
                  >
                    Ver ubicación · {s.label}
                  </a>
                ))}
              </div>
            )}
          </div>
        )}
        {!vacantesUrl.length && paso === 1 && (
          <p className="muted" style={{ margin: '0.5rem 0 0', fontSize: '0.8rem' }}>
            Este enlace no indica sucursales con vacante. Pide al administrador el QR actualizado.
          </p>
        )}
        {paso >= 1 && paso <= 5 && (
          <p className="muted" style={{ margin: '0.4rem 0 0', fontSize: '0.75rem' }}>
            Paso {paso} de 5
          </p>
        )}
      </header>

      {paso === 1 && (
        <section className="card" style={{ padding: '1rem', display: 'grid', gap: '0.85rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
            <h2 style={{ margin: 0, fontSize: '1.1rem' }}>¿Qué tipo de plaza buscas?</h2>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setInfoAbierta(true)}
              style={{ flexShrink: 0, fontWeight: 700, borderColor: 'var(--brand-gold, #d4af37)' }}
            >
              Información
            </button>
          </div>
          <div style={{ display: 'grid', gap: '0.5rem' }}>
            {TIPOS_CONTRATACION.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`btn ${form.tipo === t.id ? 'btn-gold' : 'btn-ghost'}`}
                style={{ textAlign: 'left', padding: '0.75rem' }}
                onClick={() => setCampo('tipo', t.id)}
              >
                <strong>{t.label}</strong>
                <div className="muted" style={{ fontSize: '0.8rem', marginTop: '0.2rem' }}>{t.desc}</div>
              </button>
            ))}
          </div>

          {form.tipo === 'planta' && (
            <div style={{ display: 'grid', gap: '0.5rem' }}>
              <p className="muted" style={{ margin: 0, fontSize: '0.85rem' }}>
                De planta requiere mayoría de edad ({EDAD_MAYORIA}+ años).
              </p>
              <label className="muted">
                Edad
                <input
                  className="input"
                  type="number"
                  min={EDAD_MAYORIA}
                  max={80}
                  value={form.edad}
                  onChange={(e) => setCampo('edad', e.target.value)}
                  style={{ marginTop: '0.35rem' }}
                />
              </label>
              <label className="muted">
                O fecha de nacimiento
                <input
                  className="input"
                  type="date"
                  value={form.fecha_nacimiento}
                  onChange={(e) => setCampo('fecha_nacimiento', e.target.value)}
                  style={{ marginTop: '0.35rem' }}
                />
              </label>
            </div>
          )}

          {form.tipo === 'cubre_turno' && (
            <div style={{ display: 'grid', gap: '0.5rem' }}>
              <p className="muted" style={{ margin: 0, fontSize: '0.85rem' }}>
                Cubre turno desde {EDAD_MIN_CUBRE} años. De {EDAD_MIN_CUBRE} a {EDAD_MAYORIA - 1} se requiere permiso de padres.
              </p>
              <label className="muted">
                Edad *
                <input
                  className="input"
                  type="number"
                  min={EDAD_MIN_CUBRE}
                  max={80}
                  value={form.edad}
                  onChange={(e) => setCampo('edad', e.target.value)}
                  style={{ marginTop: '0.35rem' }}
                />
              </label>
            </div>
          )}

          {form.tipo && (
            <div style={{ display: 'grid', gap: '0.35rem' }}>
              <label className="muted">
                Colonia donde vives *
                <input
                  className="input"
                  value={form.colonia}
                  onChange={(e) => setCampo('colonia', e.target.value)}
                  placeholder="Ej. Centro, Del Valle…"
                  style={{ marginTop: '0.35rem' }}
                  autoComplete="address-level2"
                  required
                />
              </label>
              <p className="muted" style={{ margin: 0, fontSize: '0.8rem' }}>
                La pedimos primero: si vives lejos de la tienda (transporte / tráfico), no podrás continuar y te ahorras llenar el resto.
              </p>
            </div>
          )}

          <aside
            style={{
              padding: '0.75rem',
              borderRadius: 8,
              background: 'var(--bg-muted, #f8fafc)',
              border: '1px solid var(--border, #ddd)',
              fontSize: '0.8rem',
              lineHeight: 1.45,
            }}
          >
            <strong style={{ display: 'block', marginBottom: '0.35rem' }}>Aviso de privacidad</strong>
            <p className="muted" style={{ margin: 0 }}>{AVISO_PRIVACIDAD_CONTRATACION}</p>
          </aside>

          <label
            style={{
              display: 'flex',
              gap: '0.55rem',
              alignItems: 'flex-start',
              fontSize: '0.85rem',
              lineHeight: 1.4,
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={form.acepta_privacidad === true}
              onChange={(e) => {
                const on = e.target.checked;
                setForm((f) => ({
                  ...f,
                  acepta_privacidad: on,
                  privacidad_aceptada_at: on ? (f.privacidad_aceptada_at || new Date().toISOString()) : null,
                }));
              }}
              style={{ marginTop: '0.2rem', flexShrink: 0 }}
            />
            <span>{TEXTO_CASILLA_PRIVACIDAD}</span>
          </label>

          {error && <p style={{ color: 'var(--danger, #b91c1c)', margin: 0, fontSize: '0.9rem' }}>{error}</p>}

          <button
            type="button"
            className="btn btn-gold"
            disabled={!form.tipo || !String(form.colonia || '').trim() || form.acepta_privacidad !== true}
            onClick={continuarFiltro}
          >
            Continuar
          </button>
        </section>
      )}

      {paso === 2 && (
        <section className="card" style={{ padding: '1rem', display: 'grid', gap: '0.75rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
            <h2 style={{ margin: 0, fontSize: '1.1rem' }}>Tus datos</h2>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPaso(1)}>← Tipo</button>
          </div>
          <p className="muted" style={{ margin: 0, fontSize: '0.82rem' }}>
            Postulas a: <strong>{TIPOS_CONTRATACION.find((t) => t.id === form.tipo)?.label}</strong>
            {' · '}Experiencia no es necesaria.
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
            <label className="muted">
              Nombre *
              <input className="input" value={form.nombre} onChange={(e) => setCampo('nombre', e.target.value)} style={{ marginTop: '0.3rem' }} />
            </label>
            <label className="muted">
              Apellidos *
              <input className="input" value={form.apellidos} onChange={(e) => setCampo('apellidos', e.target.value)} style={{ marginTop: '0.3rem' }} />
            </label>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
            <label className="muted">
              Teléfono *
              <input className="input" type="tel" inputMode="tel" value={form.telefono} onChange={(e) => setCampo('telefono', e.target.value)} style={{ marginTop: '0.3rem' }} />
            </label>
            <label className="muted">
              Tel. alterno
              <input className="input" type="tel" inputMode="tel" value={form.telefono_alt} onChange={(e) => setCampo('telefono_alt', e.target.value)} style={{ marginTop: '0.3rem' }} />
            </label>
          </div>

          <label className="muted">
            Correo
            <input className="input" type="email" value={form.email} onChange={(e) => setCampo('email', e.target.value)} style={{ marginTop: '0.3rem' }} />
          </label>

          <label className="muted">
            Dirección *
            <input className="input" value={form.direccion} onChange={(e) => setCampo('direccion', e.target.value)} style={{ marginTop: '0.3rem' }} />
          </label>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
            <label className="muted">
              Colonia *
              <input
                className="input"
                value={form.colonia}
                onChange={(e) => setCampo('colonia', e.target.value)}
                placeholder="Ej. Centro, Del Valle…"
                style={{ marginTop: '0.3rem' }}
                required
                title="Ya la indicaste al inicio; puedes corregirla aquí"
              />
            </label>
            <label className="muted">
              Ciudad *
              <input className="input" value={form.ciudad} onChange={(e) => setCampo('ciudad', e.target.value)} style={{ marginTop: '0.3rem' }} />
            </label>
            <label className="muted">
              Estado
              <input className="input" value={form.estado_mx} onChange={(e) => setCampo('estado_mx', e.target.value)} style={{ marginTop: '0.3rem' }} />
            </label>
            <label className="muted">
              C.P.
              <input className="input" value={form.cp} onChange={(e) => setCampo('cp', e.target.value)} style={{ marginTop: '0.3rem' }} />
            </label>
          </div>

          <label className="muted">
            Grado de estudios *
            <select className="input" value={form.grado_estudios} onChange={(e) => setCampo('grado_estudios', e.target.value)} style={{ marginTop: '0.3rem' }}>
              <option value="">Selecciona…</option>
              {GRADOS_ESTUDIOS.map((g) => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
          </label>

          <label className="muted">
            Carrera / especialidad
            <input className="input" value={form.carrera} onChange={(e) => setCampo('carrera', e.target.value)} style={{ marginTop: '0.3rem' }} />
          </label>

          <label className="muted">
            Años de experiencia (opcional)
            <input className="input" type="number" min={0} step={0.5} value={form.anios_experiencia} onChange={(e) => setCampo('anios_experiencia', e.target.value)} style={{ marginTop: '0.3rem' }} />
          </label>

          <label className="muted">
            Experiencia laboral (opcional)
            <textarea
              className="input"
              rows={2}
              value={form.experiencia}
              onChange={(e) => setCampo('experiencia', e.target.value)}
              placeholder="Si tienes experiencia, cuéntanos brevemente…"
              style={{ marginTop: '0.3rem', resize: 'vertical' }}
            />
          </label>

          <label className="muted">
            Disponibilidad de turno *
            <select className="input" value={form.disponibilidad_turno} onChange={(e) => setCampo('disponibilidad_turno', e.target.value)} style={{ marginTop: '0.3rem' }}>
              {DISPONIBILIDAD_TURNO.map((d) => (
                <option key={d.id} value={d.id}>{d.label}</option>
              ))}
            </select>
          </label>

          <fieldset style={{ border: '1px solid var(--border, #ddd)', borderRadius: 8, padding: '0.65rem' }}>
            <legend className="muted" style={{ fontSize: '0.85rem' }}>Sucursales con vacante</legend>
            {!sucursales.length ? (
              <p className="muted" style={{ margin: 0, fontSize: '0.82rem' }}>
                No hay sucursales con vacante en este enlace. Usa el QR que te compartió la tienda.
              </p>
            ) : (
              <>
                <p className="muted" style={{ margin: '0 0 0.45rem', fontSize: '0.78rem' }}>
                  Solo mostramos las tiendas donde hay plaza abierta. Puedes abrir el mapa para ver la ubicación.
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                  {sucursales.map((s) => {
                    const on = (form.sucursales_interes || []).includes(s.id);
                    return (
                      <div key={s.id} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                        <button
                          type="button"
                          className={`btn btn-sm ${on ? 'btn-gold' : 'btn-ghost'}`}
                          onClick={() => toggleSucursal(s.id)}
                          title={s.colonia || s.label}
                        >
                          {s.label}
                        </button>
                        {s.mapsUrl && (
                          <a
                            href={s.mapsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn btn-ghost btn-sm"
                            style={{ padding: '0.25rem 0.45rem', fontSize: '0.72rem' }}
                            title={`Ver ${s.label} en Google Maps`}
                          >
                            Mapa
                          </a>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </fieldset>

          <label style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
            <input type="checkbox" checked={form.tiene_transporte} onChange={(e) => setCampo('tiene_transporte', e.target.checked)} />
            <span className="muted">Cuento con transporte propio</span>
          </label>
          <label style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
            <input type="checkbox" checked={form.licencia_conducir} onChange={(e) => setCampo('licencia_conducir', e.target.checked)} />
            <span className="muted">Tengo licencia de conducir</span>
          </label>
          <label style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
            <input type="checkbox" checked={form.disponibilidad_inmediata} onChange={(e) => setCampo('disponibilidad_inmediata', e.target.checked)} />
            <span className="muted">Disponibilidad inmediata</span>
          </label>

          <label className="muted">
            Expectativa de sueldo
            <input className="input" value={form.expectativa_sueldo} onChange={(e) => setCampo('expectativa_sueldo', e.target.value)} placeholder="Ej. $2,000 semanales" style={{ marginTop: '0.3rem' }} />
          </label>

          <label className="muted">
            CURP (opcional)
            <input className="input" value={form.curp} onChange={(e) => setCampo('curp', e.target.value.toUpperCase())} style={{ marginTop: '0.3rem' }} />
          </label>

          <label className="muted">
            ¿Por qué quieres trabajar con nosotros?
            <textarea className="input" rows={2} value={form.motivacion} onChange={(e) => setCampo('motivacion', e.target.value)} style={{ marginTop: '0.3rem', resize: 'vertical' }} />
          </label>

          <label className="muted">
            Referencias (nombre y teléfono)
            <textarea className="input" rows={2} value={form.referencias} onChange={(e) => setCampo('referencias', e.target.value)} style={{ marginTop: '0.3rem', resize: 'vertical' }} />
          </label>

          {error && <p style={{ color: 'var(--danger, #b91c1c)', margin: 0, fontSize: '0.9rem' }}>{error}</p>}

          <button type="button" className="btn btn-gold" onClick={continuarDatos}>
            Continuar → Foto
          </button>
        </section>
      )}

      {paso === 3 && (
        <section className="card" style={{ padding: '1rem', display: 'grid', gap: '0.85rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
            <h2 style={{ margin: 0, fontSize: '1.1rem' }}>Foto para la solicitud</h2>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPaso(2)}>← Datos</button>
          </div>
          <p className="muted" style={{ margin: 0, fontSize: '0.85rem' }}>
            Tómate una foto clara de tu rostro (cámara del celular) o sube una imagen reciente.
          </p>

          <div
            style={{
              width: '100%',
              maxWidth: 280,
              margin: '0 auto',
              aspectRatio: '3 / 4',
              borderRadius: 12,
              overflow: 'hidden',
              background: 'var(--bg-muted, #f3f4f6)',
              border: '1px solid var(--border, #ddd)',
            }}
          >
            {form.foto_url ? (
              <img src={form.foto_url} alt="Tu foto" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : (
              <div className="muted" style={{ display: 'grid', placeItems: 'center', height: '100%', fontSize: '0.85rem', padding: '1rem', textAlign: 'center' }}>
                Sin foto aún
              </div>
            )}
          </div>

          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            capture="user"
            style={{ display: 'none' }}
            onChange={(e) => void onElegirFoto(e)}
          />

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', justifyContent: 'center' }}>
            <button
              type="button"
              className="btn btn-gold"
              disabled={fotoBusy}
              onClick={() => fileRef.current?.click()}
            >
              {fotoBusy ? 'Procesando…' : form.foto_url ? 'Cambiar foto' : 'Tomar / subir foto'}
            </button>
            {form.foto_url && (
              <button type="button" className="btn btn-ghost" onClick={() => setCampo('foto_url', '')}>
                Quitar
              </button>
            )}
          </div>

          {error && <p style={{ color: 'var(--danger, #b91c1c)', margin: 0, fontSize: '0.9rem' }}>{error}</p>}

          <button type="button" className="btn btn-gold" onClick={continuarFoto}>
            Continuar → Perfil laboral
          </button>
        </section>
      )}

      {paso === 4 && (
        <section className="card" style={{ padding: '1rem', display: 'grid', gap: '0.85rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
            <h2 style={{ margin: 0, fontSize: '1.1rem' }}>Perfil laboral</h2>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPaso(3)}>← Foto</button>
          </div>
          <p className="muted" style={{ margin: 0, fontSize: '0.85rem' }}>
            Responde con honestidad. Experiencia no es necesaria; sí lo es cumplir este perfil.
          </p>

          <label className="muted" style={{ display: 'block' }}>
            ¿Tienes disponibilidad de horario para el turno que te interesa?
            <SiNo value={form.perfil_laboral.disponibilidad_horario} onChange={(v) => setPerfil('disponibilidad_horario', v)} />
          </label>

          <label className="muted" style={{ display: 'block' }}>
            ¿Cuentas con teléfono celular propio?
            <SiNo value={form.perfil_laboral.tiene_celular} onChange={(v) => setPerfil('tiene_celular', v)} />
          </label>

          <label className="muted" style={{ display: 'block' }}>
            ¿Estás casado(a) o en unión con responsabilidades de hogar?
            <SiNo
              value={form.perfil_laboral.casado}
              onChange={(v) => {
                setPerfil('casado', v);
                if (!v) setPerfil('deberes_permiten_turno', null);
              }}
            />
          </label>

          {form.perfil_laboral.casado === true && (
            <label className="muted" style={{ display: 'block' }}>
              ¿Tus deberes te permiten laborar el turno?
              <SiNo value={form.perfil_laboral.deberes_permiten_turno} onChange={(v) => setPerfil('deberes_permiten_turno', v)} />
            </label>
          )}

          <label className="muted" style={{ display: 'block' }}>
            ¿Confirmas que no usas drogas?
            <SiNo value={form.perfil_laboral.sin_drogas} onChange={(v) => setPerfil('sin_drogas', v)} />
          </label>

          <label className="muted" style={{ display: 'block' }}>
            ¿Confirmas que no tienes vicio del juego?
            <SiNo value={form.perfil_laboral.sin_vicio_juego} onChange={(v) => setPerfil('sin_vicio_juego', v)} />
          </label>

          <label className="muted" style={{ display: 'block' }}>
            ¿Estás dispuesto(a) a trabajar en fin de semana?
            <SiNo value={form.perfil_laboral.dispuesto_fin_semana} onChange={(v) => setPerfil('dispuesto_fin_semana', v)} />
          </label>

          <label className="muted" style={{ display: 'block' }}>
            ¿Sabes usar computadora (básico)?
            <SiNo value={form.perfil_laboral.sabe_computadora} onChange={(v) => setPerfil('sabe_computadora', v)} />
          </label>

          {esMenorCubre && (
            <label className="muted" style={{ display: 'block' }}>
              ¿Cuentas con permiso de tus padres para laborar como cubre turno?
              <SiNo value={form.perfil_laboral.permiso_padres} onChange={(v) => setPerfil('permiso_padres', v)} />
            </label>
          )}

          {error && <p style={{ color: 'var(--danger, #b91c1c)', margin: 0, fontSize: '0.9rem' }}>{error}</p>}

          <button type="button" className="btn btn-gold" onClick={iniciarEvaluacion}>
            Continuar → Evaluación {DOC_EVALUACION_CONTRATACION}
          </button>
        </section>
      )}

      {paso === 5 && (() => {
        const totalQ = preguntasEval.length || 1;
        const pregunta = preguntasEval[evalIdx];
        const respondidas = preguntasEval.filter((p) => String(form.evaluacion_respuestas?.[p.id] || '').trim()).length;
        const urgencia = evalSegundos <= 15;
        return (
          <section className="card" style={{ padding: '1rem', display: 'grid', gap: '0.85rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
              <h2 style={{ margin: 0, fontSize: '1.1rem' }}>Evaluación {DOC_EVALUACION_CONTRATACION}</h2>
              {!evalListo && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPaso(4)}>← Perfil</button>
              )}
            </div>

            <aside
              style={{
                padding: '0.75rem',
                borderRadius: 8,
                background: 'rgba(212,175,55,0.12)',
                border: '1px solid rgba(212,175,55,0.35)',
                fontSize: '0.85rem',
                lineHeight: 1.45,
              }}
            >
              <strong>Nota:</strong> {NOTA_HONESTIDAD_EVALUACION}
            </aside>

            <p className="muted" style={{ margin: 0, fontSize: '0.8rem' }}>
              Mínimo {EVALUACION_MIN_PCT}%. {EVALUACION_SEGUNDOS_POR_PREGUNTA} segundos por pregunta.
              Si se acaba el tiempo sin contestar, cuenta como incorrecta.
              Si contestas mal las primeras 5, no calificarás para contratación ni bolsa de trabajo.
            </p>

            {!evalListo && pregunta ? (
              <>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '0.5rem',
                    flexWrap: 'wrap',
                  }}
                >
                  <span className="muted" style={{ fontSize: '0.82rem' }}>
                    Pregunta {evalIdx + 1} de {totalQ}
                    {pregunta.seccionTitulo ? ` · ${pregunta.seccionTitulo.replace(/^Sección \d+:\s*/i, '')}` : ''}
                  </span>
                  <span
                    aria-live="polite"
                    style={{
                      fontVariantNumeric: 'tabular-nums',
                      fontWeight: 800,
                      fontSize: '1.05rem',
                      color: urgencia ? 'var(--danger, #b91c1c)' : 'var(--brand-blue, #1e3a5f)',
                    }}
                  >
                    {formatoMmSs(evalSegundos)}
                  </span>
                </div>
                <div
                  style={{
                    height: 6,
                    borderRadius: 999,
                    background: 'rgba(0,0,0,0.08)',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      height: '100%',
                      width: `${Math.max(0, Math.min(100, (evalSegundos / EVALUACION_SEGUNDOS_POR_PREGUNTA) * 100))}%`,
                      background: urgencia ? 'var(--danger, #b91c1c)' : 'var(--brand-gold, #d4af37)',
                      transition: 'width 0.25s linear',
                    }}
                  />
                </div>

                <fieldset
                  style={{ border: '1px solid var(--border, #ddd)', borderRadius: 8, padding: '0.75rem', margin: 0 }}
                >
                  <legend className="muted" style={{ fontSize: '0.78rem', padding: '0 0.25rem' }}>
                    {evalIdx + 1}
                  </legend>
                  <p style={{ margin: '0 0 0.55rem', fontSize: '0.95rem', lineHeight: 1.4 }}>{pregunta.texto}</p>
                  <div style={{ display: 'grid', gap: '0.35rem' }}>
                    {pregunta.opciones.map((o) => {
                      const on = form.evaluacion_respuestas[pregunta.id] === o.id;
                      return (
                        <button
                          key={o.id}
                          type="button"
                          className={`btn btn-sm ${on ? 'btn-gold' : 'btn-ghost'}`}
                          style={{ textAlign: 'left', justifyContent: 'flex-start' }}
                          onClick={() => setEval(pregunta.id, o.id)}
                        >
                          <strong style={{ marginRight: '0.35rem' }}>{o.id})</strong> {o.texto}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>

                <button
                  type="button"
                  className="btn btn-gold"
                  disabled={!String(form.evaluacion_respuestas?.[pregunta.id] || '').trim()}
                  onClick={avanzarEval}
                >
                  {evalIdx >= totalQ - 1 ? 'Terminar evaluación' : 'Siguiente →'}
                </button>
              </>
            ) : (
              <>
                <p style={{ margin: 0, fontSize: '0.9rem' }}>
                  Evaluación lista: {respondidas} de {totalQ} contestadas.
                  {respondidas < totalQ
                    ? ' Las que quedaron en blanco por tiempo cuentan como incorrectas.'
                    : ''}
                </p>
                {error && <p style={{ color: 'var(--danger, #b91c1c)', margin: 0, fontSize: '0.9rem' }}>{error}</p>}
                <button type="button" className="btn btn-gold" disabled={enviando} onClick={() => void enviar()}>
                  {enviando ? 'Enviando…' : 'Enviar postulación'}
                </button>
              </>
            )}
          </section>
        );
      })()}

      {paso === 6 && (() => {
        const msg = mensajeGraciasPostulacion({
          brand,
          estado: resultado?.estado,
          pct: resultado?.pct,
          sucursalVacante,
        });
        return (
          <section className="card" style={{ padding: '1.25rem', textAlign: 'center' }}>
            <h2 style={{ marginTop: 0 }}>{msg.titulo}</h2>
            <p className="muted" style={{ fontSize: '0.95rem', lineHeight: 1.45 }}>{msg.cuerpo}</p>
            {resultado?.codigo ? (
              <div
                style={{
                  margin: '0.9rem 0',
                  padding: '0.75rem',
                  borderRadius: 10,
                  background: 'rgba(212,175,55,0.14)',
                  border: '1px solid rgba(212,175,55,0.45)',
                }}
              >
                <div style={{ fontSize: '0.82rem' }}>Tu código de seguimiento</div>
                <div style={{ fontSize: '1.6rem', fontWeight: 700, letterSpacing: 3 }}>{resultado.codigo}</div>
                <p className="muted" style={{ fontSize: '0.8rem', margin: '0.35rem 0 0.6rem' }}>
                  Guárdalo. Con tu código y tu teléfono puedes ver en qué punto va tu proceso:
                  entrevista, contratación y fecha de inicio.
                </p>
                <a className="btn btn-gold btn-sm" href={urlEstatusContratacion(resultado.codigo)}>
                  Ver mi estatus
                </a>
              </div>
            ) : null}
            <p className="muted" style={{ fontSize: '0.85rem', marginBottom: 0 }}>Ya puedes cerrar esta ventana.</p>
          </section>
        );
      })()}

      {infoAbierta && (
        <PortalFlotante>
          <div
            className="anuncio-pos-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="info-puesto-titulo"
            style={{ zIndex: 12000 }}
            onClick={() => setInfoAbierta(false)}
          >
            <div
              className="card"
              onClick={(e) => e.stopPropagation()}
              style={{
                maxWidth: 560,
                width: '100%',
                maxHeight: 'min(86vh, 720px)',
                overflow: 'auto',
                textAlign: 'left',
                boxShadow: '0 12px 40px rgba(0,0,0,0.35)',
              }}
            >
              <h2 id="info-puesto-titulo" style={{ margin: '0 0 0.6rem', fontSize: '1.2rem', color: 'var(--brand-blue)' }}>
                ¡Únete al equipo de Abarrotes Las 3B!
              </h2>
              <p style={{ margin: '0 0 0.75rem', lineHeight: 1.5 }}>
                Si te interesa formar parte de nuestro equipo, te contamos en qué consiste el puesto:
              </p>
              <p style={{ margin: '0 0 0.75rem', lineHeight: 1.5 }}>
                Contamos con más de 7 sucursales ubicadas en el sector oriente de la ciudad, operando las 24 horas bajo un sistema estandarizado que facilita el trabajo diario. Nuestro giro combina tienda de abarrotes con máquinas tragamonedas y virtuales.
              </p>
              <p style={{ margin: '0 0 0.35rem', fontWeight: 700 }}>Funciones principales como dependiente de tienda:</p>
              <ul style={{ margin: '0 0 0.85rem', paddingLeft: '1.15rem', lineHeight: 1.5 }}>
                <li>Brindar una excelente atención al cliente.</li>
                <li>Atender la caja de abarrotes.</li>
                <li>Cargar crédito en las máquinas virtuales y atender el área de garage.</li>
                <li>Mantener las instalaciones limpias y ordenadas.</li>
              </ul>
              <p style={{ margin: '0 0 0.35rem', fontWeight: 700 }}>Horarios y condiciones:</p>
              <ul style={{ margin: '0 0 0.85rem', paddingLeft: '1.15rem', lineHeight: 1.5 }}>
                <li>Jornada: turnos de 12 horas, 6 días a la semana con 1 día de descanso. Las actividades son sencillas, aunque la duración del turno requiere buena disposición.</li>
                <li>Pago: semanal y sin semana de fondo.</li>
                <li>Bonos adicionales: bono por recolección de valores que va desde $100 hasta $600 pesos por recolección, según el monto acumulado de ventas. Estas recolecciones pueden ser diarias dependiendo del flujo de clientes y ventas.</li>
                <li>Salario base: se detalla directamente en entrevista.</li>
              </ul>
              <p style={{ margin: 0, lineHeight: 1.5, fontWeight: 700 }}>¡Te esperamos!</p>
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1rem' }}>
                <button type="button" className="btn btn-gold" onClick={() => setInfoAbierta(false)}>
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        </PortalFlotante>
      )}

      <p className="muted" style={{ textAlign: 'center', fontSize: '0.75rem', marginTop: '1.5rem' }}>
        <a href={urlEstatusContratacion()}>¿Ya te postulaste? Consulta tu estatus</a>
        <br />
        Solo para aspirantes · No es el acceso de empleados
      </p>
    </div>
  );
}
