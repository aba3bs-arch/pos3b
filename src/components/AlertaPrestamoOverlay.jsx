import React, { useCallback, useEffect, useRef, useState } from 'react';
import { etiquetaTienda } from '../constants/sucursales.js';
import { EVENTO_NOTIFICACIONES, EVENTO_NOTIFICACION_DISPOSITIVO } from '../lib/contabilidadNotificaciones.js';
import { esPrestamoArrendatario } from '../lib/beneficiariosExternos.js';
import { esAndresMarrero } from '../lib/roles.js';
import {
  ESTADO_ABB_FJBB,
  ESTADO_DESEMBOLSO,
  ESTADO_VISTO_BUENO,
  METODO_PAGO_NOMINA,
  autorizarPrestamoAbbFjbb,
  darVistoBuenoPrestamo,
  desaprobarPrestamoPorEvaluacion,
  desembolsarPrestamo,
  listarMovimientosFondo,
  puedeAutorizarPrestamoAbbFjbb,
  puedeDarVistoBuenoPrestamo,
  puedeDesembolsarPrestamo,
  prestamoEstaRecordado,
  recordarPrestamo,
  resumenFondoPrestamos,
} from '../lib/fondoPrestamos.js';
import { fmtMonto } from '../lib/consultasUi.js';
import { MINIMO_VISTO_BUENO, leerEvaluacionPrestamo } from '../lib/evaluacionPrestamo.js';
import { evaluarPrestamoEmpleadoAutomatico } from '../lib/evaluacionPrestamoAuto.js';
import { EvaluacionVistoBuenoResumen } from './EvaluacionVistoBueno.jsx';
import PortalFlotante from './PortalFlotante.jsx';

function pasoDe(prestamo, user) {
  const estado = prestamo?.estado;
  if ((estado === ESTADO_VISTO_BUENO || estado === 'pendiente_admin') && puedeDarVistoBuenoPrestamo(user)) {
    return 'visto';
  }
  if ((estado === ESTADO_ABB_FJBB || estado === 'pendiente_socio') && puedeAutorizarPrestamoAbbFjbb(user)) {
    return 'autorizar';
  }
  if (estado === ESTADO_DESEMBOLSO && puedeDesembolsarPrestamo(user)) return 'desembolso';
  return null;
}

const TITULO = {
  visto: 'Visto bueno del préstamo',
  autorizar: 'Autorizar préstamo',
  desembolso: 'Desembolso del préstamo',
};

/**
 * Ventana flotante: visto bueno, autorización ABB/FJBB o desembolso de JLBB.
 * Cada acción queda en el préstamo (historial de Vales y préstamos).
 */
export default function AlertaPrestamoOverlay({ supabase, user, sucursal }) {
  const [prestamo, setPrestamo] = useState(null);
  const [capital, setCapital] = useState(0);
  const [procesando, setProcesando] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [evaluacion, setEvaluacion] = useState(null);
  const [cargandoEval, setCargandoEval] = useState(false);
  const timerRef = useRef(null);
  const puede = puedeDarVistoBuenoPrestamo(user)
    || puedeAutorizarPrestamoAbbFjbb(user)
    || puedeDesembolsarPrestamo(user);

  const cargar = useCallback(async () => {
    if (!supabase || !puede) {
      setPrestamo(null);
      return;
    }
    const estados = [];
    if (puedeDarVistoBuenoPrestamo(user)) estados.push(ESTADO_VISTO_BUENO, 'pendiente_admin');
    if (puedeAutorizarPrestamoAbbFjbb(user)) estados.push(ESTADO_ABB_FJBB, 'pendiente_socio');
    if (puedeDesembolsarPrestamo(user)) estados.push(ESTADO_DESEMBOLSO);
    let { data, error } = await supabase
      .from('prestamos')
      .select('*')
      .in('estado', estados)
      .is('archived_at', null)
      .order('created_at', { ascending: true })
      .limit(40);
    if (error && /archived_at|schema cache|column/i.test(String(error.message || ''))) {
      ({ data, error } = await supabase.from('prestamos').select('*').in('estado', estados).order('created_at', { ascending: true }).limit(40));
    }
    if (error) return;
    const sucSesion = String(sucursal || '').toUpperCase();
    const veTodas = user?.es_admin_principal === true || esAndresMarrero(user) || sucSesion === 'MAIN' || !sucSesion;
    const lista = (data || []).filter((p) => {
      if (!p || esPrestamoArrendatario(p) || prestamoEstaRecordado(user?.id, p.id)) return false;
      const paso = pasoDe(p, user);
      if (!paso) return false;
      if (paso === 'visto' && !veTodas && String(p.sucursal_id || '').toUpperCase() !== sucSesion) return false;
      return true;
    });
    const actual = lista[0] || null;
    setPrestamo(actual);
    if (actual && pasoDe(actual, user) === 'desembolso') {
      const movs = await listarMovimientosFondo(supabase);
      setCapital(resumenFondoPrestamos(movs.data).capital);
    }
  }, [supabase, user, puede, sucursal]);

  useEffect(() => {
    void cargar();
    if (!puede) return undefined;
    const t = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void cargar();
    }, 20_000);
    const onEvt = () => void cargar();
    window.addEventListener(EVENTO_NOTIFICACIONES, onEvt);
    window.addEventListener(EVENTO_NOTIFICACION_DISPOSITIVO, onEvt);
    return () => {
      clearInterval(t);
      if (timerRef.current) clearTimeout(timerRef.current);
      window.removeEventListener(EVENTO_NOTIFICACIONES, onEvt);
      window.removeEventListener(EVENTO_NOTIFICACION_DISPOSITIVO, onEvt);
    };
  }, [cargar, puede]);

  const prestamoId = prestamo?.id || '';
  useEffect(() => {
    setErrorMsg('');
    let cancel = false;
    const paso = pasoDe(prestamo, user);
    if (!prestamo || paso !== 'visto') {
      setEvaluacion(null);
      setCargandoEval(false);
      return undefined;
    }
    const guardada = leerEvaluacionPrestamo(prestamo.evaluacion_visto_bueno);
    if (guardada?.completo) {
      setEvaluacion({
        ...guardada,
        automatica: guardada.automatica !== false,
        detalle: guardada.detalle,
      });
      setCargandoEval(false);
      return undefined;
    }
    setCargandoEval(true);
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
      setCargandoEval(false);
      if (!res.ok) {
        setErrorMsg(res.error || 'No se pudo calcular la evaluación.');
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
  }, [prestamoId, prestamo, supabase, user]);

  if (!prestamo) return null;
  const paso = pasoDe(prestamo, user);
  if (!paso) return null;
  const monto = Number(prestamo.monto_original) || 0;
  const alcanza = capital + 0.001 >= monto;
  // Usar estado local o la evaluación ya guardada en el préstamo (evita botones muertos).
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
  const puedeRechazar = cal.completo && !cargandoEval;
  const vistoBajoMinimo = cal.completo && !cal.aprobado;

  const recordar = (minutos) => {
    const hasta = recordarPrestamo(user?.id, prestamo.id, minutos);
    setErrorMsg('');
    setPrestamo(null);
    if (timerRef.current) clearTimeout(timerRef.current);
    const espera = Math.max(1000, hasta - Date.now());
    timerRef.current = setTimeout(() => { void cargar(); }, espera);
  };

  const confirmar = async (accion) => {
    if (procesando) return;
    setErrorMsg('');
    setProcesando(true);
    const opts = { user, nombre: user?.nombre, evaluacion: evaluacionActiva };
    let res;
    if (paso === 'visto' && accion === 'desaprobar') {
      res = await desaprobarPrestamoPorEvaluacion(supabase, prestamo.id, opts);
    } else if (paso === 'visto') {
      res = await darVistoBuenoPrestamo(supabase, prestamo.id, opts);
    } else if (paso === 'autorizar') {
      res = await autorizarPrestamoAbbFjbb(supabase, prestamo.id, opts);
    } else {
      res = await desembolsarPrestamo(supabase, prestamo.id, opts);
    }
    setProcesando(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'No se pudo registrar.');
      return;
    }
    setPrestamo(null);
    await cargar();
  };

  return (
    <PortalFlotante>
      <div className="anuncio-pos-backdrop" role="dialog" aria-modal="true" aria-labelledby="alerta-prestamo-titulo" style={{ zIndex: 12020 }}>
        <div className="card" style={{ maxWidth: 520, width: '100%', maxHeight: '92vh', overflow: 'auto', borderTop: '5px solid #b45309', boxShadow: '0 12px 40px rgba(0,0,0,0.35)', position: 'relative' }}>
          <button type="button" className="btn btn-ghost" aria-label="Recuérdame en 15 min" onClick={() => recordar(15)} style={{ position: 'absolute', top: 8, right: 8, minWidth: 36, padding: '0.25rem 0.5rem' }}>
            ×
          </button>
          <p className="muted" style={{ margin: 0, fontSize: '0.75rem', fontWeight: 700, paddingRight: 36 }}>
            {etiquetaTienda(prestamo.sucursal_id)} · electrónico
          </p>
          <h2 id="alerta-prestamo-titulo" style={{ margin: '0.35rem 0 0.75rem', color: '#b45309', fontSize: '1.15rem' }}>
            {TITULO[paso]}
          </h2>
          <div style={{ display: 'grid', gap: '0.45rem' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.85rem' }}>
              Nombre del empleado
              <input className="input" value={prestamo.nombre_empleado || ''} readOnly />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.85rem' }}>
              Monto del préstamo
              <input className="input" value={fmtMonto(monto)} readOnly />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.85rem' }}>
              Cuotas
              <input className="input" value={prestamo.num_cuotas || ''} readOnly />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.85rem' }}>
              Método de pago
              <input className="input" value={METODO_PAGO_NOMINA} readOnly />
            </label>
          </div>
          {paso === 'visto' && (
            <div style={{ marginTop: '0.75rem' }}>
              <p className="muted" style={{ margin: '0 0 0.45rem', fontSize: '0.8rem' }}>
                Evaluación automática (referencia {MINIMO_VISTO_BUENO}%). Sin evidencia de asistencia se
                califica en contra; en empleados indirectos faltas y retardos son más estrictos. Puedes
                dar visto bueno o rechazar según tu criterio, aunque el porcentaje esté bajo.
              </p>
              {cargandoEval && !evaluacionActiva ? (
                <p className="muted" style={{ margin: 0 }}>Calculando evaluación…</p>
              ) : (
                <EvaluacionVistoBuenoResumen evaluacion={evaluacionActiva || prestamo.evaluacion_visto_bueno} />
              )}
              {vistoBajoMinimo ? (
                <p style={{ margin: '0.45rem 0 0', fontSize: '0.8rem', color: '#b45309' }}>
                  Quedó en {cal.porcentaje}% (bajo {MINIMO_VISTO_BUENO}%). Igual puedes dar visto bueno o rechazar.
                </p>
              ) : null}
            </div>
          )}
          {paso === 'autorizar' && <EvaluacionVistoBuenoResumen evaluacion={prestamo.evaluacion_visto_bueno} />}
          {paso === 'desembolso' && (
            <p className="muted" style={{ margin: '0.6rem 0 0', fontSize: '0.82rem' }}>
              Capital disponible: <strong>{fmtMonto(capital)}</strong>
              {!alcanza ? '. No alcanza para este desembolso.' : ''}
            </p>
          )}
          {errorMsg && <p style={{ color: 'var(--danger)', margin: '0.55rem 0 0', fontSize: '0.85rem' }}>{errorMsg}</p>}
          <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.85rem', flexWrap: 'wrap' }}>
            {paso === 'visto' ? (
              <>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={procesando || cargandoEval || !puedeVisto}
                  onClick={() => void confirmar('visto')}
                >
                  Dar visto bueno
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={procesando || !puedeRechazar}
                  onClick={() => void confirmar('desaprobar')}
                  style={{ background: '#b91c1c', borderColor: '#b91c1c', color: '#fff' }}
                >
                  Rechazar
                </button>
              </>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                disabled={procesando || (paso === 'desembolso' && !alcanza)}
                onClick={() => void confirmar(paso)}
              >
                {paso === 'autorizar' ? 'Autorizar' : 'Desembolsar'}
              </button>
            )}
          </div>
          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginTop: '0.65rem' }}>
            <button type="button" className="btn btn-ghost" style={{ fontSize: '0.8rem' }} onClick={() => recordar(15)}>Recuérdame en 15 min</button>
            <button type="button" className="btn btn-ghost" style={{ fontSize: '0.8rem' }} onClick={() => recordar(30)}>Recuérdame en 30 min</button>
            <button type="button" className="btn btn-ghost" style={{ fontSize: '0.8rem' }} onClick={() => recordar(60)}>Recuérdame en 1 hora</button>
          </div>
        </div>
      </div>
    </PortalFlotante>
  );
}
