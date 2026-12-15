import { useEffect, useState } from 'react';
import {
  FACTORES_EVALUACION_PRESTAMO,
  MINIMO_VISTO_BUENO,
  PUNTAJE_EVALUACION,
  calificarEvaluacionPrestamo,
  etiquetaOpcionEvaluacion,
  leerEvaluacionPrestamo,
} from '../lib/evaluacionPrestamo.js';
import { evaluarPrestamoEmpleadoAutomatico } from '../lib/evaluacionPrestamoAuto.js';
import PortalFlotante from './PortalFlotante.jsx';

function lineaDetalleFactor(id, detalle) {
  if (!detalle) return '';
  if (id === 'puntualidad') {
    if (detalle.sinDatosAsistencia) {
      return 'Sin evidencia de checadas en la ventana (califica en contra)';
    }
    const base = `${detalle.retardos ?? 0} retardo(s)`;
    return detalle.tipoEmpleadoEval === 'indirecto' ? `${base} · criterio estricto (indirecto)` : base;
  }
  if (id === 'asistencia') {
    if (detalle.sinDatosAsistencia) {
      return `Sin evidencia de asistencia · ${detalle.faltas ?? 0} falta(s) · ${detalle.diasTrabajados ?? 0} día(s) trabajado(s)`;
    }
    const base = `${detalle.faltas ?? 0} falta(s) · ${detalle.diasTrabajados ?? 0} día(s) trabajado(s)`;
    return detalle.tipoEmpleadoEval === 'indirecto' ? `${base} · criterio estricto (indirecto)` : base;
  }
  if (id === 'faltantes') {
    const t = Number(detalle.faltantes?.total) || 0;
    return `$${t.toFixed(2)} (efectivo $${Number(detalle.faltantes?.efectivo || 0).toFixed(2)} · inv. $${Number(detalle.faltantes?.inventario || 0).toFixed(2)})`;
  }
  if (id === 'consumo') return `$${Number(detalle.consumo?.total || 0).toFixed(2)}`;
  if (id === 'operacion') {
    const pct = detalle.operacion?.pct;
    const fuente = detalle.operacion?.fuente || '';
    if (pct == null) return 'Sin datos recientes (se toma Buena)';
    return `${pct}% · ${fuente === 'checklist' ? 'checklist' : 'evaluación operativa'}`;
  }
  return '';
}

export function EvaluacionVistoBuenoForm({ value = {}, onChange }) {
  const cal = calificarEvaluacionPrestamo(value);
  const color = !cal.completo ? 'var(--muted)' : cal.aprobado ? '#1b7f3a' : 'var(--danger, #c0392b)';
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
      <p className="muted" style={{ margin: 0, fontSize: '0.8rem' }}>
        Califica los 5 factores. Cada uno vale igual: Excelente {PUNTAJE_EVALUACION.excelente},
        Buena {PUNTAJE_EVALUACION.buena}, Deficiente o Por mejorar {PUNTAJE_EVALUACION.deficiente}.
        El visto bueno pide al menos <strong>{MINIMO_VISTO_BUENO}%</strong>.
      </p>
      {FACTORES_EVALUACION_PRESTAMO.map((factor, i) => (
        <label key={factor.id} style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.85rem' }}>
          {i + 1}. {factor.label}
          <select
            className="input"
            value={value[factor.id] || ''}
            onChange={(e) => onChange?.({ ...value, [factor.id]: e.target.value })}
          >
            <option value="">— Califica —</option>
            {factor.opciones.map((op) => (
              <option key={op.id} value={op.id}>{op.label}</option>
            ))}
          </select>
        </label>
      ))}
      <p style={{ margin: 0, fontWeight: 800, color }}>
        {cal.completo
          ? `Resultado: ${cal.porcentaje}%${cal.aprobado ? ' · cumple para visto bueno' : ` · falta para el ${MINIMO_VISTO_BUENO}%`}`
          : 'Resultado: falta calificar los 5 factores'}
      </p>
    </div>
  );
}

export function EvaluacionVistoBuenoResumen({ evaluacion }) {
  const ev = leerEvaluacionPrestamo(evaluacion);
  if (!ev) return <p className="muted" style={{ margin: '0.35rem 0 0', fontSize: '0.8rem' }}>Sin evaluación de visto bueno.</p>;
  const catalogo = ev.catalogo || FACTORES_EVALUACION_PRESTAMO;
  const ventana = ev.detalle?.ventana;
  return (
    <div style={{ marginTop: '0.35rem', fontSize: '0.8rem' }}>
      <div style={{ fontWeight: 800, color: ev.aprobado ? '#1b7f3a' : 'var(--danger, #c0392b)' }}>
        Evaluación {ev.porcentaje}%
        {ev.automatica ? ' · automática' : ''}
        {ev.aprobado ? ` · cumple ${ev.minimo || MINIMO_VISTO_BUENO}%` : ` · bajo ${ev.minimo || MINIMO_VISTO_BUENO}%`}
        {ev.override_bajo_minimo ? ' · visto bueno por criterio del gerente' : ''}
      </div>
      {ventana ? (
        <p className="muted" style={{ margin: '0.2rem 0 0', fontSize: '0.75rem' }}>
          Ventana {ventana.desde} → {ventana.hasta}
        </p>
      ) : null}
      <ul style={{ margin: '0.25rem 0 0', paddingLeft: '1.1rem' }}>
        {catalogo.map((f) => {
          const extra = lineaDetalleFactor(f.id, ev.detalle);
          return (
            <li key={f.id}>
              {f.label}: <strong>{etiquetaOpcionEvaluacion(ev.factores[f.id]) || '—'}</strong>
              {extra ? <span className="muted"> · {extra}</span> : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * Ventana de visto bueno: muestra evaluación automática (o la calcula) y deja
 * la solicitud abierta para rechazar o dar visto bueno (≥ 80%).
 */
export function VentanaVistoBuenoPrestamo({
  prestamo,
  supabase,
  onCerrar,
  onConfirmar,
  onDesaprobar,
  procesando,
  error,
}) {
  const [evaluacion, setEvaluacion] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [errorLocal, setErrorLocal] = useState('');

  useEffect(() => {
    let cancel = false;
    setErrorLocal('');
    const guardada = leerEvaluacionPrestamo(prestamo?.evaluacion_visto_bueno);
    if (guardada?.completo) {
      setEvaluacion({
        ...guardada,
        automatica: guardada.automatica !== false,
        detalle: guardada.detalle,
      });
      return undefined;
    }
    if (!prestamo || !supabase) {
      setEvaluacion(null);
      return undefined;
    }
    setCargando(true);
    (async () => {
      const res = await evaluarPrestamoEmpleadoAutomatico(supabase, {
        empleado: {
          id: prestamo.usuario_id,
          nombre: prestamo.nombre_empleado,
          sucursal_id: prestamo.sucursal_id,
        },
        sucursal: prestamo.sucursal_id,
      });
      if (cancel) return;
      setCargando(false);
      if (!res.ok) {
        setErrorLocal(res.error || 'No se pudo calcular la evaluación.');
        setEvaluacion(null);
        return;
      }
      setEvaluacion(res.evaluacion);
      try {
        await supabase
          .from('prestamos')
          .update({ evaluacion_visto_bueno: res.evaluacion })
          .eq('id', prestamo.id);
      } catch {
        /* ignore */
      }
    })();
    return () => { cancel = true; };
  }, [prestamo?.id, prestamo?.evaluacion_visto_bueno, supabase]);

  if (!prestamo) return null;
  const evaluacionActiva = evaluacion
    || leerEvaluacionPrestamo(prestamo.evaluacion_visto_bueno)
    || null;
  const cal = evaluacionActiva
    ? {
      completo: evaluacionActiva.completo !== false
        && Boolean(evaluacionActiva.factores || evaluacionActiva.porcentaje != null),
      aprobado: evaluacionActiva.aprobado
        ?? (Number(evaluacionActiva.porcentaje) + 0.001 >= MINIMO_VISTO_BUENO),
      porcentaje: Number(evaluacionActiva.porcentaje) || 0,
    }
    : { completo: false, aprobado: false, porcentaje: 0 };
  // El gerente puede dar visto bueno aunque el % esté bajo el mínimo (criterio propio).
  const puedeVisto = cal.completo;
  const puedeRechazar = cal.completo && !cargando;
  const vistoBajoMinimo = cal.completo && !cal.aprobado;

  return (
    <PortalFlotante>
      <div className="anuncio-pos-backdrop" role="dialog" aria-modal="true" aria-labelledby="eval-visto-titulo" style={{ zIndex: 12030 }}>
        <div className="card" style={{ maxWidth: 520, width: '100%', maxHeight: '92vh', overflow: 'auto', borderTop: '5px solid #b45309' }}>
          <h2 id="eval-visto-titulo" style={{ margin: '0 0 0.35rem', color: '#b45309', fontSize: '1.15rem' }}>
            Visto bueno del préstamo
          </h2>
          <p style={{ margin: '0 0 0.75rem' }}>
            {prestamo.nombre_empleado} · ${Number(prestamo.monto_original || 0).toFixed(2)}
          </p>
          <p className="muted" style={{ margin: '0 0 0.55rem', fontSize: '0.8rem' }}>
            Evaluación automática (retardos, faltas, faltantes, consumo y checklist).
            Referencia {MINIMO_VISTO_BUENO}%: puedes dar visto bueno o rechazar según tu criterio.
          </p>
          {cargando && !evaluacionActiva ? (
            <p className="muted" style={{ margin: 0 }}>Calculando evaluación…</p>
          ) : (
            <EvaluacionVistoBuenoResumen evaluacion={evaluacionActiva || prestamo.evaluacion_visto_bueno} />
          )}
          {vistoBajoMinimo ? (
            <p style={{ margin: '0.45rem 0 0', fontSize: '0.8rem', color: '#b45309' }}>
              Quedó en {cal.porcentaje}% (bajo {MINIMO_VISTO_BUENO}%). Igual puedes dar visto bueno o rechazar.
            </p>
          ) : null}
          {(error || errorLocal) ? (
            <p style={{ color: 'var(--danger)', margin: '0.55rem 0 0', fontSize: '0.85rem' }}>{error || errorLocal}</p>
          ) : null}
          <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.85rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={procesando || cargando || !puedeVisto}
              onClick={() => onConfirmar?.(evaluacionActiva)}
            >
              Dar visto bueno
            </button>
            <button
              type="button"
              className="btn"
              disabled={procesando || !puedeRechazar}
              onClick={() => onDesaprobar?.(evaluacionActiva)}
              style={{ background: '#b91c1c', borderColor: '#b91c1c', color: '#fff' }}
            >
              Rechazar
            </button>
            <button type="button" className="btn btn-ghost" disabled={procesando} onClick={onCerrar}>
              Cancelar
            </button>
          </div>
        </div>
      </div>
    </PortalFlotante>
  );
}
