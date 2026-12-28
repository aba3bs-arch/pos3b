import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { etiquetaTienda, listarSucursalesOperativas } from '../constants/sucursales.js';
import InputPin from '../components/InputPin.jsx';
import {
  AVISO_FALTA_RH_ABA3B,
  MOTIVOS_BAJA_RH,
  PUESTOS_RH,
  TIPOS_EMPLEADO_RH,
  altaEmpleadoRh,
  agregarNotaRh,
  cambiarTiendaDesdeRh,
  copiarFotosChecadorAUsuario,
  crearOVincularUsuarioPosDesdeRh,
  darDeBajaEmpleadoRh,
  editarEmpleadoRh,
  esExpedienteAdministrador,
  etiquetaEstadoRh,
  etiquetaTipoEmpleadoRh,
  listarEmpleadosRh,
  listarHistorialRh,
  nombreCompletoRh,
  obtenerEmpleadoRh,
  puedeGestionarRh,
  recontratarEmpleadoRh,
  requierePinAdminPrincipalParaAlta,
  sincronizarAdministradoresRh,
} from '../lib/rhAba3b.js';
import {
  fusionarDatosIneEnForm,
  leerIneDesdeArchivo,
  mapearExtrasAFormDocs,
} from '../lib/rhIneOcr.js';
import { ROLES, normalizarRol, puedeGestionarUsuarios } from '../lib/roles.js';
import FormularioBajaEmpleado from '../components/FormularioBajaEmpleado.jsx';
import { asegurarPinMovilCt, liberarDispositivoPinMovilCt } from '../lib/cubreTurnoPinMovil.js';
import { desbloquearAccesoAppCt, UMBRAL_ACEPTACION_CT } from '../lib/cubreAceptacionCt.js';
import { DIAS_CT_SEMANA } from '../lib/cubreSolicitudes.js';

const TODOS_DIAS_CT = DIAS_CT_SEMANA.map((d) => d.id);

const FORM_VACIO = {
  nombre: '',
  apellidos: '',
  tipo_empleado: 'tienda',
  sucursal_id: '',
  puesto: 'Cajero',
  rol_sistema: 'Cajero',
  pin: '',
  nomina_pagador: 'abarrotes',
  /** CT: tiendas donde puede cubrir (las 7 operativas por defecto). */
  ct_sucursales: listarSucursalesOperativas(),
  /** CT: si true, solo turnos de día (no nocturno). */
  ct_solo_dia: false,
  /** CT: días de la semana en que puede cubrir (0=dom…6=sáb). Los 7 = todos. */
  ct_dias: [...TODOS_DIAS_CT],
  fecha_nacimiento: '',
  curp: '',
  rfc: '',
  nss: '',
  telefono: '',
  telefono_emergencia: '',
  contacto_emergencia: '',
  email: '',
  direccion: '',
  colonia: '',
  ciudad: '',
  estado_mx: '',
  cp: '',
  banco: '',
  clabe: '',
  salario_diario: '',
  fecha_alta: new Date().toISOString().slice(0, 10),
  notas: '',
  ine_foto: '',
  doc_ine: false,
  doc_comprobante: false,
  doc_acta: false,
  doc_csf: false,
  doc_contrato: false,
  doc_foto: false,
};

function fmtFecha(iso) {
  if (!iso) return '—';
  return String(iso).slice(0, 10);
}

function fmtFechaHora(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('es-MX', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return String(iso).slice(0, 16);
  }
}

export default function RhAba3b({ supabase, user, sucursal, altaInicial = null, onAltaInicialConsumida }) {
  const puede = puedeGestionarRh(user);
  const esSoloAdmin = puedeGestionarUsuarios(user?.rol) || normalizarRol(user?.rol) === 'Administrador';
  const [pestana, setPestana] = useState('activos');
  const [aviso, setAviso] = useState('');
  const [msg, setMsg] = useState('');
  const [cargando, setCargando] = useState(true);
  const [q, setQ] = useState('');
  const [filtroTipo, setFiltroTipo] = useState('');
  const [activos, setActivos] = useState([]);
  const [inactivos, setInactivos] = useState([]);
  const [vista, setVista] = useState('lista'); // lista | alta | detalle | baja | recontrata
  const [seleccionadoId, setSeleccionadoId] = useState(null);
  const [empleado, setEmpleado] = useState(null);
  const [historial, setHistorial] = useState([]);
  const [form, setForm] = useState({ ...FORM_VACIO, sucursal_id: sucursal || '' });
  const [bajaForm, setBajaForm] = useState({
    motivo_baja: MOTIVOS_BAJA_RH[0],
    fecha_baja: new Date().toISOString().slice(0, 10),
    notas_baja: '',
    recontratable: true,
    motivo_no_recontratable: '',
  });
  const [nota, setNota] = useState('');
  const [pinAdmin, setPinAdmin] = useState('');
  const [pinPosReparar, setPinPosReparar] = useState('');
  const [trabajando, setTrabajando] = useState(false);
  const [bajaPickId, setBajaPickId] = useState('');
  const [bajaOrigen, setBajaOrigen] = useState('lista');
  const [reingresoPickId, setReingresoPickId] = useState('');
  const [reingresoDestino, setReingresoDestino] = useState('');
  const [reingresoOrigen, setReingresoOrigen] = useState('lista');
  const [trasladoPickId, setTrasladoPickId] = useState('');
  const [trasladoDestino, setTrasladoDestino] = useState('');

  const sucOperativas = useMemo(() => listarSucursalesOperativas(), []);

  const cargarListas = useCallback(async () => {
    if (!supabase) return;
    setCargando(true);
    const [a, i] = await Promise.all([
      listarEmpleadosRh(supabase, { estado: 'activo', q }),
      listarEmpleadosRh(supabase, { estado: 'baja', q }),
    ]);
    if (a.error || i.error) setAviso(a.error || i.error || '');
    else setAviso('');
    setActivos(a.data || []);
    setInactivos(i.data || []);
    setCargando(false);
  }, [supabase, q]);

  useEffect(() => {
    void cargarListas();
  }, [cargarListas]);

  const adminsSincronizados = useRef(false);
  useEffect(() => {
    if (!supabase || !esSoloAdmin || adminsSincronizados.current) return;
    adminsSincronizados.current = true;
    void sincronizarAdministradoresRh(supabase, { user }).then((r) => {
      if (r.creados > 0) void cargarListas();
    });
  }, [supabase, esSoloAdmin, user, cargarListas]);

  // Prefill desde Contratación → «Dar de alta en RH ABA3B»
  useEffect(() => {
    if (!altaInicial || typeof altaInicial !== 'object') return undefined;
    const baseSuc = sucursal && sucursal !== 'MAIN' ? sucursal : (listarSucursalesOperativas()[0] || '');
    setMsg('');
    setVista('alta');
    setSeleccionadoId(null);
    setEmpleado(null);
    setForm({
      ...FORM_VACIO,
      sucursal_id: baseSuc,
      fecha_alta: new Date().toISOString().slice(0, 10),
      ...altaInicial,
      sucursal_id:
        altaInicial.tipo_empleado === 'cubre_turno'
          ? ''
          : (altaInicial.sucursal_id || baseSuc),
      ct_sucursales: Array.isArray(altaInicial.ct_sucursales) && altaInicial.ct_sucursales.length
        ? altaInicial.ct_sucursales
        : listarSucursalesOperativas(),
      ct_dias: Array.isArray(altaInicial.ct_dias) && altaInicial.ct_dias.length
        ? altaInicial.ct_dias
        : [...TODOS_DIAS_CT],
    });
    if (typeof onAltaInicialConsumida === 'function') onAltaInicialConsumida();
    return undefined;
  }, [altaInicial, onAltaInicialConsumida, sucursal]);

  const abrirDetalle = async (id) => {
    setMsg('');
    setTrabajando(true);
    const res = await obtenerEmpleadoRh(supabase, id);
    if (!res.ok) {
      setTrabajando(false);
      setMsg(res.error);
      return;
    }
    setEmpleado(res.empleado);
    setSeleccionadoId(id);
    const hist = await listarHistorialRh(supabase, id);
    setHistorial(hist.data || []);
    setPinAdmin('');
    setPinPosReparar('');
    const adminExp = esExpedienteAdministrador(res.empleado);
    setForm({
      ...FORM_VACIO,
      ...res.empleado,
      ...mapearExtrasAFormDocs(res.empleado),
      tipo_empleado: adminExp ? 'administrador' : res.empleado.tipo_empleado,
      rol_sistema: adminExp ? 'Administrador' : res.empleado.rol_sistema,
      sucursal_id: adminExp ? 'MAIN' : res.empleado.sucursal_id,
      puesto: adminExp ? (res.empleado.puesto || 'Administrador') : res.empleado.puesto,
      salario_diario: res.empleado.salario_diario ?? '',
      fecha_nacimiento: res.empleado.fecha_nacimiento || '',
      fecha_alta: res.empleado.fecha_alta || '',
      ct_sucursales: Array.isArray(res.empleado?.extras?.ct_sucursales)
        ? res.empleado.extras.ct_sucursales
        : listarSucursalesOperativas(),
      ct_solo_dia: Boolean(res.empleado?.extras?.ct_solo_dia),
      ct_dias: Array.isArray(res.empleado?.extras?.ct_dias) && res.empleado.extras.ct_dias.length
        ? res.empleado.extras.ct_dias.map(Number)
        : [...TODOS_DIAS_CT],
    });
    setVista('detalle');
    setTrabajando(false);
  };

  const abrirBajaDesdeLista = (e) => {
    if (!puede || !e?.id) return;
    if (e.estado === 'baja') return alert('Ya está dado de baja.');
    setMsg('');
    setSeleccionadoId(e.id);
    setEmpleado(e);
    setBajaPickId(String(e.id));
    setBajaForm({
      motivo_baja: MOTIVOS_BAJA_RH[0],
      fecha_baja: new Date().toISOString().slice(0, 10),
      notas_baja: '',
      recontratable: true,
      motivo_no_recontratable: '',
    });
    setVista('baja');
    setBajaOrigen('lista');
  };

  const continuarBajaDesdeSelector = () => {
    const e = activos.find((x) => String(x.id) === String(bajaPickId));
    if (!e) return alert('Elige el empleado de la lista.');
    abrirBajaDesdeLista(e);
  };

  const continuarTrasladoDesdeSelector = async () => {
    const e = activos.find((x) => String(x.id) === String(trasladoPickId));
    if (!e) return alert('Elige el empleado.');
    if (!trasladoDestino) return alert('Elige la tienda destino.');
    if (!confirm(`¿Mover a ${nombreCompletoRh(e)} a ${etiquetaTienda(trasladoDestino)}?\n\nEl PIN pasará a valer en esa tienda (máx. 2 empleados de tienda por sucursal).`)) {
      return;
    }
    setTrabajando(true);
    const res = await cambiarTiendaDesdeRh(supabase, e, trasladoDestino, { user });
    setTrabajando(false);
    if (!res.ok) return alert(res.error);
    setTrasladoPickId('');
    setTrasladoDestino('');
    setMsg(res.mensaje);
    await cargarListas();
  };

  const personalActivos = activos.filter((e) => !esExpedienteAdministrador(e));
  const personalInactivos = inactivos.filter((e) => !esExpedienteAdministrador(e));
  const administradores = [...activos, ...inactivos].filter((e) => esExpedienteAdministrador(e));
  const listaBase = pestana === 'administradores'
    ? administradores
    : pestana === 'activos'
      ? personalActivos
      : personalInactivos;
  const lista = pestana !== 'administradores' && filtroTipo
    ? listaBase.filter((e) => e.tipo_empleado === filtroTipo)
    : listaBase;

  const abrirAlta = (tipo = 'tienda') => {
    const baseSuc = sucursal && sucursal !== 'MAIN' ? sucursal : (sucOperativas[0] || '');
    setForm({
      ...FORM_VACIO,
      tipo_empleado: tipo,
      sucursal_id: tipo === 'administrador' ? 'MAIN' : baseSuc,
      puesto: tipo === 'administrador' ? 'Administrador' : FORM_VACIO.puesto,
      rol_sistema: tipo === 'administrador' ? 'Administrador' : FORM_VACIO.rol_sistema,
      fecha_alta: new Date().toISOString().slice(0, 10),
    });
    setVista('alta');
    setMsg('');
  };

  const guardarAlta = async () => {
    if (!puede) return alert('Sin permiso.');
    if (trabajando) return;
    if (form.tipo_empleado === 'cubre_turno') {
      const tiendas = Array.isArray(form.ct_sucursales) ? form.ct_sucursales.filter(Boolean) : [];
      if (!tiendas.length) {
        return alert('Indica en qué sucursales puede cubrir (al menos una de las 7).');
      }
      const dias = Array.isArray(form.ct_dias) ? form.ct_dias : [];
      if (!dias.length) {
        return alert('Indica en qué días de la semana puede cubrir el CT (al menos uno).');
      }
    } else if (form.tipo_empleado !== 'administrador' && !String(form.pin || '').trim()) {
      return alert('Indica el PIN de acceso al POS. Sin PIN no aparece en Usuarios ni en nómina.');
    }
    setTrabajando(true);
    try {
      const res = await altaEmpleadoRh(supabase, form, { user });
      if (!res.ok) return alert(res.error);
      setMsg(res.mensaje);
      if (form.tipo_empleado === 'cubre_turno' && res.mensaje) {
        alert(res.mensaje);
      }
      if (form.tipo_empleado === 'administrador') setPestana('administradores');
      setVista('lista');
      setForm({ ...FORM_VACIO, sucursal_id: sucursal || '' });
      await cargarListas();
    } finally {
      setTrabajando(false);
    }
  };

  const crearAccesoPosDesdeDetalle = async () => {
    if (!puede || !empleado?.id) return;
    if (!esExpedienteAdministrador(empleado) && !String(pinPosReparar || '').trim()) {
      return alert('Escribe el PIN que usará en el POS.');
    }
    setTrabajando(true);
    const res = await crearOVincularUsuarioPosDesdeRh(supabase, empleado, {
      pin: pinPosReparar,
      rol: form.rol_sistema || empleado.rol_sistema || 'Cajero',
      nomina_pagador: form.nomina_pagador || 'abarrotes',
      user,
    });
    if (res.ok && res.usuario?.id) {
      await copiarFotosChecadorAUsuario(supabase, res.usuario.id, empleado.extras?.fotos_checador);
    }
    setTrabajando(false);
    if (!res.ok) return alert(res.error);
    setPinPosReparar('');
    setMsg(res.mensaje);
    const refreshed = await obtenerEmpleadoRh(supabase, empleado.id);
    if (refreshed.ok) setEmpleado(refreshed.empleado);
    alert(res.mensaje);
  };

  const guardarEdicion = async () => {
    if (!puede || !seleccionadoId) return;
    if (form.tipo_empleado === 'cubre_turno') {
      const dias = Array.isArray(form.ct_dias) ? form.ct_dias : [];
      if (!dias.length) {
        return alert('Indica en qué días de la semana puede cubrir el CT (al menos uno).');
      }
      const tiendas = Array.isArray(form.ct_sucursales) ? form.ct_sucursales.filter(Boolean) : [];
      if (!tiendas.length) {
        return alert('Indica en qué sucursales puede cubrir (al menos una).');
      }
    }
    setTrabajando(true);
    const res = await editarEmpleadoRh(supabase, seleccionadoId, form, { user });
    setTrabajando(false);
    if (!res.ok) return alert(res.error);
    setMsg(res.mensaje);
    setEmpleado(res.empleado);
    const hist = await listarHistorialRh(supabase, seleccionadoId);
    setHistorial(hist.data || []);
    await cargarListas();
  };

  const confirmarBaja = async () => {
    if (!puede || !seleccionadoId) return;
    const eraAdmin = esExpedienteAdministrador(empleado);
    if (!confirm(eraAdmin
      ? '¿Confirmar baja de este administrador? Su PIN deja de entrar. El expediente sigue en la pestaña Administradores. No se da de baja a un empleado de tienda con otro registro.'
      : '¿Confirmar baja? Dejará de aparecer en nómina, empleados por turno y Usuarios. El expediente queda en Inactivos de RH ABA3B.')) return;
    setTrabajando(true);
    const res = await darDeBajaEmpleadoRh(supabase, seleccionadoId, bajaForm, { user });
    setTrabajando(false);
    if (!res.ok) return alert(res.error);
    setMsg(res.mensaje);
    setPestana(eraAdmin ? 'administradores' : 'inactivos');
    setBajaPickId('');
    await abrirDetalle(seleccionadoId);
    await cargarListas();
  };

  const recontratarDirecto = async (empOverride = null) => {
    const emp = empOverride?.id ? empOverride : empleado;
    const id = emp?.id || seleccionadoId;
    if (!puede || !id || !emp) return;
    setSeleccionadoId(id);
    setEmpleado(emp);
    const necesitaPin = requierePinAdminPrincipalParaAlta(emp);
    if (necesitaPin && !String(pinAdmin || '').trim()) {
      setVista('recontrata');
      return;
    }
    const eraAdmin = esExpedienteAdministrador(emp);
    const destino = eraAdmin ? 'MAIN' : (form.sucursal_id || reingresoDestino || emp.sucursal_id);
    if (!confirm(eraAdmin
      ? `¿Reingresar a ${nombreCompletoRh(emp)} como administrador?\n\nSu PIN vuelve a entrar. Sigue en la pestaña Administradores, no en nómina de tienda.`
      : necesitaPin
        ? `¿Reingresar alta de ${nombreCompletoRh(emp)} en ${etiquetaTienda(destino)} con PUN del administrador principal?`
        : `¿Reingresar alta de ${nombreCompletoRh(emp)} en ${etiquetaTienda(destino)}?\n\nVolverá a nómina, turnos y Usuarios en esa tienda.`)) return;
    setTrabajando(true);
    const res = await recontratarEmpleadoRh(
      supabase,
      id,
      {
        tipo_empleado: eraAdmin ? 'administrador' : (form.tipo_empleado || emp.tipo_empleado),
        sucursal_id: destino,
        puesto: form.puesto || emp.puesto,
        salario_diario: form.salario_diario !== '' && form.salario_diario != null ? form.salario_diario : emp.salario_diario,
        fecha_alta: new Date().toISOString().slice(0, 10),
      },
      { user, pinAdminPrincipal: pinAdmin },
    );
    setTrabajando(false);
    if (!res.ok) {
      if (res.requierePinPrincipal) {
        setVista('recontrata');
        return alert(res.error);
      }
      return alert(res.error);
    }
    setMsg(res.mensaje);
    setPinAdmin('');
    setReingresoPickId('');
    setReingresoDestino('');
    setPestana(eraAdmin ? 'administradores' : 'activos');
    await abrirDetalle(id);
    await cargarListas();
  };

  const continuarReingresoDesdeSelector = () => {
    const e = personalInactivos.find((x) => String(x.id) === String(reingresoPickId));
    if (!e) return alert('Elige el empleado dado de baja.');
    if (e.tipo_empleado !== 'indirecto' && !esExpedienteAdministrador(e) && !reingresoDestino) {
      return alert('Elige la tienda destino del reingreso.');
    }
    const destino = reingresoDestino || e.sucursal_id;
    setReingresoOrigen('lista');
    setForm((f) => ({
      ...f,
      ...e,
      salario_diario: e.salario_diario ?? '',
      fecha_alta: new Date().toISOString().slice(0, 10),
      sucursal_id: destino,
      tipo_empleado: e.tipo_empleado || 'tienda',
    }));
    void recontratarDirecto({
      ...e,
      sucursal_id: destino,
    });
  };

  const abrirReingresoDesdeLista = (e) => {
    if (!puede || !e?.id) return;
    if (e.estado !== 'baja') return alert('Este empleado ya está activo.');
    if (e.tipo_empleado !== 'indirecto' && !esExpedienteAdministrador(e) && !reingresoDestino) {
      setReingresoPickId(String(e.id));
      return alert('Elige la tienda destino en «Cómo reingresar un empleado» y luego pulsa Reingresar alta.');
    }
    setReingresoOrigen('lista');
    setReingresoPickId(String(e.id));
    setForm({
      ...FORM_VACIO,
      ...e,
      salario_diario: e.salario_diario ?? '',
      fecha_alta: new Date().toISOString().slice(0, 10),
      sucursal_id: reingresoDestino || e.sucursal_id,
    });
    void recontratarDirecto({ ...e, sucursal_id: reingresoDestino || e.sucursal_id });
  };

  const guardarNota = async () => {
    if (!seleccionadoId) return;
    const res = await agregarNotaRh(supabase, seleccionadoId, nota, { user });
    if (!res.ok) return alert(res.error);
    setNota('');
    const hist = await listarHistorialRh(supabase, seleccionadoId);
    setHistorial(hist.data || []);
  };

  if (!puede) {
    return (
      <div className="card">
        <h2 style={{ margin: 0, color: 'var(--brand-blue-dark)' }}>RH ABA3B</h2>
        <p className="muted">Solo administrador o gerente pueden gestionar altas y bajas.</p>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div>
        <h2 style={{ margin: 0, color: '#0f766e' }}>RH ABA3B</h2>
        <p className="muted" style={{ margin: '0.35rem 0 0', fontSize: '0.88rem' }}>
          Altas, reingresos, cambio de tienda y bajas de personal.
          Alta: <strong>+ Alta de empleado</strong>. Los administradores van en la pestaña <strong>Administradores</strong>.
          Reingreso: elige un inactivo. Cambiar de tienda: recuadro azul. Baja: elige un activo o pulsa <strong>Dar de baja</strong>.
        </p>
      </div>

      {(aviso || msg) && (
        <div
          className="card"
          style={{
            borderLeft: `4px solid ${aviso ? 'var(--danger)' : 'var(--brand-gold)'}`,
            background: aviso ? 'rgba(211,47,47,0.06)' : 'rgba(225,153,41,0.08)',
          }}
        >
          <p style={{ margin: 0, fontSize: '0.9rem' }}>{aviso || msg}</p>
          {aviso === AVISO_FALTA_RH_ABA3B && (
            <p className="muted" style={{ margin: '0.35rem 0 0', fontSize: '0.8rem' }}>
              Ejecuta el SQL en Supabase para habilitar el módulo.
            </p>
          )}
        </div>
      )}

      {vista === 'lista' && (
        <>
          <div className="card" style={{ borderLeft: '4px solid var(--brand-green, #15803d)' }}>
            <h3 style={{ margin: '0 0 0.5rem' }}>Cómo dar de alta un empleado</h3>
            <ol style={{ margin: '0 0 0.85rem', paddingLeft: '1.25rem', fontSize: '0.9rem', lineHeight: 1.55 }}>
              <li>Pulsa <strong>+ Alta de empleado</strong>.</li>
              <li>Nombre, tipo (tienda / cubre / indirecto), sucursal y puesto. Opcional: CURP, RFC, salario.</li>
              <li>Pulsa <strong>Registrar alta</strong>. Queda en Activos de RH y en nómina.</li>
              <li>Un administrador no va aquí: usa <strong>+ Alta de administrador</strong>. Queda en la pestaña Administradores, no en nómina de tienda.</li>
            </ol>
            <p className="muted" style={{ margin: '0 0 0.65rem', fontSize: '0.85rem' }}>
              Para que <strong>entre al POS con PIN</strong>, el Administrador también lo da de alta en <strong>Usuarios</strong> (nombre + PIN).
              Si ya había trabajado aquí, no hagas un alta nueva: usa <strong>reingreso</strong> abajo.
            </p>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!puede}
              onClick={() => abrirAlta('tienda')}
            >
              + Alta de empleado
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              style={{ marginLeft: '0.5rem' }}
              disabled={!puede}
              onClick={() => abrirAlta('administrador')}
            >
              + Alta de administrador
            </button>
          </div>

          <div className="card" style={{ borderLeft: '4px solid var(--brand-gold)' }}>
            <h3 style={{ margin: '0 0 0.5rem' }}>Cómo reingresar un empleado</h3>
            <ol style={{ margin: '0 0 0.85rem', paddingLeft: '1.25rem', fontSize: '0.9rem', lineHeight: 1.55 }}>
              <li>Elige a alguien en <strong>Inactivos / bajas</strong> (no crees un expediente nuevo).</li>
              <li>Elige la <strong>tienda destino</strong> (puede ser distinta a la última donde estuvo).</li>
              <li>Pulsa <strong>Reingresar alta</strong>. Vuelve a nómina, turnos y Usuarios solo en esa tienda.</li>
              <li>Si está <strong>no recontratable</strong>, captura el PUN del administrador principal.</li>
            </ol>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'flex-end' }}>
              <label className="muted" style={{ flex: '1 1 220px', fontSize: '0.8rem' }}>
                Empleado dado de baja
                <select
                  className="select"
                  style={{ marginTop: '0.35rem' }}
                  value={reingresoPickId}
                  onChange={(e) => setReingresoPickId(e.target.value)}
                >
                  <option value="">— Elige nombre —</option>
                  {personalInactivos.map((e) => (
                    <option key={e.id} value={e.id}>
                      {nombreCompletoRh(e)} · última: {e.sucursal_id ? etiquetaTienda(e.sucursal_id) : '—'}
                      {e.recontratable === false ? ' · no recontratable' : ''}
                    </option>
                  ))}
                </select>
              </label>
              <label className="muted" style={{ flex: '1 1 160px', fontSize: '0.8rem' }}>
                Tienda destino
                <select
                  className="select"
                  style={{ marginTop: '0.35rem' }}
                  value={reingresoDestino}
                  onChange={(e) => setReingresoDestino(e.target.value)}
                >
                  <option value="">— Elige tienda —</option>
                  {sucOperativas.map((s) => (
                    <option key={s} value={s}>{etiquetaTienda(s)}</option>
                  ))}
                </select>
              </label>
              <button type="button" className="btn btn-primary" disabled={!puede} onClick={continuarReingresoDesdeSelector}>
                Reingresar alta
              </button>
            </div>
            <p className="muted" style={{ margin: '0.65rem 0 0', fontSize: '0.8rem' }}>
              {personalInactivos.length === 0
                ? 'No hay inactivos. El reingreso es solo para quien ya tuvo baja.'
                : 'También puedes pulsar Reingresar alta en la fila (pestaña Inactivos / bajas).'}
            </p>
          </div>

          <div className="card" style={{ borderLeft: '4px solid var(--brand-blue)' }}>
            <h3 style={{ margin: '0 0 0.5rem' }}>Cómo cambiar de tienda a un empleado</h3>
            <ol style={{ margin: '0 0 0.85rem', paddingLeft: '1.25rem', fontSize: '0.9rem', lineHeight: 1.55 }}>
              <li>Elige al empleado activo (no indirecto / MAIN).</li>
              <li>Elige la <strong>tienda destino</strong>. Máx. 2 empleados de tienda por sucursal.</li>
              <li>Pulsa <strong>Cambiar de tienda</strong>. Se actualiza RH y el PIN en Usuarios.</li>
            </ol>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'flex-end' }}>
              <label className="muted" style={{ flex: '1 1 200px', fontSize: '0.8rem' }}>
                Empleado
                <select
                  className="select"
                  style={{ marginTop: '0.35rem' }}
                  value={trasladoPickId}
                  onChange={(e) => setTrasladoPickId(e.target.value)}
                >
                  <option value="">— Elige nombre —</option>
                  {personalActivos.filter((e) => e.tipo_empleado !== 'indirecto').map((e) => (
                    <option key={e.id} value={e.id}>
                      {nombreCompletoRh(e)} · ahora en {e.sucursal_id ? etiquetaTienda(e.sucursal_id) : '—'}
                    </option>
                  ))}
                </select>
              </label>
              <label className="muted" style={{ flex: '1 1 160px', fontSize: '0.8rem' }}>
                Tienda destino
                <select
                  className="select"
                  style={{ marginTop: '0.35rem' }}
                  value={trasladoDestino}
                  onChange={(e) => setTrasladoDestino(e.target.value)}
                >
                  <option value="">— Elige tienda —</option>
                  {sucOperativas.map((s) => (
                    <option key={s} value={s}>{etiquetaTienda(s)}</option>
                  ))}
                </select>
              </label>
              <button type="button" className="btn btn-primary" disabled={!puede || trabajando} onClick={continuarTrasladoDesdeSelector}>
                Cambiar de tienda
              </button>
            </div>
            <p className="muted" style={{ margin: '0.65rem 0 0', fontSize: '0.8rem' }}>
              También: abre <strong>Perfil</strong>, cambia sucursal y pulsa Guardar cambios.
              Administrador: mismo recuadro en <strong>Usuarios</strong>.
            </p>
          </div>

          <div className="card" style={{ borderLeft: '4px solid var(--danger)' }}>
            <h3 style={{ margin: '0 0 0.5rem' }}>Cómo dar de baja un empleado</h3>
            <ol style={{ margin: '0 0 0.85rem', paddingLeft: '1.25rem', fontSize: '0.9rem', lineHeight: 1.55 }}>
              <li>Elige el nombre aquí, o en la tabla pulsa <strong>Dar de baja</strong> (también puedes abrir <strong>Perfil</strong>).</li>
              <li>Indica <strong>motivo</strong>, <strong>fecha</strong> y si <strong>puede reingresar</strong>.</li>
              <li>Pulsa <strong>Confirmar baja</strong>. El PIN deja de funcionar; sale de nómina y de turnos.</li>
            </ol>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'flex-end' }}>
              <label className="muted" style={{ flex: '1 1 220px', fontSize: '0.8rem' }}>
                Empleado activo
                <select
                  className="select"
                  style={{ marginTop: '0.35rem' }}
                  value={bajaPickId}
                  onChange={(e) => setBajaPickId(e.target.value)}
                >
                  <option value="">— Elige nombre —</option>
                  {personalActivos.map((e) => (
                    <option key={e.id} value={e.id}>
                      {nombreCompletoRh(e)} · {e.sucursal_id ? etiquetaTienda(e.sucursal_id) : '—'}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" className="btn btn-danger" disabled={!puede} onClick={continuarBajaDesdeSelector}>
                Dar de baja
              </button>
            </div>
            <p className="muted" style={{ margin: '0.65rem 0 0', fontSize: '0.8rem' }}>
              Administrador también puede hacerlo en <strong>Usuarios</strong>. Los inactivos están en la pestaña <strong>Inactivos / bajas</strong>.
            </p>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
            <button
              type="button"
              className={`btn ${pestana === 'activos' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setPestana('activos')}
            >
              Activos ({personalActivos.length})
            </button>
            <button
              type="button"
              className={`btn ${pestana === 'administradores' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setPestana('administradores')}
            >
              Administradores ({administradores.filter((e) => e.estado !== 'baja').length})
            </button>
            <button
              type="button"
              className={`btn ${pestana === 'inactivos' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setPestana('inactivos')}
            >
              Inactivos / bajas ({personalInactivos.length})
            </button>
            <button
              type="button"
              className="btn btn-primary"
              style={{ marginLeft: 'auto' }}
              onClick={() => abrirAlta(pestana === 'administradores' ? 'administrador' : 'tienda')}
            >
              {pestana === 'administradores' ? '+ Alta de administrador' : '+ Alta de empleado'}
            </button>
          </div>

          {pestana === 'administradores' && (
            <div className="card" style={{ borderLeft: '4px solid #0f766e' }}>
              <h3 style={{ margin: '0 0 0.5rem' }}>Administradores</h3>
              <p className="muted" style={{ margin: 0, fontSize: '0.88rem', lineHeight: 1.5 }}>
                Aquí solo están los administradores, aparte del personal de tienda, cubre turno e indirectos.
                Si ya entran al POS, da el alta con <strong>el mismo nombre</strong>: se liga ese usuario y <strong>el PIN no cambia</strong>.
                No entran a nómina de tienda ni ocupan el cupo de la sucursal.
                Dar de baja aquí apaga ese acceso de administrador; no apaga a un empleado que tenga otro registro.
              </p>
            </div>
          )}

          <div className="card" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
            <input
              className="input"
              placeholder="Buscar nombre, CURP, RFC, teléfono, folio…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              style={{ flex: '1 1 220px' }}
            />
            {pestana !== 'administradores' && (
              <select className="select" value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value)} style={{ flex: '0 1 200px' }}>
                <option value="">Todos los tipos</option>
                {TIPOS_EMPLEADO_RH.filter((t) => t.id !== 'administrador').map((t) => (
                  <option key={t.id} value={t.id}>{t.label}</option>
                ))}
              </select>
            )}
          </div>

          <div className="card table-wrap" style={{ padding: 0 }}>
            <table className="data">
              <thead>
                <tr>
                  <th>Empleado</th>
                  <th>Tipo</th>
                  <th>Sucursal</th>
                  <th>Puesto</th>
                  <th>Alta</th>
                  <th>Estado</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {cargando ? (
                  <tr><td colSpan={7} className="muted">Cargando…</td></tr>
                ) : lista.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="muted">
                      {pestana === 'administradores'
                        ? 'Sin administradores en RH. Usa + Alta de administrador. Si ya entran al POS, usa el mismo nombre para ligar su usuario.'
                        : 'Sin empleados en esta vista.'}
                    </td>
                  </tr>
                ) : (
                  lista.map((e) => (
                    <tr key={e.id} style={{ opacity: e.estado === 'baja' ? 0.85 : 1 }}>
                      <td>
                        <strong>{nombreCompletoRh(e)}</strong>
                        <div className="muted" style={{ fontSize: '0.75rem' }}>{e.folio || e.telefono || '—'}</div>
                      </td>
                      <td>{esExpedienteAdministrador(e) ? 'Administrador' : etiquetaTipoEmpleadoRh(e.tipo_empleado)}</td>
                      <td>{e.sucursal_id ? etiquetaTienda(e.sucursal_id) : '—'}</td>
                      <td>{e.puesto || '—'}</td>
                      <td>{fmtFecha(e.fecha_alta)}</td>
                      <td>
                        {etiquetaEstadoRh(e.estado)}
                        {e.estado === 'baja' && (
                          <div className="muted" style={{ fontSize: '0.75rem' }}>
                            {e.recontratable ? 'Recontratable' : 'No recontratable'}
                          </div>
                        )}
                      </td>
                      <td>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', justifyContent: 'flex-end' }}>
                          <button type="button" className="btn btn-ghost" style={{ padding: '0.2rem 0.5rem' }} onClick={() => abrirDetalle(e.id)}>
                            Perfil
                          </button>
                          {e.estado !== 'baja' && puede && (
                            <button type="button" className="btn btn-danger" style={{ padding: '0.2rem 0.5rem' }} onClick={() => abrirBajaDesdeLista(e)}>
                              Dar de baja
                            </button>
                          )}
                          {e.estado === 'baja' && puede && (
                            <button type="button" className="btn btn-primary" style={{ padding: '0.2rem 0.5rem' }} onClick={() => abrirReingresoDesdeLista(e)}>
                              Reingresar alta
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {vista === 'alta' && (
        <div className="card" style={{ borderLeft: '4px solid var(--brand-green, #15803d)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
            <h3 style={{ margin: 0 }}>{form.tipo_empleado === 'administrador' ? 'Alta de administrador' : 'Alta de empleado'}</h3>
            <button type="button" className="btn btn-ghost" onClick={() => setVista('lista')}>Cancelar</button>
          </div>
          <p className="muted" style={{ margin: '0.5rem 0 0.85rem', fontSize: '0.85rem' }}>
            {form.tipo_empleado === 'administrador'
              ? 'Queda en la pestaña Administradores. Si ya entra al POS, usa el mismo nombre: se liga su usuario y el PIN no cambia. Si es nuevo, el PIN de abajo es el de entrada. No entra a nómina de tienda.'
              : 'Completa nombre, sucursal y PIN de acceso POS, luego Registrar alta. Así aparece en Usuarios y nómina. Si es un reingreso, cancela y usa Cómo reingresar.'}
          </p>
          {/Origen contratación/i.test(String(form.notas || '')) && (
            <p
              style={{
                margin: '0 0 0.75rem',
                padding: '0.55rem 0.7rem',
                borderRadius: 8,
                background: 'rgba(21,128,61,0.1)',
                border: '1px solid rgba(21,128,61,0.35)',
                fontSize: '0.85rem',
              }}
            >
              Datos precargados desde <strong>Contratación</strong>. Revisa tienda/tipo, asigna <strong>PIN</strong> y completa RFC/NSS/banco si aplica.
            </p>
          )}
          {Array.isArray(form.fotos_checador) && form.fotos_checador.length > 0 && (
            <div style={{ margin: '0 0 0.75rem' }}>
              <div className="muted" style={{ fontSize: '0.82rem', marginBottom: '0.35rem' }}>
                Fotos de rostro para el checador (se copian a Usuarios al registrar el alta)
              </div>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                {form.fotos_checador.map((f, i) => (
                  <img
                    key={i}
                    src={f}
                    alt={`Foto checador ${i + 1}`}
                    style={{ width: 72, aspectRatio: '3 / 4', objectFit: 'cover', borderRadius: 8, border: '1px solid var(--border, #ddd)' }}
                  />
                ))}
              </div>
            </div>
          )}
          <FormularioRh
            form={form}
            setForm={setForm}
            sucursales={form.tipo_empleado === 'indirecto' ? ['MAIN', ...sucOperativas] : sucOperativas}
            roles={ROLES}
            pedirPinAcceso
          />
          <button type="button" className="btn btn-primary" disabled={trabajando} onClick={guardarAlta} style={{ marginTop: '0.75rem' }}>
            {trabajando ? 'Guardando…' : 'Registrar alta'}
          </button>
        </div>
      )}

      {vista === 'detalle' && empleado && (
        <>
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'flex-start' }}>
              <div>
                <button type="button" className="btn btn-ghost" style={{ padding: '0.2rem 0.4rem', marginBottom: '0.35rem' }} onClick={() => { setVista('lista'); cargarListas(); }}>
                  ← Lista
                </button>
                <h3 style={{ margin: 0 }}>{nombreCompletoRh(empleado)}</h3>
                <p className="muted" style={{ margin: '0.25rem 0 0', fontSize: '0.85rem' }}>
                  {empleado.folio || '—'} · {esExpedienteAdministrador(empleado) ? 'Administrador' : etiquetaTipoEmpleadoRh(empleado.tipo_empleado)} · {etiquetaEstadoRh(empleado.estado)}
                  {empleado.estado === 'baja' ? ` · ${empleado.recontratable ? 'Recontratable' : 'No recontratable'}` : ''}
                  {empleado.estado === 'activo' && empleado.tipo_empleado !== 'cubre_turno' && (
                    esExpedienteAdministrador(empleado)
                      ? (empleado.usuario_id ? ' · Acceso de administrador ligado' : ' · Sin acceso de administrador')
                      : (empleado.usuario_id
                        ? ' · Acceso POS vinculado'
                        : ' · Sin acceso POS (no aparece en Usuarios/nómina)')
                  )}
                </p>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                {empleado.estado === 'activo' && (
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={() => {
                      setBajaOrigen('detalle');
                      setBajaForm({
                        motivo_baja: MOTIVOS_BAJA_RH[0],
                        fecha_baja: new Date().toISOString().slice(0, 10),
                        notas_baja: '',
                        recontratable: true,
                        motivo_no_recontratable: '',
                      });
                      setVista('baja');
                    }}
                  >
                    Dar de baja
                  </button>
                )}
                {empleado.estado === 'baja' && empleado.recontratable && (
                  <button type="button" className="btn btn-primary" onClick={() => { setReingresoOrigen('detalle'); void recontratarDirecto(empleado); }}>Reingresar alta</button>
                )}
                {empleado.estado === 'baja' && !empleado.recontratable && (
                  <button type="button" className="btn btn-primary" onClick={() => { setReingresoOrigen('detalle'); setVista('recontrata'); }}>
                    Reingresar con PIN del admin principal
                  </button>
                )}
              </div>
            </div>
          </div>


          {empleado.estado === 'activo' && empleado.tipo_empleado === 'cubre_turno' && (
            <div className="card" style={{ borderLeft: '4px solid #2e7d32', background: 'rgba(46,125,50,0.06)' }}>
              <h4 style={{ margin: '0 0 0.35rem', color: '#1b5e20' }}>PIN móvil del CT (app)</h4>
              <p className="muted" style={{ margin: '0 0 0.45rem', fontSize: '0.85rem' }}>
                Con este PIN el CT entra solo desde su celular y ve <strong>notificaciones y solicitudes CT</strong>
                (no el resto del POS). El PIN de tienda (Configuración) es aparte, para marcar en caja.
              </p>
              <div style={{ margin: '0 0 0.65rem' }}>
                <div className="muted" style={{ fontSize: '0.78rem', marginBottom: 4 }}>PIN del celular (perfil RH)</div>
                <span className="ct-pin-movil-rh">
                  {String(empleado.extras?.ct_pin_movil || '— no generado —')}
                </span>
                <div className="muted" style={{ fontSize: '0.8rem', marginTop: 6 }}>
                  {empleado.extras?.ct_dispositivo_id ? 'Dispositivo anclado a su celular' : 'Sin dispositivo anclado aún'}
                </div>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={async () => {
                    if (!confirm('¿Generar o regenerar el PIN móvil de este CT?\n\nSi regeneras, se libera el celular anterior.')) return;
                    const res = await asegurarPinMovilCt(supabase, empleado, { forzar: true });
                    if (!res.ok) return alert(res.error);
                    alert(
                      `PIN móvil: ${res.pin}\n\n`
                      + 'Entrégaselo al CT. Solo funciona en su celular.\n\n'
                      + 'Indícale que abra el enlace del POS en el celular y pulse «Instalar app» '
                      + 'para dejarla en la pantalla de inicio; luego entra con este PIN.',
                    );
                    const act = await obtenerEmpleadoRh(supabase, empleado.id);
                    if (act.ok && act.empleado) setEmpleado(act.empleado);
                  }}
                >
                  Generar / regenerar PIN móvil
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={async () => {
                    if (!confirm('¿Liberar el celular anclado? El CT podrá entrar desde un teléfono nuevo con el mismo PIN.')) return;
                    const res = await liberarDispositivoPinMovilCt(supabase, empleado.id);
                    if (!res.ok) return alert(res.error);
                    alert('Dispositivo liberado.');
                    const act = await obtenerEmpleadoRh(supabase, empleado.id);
                    if (act.ok && act.empleado) setEmpleado(act.empleado);
                  }}
                >
                  Liberar dispositivo
                </button>
              </div>
              <div style={{ marginTop: '0.75rem', paddingTop: '0.65rem', borderTop: '1px dashed #a5d6a7' }}>
                <p className="muted" style={{ margin: '0 0 0.45rem', fontSize: '0.85rem' }}>
                  Nivel de aceptación: arranca en <strong>100%</strong> y lo mueven las calificaciones de planta.
                  Si baja de {UMBRAL_ACEPTACION_CT}%, se bloquea la app del CT.
                  Solo un <strong>Administrador</strong> puede desbloquear.
                </p>
                {empleado.extras?.ct_acceso_app_bloqueado ? (
                  <p style={{ margin: '0 0 0.5rem', color: '#c62828', fontWeight: 700, fontSize: '0.9rem' }}>
                    App bloqueada
                    {empleado.extras?.ct_acceso_app_aceptacion_pct != null
                      ? ` · ${empleado.extras.ct_acceso_app_aceptacion_pct}%`
                      : ''}
                    {empleado.extras?.ct_acceso_app_desbloqueo_gracia ? ' · gracia admin activa' : ''}
                  </p>
                ) : (
                  <p className="muted" style={{ margin: '0 0 0.5rem', fontSize: '0.85rem' }}>
                    App {empleado.extras?.ct_acceso_app_desbloqueo_gracia ? 'desbloqueada (gracia admin)' : 'habilitada'}
                    {empleado.extras?.ct_acceso_app_aceptacion_pct != null
                      ? ` · última aceptación: ${empleado.extras.ct_acceso_app_aceptacion_pct}%`
                      : ''}
                  </p>
                )}
                {esSoloAdmin && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ background: '#c62828', borderColor: '#c62828' }}
                    onClick={async () => {
                      if (!confirm('¿Desbloquear el acceso a la app de este CT?\n\nSolo Administrador. Si la aceptación sigue baja, se volverá a bloquear al guardar una nueva evaluación.')) return;
                      const res = await desbloquearAccesoAppCt(supabase, empleado.id, { user });
                      if (!res.ok) return alert(res.error);
                      alert('Acceso a la app desbloqueado.');
                      const act = await obtenerEmpleadoRh(supabase, empleado.id);
                      if (act.ok && act.empleado) setEmpleado(act.empleado);
                    }}
                  >
                    Desbloquear acceso app
                  </button>
                )}
              </div>
            </div>
          )}

          {empleado.estado === 'activo'
            && empleado.tipo_empleado !== 'cubre_turno'
            && !empleado.usuario_id && (
            <div
              className="card"
              style={{ borderLeft: '4px solid #d97706', background: '#fff7ed' }}
            >
              <h4 style={{ margin: '0 0 0.35rem', color: '#9a3412' }}>
                {esExpedienteAdministrador(empleado) ? 'Ligar o crear acceso de administrador' : 'Crear acceso POS'}
              </h4>
              <p className="muted" style={{ margin: '0 0 0.75rem', fontSize: '0.85rem', color: '#7c2d12' }}>
                {esExpedienteAdministrador(empleado)
                  ? 'Si ya existe en Usuarios con este nombre, se liga y el PIN que escribas no reemplaza el suyo. Si no existe, este PIN será el de entrada. No entra a nómina de tienda.'
                  : 'Este expediente está en RH pero no tiene usuario POS, por eso no sale en Usuarios ni en nómina. Asigna un PIN y créalo aquí.'}
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', alignItems: 'flex-end' }}>
                <label className="muted" style={{ fontSize: '0.8rem', flex: '1 1 160px' }}>
                  PIN de acceso
                  <InputPin
                    value={pinPosReparar}
                    onChange={(e) => setPinPosReparar(e.target.value)}
                    style={{ marginTop: '0.35rem' }}
                  />
                </label>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={trabajando || (!esExpedienteAdministrador(empleado) && !String(pinPosReparar || '').trim())}
                  onClick={() => void crearAccesoPosDesdeDetalle()}
                >
                  {trabajando ? 'Creando…' : 'Crear acceso POS'}
                </button>
              </div>
            </div>
          )}

          <div className="card">
            <h4 style={{ margin: '0 0 0.75rem' }}>Información personal y laboral</h4>
            <FormularioRh
              form={form}
              setForm={setForm}
              sucursales={form.tipo_empleado === 'indirecto' ? ['MAIN', ...sucOperativas] : sucOperativas}
              roles={ROLES}
              mostrarRecontratable={empleado.estado === 'baja'}
            />
            <button type="button" className="btn btn-primary" disabled={trabajando} onClick={guardarEdicion} style={{ marginTop: '0.75rem' }}>
              Guardar cambios
            </button>
          </div>

          {empleado.estado === 'baja' && (
            <div className="card" style={{ borderLeft: '4px solid var(--danger)' }}>
              <h4 style={{ margin: '0 0 0.5rem' }}>Datos de baja</h4>
              <p style={{ margin: 0, fontSize: '0.9rem' }}>
                <strong>Fecha:</strong> {fmtFecha(empleado.fecha_baja)} · <strong>Motivo:</strong> {empleado.motivo_baja || '—'}
              </p>
              {empleado.notas_baja && <p className="muted" style={{ margin: '0.35rem 0 0' }}>{empleado.notas_baja}</p>}
              {!empleado.recontratable && (
                <p style={{ margin: '0.5rem 0 0', color: 'var(--danger)', fontSize: '0.88rem' }}>
                  No recontratable: {empleado.motivo_no_recontratable || '—'}
                  {' '}· Reingreso solo con PUN del administrador principal.
                </p>
              )}
            </div>
          )}

          <div className="card">
            <h4 style={{ margin: '0 0 0.5rem' }}>Agregar nota al historial</h4>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <input className="input" style={{ flex: 1 }} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Observación, entrevista, incidencia…" />
              <button type="button" className="btn btn-ghost" onClick={guardarNota}>Agregar</button>
            </div>
          </div>

          <div className="card">
            <h4 style={{ margin: '0 0 0.75rem' }}>Historial de actividades</h4>
            {historial.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>Sin movimientos aún.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                {historial.map((h) => (
                  <div key={h.id} style={{ borderBottom: '1px solid var(--border)', paddingBottom: '0.45rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: '0.9rem' }}>{h.titulo || h.tipo}</strong>
                      <span className="muted" style={{ fontSize: '0.78rem' }}>{fmtFechaHora(h.created_at)}</span>
                    </div>
                    {h.detalle && <p style={{ margin: '0.2rem 0 0', fontSize: '0.86rem' }}>{h.detalle}</p>}
                    <p className="muted" style={{ margin: '0.15rem 0 0', fontSize: '0.75rem' }}>
                      {h.actor_nombre || 'Sistema'} · {h.tipo}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {vista === 'baja' && empleado && (
        <FormularioBajaEmpleado
          nombre={nombreCompletoRh(empleado)}
          form={bajaForm}
          setForm={setBajaForm}
          onConfirm={confirmarBaja}
          onCancel={() => setVista(bajaOrigen === 'detalle' ? 'detalle' : 'lista')}
          trabajando={trabajando}
          notasPlaceholder="Notas de liquidación / entrega de equipo / observaciones"
        />
      )}

      {vista === 'recontrata' && empleado && (
        <div className="card" style={{ borderLeft: '4px solid var(--brand-gold)' }}>
          <button type="button" className="btn btn-ghost" style={{ padding: '0.2rem 0.4rem' }} onClick={() => setVista(reingresoOrigen === 'detalle' ? 'detalle' : 'lista')}>
            ← Volver
          </button>
          <h3 style={{ margin: '0.5rem 0' }}>Reingreso con PUN del administrador principal</h3>
          <p className="muted" style={{ fontSize: '0.88rem' }}>
            {nombreCompletoRh(empleado)} no es recontratable. Para volver a darlo de alta se necesita el PIN del{' '}
            <strong>administrador principal</strong>.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'flex-end' }}>
            <div>
              <label className="muted" style={{ fontSize: '0.78rem' }}>PUN del administrador principal</label>
              <InputPin value={pinAdmin} onChange={(e) => setPinAdmin(e.target.value)} />
            </div>
            <button type="button" className="btn btn-primary" disabled={trabajando || !pinAdmin} onClick={() => recontratarDirecto()}>
              {trabajando ? 'Validando…' : 'Reingresar alta'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function FormularioRh({ form, setForm, sucursales, roles, mostrarRecontratable = false, pedirPinAcceso = false }) {
  const set = (k, v) => setForm((prev) => ({ ...prev, [k]: v }));
  const esIndirecto = form.tipo_empleado === 'indirecto';
  const esCubre = form.tipo_empleado === 'cubre_turno';
  const esAdminTipo = form.tipo_empleado === 'administrador';
  const sucOps = useMemo(() => listarSucursalesOperativas(), []);
  const [ocrProg, setOcrProg] = useState(null);
  const [ocrEtapa, setOcrEtapa] = useState('');
  const [ocrMsg, setOcrMsg] = useState('');
  const ineInputRef = React.useRef(null);

  useEffect(() => {
    if (esIndirecto && form.sucursal_id !== 'MAIN') set('sucursal_id', 'MAIN');
  }, [esIndirecto]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!esCubre) return;
    setForm((prev) => {
      const next = { ...prev };
      let changed = false;
      if (!Array.isArray(prev.ct_sucursales) || !prev.ct_sucursales.length) {
        next.ct_sucursales = [...sucOps];
        changed = true;
      }
      if (!Array.isArray(prev.ct_dias) || !prev.ct_dias.length) {
        next.ct_dias = [...TODOS_DIAS_CT];
        changed = true;
      }
      if (prev.puesto !== 'Cubre turnos' && (!prev.puesto || prev.puesto === 'Cajero')) {
        next.puesto = 'Cubre turnos';
        changed = true;
      }
      if (prev.rol_sistema) {
        next.rol_sistema = '';
        changed = true;
      }
      if (prev.pin) {
        next.pin = '';
        changed = true;
      }
      return changed ? next : prev;
    });
  }, [esCubre]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!esAdminTipo) return;
    setForm((prev) => {
      const next = { ...prev };
      let changed = false;
      if (prev.sucursal_id !== 'MAIN') {
        next.sucursal_id = 'MAIN';
        changed = true;
      }
      if (prev.rol_sistema !== 'Administrador') {
        next.rol_sistema = 'Administrador';
        changed = true;
      }
      if (!prev.puesto || prev.puesto === 'Cajero') {
        next.puesto = 'Administrador';
        changed = true;
      }
      return changed ? next : prev;
    });
  }, [esAdminTipo]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleCtSucursal = (codigo) => {
    const cur = Array.isArray(form.ct_sucursales) ? form.ct_sucursales : [];
    const has = cur.includes(codigo);
    const next = has ? cur.filter((s) => s !== codigo) : [...cur, codigo];
    set('ct_sucursales', next);
  };

  const toggleCtDia = (diaId) => {
    const cur = Array.isArray(form.ct_dias) ? form.ct_dias.map(Number) : [];
    const has = cur.includes(diaId);
    const next = has ? cur.filter((d) => d !== diaId) : [...cur, diaId];
    set('ct_dias', next);
  };

  const procesarIne = async (file) => {
    if (!file) return;
    setOcrMsg('');
    setOcrProg(0);
    setOcrEtapa('Preparando foto…');
    try {
      const res = await leerIneDesdeArchivo(file, {
        onProgress: (pct, etapa) => {
          if (typeof pct === 'number') setOcrProg(pct);
          if (etapa) setOcrEtapa(etapa);
        },
      });
      if (res.ine_foto) {
        setForm((prev) => ({ ...prev, ine_foto: res.ine_foto, doc_ine: true }));
      }
      if (!res.ok) {
        setOcrMsg(res.error || 'No se pudo leer el INE.');
        return;
      }
      setForm((prev) => fusionarDatosIneEnForm(prev, res.patch, { sobrescribir: true }));
      setOcrMsg(res.mensaje || 'Datos del INE aplicados. Revisa el formulario.');
    } catch (err) {
      setOcrMsg(err?.message || 'No se pudo leer el INE. Captura los datos a mano.');
    } finally {
      setOcrProg(null);
      setOcrEtapa('');
    }
  };

  return (
    <div className="grid-2" style={{ marginTop: '0.75rem' }}>
      <div
        style={{
          gridColumn: '1 / -1',
          border: '1px dashed rgba(25,118,210,0.45)',
          borderRadius: 10,
          padding: '0.85rem 1rem',
          background: 'rgba(25,118,210,0.05)',
        }}
      >
        <strong style={{ color: 'var(--brand-blue)' }}>Cargar desde foto del INE</strong>
        <p className="muted" style={{ margin: '0.35rem 0 0.65rem', fontSize: '0.85rem' }}>
          Sube o toma una foto del <strong>anverso</strong> (frente: nombre, CURP y domicilio), nítida y de cerca.
          Evita el reverso y fotos HEIC. Se rellenan nombre, apellidos, CURP, RFC, fecha de nacimiento y domicilio;
          revisa y completa teléfono, NSS, banco, etc.
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
          <input
            ref={ineInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/*"
            capture="environment"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              void procesarIne(f);
            }}
          />
          <button
            type="button"
            className="btn btn-primary"
            disabled={ocrProg != null}
            onClick={() => ineInputRef.current?.click()}
          >
            {ocrProg != null ? (ocrEtapa || `Leyendo INE… ${ocrProg}%`) : 'Subir / tomar foto del INE'}
          </button>
          {form.ine_foto && (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                set('ine_foto', '');
                setOcrMsg('Foto del INE quitada del formulario (los datos capturados se conservan).');
              }}
            >
              Quitar foto
            </button>
          )}
        </div>
        {ocrProg != null && (
          <div style={{ marginTop: '0.65rem' }}>
            <div
              style={{
                height: 8,
                borderRadius: 999,
                background: 'rgba(0,0,0,0.08)',
                overflow: 'hidden',
              }}
            >
              <div style={{ width: `${Math.max(4, ocrProg)}%`, height: '100%', background: 'var(--brand-blue)', transition: 'width 0.2s' }} />
            </div>
            {ocrEtapa && (
              <p className="muted" style={{ margin: '0.4rem 0 0', fontSize: '0.8rem' }}>{ocrEtapa}</p>
            )}
          </div>
        )}
        {ocrMsg && (
          <p style={{ margin: '0.55rem 0 0', fontSize: '0.85rem', color: ocrMsg.startsWith('No') ? 'var(--brand-red)' : 'inherit' }}>
            {ocrMsg}
          </p>
        )}
        {form.ine_foto && (
          <div style={{ marginTop: '0.75rem', display: 'flex', gap: '0.75rem', alignItems: 'flex-start', flexWrap: 'wrap' }}>
            <img
              src={form.ine_foto}
              alt="INE cargado"
              style={{
                maxWidth: 220,
                maxHeight: 140,
                objectFit: 'cover',
                borderRadius: 8,
                border: '1px solid rgba(0,0,0,0.12)',
              }}
            />
            <span className="muted" style={{ fontSize: '0.8rem' }}>
              La foto se guarda en el expediente al registrar o guardar cambios.
            </span>
          </div>
        )}
      </div>

      <input className="input" placeholder="Nombre(s) *" value={form.nombre || ''} onChange={(e) => set('nombre', e.target.value)} />
      <input className="input" placeholder="Apellidos" value={form.apellidos || ''} onChange={(e) => set('apellidos', e.target.value)} />
      <select className="select" value={form.tipo_empleado || 'tienda'} onChange={(e) => set('tipo_empleado', e.target.value)}>
        {TIPOS_EMPLEADO_RH.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
      </select>

      {esAdminTipo ? (
        <div
          style={{
            gridColumn: '1 / -1',
            border: '1px solid rgba(15,118,110,0.4)',
            borderRadius: 10,
            padding: '0.85rem 1rem',
            background: 'rgba(15,118,110,0.06)',
          }}
        >
          <strong style={{ color: '#0f766e' }}>Administrador</strong>
          <p className="muted" style={{ margin: '0.35rem 0 0', fontSize: '0.84rem' }}>
            Queda en la pestaña <strong>Administradores</strong>, en MAIN, con rol Administrador.
            No entra a nómina de tienda ni al cupo de empleados por sucursal.
            Si ya entra al POS, el mismo nombre liga ese usuario y no le cambia el PIN.
          </p>
        </div>
      ) : esCubre ? (
        <div
          style={{
            gridColumn: '1 / -1',
            border: '1px solid rgba(46,125,50,0.35)',
            borderRadius: 10,
            padding: '0.85rem 1rem',
            background: 'rgba(46,125,50,0.06)',
          }}
        >
          <strong style={{ color: '#2e7d32' }}>Alta Cubre turnos (distinta a planta)</strong>
          <p className="muted" style={{ margin: '0.35rem 0 0.65rem', fontSize: '0.84rem' }}>
            No entra a nómina ni a Usuarios POS de planta. Se generan dos PINs distintos:
            {' '}<strong>PIN de tienda</strong> (Configuración → PIN cubre turno, para marcar en caja) y
            {' '}<strong>PIN móvil personal</strong> (solo su celular: ve notificaciones y solicitudes CT).
            Su nombre se agrega en gastos <strong>CUBRE TURNO → su nombre</strong>. Puede cubrir en las 7 sucursales;
            marca los días en que sí trabaja (los demás quedan <strong>no disponible</strong>) y “solo día” si no cubre nocturno.
          </p>
          <div style={{ marginBottom: '0.65rem' }}>
            <div className="muted" style={{ fontSize: '0.78rem', marginBottom: '0.35rem' }}>
              Sucursales donde puede cubrir *
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.55rem 1rem' }}>
              {sucOps.map((s) => (
                <label key={s} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.88rem' }}>
                  <input
                    type="checkbox"
                    checked={(form.ct_sucursales || []).includes(s)}
                    onChange={() => toggleCtSucursal(s)}
                  />
                  {etiquetaTienda(s)}
                </label>
              ))}
            </div>
            <div style={{ marginTop: '0.45rem', display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-ghost" style={{ fontSize: '0.78rem', padding: '0.2rem 0.5rem' }} onClick={() => set('ct_sucursales', [...sucOps])}>
                Todas
              </button>
              <button type="button" className="btn btn-ghost" style={{ fontSize: '0.78rem', padding: '0.2rem 0.5rem' }} onClick={() => set('ct_sucursales', [])}>
                Ninguna
              </button>
            </div>
          </div>
          <div style={{ marginBottom: '0.65rem' }}>
            <div className="muted" style={{ fontSize: '0.78rem', marginBottom: '0.35rem' }}>
              Días en que puede cubrir * (marcados = disponible · sin marcar = no disponible)
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.55rem 1rem' }}>
              {DIAS_CT_SEMANA.map((d) => (
                <label key={d.id} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.88rem' }}>
                  <input
                    type="checkbox"
                    checked={(form.ct_dias || []).map(Number).includes(d.id)}
                    onChange={() => toggleCtDia(d.id)}
                  />
                  {d.largo}
                </label>
              ))}
            </div>
            <div style={{ marginTop: '0.45rem', display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-ghost" style={{ fontSize: '0.78rem', padding: '0.2rem 0.5rem' }} onClick={() => set('ct_dias', [...TODOS_DIAS_CT])}>
                Todos los días
              </button>
              <button type="button" className="btn btn-ghost" style={{ fontSize: '0.78rem', padding: '0.2rem 0.5rem' }} onClick={() => set('ct_dias', [])}>
                Ninguno
              </button>
            </div>
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.9rem' }}>
            <input
              type="checkbox"
              checked={Boolean(form.ct_solo_dia)}
              onChange={(e) => set('ct_solo_dia', e.target.checked)}
            />
            Solo turnos de día (no cubre nocturno)
          </label>
        </div>
      ) : (
        <select
          className="select"
          value={esIndirecto || esAdminTipo ? 'MAIN' : (form.sucursal_id || '')}
          disabled={esIndirecto || esAdminTipo}
          onChange={(e) => set('sucursal_id', e.target.value)}
        >
          <option value="">— Sucursal —</option>
          {(esAdminTipo ? ['MAIN'] : (sucursales || [])).map((s) => (
            <option key={s} value={s}>{etiquetaTienda(s)}</option>
          ))}
        </select>
      )}

      {!esCubre && (
        <select className="select" value={form.puesto || ''} onChange={(e) => set('puesto', e.target.value)}>
          <option value="">— Puesto —</option>
          {PUESTOS_RH.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
      )}
      {!esCubre && (
        <select
          className="select"
          value={esAdminTipo ? 'Administrador' : (form.rol_sistema || '')}
          disabled={esAdminTipo}
          onChange={(e) => set('rol_sistema', e.target.value)}
        >
          <option value="">— Rol sistema (opcional) —</option>
          {(esAdminTipo ? ['Administrador'] : (roles || [])).map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
      )}
      {pedirPinAcceso && !esCubre && (
        <div>
          <label className="muted" style={{ fontSize: '0.78rem', display: 'block', marginBottom: '0.25rem' }}>
            {esAdminTipo ? 'PIN acceso POS (solo si es nuevo)' : 'PIN acceso POS *'}
          </label>
          <InputPin value={form.pin || ''} onChange={(e) => set('pin', e.target.value)} />
          <p className="muted" style={{ margin: '0.25rem 0 0', fontSize: '0.75rem' }}>
            {esAdminTipo
              ? 'Si es un administrador nuevo, con este PIN entra. Si ya existe con el mismo nombre, su PIN actual no cambia.'
              : 'Obligatorio: con este PIN entra al sistema y aparece en Usuarios / nómina.'}
          </p>
        </div>
      )}
      <input className="input" type="date" title="Fecha de nacimiento" value={form.fecha_nacimiento || ''} onChange={(e) => set('fecha_nacimiento', e.target.value)} />
      <input className="input" type="date" title="Fecha de alta" value={form.fecha_alta || ''} onChange={(e) => set('fecha_alta', e.target.value)} />
      <input className="input" placeholder="CURP" value={form.curp || ''} onChange={(e) => set('curp', e.target.value)} />
      <input className="input" placeholder="RFC" value={form.rfc || ''} onChange={(e) => set('rfc', e.target.value)} />
      <input className="input" placeholder="NSS" value={form.nss || ''} onChange={(e) => set('nss', e.target.value)} />
      <input className="input" placeholder="Teléfono" value={form.telefono || ''} onChange={(e) => set('telefono', e.target.value)} />
      <input className="input" placeholder="Contacto de emergencia" value={form.contacto_emergencia || ''} onChange={(e) => set('contacto_emergencia', e.target.value)} />
      <input className="input" placeholder="Tel. emergencia" value={form.telefono_emergencia || ''} onChange={(e) => set('telefono_emergencia', e.target.value)} />
      <input className="input" placeholder="Email" value={form.email || ''} onChange={(e) => set('email', e.target.value)} />
      {!esCubre && (
        <>
          <input className="input" placeholder="Salario diario" type="number" value={form.salario_diario ?? ''} onChange={(e) => set('salario_diario', e.target.value)} />
          <input className="input" placeholder="Banco" value={form.banco || ''} onChange={(e) => set('banco', e.target.value)} />
          <input className="input" placeholder="CLABE" value={form.clabe || ''} onChange={(e) => set('clabe', e.target.value)} />
        </>
      )}
      <input className="input" style={{ gridColumn: '1 / -1' }} placeholder="Dirección" value={form.direccion || ''} onChange={(e) => set('direccion', e.target.value)} />
      <input className="input" placeholder="Colonia" value={form.colonia || ''} onChange={(e) => set('colonia', e.target.value)} />
      <input className="input" placeholder="Ciudad" value={form.ciudad || ''} onChange={(e) => set('ciudad', e.target.value)} />
      <input className="input" placeholder="Estado" value={form.estado_mx || ''} onChange={(e) => set('estado_mx', e.target.value)} />
      <input className="input" placeholder="C.P." value={form.cp || ''} onChange={(e) => set('cp', e.target.value)} />

      <div style={{ gridColumn: '1 / -1', display: 'flex', flexWrap: 'wrap', gap: '0.75rem', fontSize: '0.85rem' }}>
        {[
          ['doc_ine', 'INE'],
          ['doc_comprobante', 'Comprobante domicilio'],
          ['doc_acta', 'Acta nacimiento'],
          ['doc_csf', 'Constancia fiscal'],
          ['doc_contrato', 'Contrato firmado'],
          ['doc_foto', 'Foto'],
        ].map(([k, label]) => (
          <label key={k} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <input type="checkbox" checked={Boolean(form[k])} onChange={(e) => set(k, e.target.checked)} />
            {label}
          </label>
        ))}
      </div>

      {mostrarRecontratable && (
        <>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input
              type="checkbox"
              checked={form.recontratable !== false}
              onChange={(e) => set('recontratable', e.target.checked)}
            />
            Marcado como recontratable
          </label>
          {form.recontratable === false && (
            <input
              className="input"
              placeholder="Motivo no recontratable"
              value={form.motivo_no_recontratable || ''}
              onChange={(e) => set('motivo_no_recontratable', e.target.value)}
            />
          )}
        </>
      )}

      <input
        className="input"
        style={{ gridColumn: '1 / -1' }}
        placeholder="Notas de alta / observaciones"
        value={form.notas || ''}
        onChange={(e) => set('notas', e.target.value)}
      />
    </div>
  );
}
