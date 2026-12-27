import React, { useEffect, useMemo, useState } from 'react';
import { esAlmacenCentral, etiquetaTienda, normalizarCodigoTienda } from '../constants/sucursales.js';
import { normalizarRol } from '../lib/roles.js';
import {
  EVENTO_BONOS_CONFIG,
  bonoFinal,
  calcularPagosBonoPorEmpleado,
  rangoBonoPorMonto,
  resumenRepartoBono,
} from '../lib/bonosConfig.js';
import { EVENTO_RESULTADO_INVENTARIO } from '../lib/resultadoInventario.js';
import { calcularBonoSucursal } from '../lib/bonosData.js';
import { ajusteRetardoBono, cargarRetardosBono } from '../lib/bonosRetardos.js';
import { cargarDescansosHoyBono } from '../lib/bonosDescanso.js';
import { EVENTO_BONOS_REACTIVACIONES } from '../lib/bonosReactivaciones.js';
import { EVENTO_DESCANSOS_AUTORIZADOS } from '../lib/descansosAutorizados.js';
import { EVENTO_PLAN_HORARIO } from '../lib/planHorarioSync.js';
import {
  DIAS_BLOQUEO_BONO_POR_FALTA,
  cargarBloqueosBonoPorFalta,
  cargarUsuariosResumen,
} from '../lib/resumenDiasAsistencia.js';
import { resolverTipoEmpleado } from '../lib/empleadosVisibles.js';
import { usuarioEstaActivo } from '../lib/usuariosAuth.js';
import PanelAutorizarDescanso from './PanelAutorizarDescanso.jsx';
import PanelReactivarBono, { FilaReactivarBono } from './PanelReactivarBono.jsx';
import PanelBloquearBono from './PanelBloquearBono.jsx';

function fmtMoney(n) {
  return `$${(Number(n) || 0).toLocaleString('es-MX', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
}

function fmtDia(ymd) {
  if (!ymd) return '—';
  const [y, m, d] = String(ymd).slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

function parseMontoInput(raw) {
  const s = String(raw ?? '').trim().replace(/,/g, '');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function plantillaTiendaBono(usuarios, sucursal) {
  const suc = normalizarCodigoTienda(sucursal);
  return (usuarios || []).filter((u) => {
    if (!usuarioEstaActivo(u)) return false;
    if (normalizarRol(u.rol) === 'Administrador') return false;
    if (resolverTipoEmpleado(u) !== 'tienda') return false;
    const sucU = normalizarCodigoTienda(u.sucursal_id);
    if (!sucU || sucU === 'MAIN') return false;
    if (suc && sucU !== suc) return false;
    return true;
  });
}

/**
 * Widget de bono en Inicio de cada sucursal (parpadea si hay bono > 0).
 * Ingresa el monto de la recolección → el tabulador da lo que cobra TD y lo que cobra TN.
 * Falta → esa parte es $0 y no se suma a los demás (7 días a partir de la falta).
 * Descanso hoy en el plan horario → $0 ese día; su parte no se suma a los demás.
 */
export default function PanelBonoInicio({
  supabase,
  sucursal,
  inventario = [],
  user = null,
  onNavigateConfig,
}) {
  const [pack, setPack] = useState(null);
  const [bloqueosFalta, setBloqueosFalta] = useState([]);
  const [avisoDescansos, setAvisoDescansos] = useState('');
  const [avisoReactivaciones, setAvisoReactivaciones] = useState('');
  const [avisoBloqueos, setAvisoBloqueos] = useState('');
  const [usuarios, setUsuarios] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [montoInput, setMontoInput] = useState('');
  const [retardosPorClave, setRetardosPorClave] = useState({});
  const [descansoHoy, setDescansoHoy] = useState([]);

  useEffect(() => {
    if (!supabase || !sucursal || esAlmacenCentral(sucursal)) {
      setPack(null);
      setBloqueosFalta([]);
      setUsuarios([]);
      setDescansoHoy([]);
      setCargando(false);
      return undefined;
    }
    let ok = true;
    const load = async () => {
      setCargando(true);
      const [res, bloq, uRes] = await Promise.all([
        calcularBonoSucursal(supabase, { sucursal, inventario }),
        cargarBloqueosBonoPorFalta(supabase, { sucursalId: sucursal }),
        cargarUsuariosResumen(supabase, { sucursalId: sucursal }),
      ]);
      if (!ok) return;
      setPack(res);
      setBloqueosFalta(bloq?.data || []);
      setAvisoDescansos(bloq?.avisoDescansos || '');
      setAvisoReactivaciones(bloq?.avisoReactivaciones || '');
      setAvisoBloqueos(bloq?.avisoBloqueos || '');
      setUsuarios(uRes?.data || []);
      let retardos = {};
      let descansos = [];
      if (res?.ok) {
        const plantilla = plantillaTiendaBono(uRes?.data || [], sucursal);
        try {
          descansos = await cargarDescansosHoyBono(supabase, { plantilla });
        } catch {
          descansos = [];
        }
        try {
          retardos = await cargarRetardosBono(supabase, {
            sucursal,
            desde: res.periodo?.desde,
            hasta: res.periodo?.hasta,
            plantilla,
            config: res.config,
          });
        } catch {
          retardos = {};
        }
      }
      if (!ok) return;
      setDescansoHoy(descansos || []);
      setRetardosPorClave(retardos || {});
      setCargando(false);
    };
    load();
    const onCfg = () => load();
    window.addEventListener(EVENTO_BONOS_CONFIG, onCfg);
    window.addEventListener(EVENTO_RESULTADO_INVENTARIO, onCfg);
    window.addEventListener(EVENTO_DESCANSOS_AUTORIZADOS, onCfg);
    window.addEventListener(EVENTO_BONOS_REACTIVACIONES, onCfg);
    window.addEventListener(EVENTO_PLAN_HORARIO, onCfg);
    const t = setInterval(load, 5 * 60 * 1000);
    return () => {
      ok = false;
      window.removeEventListener(EVENTO_BONOS_CONFIG, onCfg);
      window.removeEventListener(EVENTO_RESULTADO_INVENTARIO, onCfg);
      window.removeEventListener(EVENTO_DESCANSOS_AUTORIZADOS, onCfg);
      window.removeEventListener(EVENTO_BONOS_REACTIVACIONES, onCfg);
      window.removeEventListener(EVENTO_PLAN_HORARIO, onCfg);
      clearInterval(t);
    };
  }, [supabase, sucursal, inventario]);

  const recargarBloqueos = async () => {
    const bloq = await cargarBloqueosBonoPorFalta(supabase, { sucursalId: sucursal });
    setBloqueosFalta(bloq?.data || []);
    setAvisoDescansos(bloq?.avisoDescansos || '');
    setAvisoReactivaciones(bloq?.avisoReactivaciones || '');
    setAvisoBloqueos(bloq?.avisoBloqueos || '');
  };

  const montoCalc = useMemo(() => {
    const manual = parseMontoInput(montoInput);
    if (manual != null) return manual;
    return Number(pack?.recoleccionPeriodo ?? pack?.recoleccion) || 0;
  }, [montoInput, pack]);

  const rangoCalc = useMemo(() => {
    if (!pack?.ok) return { bono: 0, td: 0, tn: 0 };
    return rangoBonoPorMonto(montoCalc, pack.config);
  }, [pack, montoCalc]);

  const baseCalc = rangoCalc.bono;

  const pagosEmpleado = useMemo(() => {
    if (!pack?.ok) return [];
    return calcularPagosBonoPorEmpleado({
      base: rangoCalc.bono,
      td: rangoCalc.td,
      tn: rangoCalc.tn,
      pctTienda: pack.pct,
      plantilla: plantillaTiendaBono(usuarios, sucursal),
      bloqueosFalta,
      descansoHoy,
      ...ajusteRetardoBono(pack, retardosPorClave),
    });
  }, [pack, rangoCalc, usuarios, sucursal, bloqueosFalta, retardosPorClave, descansoHoy]);

  const pagosVisibles = useMemo(
    () => pagosEmpleado.filter((p) => !p.conFalta),
    [pagosEmpleado],
  );

  const reparto = useMemo(() => resumenRepartoBono(pagosEmpleado), [pagosEmpleado]);

  const totalPagar = reparto.totalAPagar;

  const bonoPorEmpleadoAlPct = useMemo(
    () => bonoFinal(reparto.partes > 0 ? reparto.parte : baseCalc, pack?.pct || 0),
    [reparto.partes, reparto.parte, baseCalc, pack?.pct],
  );

  if (esAlmacenCentral(sucursal)) return null;
  if (cargando && !pack) {
    return (
      <div className="card bono-panel" style={{ borderLeft: '4px solid #b45309' }}>
        <p className="muted" style={{ margin: 0 }}>Calculando bono…</p>
      </div>
    );
  }
  if (!pack?.ok || pack.activo === false) {
    if (pack && pack.activo === false) {
      return (
        <div className="card bono-panel" style={{ borderLeft: '4px solid #a8a29e' }}>
          <h3 style={{ margin: 0, color: '#78716c', fontSize: '1rem' }}>Bono por recolección</h3>
          <p className="muted" style={{ margin: '0.35rem 0 0', fontSize: '0.85rem' }}>Sistema de bono desactivado en Configuración.</p>
        </div>
      );
    }
    return null;
  }

  const hayBono = totalPagar > 0 || bonoPorEmpleadoAlPct > 0;
  const clase = hayBono ? 'bono-panel bono-panel-parpadeo' : 'bono-panel';
  const fallos = (pack.reglas || []).filter((r) => !r.ok).length;
  const invVentana = pack.metricas?.inventarioVentana;
  return (
    <div className={`card ${clase}`} style={{ borderLeft: `4px solid ${hayBono ? '#b45309' : '#a8a29e'}` }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div>
          <h3 style={{ margin: 0, color: '#b45309', fontSize: '1.05rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            {hayBono && <span className="bono-punto-parpadeo" aria-hidden />}
            Bonos {etiquetaTienda(sucursal)}
          </h3>
          <p className="muted" style={{ margin: '0.25rem 0 0', fontSize: '0.78rem' }}>
            {pack.periodo?.label || 'Periodo'}
            {pack.recoleccionPeriodo > 0 ? (
              <> · Periodo acumulado {fmtMoney(pack.recoleccionPeriodo)}</>
            ) : null}
          </p>
          <p className="muted" style={{ margin: '0.35rem 0 0', fontSize: '0.75rem', maxWidth: 480 }}>
            Ingresa el monto de <strong>esta recolección</strong>. El tabulador marca el bono y lo que cobra
            cada turno: TD y TN. Con venta de $3,846 el rango es $100, así que el día cobra $100 y la noche $100.
            Si hay dos personas en el mismo turno, parten esa columna. Cada factor encendido aporta el porcentaje
            que se edita. Si uno tiene falta, cobra $0 y el otro se queda con su parte.
            Tres retardos del reloj (15 min) quitan la parte de ese factor.
            Se respetan las faltas de los {DIAS_BLOQUEO_BONO_POR_FALTA} días anteriores al 15/11.
            Las más viejas no cuentan. Quien falte queda sin bono {DIAS_BLOQUEO_BONO_POR_FALTA} días desde ese día.
          </p>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#b45309' }}>
            {pack.pct}%
          </div>
          <div className="muted" style={{ fontSize: '0.75rem', marginTop: 2 }}>
            Tabulador {fmtMoney(baseCalc)}
            {pack.penalizacionTotal > 0 ? ` · −${pack.penalizacionTotal}%` : ' · completo'}
          </div>
        </div>
      </div>

      <div
        style={{
          marginTop: '0.85rem',
          padding: '0.65rem 0.75rem',
          borderRadius: 8,
          border: '1px solid rgba(180,83,9,0.35)',
          background: 'rgba(180,83,9,0.07)',
        }}
      >
        <label style={{ display: 'block', fontSize: '0.88rem', fontWeight: 700, color: '#b45309', marginBottom: 6 }}>
          Monto de la recolección
        </label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', alignItems: 'flex-end' }}>
          <div style={{ flex: '1 1 160px', minWidth: 140 }}>
            <input
              className="input"
              type="number"
              min={0}
              step={1}
              inputMode="decimal"
              placeholder="Ej. 6900"
              value={montoInput}
              onChange={(e) => setMontoInput(e.target.value)}
              style={{ width: '100%', fontSize: '1.1rem', fontWeight: 700 }}
              aria-label="Monto de recolección para calcular bono"
            />
          </div>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ fontSize: '0.78rem' }}
            onClick={() => setMontoInput('')}
            disabled={!montoInput}
          >
            Usar periodo
          </button>
        </div>
        <div
          style={{
            marginTop: '0.65rem',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
            gap: '0.45rem',
            fontSize: '0.8rem',
          }}
        >
          <div>
            <div className="muted" style={{ fontSize: '0.7rem' }}>Recolección</div>
            <strong>{fmtMoney(montoCalc)}</strong>
          </div>
          <div>
            <div className="muted" style={{ fontSize: '0.7rem' }}>Tabulador c/u</div>
            <strong>{fmtMoney(baseCalc)}</strong>
          </div>
          <div>
            <div className="muted" style={{ fontSize: '0.7rem' }}>% medidores</div>
            <strong>{pack.pct}%</strong>
            <span className="muted" style={{ marginLeft: 4 }}>
              ({fallos === 0 ? 'completo' : `${fallos} factor${fallos === 1 ? '' : 'es'} sin cumplir`})
            </span>
          </div>
          <div>
            <div className="muted" style={{ fontSize: '0.7rem' }}>Paga c/u al {pack.pct}%</div>
            <strong style={{ color: '#b45309' }}>{fmtMoney(bonoPorEmpleadoAlPct)}</strong>
          </div>
          <div>
            <div className="muted" style={{ fontSize: '0.7rem' }}>
              A pagar {reparto.sinCobro > 0 || reparto.enDescanso > 0
                ? `(${[
                  reparto.sinCobro > 0 ? `${reparto.sinCobro} con falta` : '',
                  reparto.enDescanso > 0 ? `${reparto.enDescanso} en descanso` : '',
                ].filter(Boolean).join(', ')})`
                : ''}
            </div>
            <strong style={{ color: '#b45309' }}>{fmtMoney(totalPagar)}</strong>
          </div>
        </div>
        {reparto.partes >= 1 && baseCalc > 0 ? (
          <p className="muted" style={{ margin: '0.5rem 0 0', fontSize: '0.72rem' }}>
            Tabulador {fmtMoney(baseCalc)} para TD y para TN × {pack.pct}%.
            {reparto.sinCobro > 0 || reparto.enDescanso > 0
              ? `${reparto.sinCobro > 0 ? ` Quien tiene falta no cobra por ${DIAS_BLOQUEO_BONO_POR_FALTA} días.` : ''}${reparto.enDescanso > 0 ? ' Quien descansa hoy (plan horario) no cobra hoy.' : ''} A pagar ${fmtMoney(reparto.totalAPagar)}.`
              : ` Se paga a ${reparto.cobran} empleado${reparto.cobran === 1 ? '' : 's'}.`}
          </p>
        ) : montoCalc > 0 && baseCalc > 0 ? (
          <p className="muted" style={{ margin: '0.5rem 0 0', fontSize: '0.72rem' }}>
            {fmtMoney(montoCalc)} → tabulador {fmtMoney(baseCalc)} × {pack.pct}% = {fmtMoney(bonoPorEmpleadoAlPct)}.
          </p>
        ) : (
          <p className="muted" style={{ margin: '0.5rem 0 0', fontSize: '0.72rem' }}>
            Ejemplo: tabulador $200 al 100% → $200 al diurno y $200 al nocturno.
            Si uno falta, ese queda en $0 por {DIAS_BLOQUEO_BONO_POR_FALTA} días y el otro sigue con sus $200.
          </p>
        )}
      </div>

      <div
        style={{
          marginTop: '0.85rem',
          padding: '0.65rem 0.75rem',
          borderRadius: 8,
          border: '1px solid rgba(180,83,9,0.28)',
          background: 'rgba(180,83,9,0.05)',
        }}
      >
        <h4 style={{ margin: '0 0 0.35rem', fontSize: '0.88rem', color: '#b45309' }}>
          Pago por empleado (ecuación)
        </h4>
        <p className="muted" style={{ margin: '0 0 0.55rem', fontSize: '0.74rem' }}>
          <code style={{ fontSize: '0.72rem' }}>pago = su parte del tabulador × % medidores</code>
          {' · '}si hay falta o descanso hoy en el plan horario: <code style={{ fontSize: '0.72rem' }}>$0</code> y esa parte no pasa a los demás.
          Cada tienda es independiente.
        </p>
        {pagosVisibles.length === 0 ? (
          <p className="muted" style={{ margin: 0, fontSize: '0.8rem' }}>
            {pagosEmpleado.length > 0
              ? 'Nadie aparece: tienen falta vigente. El nombre vuelve a los 7 días de esa falta.'
              : 'Sin empleados de tienda en la plantilla de esta sucursal.'}
          </p>
        ) : (
          <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: '0.35rem' }}>
            {pagosVisibles.map((p) => (
              <li
                key={p.clave || p.id || p.nombre}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: '0.5rem',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  fontSize: '0.82rem',
                  padding: '0.4rem 0.5rem',
                  borderRadius: 6,
                  background: p.conFalta || p.descanso ? 'rgba(185,28,28,0.08)' : 'rgba(255,255,255,0.75)',
                  border: `1px solid ${p.conFalta || p.descanso ? 'rgba(185,28,28,0.25)' : 'rgba(0,0,0,0.06)'}`,
                }}
              >
                <span style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: '0.78rem' }}>
                  {p.ecuacion}
                </span>
                <strong style={{ color: p.pago > 0 ? '#b45309' : '#b91c1c' }}>
                  {fmtMoney(p.pago)}
                </strong>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div
        style={{
          marginTop: '0.85rem',
          padding: '0.65rem 0.75rem',
          borderRadius: 8,
          border: '1px solid rgba(185,28,28,0.25)',
          background: bloqueosFalta.length ? 'rgba(185,28,28,0.06)' : 'rgba(0,0,0,0.02)',
        }}
      >
        <h4 style={{ margin: '0 0 0.35rem', fontSize: '0.88rem', color: '#b91c1c' }}>
          Sin bono por falta (empleados de tienda)
        </h4>
        <p className="muted" style={{ margin: '0 0 0.5rem', fontSize: '0.74rem' }}>
          El nombre sale de la lista de bono. Descanso del plan horario
          (Checador → Plan) o descanso autorizado no es falta.
          Se respetan las faltas de los {DIAS_BLOQUEO_BONO_POR_FALTA} días anteriores al 15/11. Las más viejas no cuentan.
          Quien falte queda sin bono {DIAS_BLOQUEO_BONO_POR_FALTA} días desde ese día, si no vuelve a faltar.
          Administrador o gerente puede reactivar (o corregir la fecha) a cualquier empleado directo,
          o bloquearle el bono los días que indique.
        </p>
        {avisoDescansos ? (
          <p style={{ margin: '0 0 0.45rem', fontSize: '0.74rem', color: '#b45309' }}>{avisoDescansos}</p>
        ) : null}
        {avisoReactivaciones ? (
          <p style={{ margin: '0 0 0.45rem', fontSize: '0.74rem', color: '#b45309' }}>{avisoReactivaciones}</p>
        ) : null}
        {avisoBloqueos ? (
          <p style={{ margin: '0 0 0.45rem', fontSize: '0.74rem', color: '#b45309' }}>{avisoBloqueos}</p>
        ) : null}
        {bloqueosFalta.length === 0 ? (
          <p className="muted" style={{ margin: 0, fontSize: '0.8rem' }}>
            Nadie de la plantilla en ventana de bloqueo por falta.
          </p>
        ) : (
          <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: '0.3rem' }}>
            {bloqueosFalta.map((b) => (
              <li
                key={`${b.clave}-${b.faltaYmd}`}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: '0.5rem',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  fontSize: '0.8rem',
                  padding: '0.35rem 0.45rem',
                  borderRadius: 6,
                  background: 'rgba(255,255,255,0.7)',
                }}
              >
                <span>
                  <strong>{b.nombre}</strong>
                  <span className="muted" style={{ marginLeft: 6 }}>
                    {b.faltasCount > 1
                      ? `${b.faltasCount} faltas (${fmtDia(b.primeraFaltaYmd)} → ${fmtDia(b.faltaYmd)})`
                      : b.faltasCount === 1 ? `falta ${fmtDia(b.faltaYmd)}` : null}
                    {b.diasAcumuladosExtra > 0 ? (
                      <span> · +{b.diasAcumuladosExtra}d acumulados</span>
                    ) : null}
                    {b.bloqueoManual ? (
                      <span>
                        {b.faltasCount > 0 ? ' · ' : ''}
                        bloqueado {b.bloqueoManual.dias}d desde {fmtDia(b.bloqueoManual.desdeYmd)}
                        {b.bloqueoManual.motivo ? ` (${b.bloqueoManual.motivo})` : ''}
                      </span>
                    ) : null}
                  </span>
                </span>
                <span style={{ display: 'inline-flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                  <span style={{ color: '#b91c1c', fontWeight: 700 }}>
                    vuelve {fmtDia(b.vuelveBonoYmd || b.sinBonoHasta)}
                    <span className="muted" style={{ fontWeight: 500, marginLeft: 4 }}>
                      ({b.diasRestantes}d · 0%)
                    </span>
                  </span>
                  <FilaReactivarBono
                    supabase={supabase}
                    user={user}
                    bloqueo={b}
                    usuarios={usuarios}
                    onHecho={recargarBloqueos}
                  />
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <PanelAutorizarDescanso
        supabase={supabase}
        sucursal={sucursal}
        user={user}
        usuarios={usuarios}
        onCambio={recargarBloqueos}
      />

      <PanelReactivarBono
        supabase={supabase}
        sucursal={sucursal}
        user={user}
        usuarios={usuarios}
        onCambio={recargarBloqueos}
      />

      <PanelBloquearBono
        supabase={supabase}
        sucursal={sucursal}
        user={user}
        usuarios={usuarios}
        onCambio={recargarBloqueos}
      />

      <ul style={{ margin: '0.75rem 0 0', padding: 0, listStyle: 'none', display: 'grid', gap: '0.35rem' }}>
        {(pack.reglas || []).map((r) => (
          <li
            key={r.id}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              gap: '0.5rem',
              fontSize: '0.8rem',
              padding: '0.35rem 0.5rem',
              borderRadius: 8,
              background: r.ok ? 'rgba(21,128,61,0.08)' : 'rgba(185,28,28,0.08)',
            }}
          >
            <span>
              <strong style={{ color: r.ok ? '#15803d' : '#b91c1c' }}>{r.ok ? '✓' : '✗'}</strong>{' '}
              {r.label}
              {!r.ok && r.penalizacionPct > 0 ? (
                <span style={{ color: '#b91c1c', marginLeft: 4 }}>−{r.penalizacionPct}%</span>
              ) : null}
              {r.ok ? (
                <span style={{ color: '#15803d', marginLeft: 4 }}>OK</span>
              ) : null}
            </span>
            <span className="muted">{r.valor} <span style={{ opacity: 0.75 }}>({r.requerido})</span></span>
          </li>
        ))}
      </ul>

      <p className="muted" style={{ margin: '0.55rem 0 0', fontSize: '0.7rem' }}>
        Ventanas: evaluación {pack.metricas?.evaluacionVentanaDias || 15} días
        {pack.metricas?.evaluacionFecha ? ` (últ. ${fmtDia(pack.metricas.evaluacionFecha)})` : ''}
        {' · '}checklist semanal (&lt;4 días baja %)
        {' · '}inventario {invVentana ? `${invVentana.desde}→${invVentana.hasta}` : '8 días'}
        {invVentana?.etiquetaDia ? ` (${invVentana.etiquetaDia})` : ''}
        {' · '}falta {DIAS_BLOQUEO_BONO_POR_FALTA} días.
      </p>

      {typeof onNavigateConfig === 'function' && (
        <button type="button" className="btn btn-ghost" style={{ marginTop: '0.65rem', fontSize: '0.8rem' }} onClick={onNavigateConfig}>
          Ajustar parámetros en Configuración
        </button>
      )}
    </div>
  );
}
