import React, { useEffect, useMemo, useState } from 'react';
import { etiquetaTienda, normalizarCodigoTienda } from '../constants/sucursales.js';
import { resolverTipoEmpleado } from '../lib/empleadosVisibles.js';
import {
  AVISO_FALTA_BONOS_BLOQUEOS,
  DIAS_BLOQUEO_MANUAL_DEFAULT,
  DIAS_BLOQUEO_MANUAL_MAX,
  bloquearBonoEmpleado,
  etiquetaBloqueoBono,
  listarBonosBloqueos,
  quitarBloqueoBono,
} from '../lib/bonosBloqueos.js';
import { EVENTO_BONOS_REACTIVACIONES } from '../lib/bonosReactivaciones.js';
import { normalizarRol } from '../lib/roles.js';
import { hoyYmdNogales } from '../lib/corteCaja.js';
import { usuarioEstaActivo } from '../lib/usuariosAuth.js';

function plantillaDirectos(usuarios, sucursal) {
  const suc = normalizarCodigoTienda(sucursal);
  return (usuarios || [])
    .filter((u) => {
      if (!usuarioEstaActivo(u)) return false;
      if (normalizarRol(u.rol) === 'Administrador') return false;
      if (resolverTipoEmpleado(u) !== 'tienda') return false;
      const sucU = normalizarCodigoTienda(u.sucursal_id);
      if (!sucU || sucU === 'MAIN') return false;
      if (suc && sucU !== suc) return false;
      return true;
    })
    .sort((a, b) => {
      const sucCmp = String(a.sucursal_id || '').localeCompare(String(b.sucursal_id || ''));
      if (sucCmp) return sucCmp;
      return String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es');
    });
}

function etiquetaEmpleado(u, mostrarSucursal) {
  const nombre = String(u?.nombre || 'Sin nombre').trim() || 'Sin nombre';
  if (!mostrarSucursal) return nombre;
  const suc = etiquetaTienda(u?.sucursal_id);
  return suc ? `${nombre} · ${suc}` : nombre;
}

/**
 * Bloquear el bono de un empleado de tienda por N días (7 por defecto).
 * Visible para Administrador / Gerente.
 */
export default function PanelBloquearBono({
  supabase,
  sucursal = '',
  user,
  usuarios = [],
  onCambio = null,
}) {
  const rol = normalizarRol(user?.rol);
  const puede = rol === 'Administrador' || rol === 'Gerente';
  const suc = normalizarCodigoTienda(sucursal);
  const plantilla = useMemo(() => plantillaDirectos(usuarios, suc), [usuarios, suc]);
  const variasTiendas = !suc;

  const [usuarioId, setUsuarioId] = useState('');
  const [fecha, setFecha] = useState(() => hoyYmdNogales());
  const [dias, setDias] = useState(String(DIAS_BLOQUEO_MANUAL_DEFAULT));
  const [motivo, setMotivo] = useState('Bloqueo de bono');
  const [lista, setLista] = useState([]);
  const [aviso, setAviso] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const cargar = async () => {
    if (!supabase) return;
    const res = await listarBonosBloqueos(supabase, {
      sucursalId: suc,
      vigentesDesdeYmd: hoyYmdNogales(),
      limit: 200,
    });
    if (res.faltaTabla) setAviso(AVISO_FALTA_BONOS_BLOQUEOS);
    else setAviso(res.error || '');
    setLista(res.data || []);
  };

  useEffect(() => {
    if (!puede || !supabase) return undefined;
    void cargar();
    const onEvt = () => { void cargar(); };
    window.addEventListener(EVENTO_BONOS_REACTIVACIONES, onEvt);
    return () => window.removeEventListener(EVENTO_BONOS_REACTIVACIONES, onEvt);
  }, [puede, supabase, suc]);

  useEffect(() => {
    if (!usuarioId && plantilla.length) setUsuarioId(String(plantilla[0].id));
  }, [plantilla, usuarioId]);

  if (!puede) return null;

  const onBloquear = async (e) => {
    e.preventDefault();
    if (busy) return;
    const emp = plantilla.find((u) => String(u.id) === String(usuarioId));
    if (!emp) {
      setMsg('Elige un empleado de tienda (directo).');
      return;
    }
    const n = Math.round(Number(dias));
    if (!Number.isFinite(n) || n < 1 || n > DIAS_BLOQUEO_MANUAL_MAX) {
      setMsg(`Los días deben ser entre 1 y ${DIAS_BLOQUEO_MANUAL_MAX}.`);
      return;
    }
    if (!window.confirm(`¿Bloquear el bono de ${emp.nombre} ${n} día${n === 1 ? '' : 's'} desde ${fecha}?`)) return;
    setBusy(true);
    setMsg('');
    try {
      const res = await bloquearBonoEmpleado(supabase, {
        usuarioId: emp.id,
        nombre: emp.nombre,
        sucursalId: emp.sucursal_id || suc,
        desdeYmd: fecha,
        dias: n,
        motivo,
        autorizadoPor: user?.nombre || '',
        autorizadoPorRol: user?.rol || '',
      });
      if (!res.ok) {
        setMsg(res.error || 'No se pudo bloquear.');
        if (res.faltaTabla) setAviso(AVISO_FALTA_BONOS_BLOQUEOS);
        return;
      }
      setMsg(`${emp.nombre}: sin bono ${n} día${n === 1 ? '' : 's'} desde ${fecha}. Vuelve a cobrar el ${res.row?.vuelve_ymd || ''}.`);
      await cargar();
      if (typeof onCambio === 'function') await onCambio();
    } finally {
      setBusy(false);
    }
  };

  const onQuitar = async (row) => {
    if (busy || !row?.id) return;
    if (!window.confirm(`¿Quitar el bloqueo de bono de ${row.nombre || 'empleado'}?`)) return;
    setBusy(true);
    try {
      const res = await quitarBloqueoBono(supabase, row.id);
      if (!res.ok) {
        setMsg(res.error || 'No se pudo quitar.');
        return;
      }
      setMsg('Bloqueo eliminado.');
      await cargar();
      if (typeof onCambio === 'function') await onCambio();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      style={{
        marginTop: '0.85rem',
        padding: '0.65rem 0.75rem',
        borderRadius: 8,
        border: '1px solid rgba(185,28,28,0.28)',
        background: 'rgba(185,28,28,0.05)',
      }}
    >
      <h4 style={{ margin: '0 0 0.35rem', fontSize: '0.88rem', color: '#b91c1c' }}>
        Bloquear bono de empleado directo
      </h4>
      <p className="muted" style={{ margin: '0 0 0.55rem', fontSize: '0.74rem' }}>
        Quita el bono a un empleado de tienda aunque no tenga falta registrada.
        Queda sin bono los días que indiques (por defecto {DIAS_BLOQUEO_MANUAL_DEFAULT}) contando
        desde la fecha de inicio, y vuelve a cobrar al terminar. Para anularlo antes,
        pulsa <strong>Quitar</strong> o reactiva el bono con una fecha posterior al inicio.
        {suc ? <> {' '}Tienda: <strong>{etiquetaTienda(suc)}</strong>.</> : ' Todas las tiendas.'}
      </p>

      {aviso ? (
        <p style={{ margin: '0 0 0.5rem', fontSize: '0.78rem', color: '#b45309' }}>{aviso}</p>
      ) : null}

      <form
        onSubmit={onBloquear}
        style={{
          display: 'grid',
          gap: '0.45rem',
          gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
          alignItems: 'end',
        }}
      >
        <label className="muted" style={{ fontSize: '0.75rem' }}>
          Empleado de tienda
          <select
            className="select"
            style={{ marginTop: 4 }}
            value={usuarioId}
            onChange={(e) => setUsuarioId(e.target.value)}
          >
            {plantilla.length === 0 ? (
              <option value="">Sin empleados de tienda</option>
            ) : (
              plantilla.map((u) => (
                <option key={u.id} value={u.id}>{etiquetaEmpleado(u, variasTiendas)}</option>
              ))
            )}
          </select>
        </label>
        <label className="muted" style={{ fontSize: '0.75rem' }}>
          Sin bono desde
          <input
            className="input"
            type="date"
            style={{ marginTop: 4 }}
            value={fecha}
            onChange={(e) => setFecha(e.target.value)}
            required
          />
        </label>
        <label className="muted" style={{ fontSize: '0.75rem' }}>
          Días sin bono
          <input
            className="input"
            type="number"
            min={1}
            max={DIAS_BLOQUEO_MANUAL_MAX}
            step={1}
            style={{ marginTop: 4 }}
            value={dias}
            onChange={(e) => setDias(e.target.value)}
            required
          />
        </label>
        <label className="muted" style={{ fontSize: '0.75rem' }}>
          Motivo
          <input
            className="input"
            style={{ marginTop: 4 }}
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            placeholder="Bloqueo de bono"
          />
        </label>
        <button
          type="submit"
          className="btn btn-danger"
          disabled={busy || !plantilla.length}
          style={{ fontSize: '0.8rem' }}
        >
          {busy ? '…' : 'Bloquear bono'}
        </button>
      </form>

      {msg ? (
        <p style={{ margin: '0.5rem 0 0', fontSize: '0.8rem' }}>{msg}</p>
      ) : null}

      {lista.length > 0 ? (
        <ul style={{ margin: '0.55rem 0 0', padding: 0, listStyle: 'none', display: 'grid', gap: '0.25rem' }}>
          {lista.slice(0, 12).map((r) => (
            <li
              key={r.id}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                gap: '0.5rem',
                fontSize: '0.78rem',
                padding: '0.3rem 0.4rem',
                borderRadius: 6,
                background: 'rgba(255,255,255,0.75)',
              }}
            >
              <span>
                <strong>{r.nombre || r.usuario_id}</strong>
                <span className="muted" style={{ marginLeft: 6 }}>{etiquetaBloqueoBono(r)}</span>
                {r.motivo ? <span className="muted" style={{ marginLeft: 6 }}>· {r.motivo}</span> : null}
              </span>
              <button
                type="button"
                className="btn btn-ghost"
                style={{ fontSize: '0.72rem', padding: '0.1rem 0.35rem', color: 'var(--danger)' }}
                disabled={busy}
                onClick={() => { void onQuitar(r); }}
              >
                Quitar
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
