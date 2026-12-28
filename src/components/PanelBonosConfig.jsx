import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { etiquetaTienda, listarSucursalesOperativas } from '../constants/sucursales.js';
import {
  AVISO_FALTA_BONOS_SQL,
  BONOS_CONFIG_DEFAULT,
  leerBonosConfig,
  IDS_FACTORES_BONO,
  normalizarBonosConfig,
  persistirBonosConfig,
  sincronizarBonosConfigDesdeNube,
} from '../lib/bonosConfig.js';
import { calcularBonosVariasSucursales } from '../lib/bonosData.js';
import { cargarUsuariosResumen } from '../lib/resumenDiasAsistencia.js';
import PanelReactivarBono from './PanelReactivarBono.jsx';
import PanelBloquearBono from './PanelBloquearBono.jsx';

function fmtMoney(n) {
  return `$${(Number(n) || 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * Submódulo Configuración → Bonos: editar parámetros + monitoreo por tienda.
 */
export default function PanelBonosConfig({ supabase, inventario = [], esAdmin = false, user = null }) {
  const [cfg, setCfg] = useState(() => leerBonosConfig());
  const [msg, setMsg] = useState('');
  const [aviso, setAviso] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [tab, setTab] = useState('params'); // params | monitor | reactivar
  const [monitor, setMonitor] = useState([]);
  const [cargandoMon, setCargandoMon] = useState(false);
  const [usuariosAll, setUsuariosAll] = useState([]);

  const tiendas = useMemo(() => listarSucursalesOperativas(), []);

  useEffect(() => {
    let ok = true;
    (async () => {
      const sync = await sincronizarBonosConfigDesdeNube(supabase);
      if (!ok) return;
      if (sync.aviso) setAviso(sync.aviso);
      setCfg(leerBonosConfig());
    })();
    return () => { ok = false; };
  }, [supabase]);

  const cargarMonitor = useCallback(async () => {
    if (!supabase) return;
    setCargandoMon(true);
    const rows = await calcularBonosVariasSucursales(supabase, {
      sucursales: tiendas,
      inventario,
      config: cfg,
    });
    setMonitor(rows);
    setCargandoMon(false);
  }, [supabase, tiendas, inventario, cfg]);

  useEffect(() => {
    if (tab === 'monitor') cargarMonitor();
  }, [tab, cargarMonitor]);

  useEffect(() => {
    if (tab !== 'reactivar' || !supabase) return undefined;
    let ok = true;
    cargarUsuariosResumen(supabase, {}).then((res) => {
      if (!ok) return;
      setUsuariosAll(res?.data || []);
    });
    return () => { ok = false; };
  }, [tab, supabase]);

  const setRango = (idx, patch) => {
    setCfg((c) => {
      const rangos = [...(c.rangos || [])];
      rangos[idx] = { ...rangos[idx], ...patch };
      return { ...c, rangos };
    });
  };

  const addRango = () => {
    setCfg((c) => ({
      ...c,
      rangos: [...(c.rangos || []), { min: 0, max: 0, bono: 0 }],
    }));
  };

  const delRango = (idx) => {
    setCfg((c) => ({ ...c, rangos: (c.rangos || []).filter((_, i) => i !== idx) }));
  };

  const setNivel = (idx, patch) => {
    setCfg((c) => {
      const nivelesPct = [...(c.nivelesPct || [])];
      nivelesPct[idx] = { ...nivelesPct[idx], ...patch };
      return { ...c, nivelesPct };
    });
  };

  const setRegla = (key, patch) => {
    setCfg((c) => ({
      ...c,
      reglas: {
        ...c.reglas,
        [key]: { ...c.reglas[key], ...patch },
      },
    }));
  };

  const guardar = async () => {
    if (!esAdmin) {
      setMsg('Solo administrador puede guardar parámetros de bono.');
      return;
    }
    setGuardando(true);
    setMsg('');
    const norm = normalizarBonosConfig(cfg);
    const res = await persistirBonosConfig(norm, supabase);
    setGuardando(false);
    setCfg(res.local);
    if (res.remoto?.sinTabla) {
      setAviso(AVISO_FALTA_BONOS_SQL);
      setMsg('Guardado en este equipo. Ejecuta el SQL para sincronizar en todas las cajas.');
      return;
    }
    if (res.remoto && !res.remoto.ok) {
      setMsg(`Guardado local, pero no se sincronizó: ${res.remoto.error || 'error'}`);
      return;
    }
    setMsg('Parámetros de bono guardados y sincronizados.');
  };

  const restaurar = () => {
    if (!confirm('¿Restaurar valores por defecto del bono?')) return;
    setCfg(normalizarBonosConfig(BONOS_CONFIG_DEFAULT));
  };

  return (
    <div className="card" style={{ maxWidth: 900 }}>
      <h3 style={{ margin: '0 0 0.35rem', color: '#b45309' }}>Bonos por recolección</h3>
      <p className="muted" style={{ marginTop: 0, fontSize: '0.85rem' }}>
        El tabulador marca el bono y, en las columnas <strong>TD</strong> y <strong>TN</strong>, lo que cobra cada turno.
        De $3,000 a $4,000 el bono es $100: el día cobra $100 y la noche $100. Si dos personas comparten turno, parten esa columna.
        La venta es moneda tope menos moneda final y se recalcula en cada cierre del corte virtual.
        Los factores encendidos se reparten el 100% del tabulador. Si uno falla, se pierde solo su parte. Si está apagado, los demás se quedan con el total.
        Una falta quita el bono <strong>7 días</strong> a partir de esa falta. El pago se entrega en la recolección.
      </p>

      <div style={{ display: 'flex', gap: '0.4rem', marginBottom: '1rem' }}>
        <button type="button" className={`btn ${tab === 'params' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setTab('params')}>
          Parámetros
        </button>
        <button type="button" className={`btn ${tab === 'monitor' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setTab('monitor')}>
          Monitoreo
        </button>
        <button type="button" className={`btn ${tab === 'reactivar' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setTab('reactivar')}>
          Reactivar / bloquear bono
        </button>
      </div>

      {aviso && (
        <div style={{ background: '#fff7ed', border: '1px solid #fdba74', color: '#9a3412', borderRadius: 8, padding: '0.65rem', marginBottom: '0.75rem', fontSize: '0.85rem' }}>
          {aviso}
        </div>
      )}
      {msg && (
        <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', color: '#166534', borderRadius: 8, padding: '0.65rem', marginBottom: '0.75rem', fontSize: '0.85rem' }}>
          {msg}
        </div>
      )}

      {tab === 'params' && (
        <>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
            <input type="checkbox" checked={cfg.activo !== false} onChange={(e) => setCfg({ ...cfg, activo: e.target.checked })} />
            <strong>Sistema de bono activo</strong>
          </label>

          <label className="muted" style={{ display: 'block', marginBottom: '1rem' }}>
            Periodo de cálculo
            <select
              className="input"
              style={{ marginTop: '0.35rem' }}
              value={cfg.periodo || 'semana'}
              onChange={(e) => setCfg({ ...cfg, periodo: e.target.value })}
            >
              <option value="semana">Semana de nómina (sáb–vie)</option>
              <option value="dia">Solo el día de hoy</option>
            </select>
          </label>

          <h4 style={{ margin: '0 0 0.5rem', color: 'var(--brand-blue)' }}>Rangos de recolección → bono base</h4>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
            {(cfg.rangos || []).map((r, idx) => (
              <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 0.8fr 0.7fr 0.7fr auto', gap: '0.35rem', alignItems: 'end' }}>
                <label className="muted" style={{ fontSize: '0.75rem' }}>
                  Desde $
                  <input className="input" type="number" value={r.min} onChange={(e) => setRango(idx, { min: Number(e.target.value) })} />
                </label>
                <label className="muted" style={{ fontSize: '0.75rem' }}>
                  Hasta $
                  <input className="input" type="number" value={r.max} onChange={(e) => setRango(idx, { max: Number(e.target.value) })} />
                </label>
                <label className="muted" style={{ fontSize: '0.75rem' }}>
                  Bono $
                  <input
                    className="input"
                    type="number"
                    value={r.bono}
                    onChange={(e) => {
                      const bono = Number(e.target.value);
                      const patch = { bono };
                      if (r.td == null || Number(r.td) === Number(r.bono)) patch.td = bono;
                      if (r.tn == null || Number(r.tn) === Number(r.bono)) patch.tn = bono;
                      setRango(idx, patch);
                    }}
                  />
                </label>
                <label className="muted" style={{ fontSize: '0.75rem' }}>
                  TD $
                  <input className="input" type="number" value={r.td ?? r.bono} onChange={(e) => setRango(idx, { td: Number(e.target.value) })} />
                </label>
                <label className="muted" style={{ fontSize: '0.75rem' }}>
                  TN $
                  <input className="input" type="number" value={r.tn ?? r.bono} onChange={(e) => setRango(idx, { tn: Number(e.target.value) })} />
                </label>
                <button type="button" className="btn btn-ghost" style={{ color: 'var(--danger)' }} onClick={() => delRango(idx)}>✕</button>
              </div>
            ))}
          </div>
          <button type="button" className="btn btn-ghost" style={{ marginTop: '0.5rem' }} onClick={addRango}>+ Rango</button>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', margin: '0.75rem 0 1rem' }}>
            <input
              type="checkbox"
              checked={cfg.topeSuperiorUsaUltimo !== false}
              onChange={(e) => setCfg({ ...cfg, topeSuperiorUsaUltimo: e.target.checked })}
            />
            <span className="muted" style={{ fontSize: '0.85rem' }}>Si la recolección supera el último rango, usar el bono máximo</span>
          </label>

          <h4 style={{ margin: '0 0 0.5rem', color: 'var(--brand-blue)' }}>Cálculo del %</h4>
          <p className="muted" style={{ fontSize: '0.8rem', marginTop: 0 }}>
            Modo recomendado: <strong>reparto</strong> entre los factores encendidos. El modo “conteo de reglas” es legacy.
          </p>
          <label className="muted" style={{ display: 'block', marginBottom: '1rem' }}>
            Modo
            <select
              className="input"
              style={{ marginTop: '0.35rem' }}
              value={cfg.modoCalculo || 'penalizaciones'}
              onChange={(e) => setCfg({ ...cfg, modoCalculo: e.target.value })}
            >
              <option value="penalizaciones">Reparto del 100% entre factores encendidos</option>
              <option value="reglas">Legacy: conteo de reglas → niveles %</option>
            </select>
          </label>

          {(cfg.modoCalculo || 'penalizaciones') === 'reglas' && (
            <>
              <h4 style={{ margin: '0 0 0.5rem', color: 'var(--brand-blue)' }}>Niveles de cumplimiento → % (legacy)</h4>
              <p className="muted" style={{ fontSize: '0.8rem', marginTop: 0 }}>Según cuántas reglas se cumplen (de 0 a 4).</p>
              {(cfg.nivelesPct || []).map((n, idx) => (
                <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', marginBottom: '0.35rem' }}>
                  <label className="muted" style={{ fontSize: '0.75rem' }}>
                    Mín. reglas cumplidas
                    <input className="input" type="number" min={0} max={4} value={n.reglasMin} onChange={(e) => setNivel(idx, { reglasMin: Number(e.target.value) })} />
                  </label>
                  <label className="muted" style={{ fontSize: '0.75rem' }}>
                    % del bono
                    <input className="input" type="number" min={0} max={100} value={n.pct} onChange={(e) => setNivel(idx, { pct: Number(e.target.value) })} />
                  </label>
                </div>
              ))}
            </>
          )}

          <h4 style={{ margin: '1rem 0 0.5rem', color: 'var(--brand-blue)' }}>Factores del bono</h4>
          <p className="muted" style={{ fontSize: '0.8rem', marginTop: 0 }}>
            {(() => {
              const activos = IDS_FACTORES_BONO.filter((k) => cfg.reglas?.[k]?.activo !== false);
              if (!activos.length) return 'Todos apagados: se paga el 100% del tabulador. Solo la falta quita el bono.';
              const parte = Math.round((100 / activos.length) * 100) / 100;
              return `${activos.length} encendido${activos.length === 1 ? '' : 's'}: cada uno vale ${parte}% del tabulador. Si se cumplen todos, cada turno cobra su columna.`;
            })()}
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ border: '1px solid var(--border)', borderRadius: 8, padding: '0.55rem 0.65rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                <strong>Faltantes de efectivo</strong>
                <button
                  type="button"
                  className={cfg.reglas.faltanteCero.activo !== false ? 'btn btn-primary' : 'btn btn-ghost'}
                  onClick={() => setRegla('faltanteCero', { activo: !(cfg.reglas.faltanteCero.activo !== false) })}
                >
                  {cfg.reglas.faltanteCero.activo !== false ? 'Encendido' : 'Apagado'}
                </button>
              </div>
              <p className="muted" style={{ fontSize: '0.78rem', margin: '0.35rem 0 0.5rem' }}>
                Se toma de gastos del corte con categoría FALTANTE. Si hay faltante, no suma este porcentaje.
              </p>
              <label className="muted" style={{ fontSize: '0.72rem' }}>
                Porcentaje del bono
                <input className="input" type="number" min={0} max={100} style={{ width: 80, marginTop: 2 }} value={cfg.reglas.faltanteCero.penalizacionPct ?? 20} onChange={(e) => setRegla('faltanteCero', { penalizacionPct: Number(e.target.value) })} />
              </label>
            </div>

            <div style={{ border: '1px solid var(--border)', borderRadius: 8, padding: '0.55rem 0.65rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                <strong>Check list</strong>
                <button
                  type="button"
                  className={cfg.reglas.checklistDiario.activo !== false ? 'btn btn-primary' : 'btn btn-ghost'}
                  onClick={() => setRegla('checklistDiario', { activo: !(cfg.reglas.checklistDiario.activo !== false) })}
                >
                  {cfg.reglas.checklistDiario.activo !== false ? 'Encendido' : 'Apagado'}
                </button>
              </div>
              <p className="muted" style={{ fontSize: '0.78rem', margin: '0.35rem 0 0.5rem' }}>
                Ideal: llenar de {cfg.reglas.checklistDiario.diasPenalizaSiHasta ?? 4} a {cfg.reglas.checklistDiario.diasEsperados ?? 6} días.
                Menos de {cfg.reglas.checklistDiario.diasPenalizaSiHasta ?? 4} pierde la parte de este factor.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                <label className="muted" style={{ fontSize: '0.72rem' }}>
                  Porcentaje del bono
                  <input className="input" type="number" min={0} max={100} style={{ width: 80, marginTop: 2 }} value={cfg.reglas.checklistDiario.penalizacionPct ?? 20} onChange={(e) => setRegla('checklistDiario', { penalizacionPct: Number(e.target.value) })} />
                </label>
                <label className="muted" style={{ fontSize: '0.72rem' }}>
                  Días esperados
                  <input className="input" type="number" min={1} max={7} style={{ width: 72, marginTop: 2 }} value={cfg.reglas.checklistDiario.diasEsperados ?? 6} onChange={(e) => setRegla('checklistDiario', { diasEsperados: Number(e.target.value) })} />
                </label>
                <label className="muted" style={{ fontSize: '0.72rem' }}>
                  Mínimo (sin castigo)
                  <input className="input" type="number" min={0} max={7} style={{ width: 72, marginTop: 2 }} value={cfg.reglas.checklistDiario.diasPenalizaSiHasta ?? 4} onChange={(e) => setRegla('checklistDiario', { diasPenalizaSiHasta: Number(e.target.value) })} />
                </label>
              </div>
            </div>

            <div style={{ border: '1px solid var(--border)', borderRadius: 8, padding: '0.55rem 0.65rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                <strong>Evaluación operativa</strong>
                <button
                  type="button"
                  className={cfg.reglas.evaluacionMinPct.activo !== false ? 'btn btn-primary' : 'btn btn-ghost'}
                  onClick={() => setRegla('evaluacionMinPct', { activo: !(cfg.reglas.evaluacionMinPct.activo !== false) })}
                >
                  {cfg.reglas.evaluacionMinPct.activo !== false ? 'Encendido' : 'Apagado'}
                </button>
              </div>
              <p className="muted" style={{ fontSize: '0.78rem', margin: '0.35rem 0 0.5rem' }}>
                Por debajo del mínimo se pierde la parte de este factor. Vigente {cfg.reglas.evaluacionMinPct.ventanaDias ?? 15} días.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                <label className="muted" style={{ fontSize: '0.72rem' }}>
                  Porcentaje del bono
                  <input className="input" type="number" min={0} max={100} style={{ width: 80, marginTop: 2 }} value={cfg.reglas.evaluacionMinPct.penalizacionPct ?? 20} onChange={(e) => setRegla('evaluacionMinPct', { penalizacionPct: Number(e.target.value) })} />
                </label>
                <label className="muted" style={{ fontSize: '0.72rem' }}>
                  Mínimo %
                  <input className="input" type="number" style={{ width: 80, marginTop: 2 }} value={cfg.reglas.evaluacionMinPct.minPct} onChange={(e) => setRegla('evaluacionMinPct', { minPct: Number(e.target.value) })} />
                </label>
                <label className="muted" style={{ fontSize: '0.72rem' }}>
                  Ventana (días)
                  <input className="input" type="number" min={1} max={60} style={{ width: 80, marginTop: 2 }} value={cfg.reglas.evaluacionMinPct.ventanaDias ?? 15} onChange={(e) => setRegla('evaluacionMinPct', { ventanaDias: Number(e.target.value) })} />
                </label>
              </div>
            </div>

            <div style={{ border: '1px solid var(--border)', borderRadius: 8, padding: '0.55rem 0.65rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                <strong>Inventario</strong>
                <button
                  type="button"
                  className={cfg.reglas.mermaMaxPct.activo !== false ? 'btn btn-primary' : 'btn btn-ghost'}
                  onClick={() => setRegla('mermaMaxPct', { activo: !(cfg.reglas.mermaMaxPct.activo !== false) })}
                >
                  {cfg.reglas.mermaMaxPct.activo !== false ? 'Encendido' : 'Apagado'}
                </button>
              </div>
              <p className="muted" style={{ fontSize: '0.78rem', margin: '0.35rem 0 0.5rem' }}>
                Si la merma supera el máximo se pierde la parte de este factor.
                Vigencia {cfg.reglas.mermaMaxPct.ventanaDias ?? 8} días según el día de inventario de la tienda.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                <label className="muted" style={{ fontSize: '0.72rem' }}>
                  Porcentaje del bono
                  <input className="input" type="number" min={0} max={100} style={{ width: 80, marginTop: 2 }} value={cfg.reglas.mermaMaxPct.penalizacionPct ?? 20} onChange={(e) => setRegla('mermaMaxPct', { penalizacionPct: Number(e.target.value) })} />
                </label>
                <label className="muted" style={{ fontSize: '0.72rem' }}>
                  Máx. merma %
                  <input className="input" type="number" step="0.1" style={{ width: 80, marginTop: 2 }} value={cfg.reglas.mermaMaxPct.maxPct} onChange={(e) => setRegla('mermaMaxPct', { maxPct: Number(e.target.value) })} />
                </label>
                <label className="muted" style={{ fontSize: '0.72rem' }}>
                  Ventana (días)
                  <input className="input" type="number" min={1} max={30} style={{ width: 80, marginTop: 2 }} value={cfg.reglas.mermaMaxPct.ventanaDias ?? 8} onChange={(e) => setRegla('mermaMaxPct', { ventanaDias: Number(e.target.value) })} />
                </label>
              </div>
            </div>

            <div style={{ border: '1px solid var(--border)', borderRadius: 8, padding: '0.55rem 0.65rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                <strong>Retardos</strong>
                <button
                  type="button"
                  className={cfg.reglas.retardos.activo !== false ? 'btn btn-primary' : 'btn btn-ghost'}
                  onClick={() => setRegla('retardos', { activo: !(cfg.reglas.retardos.activo !== false) })}
                >
                  {cfg.reglas.retardos.activo !== false ? 'Encendido' : 'Apagado'}
                </button>
              </div>
              <p className="muted" style={{ fontSize: '0.78rem', margin: '0.35rem 0 0.5rem' }}>
                Sale del reloj de empleados. Llegar más de {cfg.reglas.retardos.toleranciaMinutos ?? 15} min tarde es un retardo.
                Con {cfg.reglas.retardos.maxRetardos ?? 3} en el periodo se pierde la parte de este factor.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                <label className="muted" style={{ fontSize: '0.72rem' }}>
                  Porcentaje del bono
                  <input className="input" type="number" min={0} max={100} style={{ width: 80, marginTop: 2 }} value={cfg.reglas.retardos.penalizacionPct ?? 20} onChange={(e) => setRegla('retardos', { penalizacionPct: Number(e.target.value) })} />
                </label>
                <label className="muted" style={{ fontSize: '0.72rem' }}>
                  Tolerancia (min)
                  <input className="input" type="number" min={0} max={180} style={{ width: 80, marginTop: 2 }} value={cfg.reglas.retardos.toleranciaMinutos ?? 15} onChange={(e) => setRegla('retardos', { toleranciaMinutos: Number(e.target.value) })} />
                </label>
                <label className="muted" style={{ fontSize: '0.72rem' }}>
                  Retardos que lo pierden
                  <input className="input" type="number" min={1} max={31} style={{ width: 80, marginTop: 2 }} value={cfg.reglas.retardos.maxRetardos ?? 3} onChange={(e) => setRegla('retardos', { maxRetardos: Number(e.target.value) })} />
                </label>
              </div>
            </div>
          </div>

          <h4 style={{ margin: '1rem 0 0.5rem', color: 'var(--brand-blue)' }}>Bonos por turno (Check List) — legado</h4>
          <p className="muted" style={{ fontSize: '0.8rem', marginTop: 0 }}>
            Ya no se usa en Inicio: el checklist solo aporta ±% al bono de recolección.
            El monto se confirma con el botón <strong>Bono</strong> antes de recolectar.
            Deja esta opción desactivada.
          </p>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
            <input
              type="checkbox"
              checked={cfg.bonosTurno?.activo !== false}
              onChange={(e) => setCfg((c) => ({
                ...c,
                bonosTurno: { ...(c.bonosTurno || {}), activo: e.target.checked },
              }))}
            />
            Activar bonos por turno TD / TN
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '0.5rem' }}>
            <label className="muted" style={{ fontSize: '0.75rem' }}>
              Bono TD (turno día) $
              <input
                className="input"
                type="number"
                min={0}
                step="1"
                value={cfg.bonosTurno?.TD ?? 100}
                onChange={(e) => setCfg((c) => ({
                  ...c,
                  bonosTurno: { ...(c.bonosTurno || {}), TD: Number(e.target.value) },
                }))}
              />
            </label>
            <label className="muted" style={{ fontSize: '0.75rem' }}>
              Bono TN (turno noche) $
              <input
                className="input"
                type="number"
                min={0}
                step="1"
                value={cfg.bonosTurno?.TN ?? 50}
                onChange={(e) => setCfg((c) => ({
                  ...c,
                  bonosTurno: { ...(c.bonosTurno || {}), TN: Number(e.target.value) },
                }))}
              />
            </label>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '1.25rem' }}>
            <button type="button" className="btn btn-primary" disabled={guardando || !esAdmin} onClick={guardar}>
              {guardando ? 'Guardando…' : 'Guardar parámetros'}
            </button>
            <button type="button" className="btn btn-ghost" onClick={restaurar}>Restaurar defaults</button>
          </div>
          {!esAdmin && <p className="muted" style={{ fontSize: '0.8rem' }}>Solo un administrador puede guardar cambios.</p>}
        </>
      )}

      {tab === 'monitor' && (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
            <p className="muted" style={{ margin: 0, fontSize: '0.85rem' }}>
              Bonos estimados con datos de la app (recolecciones, faltantes, merma, evaluación, check list).
            </p>
            <button type="button" className="btn btn-ghost" onClick={cargarMonitor} disabled={cargandoMon}>
              {cargandoMon ? '…' : 'Actualizar'}
            </button>
          </div>
          {cargandoMon && <p className="muted">Cargando monitoreo…</p>}
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
              <thead>
                <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--border)' }}>
                  <th style={{ padding: '0.4rem' }}>Tienda</th>
                  <th style={{ padding: '0.4rem' }}>Recolección</th>
                  <th style={{ padding: '0.4rem' }}>Base</th>
                  <th style={{ padding: '0.4rem' }}>%</th>
                  <th style={{ padding: '0.4rem' }}>Bono</th>
                  <th style={{ padding: '0.4rem' }}>Turnos</th>
                  <th style={{ padding: '0.4rem' }}>Reglas</th>
                </tr>
              </thead>
              <tbody>
                {monitor.map((row) => (
                  <tr key={row.sucursal || Math.random()} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td style={{ padding: '0.45rem' }}>{etiquetaTienda(row.sucursal)}</td>
                    <td style={{ padding: '0.45rem' }}>{fmtMoney(row.recoleccion)}</td>
                    <td style={{ padding: '0.45rem' }}>{fmtMoney(row.base)}</td>
                    <td style={{ padding: '0.45rem' }}>{row.pct}%</td>
                    <td style={{ padding: '0.45rem', fontWeight: 800, color: row.bono > 0 ? '#b45309' : undefined }}>{fmtMoney(row.bono)}</td>
                    <td style={{ padding: '0.45rem', fontSize: '0.78rem' }}>
                      {row.bonosTurno?.activo
                        ? `TD ${fmtMoney(row.bonosTurno?.porTurno?.TD?.bono || 0)} · TN ${fmtMoney(row.bonosTurno?.porTurno?.TN?.bono || 0)}`
                        : '—'}
                    </td>
                    <td style={{ padding: '0.45rem' }}>
                      {(row.reglas || []).map((r) => (
                        <span key={r.id} title={`${r.label}: ${r.valor}`} style={{ marginRight: 4, color: r.ok ? '#15803d' : '#b91c1c' }}>
                          {r.ok ? '✓' : '✗'}
                        </span>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!cargandoMon && !monitor.length && <p className="muted">Sin datos.</p>}
        </>
      )}

      {tab === 'reactivar' && (
        <>
          <PanelReactivarBono
            supabase={supabase}
            sucursal=""
            user={user}
            usuarios={usuariosAll}
          />
          <PanelBloquearBono
            supabase={supabase}
            sucursal=""
            user={user}
            usuarios={usuariosAll}
          />
        </>
      )}
    </div>
  );
}
