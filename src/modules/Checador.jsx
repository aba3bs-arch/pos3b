import React, { useMemo, useState, useEffect, useCallback, useRef } from 'react';
import { esCentralAdmin, etiquetaTienda, listarSucursalesParaUI, normalizarCodigoTienda } from '../constants/sucursales.js';
import { buscarUsuarioPorPinYSucursal, esPersonalCentralAdmin, mensajePinSucursalIncorrecta } from '../lib/usuariosAuth.js';
import { evaluarVinculoDispositivo } from '../lib/dispositivoUsuario.js';
import { detectarMobile } from '../lib/notificacionesDispositivo.js';
import { usuarioAutorizadoChecador, estiloTurnoMarcaje, estiloTipoMarcaje, estiloPorTurno, leerTurnos } from '../lib/turnos.js';
import {
  actualizarMarcajeAsistencia,
  crearMarcajeAsistencia,
  eliminarMarcajeAsistencia,
  fechaHoraLocalDesdeIso,
  isoDesdeFechaHoraLocal,
  listarMarcajesEmpleadoDia,
} from '../lib/asistencias.js';
import {
  otorgarAutorizacionFueraHorario,
  verificarPinAdministradorGlobal,
} from '../lib/autorizacionTurnoFueraHorario.js';
import { esFichaAmrAlias } from '../lib/empleadosVisibles.js';
import { puedeGestionarUsuarios } from '../lib/roles.js';
import { rangoDesdePreset } from '../lib/consultasInventario.js';
import InputPin from '../components/InputPin.jsx';
import FiltroPeriodo from '../components/FiltroPeriodo.jsx';
import ResumenDiasAsistencia from '../components/ResumenDiasAsistencia.jsx';
import { refrescarPinCubreTurnoSucursal, AVISO_SIN_TABLA_PIN_CUBRE } from '../lib/cubreTurnoSync.js';
import {
  construirUsuarioCubreTurno,
  datosCubreTurnoCompletos,
  esPinCubreTurno,
  validarDatosCubreTurno,
} from '../lib/cubreTurno.js';
import { tieneAccionPlanHorario } from '../lib/planHorarioAcciones.js';
import PlanHorarioCalendario from '../components/PlanHorarioCalendario.jsx';
import PanelCubreSolicitudes from '../components/PanelCubreSolicitudes.jsx';
import VisorTutorialModal from '../components/VisorTutorialModal.jsx';
import CapturaSelfieFacial from '../components/CapturaSelfieFacial.jsx';
import { TUTORIAL_RELOJ_EMPLEADO } from '../content/tutorialRelojEmpleado.js';
import { diaMarcaje, estadoMarcajesDia } from '../lib/marcajesDia.js';
import { normalizarFotosChecador } from '../lib/fotosChecador.js';
import {
  agruparHistorialPorEmpleadoYTurno,
  duracionBloqueHoras,
  etiquetaEstadoBloque,
  HORAS_MARGEN_HISTORIAL,
} from '../lib/historialChecador.js';
import { facialChecadorHabilitado } from '../lib/facialChecador/flag.js';
import {
  debeExigirFaceEnChecador,
  mensajeMotivoFaceGate,
} from '../lib/facialChecador/gates.js';
import { obtenerPlantillaFacial } from '../lib/facialChecador/plantillas.js';
import { evaluarMatchPlantilla, plantillaVigente } from '../lib/facialChecador/embedding.js';

function fmtHoraMarcaje(iso) {
  return iso
    ? new Date(iso).toLocaleTimeString('es-MX', { timeZone: 'America/Hermosillo', hour: '2-digit', minute: '2-digit' })
    : '';
}

function inicioDiaLocal() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

function LeyendaTurnosHistorial({ sucursal, mostrarEstado = false }) {
  const items = useMemo(() => {
    const turnos = leerTurnos(sucursal);
    const seen = new Set();
    const out = [];
    for (const t of turnos) {
      const est = estiloPorTurno(t);
      const key = est.clave || t.id;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        key,
        label: t.nombre || est.etiqueta,
        horario: `${t.hora_inicio}–${t.hora_fin}`,
        borde: est.borde,
        fondo: est.fondo,
        texto: est.texto,
      });
    }
    return out;
  }, [sucursal]);

  if (!items.length) return null;
  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: '0.45rem',
        margin: '0 0 0.65rem',
        alignItems: 'center',
      }}
      aria-label="Leyenda de colores por turno"
    >
      <span className="muted" style={{ fontSize: '0.78rem', marginRight: 4 }}>Turnos:</span>
      {items.map((it) => (
        <span
          key={it.key}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            fontSize: '0.75rem',
            fontWeight: 650,
            padding: '0.2rem 0.55rem',
            borderRadius: 999,
            background: it.fondo,
            color: it.texto,
            border: `1px solid ${it.borde}`,
          }}
          title={it.horario}
        >
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: '50%',
              background: it.borde,
              flexShrink: 0,
            }}
          />
          {it.label}
          <span className="muted" style={{ fontWeight: 500, fontSize: '0.7rem' }}>{it.horario}</span>
        </span>
      ))}
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          fontSize: '0.75rem',
          marginLeft: 4,
        }}
      >
        <span style={{ ...estiloBadgeTipo('ENTRADA'), padding: '0.15rem 0.45rem', borderRadius: 6, fontWeight: 700 }}>Entrada</span>
        <span style={{ ...estiloBadgeTipo('SALIDA'), padding: '0.15rem 0.45rem', borderRadius: 6, fontWeight: 700 }}>Salida</span>
        {mostrarEstado && (
          <>
            <span style={{ ...estiloEstadoBloque('cumplido'), padding: '0.15rem 0.45rem', borderRadius: 6, fontWeight: 700 }}>Cumplido</span>
            <span style={{ ...estiloEstadoBloque('sin_salida'), padding: '0.15rem 0.45rem', borderRadius: 6, fontWeight: 700 }}>Incompleto</span>
          </>
        )}
      </span>
    </div>
  );
}

function estiloBadgeTipo(tipo) {
  const e = estiloTipoMarcaje(tipo);
  return {
    background: e.fondo,
    color: e.texto,
    border: `1px solid ${e.borde}`,
  };
}

/** Estilos de fila + badge de turno para un marcaje. */
function estiloFilaMarcaje(registro, sucursal) {
  const when = registro?.created_at ? new Date(registro.created_at) : new Date();
  return estiloTurnoMarcaje(when, sucursal);
}

function BadgeTipoMarcaje({ tipo }) {
  const tipoEst = estiloTipoMarcaje(tipo);
  return (
    <span
      className="badge"
      style={{
        background: tipoEst.fondo,
        color: tipoEst.texto,
        border: `1px solid ${tipoEst.borde}`,
        fontWeight: 700,
      }}
    >
      {tipoEst.label}
    </span>
  );
}

function estiloEstadoBloque(estado) {
  if (estado === 'cumplido') {
    return {
      background: 'color-mix(in srgb, #2e7d32 16%, var(--surface, #fff))',
      color: '#1b5e20',
      border: '1px solid #2e7d32',
    };
  }
  return {
    background: 'color-mix(in srgb, #c62828 14%, var(--surface, #fff))',
    color: '#b71c1c',
    border: '1px solid #c62828',
  };
}

function fmtFechaHoraHistorial(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('es-MX', {
    timeZone: 'America/Hermosillo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function fmtFechaHistorial(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('es-MX', {
    timeZone: 'America/Hermosillo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function FilaMarcajeBloque({ tipo, marcaje, esAdmin, onAjustar }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', alignItems: 'center' }}>
      <BadgeTipoMarcaje tipo={tipo} />
      <span style={{ fontSize: '0.85rem' }}>
        {marcaje ? fmtFechaHoraHistorial(marcaje.created_at) : 'Sin registro'}
      </span>
      {esAdmin && marcaje && (
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onAjustar(marcaje)}>
          Ajustar
        </button>
      )}
    </div>
  );
}

function BadgeTurnoMarcaje({ estilo }) {
  return (
    <span
      style={{
        display: 'inline-block',
        fontSize: '0.72rem',
        fontWeight: 700,
        padding: '0.12rem 0.45rem',
        borderRadius: 999,
        background: estilo.badgeFondo,
        color: estilo.badgeTexto,
        border: `1px solid ${estilo.borde}`,
        whiteSpace: 'nowrap',
      }}
    >
      {estilo.etiqueta}
    </span>
  );
}

function rangoSemana(offset = 0) {
  const hoy = new Date();
  const day = hoy.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  const ini = new Date(hoy);
  ini.setDate(hoy.getDate() + diff + offset * 7);
  ini.setHours(0, 0, 0, 0);
  const fin = new Date(ini);
  fin.setDate(ini.getDate() + 6);
  fin.setHours(23, 59, 59, 999);
  return { desde: ini, hasta: fin };
}

const PRESETS_HISTORIAL = [
  { id: 'hoy', label: 'Hoy' },
  { id: '7d', label: 'Últimos 7 días' },
  { id: 'semana', label: 'Semana actual' },
  { id: 'semana_ant', label: 'Semana anterior' },
  { id: 'rango', label: 'Rango personalizado' },
];

export default function Checador({ supabase, sucursal, user, sucursalesLista, pestanaInicial = 'reloj' }) {
  const [pestana, setPestana] = useState(() => pestanaInicial || 'reloj');
  const [reloj, setReloj] = useState(() => new Date());
  const [pinEmpleado, setPinEmpleado] = useState('');
  const [empleado, setEmpleado] = useState(null);
  const [cargandoPin, setCargandoPin] = useState(false);
  const [marcando, setMarcando] = useState(false);
  const marcandoRef = useRef(false);
  const [marcajesEmpleadoHoy, setMarcajesEmpleadoHoy] = useState(null);
  const [historialHoy, setHistorialHoy] = useState([]);
  const [historialFull, setHistorialFull] = useState([]);
  const [cargandoHist, setCargandoHist] = useState(false);
  const [msg, setMsg] = useState('');
  const [pendienteChecador, setPendienteChecador] = useState(null);
  const [pinAdminChecador, setPinAdminChecador] = useState('');
  const [autorizandoChecador, setAutorizandoChecador] = useState(false);
  const [avisoCobertura, setAvisoCobertura] = useState('');
  const [pendienteCubreChecador, setPendienteCubreChecador] = useState(false);
  const [nombreCubreChecador, setNombreCubreChecador] = useState('');
  const [telefonoCubreChecador, setTelefonoCubreChecador] = useState('');
  const [enviandoCubreChecador, setEnviandoCubreChecador] = useState(false);

  const [filtroTiendaHist, setFiltroTiendaHist] = useState(sucursal || '');
  const [presetHist, setPresetHist] = useState('semana');
  const [histDesde, setHistDesde] = useState('');
  const [histHasta, setHistHasta] = useState('');

  const [empleadosTienda, setEmpleadosTienda] = useState([]);
  const [ajustando, setAjustando] = useState(null);
  const [formAjuste, setFormAjuste] = useState({ tipo: 'ENTRADA', fecha: '', hora: '' });
  const [formNuevo, setFormNuevo] = useState({ usuario_id: '', nombre: '', tipo: 'ENTRADA', fecha: '', hora: '' });
  const [mostrarNuevoMarcaje, setMostrarNuevoMarcaje] = useState(false);
  const [guardandoAjuste, setGuardandoAjuste] = useState(false);
  const [tutorialRelojAbierto, setTutorialRelojAbierto] = useState(false);
  const [pinManual, setPinManual] = useState('');
  const [empleadoPorPin, setEmpleadoPorPin] = useState(null);
  const [marcajesEmpleadoPin, setMarcajesEmpleadoPin] = useState([]);
  const [buscandoPinManual, setBuscandoPinManual] = useState(false);
  const [tickMarcajes, setTickMarcajes] = useState(0);

  /** idle | loading | need_enroll | need_verify | verified | skip */
  const [faceEstado, setFaceEstado] = useState('idle');
  const [facePlantilla, setFacePlantilla] = useState(null);
  const [faceMsg, setFaceMsg] = useState('');

  const esAdmin = puedeGestionarUsuarios(user?.rol);
  const facialOn = facialChecadorHabilitado();
  /** MAIN (central): ve todas las tiendas. En caja de tienda: solo la sucursal anclada. */
  const veTodasTiendas = esCentralAdmin(sucursal);
  const puedePlanHorario = esAdmin || tieneAccionPlanHorario(user?.rol, user?.id);
  const puedePanelCt = Boolean(user); // cajero pide CT; admin gestiona; CT acepta desde aquí (v1)
  const esCtMovil = Boolean(user?.esCtMovil);
  const tiendas = sucursalesLista?.length ? sucursalesLista : listarSucursalesParaUI();
  const tiendaHistorial = veTodasTiendas ? (filtroTiendaHist || sucursal) : sucursal;

  useEffect(() => {
    if (!pestanaInicial) return;
    if (esCtMovil) {
      setPestana('cubre');
      return;
    }
    if (pestanaInicial === 'plan' && !(puedeGestionarUsuarios(user?.rol) || tieneAccionPlanHorario(user?.rol, user?.id))) {
      setPestana('reloj');
      return;
    }
    setPestana(pestanaInicial);
  }, [pestanaInicial, user?.rol, user?.id, esCtMovil]);

  useEffect(() => {
    if (esCtMovil && pestana !== 'cubre') setPestana('cubre');
    else if (pestana === 'plan' && !puedePlanHorario) setPestana('reloj');
  }, [pestana, puedePlanHorario, esCtMovil]);

  useEffect(() => {
    if (pestana !== 'reloj') return undefined;
    const id = setInterval(() => setReloj(new Date()), 1000);
    return () => clearInterval(id);
  }, [pestana]);

  const rangoHistorial = useMemo(() => {
    if (presetHist === 'semana') return rangoSemana(0);
    if (presetHist === 'semana_ant') return rangoSemana(-1);
    if (presetHist === 'rango' && histDesde && histHasta) {
      return {
        desde: new Date(`${histDesde}T00:00:00`),
        hasta: new Date(`${histHasta}T23:59:59.999`),
      };
    }
    const ymd = rangoDesdePreset(presetHist);
    if (ymd) {
      return {
        desde: new Date(`${ymd.desde}T00:00:00`),
        hasta: new Date(`${ymd.hasta}T23:59:59.999`),
      };
    }
    return rangoSemana(0);
  }, [presetHist, histDesde, histHasta]);

  const gruposHistorial = useMemo(
    () => agruparHistorialPorEmpleadoYTurno(historialFull, rangoHistorial),
    [historialFull, rangoHistorial],
  );
  const turnosHistorial = useMemo(
    () => gruposHistorial.reduce((n, g) => n + g.bloques.length, 0),
    [gruposHistorial],
  );
  const turnosCumplidos = useMemo(
    () => gruposHistorial.reduce((n, g) => n + g.cumplidos, 0),
    [gruposHistorial],
  );

  const cargarHistorialHoy = useCallback(async () => {
    if (!supabase || !sucursal) return;
    const ini = inicioDiaLocal().toISOString();
    const { data, error } = await supabase
      .from('asistencias')
      .select('id,nombre,tipo,created_at')
      .eq('sucursal_id', sucursal)
      .gte('created_at', ini)
      .order('created_at', { ascending: false })
      .limit(50);
    if (!error) setHistorialHoy(data || []);
  }, [supabase, sucursal]);

  const cargarHistorialCompleto = useCallback(async () => {
    if (!supabase) return;
    setCargandoHist(true);
    const tienda = veTodasTiendas ? filtroTiendaHist || sucursal : sucursal;
    if (!tienda) {
      setHistorialFull([]);
      setCargandoHist(false);
      return;
    }
    const { desde, hasta } = rangoHistorial;
    const margenMs = HORAS_MARGEN_HISTORIAL * 3600 * 1000;
    let q = supabase
      .from('asistencias')
      .select('id,usuario_id,nombre,tipo,created_at,sucursal_id')
      .eq('sucursal_id', tienda)
      .gte('created_at', new Date(desde.getTime() - margenMs).toISOString())
      .lte('created_at', new Date(hasta.getTime() + margenMs).toISOString())
      .order('created_at', { ascending: false })
      .limit(800);
    const { data, error } = await q;
    setHistorialFull(error ? [] : data || []);
    setCargandoHist(false);
  }, [supabase, sucursal, veTodasTiendas, filtroTiendaHist, rangoHistorial]);

  useEffect(() => {
    if (pestana === 'reloj') void cargarHistorialHoy();
  }, [pestana, cargarHistorialHoy]);

  useEffect(() => {
    if (pestana === 'historial') void cargarHistorialCompleto();
  }, [pestana, cargarHistorialCompleto]);

  useEffect(() => {
    if (!veTodasTiendas) setFiltroTiendaHist(sucursal || '');
  }, [sucursal, veTodasTiendas]);

  useEffect(() => {
    if (!esAdmin || !supabase || pestana !== 'historial') return undefined;
    let ok = true;
    (async () => {
      const tienda = veTodasTiendas ? (filtroTiendaHist || sucursal) : sucursal;
      if (!tienda) return;
      const res = await supabase
        .from('usuarios')
        .select('id,nombre,rol,sucursal_id,activo,es_admin_principal')
        .eq('sucursal_id', tienda)
        .order('nombre');
      const data = res.error && /activo|es_admin_principal/i.test(String(res.error.message || ''))
        ? (await supabase.from('usuarios').select('id,nombre,rol,sucursal_id').eq('sucursal_id', tienda).order('nombre')).data
        : res.data;
      if (ok) {
        setEmpleadosTienda((data || []).filter((e) => e?.activo !== false && e?.es_admin_principal !== true && !esFichaAmrAlias(e)));
      }
    })();
    return () => {
      ok = false;
    };
  }, [esAdmin, supabase, pestana, filtroTiendaHist, sucursal, veTodasTiendas]);

  useEffect(() => {
    if (pestana !== 'historial' || !supabase || !empleadoPorPin?.id) {
      return undefined;
    }
    let vivo = true;
    const { desde, hasta } = rangoHistorial;
    supabase
      .from('asistencias')
      .select('id,nombre,tipo,created_at,sucursal_id,usuario_id')
      .eq('usuario_id', empleadoPorPin.id)
      .gte('created_at', desde.toISOString())
      .lte('created_at', hasta.toISOString())
      .order('created_at', { ascending: false })
      .limit(100)
      .then(({ data, error }) => {
        if (vivo) setMarcajesEmpleadoPin(error ? [] : data || []);
      });
    return () => {
      vivo = false;
    };
  }, [pestana, supabase, empleadoPorPin, rangoHistorial, tickMarcajes]);

  const resetFaceGate = useCallback(() => {
    setFaceEstado('idle');
    setFacePlantilla(null);
    setFaceMsg('');
  }, []);

  useEffect(() => {
    if (!empleado) {
      resetFaceGate();
      return undefined;
    }
    const exigir = debeExigirFaceEnChecador({
      flag: facialOn,
      user: empleado,
      esCubre: Boolean(empleado.esCubreTurno),
      esAdminOCentral: esAdmin || esPersonalCentralAdmin(empleado),
    });
    if (!exigir) {
      setFaceEstado('skip');
      setFacePlantilla(null);
      setFaceMsg('');
      return undefined;
    }
    let vivo = true;
    setFaceEstado('loading');
    setFaceMsg('');
    setFacePlantilla(null);
    (async () => {
      const res = await obtenerPlantillaFacial(supabase, empleado.id);
      if (!vivo) return;
      if (res.sinTabla) {
        setFaceEstado('need_enroll');
        setFaceMsg(res.error || mensajeMotivoFaceGate('sin_plantilla'));
        return;
      }
      if (!res.ok) {
        setFaceEstado('need_enroll');
        setFaceMsg(res.error || mensajeMotivoFaceGate('sin_plantilla'));
        return;
      }
      if (!res.plantilla?.embedding?.length) {
        setFaceEstado('need_enroll');
        setFaceMsg(mensajeMotivoFaceGate('sin_plantilla'));
        return;
      }
      if (!plantillaVigente(res.plantilla)) {
        setFaceEstado('need_enroll');
        setFaceMsg(mensajeMotivoFaceGate('plantilla_antigua'));
        return;
      }
      setFacePlantilla(res.plantilla);
      setFaceEstado('need_verify');
    })();
    return () => {
      vivo = false;
    };
  }, [empleado, facialOn, esAdmin, supabase, resetFaceGate]);

  const verificarSelfieChecador = async ({ embedding, modelo }) => {
    setFaceMsg('');
    if (!facePlantilla?.embedding?.length) {
      setFaceMsg(mensajeMotivoFaceGate('sin_plantilla'));
      setFaceEstado('need_enroll');
      return;
    }
    const r = evaluarMatchPlantilla({ probe: embedding, modeloProbe: modelo, plantilla: facePlantilla });
    if (!r.ok) {
      setFaceMsg(mensajeMotivoFaceGate(r.motivo === 'plantilla_antigua' ? 'plantilla_antigua' : 'face_fallido'));
      setFaceEstado(r.motivo === 'plantilla_antigua' ? 'need_enroll' : 'need_verify');
      return;
    }
    setFaceEstado('verified');
    setFaceMsg('Rostro verificado.');
  };

  const faceBloqueaMarcaje = faceEstado === 'loading'
    || faceEstado === 'need_enroll'
    || faceEstado === 'need_verify';

  const cancelarCubreChecador = () => {
    setPendienteCubreChecador(false);
    setNombreCubreChecador('');
    setTelefonoCubreChecador('');
    setEnviandoCubreChecador(false);
  };

  const confirmarCubreChecador = () => {
    const val = validarDatosCubreTurno({ nombre: nombreCubreChecador, telefono: telefonoCubreChecador });
    if (!val.ok) {
      setMsg(val.error);
      return;
    }
    setEnviandoCubreChecador(true);
    const data = construirUsuarioCubreTurno({
      nombre: val.nombre,
      telefono: val.telefono,
      sucursal,
    });
    setEmpleado({
      id: null,
      nombre: data.nombre,
      rol: data.rol,
      esCubreTurno: true,
      telefono: data.telefono,
    });
    setPendienteCubreChecador(false);
    setNombreCubreChecador('');
    setTelefonoCubreChecador('');
    setEnviandoCubreChecador(false);
    setPinEmpleado('');
    setMsg('');
    setAvisoCobertura('Marcaje de cubre turno (sin usuario fijo).');
  };

  const identificarEmpleado = async () => {
    if (!supabase) {
      setMsg('Configura Supabase para usar el reloj checador.');
      return;
    }
    if (!sucursal) {
      setMsg('No hay tienda activa en esta caja. Fija la sucursal e intenta de nuevo.');
      return;
    }
    const p = String(pinEmpleado || '').trim();
    if (!p || cargandoPin) return;
    setCargandoPin(true);
    setMsg('');
    setPendienteCubreChecador(false);

    try {
      const syncPin = await refrescarPinCubreTurnoSucursal(supabase, sucursal);
      const pinCubreRemoto = String(syncPin.pin || '').trim();
      if (esPinCubreTurno(p, pinCubreRemoto)) {
        setPinEmpleado('');
        setEmpleado(null);
        setPendienteChecador(null);
        setPendienteCubreChecador(true);
        setNombreCubreChecador('');
        setTelefonoCubreChecador('');
        setAvisoCobertura('');
        return;
      }

      // PIN temporal de cobertura CT (aceptada): sirve para entrada/salida en Reloj.
      try {
        const { validarPinTemporalCt, construirUsuarioDesdeSolicitudCt } = await import('../lib/cubreSolicitudes.js');
        const pinTemp = await validarPinTemporalCt(supabase, p, sucursal);
        if (pinTemp.ok && pinTemp.solicitud) {
          const u = construirUsuarioDesdeSolicitudCt(pinTemp.solicitud);
          setPendienteChecador(null);
          setPendienteCubreChecador(false);
          setPinAdminChecador('');
          setAvisoCobertura(
            `Cubre turno · PIN temporal${pinTemp.solicitud.turno_etiqueta ? ` · ${pinTemp.solicitud.turno_etiqueta}` : ''}. Confirma entrada o salida.`,
          );
          setEmpleado({
            id: null,
            nombre: u.nombre,
            rol: u.rol || 'Cajero',
            sucursal_id: u.sucursal_id || sucursal,
            esCubreTurno: true,
            cubreSolicitudId: u.cubreSolicitudId || pinTemp.solicitud.id || null,
            telefono: u.telefono || '',
          });
          setPinEmpleado('');
          return;
        }
        if (pinTemp.error && pinTemp.razon && pinTemp.razon !== 'falta_tabla') {
          setMsg(pinTemp.error);
          setEmpleado(null);
          setPinEmpleado('');
          return;
        }
      } catch {
        /* tabla CT opcional: seguir con PIN de Usuarios */
      }

      const { user: data, error, avisoSucursal, sucursalReal, personalCentral } = await buscarUsuarioPorPinYSucursal(
        supabase,
        p,
        sucursal,
        { aceptarPersonalCentral: true, aceptarCualquierSucursal: esAdmin },
      );
      if (error) {
        setMsg(error);
        setEmpleado(null);
        return;
      }
      if (!data) {
        if (syncPin.sinTabla) {
          setMsg(`PIN incorrecto. ${syncPin.aviso || AVISO_SIN_TABLA_PIN_CUBRE}`);
        } else if (syncPin.ok === false && syncPin.error) {
          setMsg(`PIN incorrecto. No se pudo verificar el PIN de cubre turno: ${syncPin.error}`);
        } else {
          setMsg(avisoSucursal ? mensajePinSucursalIncorrecta(etiquetaTienda(sucursal), sucursalReal) : 'PIN incorrecto');
        }
        setEmpleado(null);
        setPinEmpleado('');
        return;
      }
      if (esAdmin) {
        setPendienteChecador(null);
        setPinAdminChecador('');
        const sucEmp = data.sucursal_id ? normalizarCodigoTienda(data.sucursal_id) : '';
        const otraTienda = Boolean(sucEmp && sucEmp !== normalizarCodigoTienda(sucursal));
        setAvisoCobertura(
          otraTienda
            ? `Empleado de ${etiquetaTienda(data.sucursal_id)}. Puedes corregir sus entradas y salidas aunque ya tenga marcaje hoy.`
            : 'Modo administrador: puedes registrar o corregir más de una entrada y salida el mismo día.',
        );
        setEmpleado({
          id: data.id,
          nombre: data.nombre,
          rol: data.rol,
          sucursal_id: data.sucursal_id || null,
          fotos: normalizarFotosChecador(data.fotos_checador),
        });
        setPinEmpleado('');
        return;
      }
      const accesoTurno = usuarioAutorizadoChecador(data, new Date(), null, sucursal);
      if (!accesoTurno.ok) {
        setPendienteChecador({ user: data, error: accesoTurno.error });
        setMsg('');
        setEmpleado(null);
        setAvisoCobertura('');
        setPinEmpleado('');
        return;
      }
      setPendienteChecador(null);
      setPinAdminChecador('');
      const avisoCentral =
        personalCentral || esPersonalCentralAdmin(data) || accesoTurno.personalCentral
          ? `Personal de ${etiquetaTienda('MAIN')}.`
          : '';
      setAvisoCobertura(
        avisoCentral || (accesoTurno.coberturaTurno ? accesoTurno.mensaje || 'Cobertura de otro turno.' : ''),
      );
      // Personal de MAIN no se ancla a dispositivo en el reloj.
      if (!esPersonalCentralAdmin(data)) {
        const vinculo = evaluarVinculoDispositivo(data, { esMovil: detectarMobile() });
        if (!vinculo.ok) {
          setMsg(vinculo.error);
          setEmpleado(null);
          setPinEmpleado('');
          return;
        }
      }
      setEmpleado({ id: data.id, nombre: data.nombre, rol: data.rol, fotos: normalizarFotosChecador(data.fotos_checador) });
      setPinEmpleado('');
    } catch (err) {
      setMsg(err?.message || 'No se pudo verificar el PIN.');
      setEmpleado(null);
    } finally {
      setCargandoPin(false);
    }
  };

  const autorizarChecadorConAdmin = async () => {
    if (!pendienteChecador?.user || !supabase) return;
    const p = pinAdminChecador.trim();
    if (!p) return setMsg('Indica el PIN del administrador.');
    setAutorizandoChecador(true);
    setMsg('');
    const auth = await verificarPinAdministradorGlobal(supabase, p);
    if (!auth.ok) {
      setAutorizandoChecador(false);
      setMsg(auth.error);
      return;
    }
    await otorgarAutorizacionFueraHorario({
      usuarioId: pendienteChecador.user.id,
      sucursal,
      admin: auth.user,
      supabase,
    });
    setAutorizandoChecador(false);
    setEmpleado({ id: pendienteChecador.user.id, nombre: pendienteChecador.user.nombre, rol: pendienteChecador.user.rol });
    setPendienteChecador(null);
    setPinAdminChecador('');
    setPinEmpleado('');
    setAvisoCobertura('');
  };

  const abrirAjuste = (registro) => {
    const { fecha, hora } = fechaHoraLocalDesdeIso(registro.created_at);
    setAjustando(registro);
    setFormAjuste({ tipo: registro.tipo, fecha, hora });
    setMostrarNuevoMarcaje(false);
  };

  const guardarAjuste = async () => {
    if (!ajustando || !supabase) return;
    const created_at = isoDesdeFechaHoraLocal(formAjuste.fecha, formAjuste.hora);
    if (!created_at) return setMsg('Fecha u hora no válida.');
    setGuardandoAjuste(true);
    setMsg('');
    const res = await actualizarMarcajeAsistencia(supabase, ajustando.id, {
      tipo: formAjuste.tipo,
      created_at,
      ajustado_por: user?.nombre,
      unicoPorDia: false,
    });
    setGuardandoAjuste(false);
    if (!res.ok) {
      setMsg(res.error || 'No se pudo guardar el ajuste.');
      return;
    }
    setMsg('Marcaje actualizado.');
    setAjustando(null);
    setTickMarcajes((n) => n + 1);
    void cargarHistorialCompleto();
    void cargarHistorialHoy();
  };

  const eliminarMarcaje = async (registro) => {
    if (!supabase || !registro?.id) return;
    if (!confirm(`¿Eliminar ${registro.tipo === 'ENTRADA' ? 'entrada' : 'salida'} de ${registro.nombre}?`)) return;
    setGuardandoAjuste(true);
    setMsg('');
    const res = await eliminarMarcajeAsistencia(supabase, registro.id);
    setGuardandoAjuste(false);
    if (!res.ok) {
      setMsg(res.error || 'No se pudo eliminar.');
      return;
    }
    setMsg('Marcaje eliminado.');
    if (ajustando?.id === registro.id) setAjustando(null);
    setTickMarcajes((n) => n + 1);
    void cargarHistorialCompleto();
    void cargarHistorialHoy();
  };

  const opcionesEmpleadoManual = useMemo(() => {
    const list = [...empleadosTienda];
    if (empleadoPorPin && !list.some((e) => String(e.id) === String(empleadoPorPin.id))) {
      list.unshift(empleadoPorPin);
    }
    return list;
  }, [empleadosTienda, empleadoPorPin]);

  const buscarEmpleadoPorPin = async () => {
    if (!supabase) return;
    const p = pinManual.trim();
    if (!p || buscandoPinManual) return;
    setBuscandoPinManual(true);
    setMsg('');
    const { user: data, error } = await buscarUsuarioPorPinYSucursal(
      supabase,
      p,
      tiendaHistorial || sucursal,
      { aceptarPersonalCentral: true, aceptarCualquierSucursal: true },
    );
    setBuscandoPinManual(false);
    if (error || !data) {
      setEmpleadoPorPin(null);
      setMarcajesEmpleadoPin([]);
      setMsg(error || 'PIN no encontrado.');
      return;
    }
    setEmpleadoPorPin(data);
    setFormNuevo((f) => ({ ...f, usuario_id: String(data.id), nombre: data.nombre || '' }));
    setMostrarNuevoMarcaje(true);
    setAjustando(null);
    if (veTodasTiendas && data.sucursal_id) setFiltroTiendaHist(normalizarCodigoTienda(data.sucursal_id));
    const sucEmp = data.sucursal_id ? ` · ${etiquetaTienda(data.sucursal_id)}` : '';
    setMsg(`Empleado encontrado: ${data.nombre}${sucEmp}. Puedes agregar o ajustar varias entradas y salidas el mismo día.`);
  };

  const guardarNuevoMarcaje = async () => {
    if (!supabase) return;
    const emp = opcionesEmpleadoManual.find((e) => String(e.id) === String(formNuevo.usuario_id));
    const nombre = emp?.nombre || formNuevo.nombre.trim();
    if (!nombre) return setMsg('Selecciona un empleado o búscalo por PIN.');
    const created_at = isoDesdeFechaHoraLocal(formNuevo.fecha, formNuevo.hora) || new Date().toISOString();
    setGuardandoAjuste(true);
    setMsg('');
    const res = await crearMarcajeAsistencia(supabase, {
      usuario_id: emp?.id || null,
      nombre,
      sucursal_id: tiendaHistorial || sucursal,
      tipo: formNuevo.tipo,
      created_at,
      ajustado_por: user?.nombre,
      unicoPorDia: false,
    });
    setGuardandoAjuste(false);
    if (!res.ok) {
      setMsg(res.error || 'No se pudo registrar el marcaje.');
      return;
    }
    setMsg('Marcaje registrado por administrador. Puedes agregar otro el mismo día.');
    setTickMarcajes((n) => n + 1);
    void cargarHistorialCompleto();
    void cargarHistorialHoy();
  };

  useEffect(() => {
    if (!supabase || !empleado || !(empleado.id || empleado.nombre)) {
      setMarcajesEmpleadoHoy(null);
      return undefined;
    }
    let vivo = true;
    setMarcajesEmpleadoHoy(null);
    const nombre = empleado.esCubreTurno ? `${empleado.nombre} (cubre turno)` : empleado.nombre;
    listarMarcajesEmpleadoDia(supabase, { id: empleado.id || null, nombre }, diaMarcaje(new Date()))
      .then((rows) => {
        if (vivo) setMarcajesEmpleadoHoy(rows);
      })
      .catch(() => {
        if (vivo) setMarcajesEmpleadoHoy(null);
      });
    return () => {
      vivo = false;
    };
  }, [supabase, empleado, tickMarcajes]);

  const estadoHoyEmpleado = useMemo(() => {
    if (!empleado || !marcajesEmpleadoHoy) return null;
    const nombre = empleado.esCubreTurno ? `${empleado.nombre} (cubre turno)` : empleado.nombre;
    return estadoMarcajesDia(marcajesEmpleadoHoy, { id: empleado.id || null, nombre }, diaMarcaje(new Date()));
  }, [empleado, marcajesEmpleadoHoy]);

  const registrarMarcaje = async (tipo) => {
    if (!supabase || !empleado || !sucursal) return;
    if (marcandoRef.current) return;
    marcandoRef.current = true;
    setMarcando(true);
    setMsg('');
    const nombre = empleado.esCubreTurno ? `${empleado.nombre} (cubre turno)` : empleado.nombre;
    const res = await crearMarcajeAsistencia(supabase, {
      usuario_id: empleado.id || null,
      nombre,
      sucursal_id: sucursal,
      tipo,
      ajustado_por: esAdmin ? user?.nombre : null,
      unicoPorDia: !esAdmin,
    });
    marcandoRef.current = false;
    setMarcando(false);
    if (!res.ok) {
      const err = String(res.error || '');
      if (res.duplicado && !esAdmin) {
        setEmpleado(null);
        setAvisoCobertura('');
        void cargarHistorialHoy();
      }
      if (err.includes('relation') || err.includes('42P01')) {
        setMsg('Falta la tabla asistencias. Ejecuta el SQL nuevo en supabase/schema.sql en el SQL Editor de Supabase.');
      } else {
        setMsg(res.error || 'No se pudo registrar el marcaje.');
      }
      return;
    }
    setMsg(tipo === 'ENTRADA' ? 'Entrada registrada.' : 'Salida registrada.');
    if (!esAdmin) {
      setEmpleado(null);
      setAvisoCobertura('');
    }
    setTickMarcajes((n) => n + 1);
    void cargarHistorialHoy();
  };

  const cubreChecadorListo = datosCubreTurnoCompletos({
    nombre: nombreCubreChecador,
    telefono: telefonoCubreChecador,
  });

  return (
    <div style={{ maxWidth: pestana === 'plan' ? '100%' : '900px' }}>
      <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
        {!esCtMovil && (
          <button
            type="button"
            className={pestana === 'reloj' ? 'btn btn-primary' : 'btn btn-ghost'}
            onClick={() => {
              setPestana('reloj');
              setMsg('');
            }}
          >
            Reloj empleados
          </button>
        )}
        {!esCtMovil && (
          <button
            type="button"
            className={pestana === 'resumen' ? 'btn btn-primary' : 'btn btn-ghost'}
            onClick={() => {
              setPestana('resumen');
              setMsg('');
            }}
          >
            Resumen días
          </button>
        )}
        {!esCtMovil && (
          <button
            type="button"
            className={pestana === 'historial' ? 'btn btn-primary' : 'btn btn-ghost'}
            onClick={() => {
              setPestana('historial');
              setMsg('');
            }}
          >
            Historial entradas/salidas
          </button>
        )}
        {!esCtMovil && puedePlanHorario && (
          <button
            type="button"
            className={pestana === 'plan' ? 'btn btn-primary' : 'btn btn-ghost'}
            onClick={() => {
              setPestana('plan');
              setMsg('');
            }}
          >
            Plan horario
          </button>
        )}
        {puedePanelCt && (
          <button
            type="button"
            className={pestana === 'cubre' ? 'btn btn-primary' : 'btn btn-ghost'}
            onClick={() => {
              setPestana('cubre');
              setMsg('');
            }}
          >
            {esCtMovil ? 'Mis solicitudes CT' : 'Cubre turnos'}
          </button>
        )}
      </div>

      {pestana === 'reloj' && (
        <div className="card" style={{ borderTop: '4px solid var(--brand-blue)' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.65rem' }}>
            <div>
              <h3 style={{ margin: '0 0 0.5rem', color: 'var(--brand-blue)' }}>Reloj checador</h3>
              <p className="muted" style={{ marginTop: 0 }}>
                Empleados dados de alta en <strong>Usuarios</strong> marcan con su PIN de esta tienda. El personal de{' '}
                <strong>{etiquetaTienda('MAIN')}</strong> y roles Auditor / Técnico / Repartidor pueden marcar en cualquier caja.
                Quien cubre turno puede usar el <strong>PIN temporal</strong> de su cobertura (entrada y salida) o el{' '}
                <strong>PIN de cubre turno</strong> de la sucursal (nombre + teléfono). Si un fijo no coincide con su turno, puede marcar
                cubriendo otro turno (±20 min). Tienda actual: <span className="badge">{etiquetaTienda(sucursal)}</span>
                {esAdmin && (
                  <>
                    {' '}Como administrador puedes usar el PIN de cualquier empleado, de cualquier tienda, y registrar o corregir más de una entrada y salida el mismo día.
                  </>
                )}
              </p>
            </div>
            <button
              type="button"
              className="btn btn-ghost"
              style={{ fontSize: '0.82rem', flexShrink: 0 }}
              onClick={() => setTutorialRelojAbierto(true)}
            >
              Ver tutorial 3D
            </button>
          </div>
          <div
            style={{
              fontSize: '2rem',
              fontWeight: 800,
              textAlign: 'center',
              margin: '1rem 0',
              fontVariantNumeric: 'tabular-nums',
              color: 'var(--brand-blue-dark)',
            }}
          >
            {reloj.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
          </div>
          <p className="muted" style={{ fontSize: '0.85rem', marginBottom: '1rem' }}>
            {reloj.toLocaleDateString('es-MX', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
          </p>

          {!empleado && !pendienteChecador && !pendienteCubreChecador ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', maxWidth: '360px' }}>
              <label className="muted">
                PIN del empleado
                <div style={{ marginTop: '0.35rem' }}>
                  <InputPin
                    value={pinEmpleado}
                    onChange={(e) => setPinEmpleado(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && !cargandoPin && identificarEmpleado()}
                    placeholder={esAdmin ? 'PIN de cualquier empleado' : 'PIN de esta tienda'}
                    autoComplete="off"
                    name="checador-pin"
                    style={{ fontSize: '1.2rem', letterSpacing: '0.15em', marginBottom: 0 }}
                  />
                </div>
              </label>
              <button type="button" className="btn btn-primary" onClick={identificarEmpleado} disabled={cargandoPin || !pinEmpleado.trim()}>
                {cargandoPin ? 'Verificando…' : 'Continuar'}
              </button>
              {user?.esCubreTurno && (
                <button
                  type="button"
                  className="btn btn-gold"
                  onClick={() => {
                    setEmpleado({
                      id: null,
                      nombre: user.nombre,
                      rol: user.rol || 'Cajero',
                      esCubreTurno: true,
                      telefono: user.telefono || '',
                    });
                    setPinEmpleado('');
                    setMsg('');
                    setAvisoCobertura('Marcaje de cubre turno (sesión actual).');
                  }}
                >
                  Marcar como {user.nombre} (cubre turno)
                </button>
              )}
            </div>
          ) : pendienteCubreChecador ? (
            <div
              style={{
                maxWidth: '360px',
                padding: '0.85rem',
                borderRadius: '10px',
                background: 'rgba(225,153,41,0.12)',
                border: '1px solid rgba(225,153,41,0.45)',
              }}
            >
              <strong style={{ color: 'var(--brand-gold)' }}>Cubre turno · {etiquetaTienda(sucursal)}</strong>
              <p className="muted" style={{ margin: '0.35rem 0 0.65rem', fontSize: '0.82rem' }}>
                Obligatorio: <strong>nombre y apellido</strong> + <strong>teléfono</strong> (10 dígitos).
              </p>
              <label className="muted" style={{ display: 'block', fontSize: '0.82rem' }}>
                Nombre y apellido completos
                <input
                  className="input"
                  value={nombreCubreChecador}
                  onChange={(e) => setNombreCubreChecador(e.target.value)}
                  placeholder="Ej. María López García"
                  autoFocus
                  maxLength={80}
                  style={{ marginTop: '0.35rem', marginBottom: '0.5rem' }}
                />
              </label>
              <label className="muted" style={{ display: 'block', fontSize: '0.82rem' }}>
                Teléfono de contacto
                <input
                  className="input"
                  type="tel"
                  inputMode="tel"
                  value={telefonoCubreChecador}
                  onChange={(e) => setTelefonoCubreChecador(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && cubreChecadorListo && !enviandoCubreChecador && confirmarCubreChecador()}
                  placeholder="10 dígitos"
                  maxLength={15}
                  style={{ marginTop: '0.35rem', marginBottom: 0 }}
                />
              </label>
              {!cubreChecadorListo && (
                <p className="muted" style={{ margin: '0.5rem 0 0', fontSize: '0.8rem', color: 'var(--brand-gold)' }}>
                  Completa nombre y apellido + teléfono para continuar.
                </p>
              )}
              <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.65rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-gold"
                  onClick={confirmarCubreChecador}
                  disabled={enviandoCubreChecador || !cubreChecadorListo}
                >
                  {enviandoCubreChecador ? 'Continuando…' : 'Continuar'}
                </button>
                <button type="button" className="btn btn-ghost" onClick={cancelarCubreChecador} disabled={enviandoCubreChecador}>
                  Cancelar
                </button>
              </div>
            </div>
          ) : pendienteChecador ? (
            <div
              style={{
                maxWidth: '360px',
                padding: '0.85rem',
                borderRadius: '10px',
                background: 'rgba(225,153,41,0.12)',
                border: '1px solid rgba(225,153,41,0.45)',
              }}
            >
              <strong style={{ color: 'var(--brand-gold)' }}>Fuera de horario</strong>
              <p className="muted" style={{ margin: '0.35rem 0', fontSize: '0.82rem' }}>{pendienteChecador.error}</p>
              <p style={{ fontSize: '0.85rem', margin: '0 0 0.5rem' }}>
                Empleado: <strong>{pendienteChecador.user.nombre}</strong>
              </p>
              <label className="muted" style={{ display: 'block', fontSize: '0.82rem' }}>
                PIN del administrador / gerente
                <div style={{ marginTop: '0.35rem' }}>
                  <InputPin
                    value={pinAdminChecador}
                    onChange={(e) => setPinAdminChecador(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && !autorizandoChecador && autorizarChecadorConAdmin()}
                    placeholder="PIN admin / gerente"
                    style={{ marginBottom: 0 }}
                  />
                </div>
              </label>
              <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.65rem', flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-gold" onClick={autorizarChecadorConAdmin} disabled={autorizandoChecador}>
                  {autorizandoChecador ? 'Verificando…' : 'Autorizar'}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => {
                    setPendienteChecador(null);
                    setPinAdminChecador('');
                  }}
                  disabled={autorizandoChecador}
                >
                  Cancelar
                </button>
              </div>
            </div>
          ) : (
            <div style={{ padding: '1rem', borderRadius: '12px', background: 'rgba(59,105,181,0.08)', marginBottom: '1rem' }}>
              <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
                {empleado.fotos?.length > 0 && (
                  <div style={{ display: 'flex', gap: '0.35rem' }}>
                    {empleado.fotos.map((f, i) => (
                      <img
                        key={i}
                        src={f}
                        alt={`Foto ${i + 1} de ${empleado.nombre}`}
                        style={{ width: 72, aspectRatio: '3 / 4', objectFit: 'cover', borderRadius: 8, border: '1px solid var(--border, #ddd)' }}
                      />
                    ))}
                  </div>
                )}
                <div>
                  <div style={{ fontSize: '1.15rem', fontWeight: 700 }}>{empleado.nombre}</div>
                  <div className="muted" style={{ fontSize: '0.9rem', marginTop: '0.25rem' }}>
                    {empleado.esCubreTurno ? 'Cubre turno · confirma el marcaje' : 'Confirma el marcaje'}
                  </div>
                  {empleado.fotos?.length > 0 && (
                    <div className="muted" style={{ fontSize: '0.8rem', marginTop: '0.2rem' }}>
                      Verifica que la persona que marca sea la de las fotos.
                    </div>
                  )}
                </div>
              </div>
              {avisoCobertura && (
                <p style={{ margin: '0.5rem 0 0', fontSize: '0.82rem', color: 'var(--brand-gold)' }}>{avisoCobertura}</p>
              )}

              {faceEstado === 'loading' && (
                <p className="muted" style={{ margin: '0.75rem 0 0', fontSize: '0.88rem' }}>
                  Verificando plantilla facial…
                </p>
              )}
              {faceEstado === 'need_enroll' && (
                <div
                  style={{
                    marginTop: '0.85rem',
                    padding: '0.75rem',
                    borderRadius: 10,
                    background: 'rgba(198,40,40,0.1)',
                    border: '1px solid rgba(198,40,40,0.35)',
                  }}
                >
                  <strong style={{ color: 'var(--brand-red)' }}>Falta enrolar el rostro</strong>
                  <p style={{ margin: '0.35rem 0 0', fontSize: '0.85rem' }}>
                    {faceMsg || mensajeMotivoFaceGate('sin_plantilla')}
                  </p>
                  <p className="muted" style={{ margin: '0.35rem 0 0', fontSize: '0.8rem' }}>
                    En el celular o PC: menú <strong>Usuarios</strong> → botón <strong>Rostro</strong> del empleado (admin).
                  </p>
                </div>
              )}
              {faceEstado === 'need_verify' && (
                <div style={{ marginTop: '0.85rem' }}>
                  <CapturaSelfieFacial
                    titulo="Verifica tu rostro"
                    ayuda="Selfie de frente para desbloquear Entrada / Salida."
                    botonLabel="Verificar selfie"
                    onCaptura={verificarSelfieChecador}
                    onCancelar={() => {
                      setEmpleado(null);
                      setAvisoCobertura('');
                      resetFaceGate();
                    }}
                  />
                  {faceMsg && (
                    <p style={{ margin: '0.5rem 0 0', fontSize: '0.85rem', color: 'var(--brand-red)' }}>{faceMsg}</p>
                  )}
                </div>
              )}
              {faceEstado === 'verified' && (
                <p style={{ margin: '0.65rem 0 0', fontSize: '0.85rem', color: 'var(--brand-green, #15803d)' }}>
                  Rostro verificado. Ya puedes marcar.
                </p>
              )}
              {faceEstado === 'skip' && facialOn && esAdmin && (
                <p className="muted" style={{ margin: '0.65rem 0 0', fontSize: '0.82rem', color: 'var(--brand-gold)' }}>
                  Sesión administrador: no se exige selfie en el reloj. Para probarla, entra con PIN de{' '}
                  <strong>Cajero</strong>. El rostro se registra en Usuarios → Rostro.
                </p>
              )}

              <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-success"
                  disabled={marcando || faceBloqueaMarcaje || (!esAdmin && Boolean(estadoHoyEmpleado?.entrada))}
                  onClick={() => registrarMarcaje('ENTRADA')}
                  style={{ flex: '1 1 140px' }}
                >
                  Entrada
                </button>
                <button
                  type="button"
                  className="btn btn-gold"
                  disabled={marcando || faceBloqueaMarcaje || (!esAdmin && Boolean(estadoHoyEmpleado?.salida))}
                  onClick={() => registrarMarcaje('SALIDA')}
                  style={{ flex: '1 1 140px' }}
                >
                  Salida
                </button>
              </div>
              {esAdmin && (
                <p style={{ margin: '0.6rem 0 0', fontSize: '0.82rem', color: 'var(--brand-gold)' }}>
                  Puedes registrar otra entrada o salida el mismo día. Los marcajes de hoy de este empleado se pueden ajustar abajo.
                </p>
              )}
              {!esAdmin && estadoHoyEmpleado && (estadoHoyEmpleado.entrada || estadoHoyEmpleado.salida) && (
                <p style={{ margin: '0.6rem 0 0', fontSize: '0.82rem', color: 'var(--brand-gold)' }}>
                  {estadoHoyEmpleado.entrada && `Entrada de hoy ya registrada (${fmtHoraMarcaje(estadoHoyEmpleado.entrada.created_at)}). `}
                  {estadoHoyEmpleado.salida && `Salida de hoy ya registrada (${fmtHoraMarcaje(estadoHoyEmpleado.salida.created_at)}). `}
                  Solo se permite una entrada y una salida por día.
                </p>
              )}
              {esAdmin && marcajesEmpleadoHoy?.length > 0 && (
                <div style={{ marginTop: '0.75rem' }}>
                  {marcajesEmpleadoHoy
                    .slice()
                    .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
                    .map((h) => (
                      <div key={h.id} style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap', marginBottom: '0.35rem' }}>
                        <BadgeTipoMarcaje tipo={h.tipo} />
                        <span style={{ fontSize: '0.85rem' }}>{fmtHoraMarcaje(h.created_at)}</span>
                        {h.sucursal_id && <span className="muted" style={{ fontSize: '0.78rem' }}>{etiquetaTienda(h.sucursal_id)}</span>}
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => abrirAjuste(h)} disabled={marcando || guardandoAjuste}>
                          Ajustar
                        </button>
                      </div>
                    ))}
                </div>
              )}
              <button
                type="button"
                className="btn btn-ghost"
                style={{ marginTop: '0.75rem' }}
                onClick={() => {
                  setEmpleado(null);
                  setAvisoCobertura('');
                }}
                disabled={marcando}
              >
                Cancelar
              </button>
            </div>
          )}

          {esAdmin && ajustando && (
            <div className="card" style={{ marginTop: '0.75rem', background: 'rgba(59,105,181,0.08)', border: '1px solid var(--border)' }}>
              <h4 style={{ margin: '0 0 0.5rem', color: 'var(--brand-blue-dark)' }}>
                Ajustar marcaje · {ajustando.nombre}
              </h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '0.5rem' }}>
                <label className="muted" style={{ fontSize: '0.8rem' }}>
                  Tipo
                  <select className="select" style={{ display: 'block', marginTop: '0.2rem', width: '100%' }} value={formAjuste.tipo} onChange={(e) => setFormAjuste((f) => ({ ...f, tipo: e.target.value }))}>
                    <option value="ENTRADA">Entrada</option>
                    <option value="SALIDA">Salida</option>
                  </select>
                </label>
                <label className="muted" style={{ fontSize: '0.8rem' }}>
                  Fecha
                  <input className="input" type="date" style={{ display: 'block', marginTop: '0.2rem', width: '100%' }} value={formAjuste.fecha} onChange={(e) => setFormAjuste((f) => ({ ...f, fecha: e.target.value }))} />
                </label>
                <label className="muted" style={{ fontSize: '0.8rem' }}>
                  Hora
                  <input className="input" type="time" style={{ display: 'block', marginTop: '0.2rem', width: '100%' }} value={formAjuste.hora} onChange={(e) => setFormAjuste((f) => ({ ...f, hora: e.target.value }))} />
                </label>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.65rem', flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-primary btn-sm" onClick={guardarAjuste} disabled={guardandoAjuste}>
                  {guardandoAjuste ? 'Guardando…' : 'Guardar ajuste'}
                </button>
                <button type="button" className="btn btn-ghost btn-sm" style={{ color: 'var(--danger)' }} onClick={() => eliminarMarcaje(ajustando)} disabled={guardandoAjuste}>
                  Eliminar
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAjustando(null)} disabled={guardandoAjuste}>
                  Cancelar
                </button>
              </div>
            </div>
          )}

          {msg && (
            <p style={{ marginTop: '0.75rem', color: msg.includes('registrad') || msg.includes('Entrada') || msg.includes('Salida') || msg.includes('actualizado') || msg.includes('eliminado') ? 'var(--brand-green)' : 'var(--brand-red)' }}>{msg}</p>
          )}

          <h4 style={{ margin: '1.25rem 0 0.5rem', color: 'var(--brand-blue-dark)' }}>Marcajes de hoy</h4>
          <LeyendaTurnosHistorial sucursal={sucursal} />
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Hora</th>
                  <th>Turno</th>
                  <th>Empleado</th>
                  <th>Tipo</th>
                </tr>
              </thead>
              <tbody>
                {historialHoy.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="muted">
                      Sin registros hoy.
                    </td>
                  </tr>
                ) : (
                  historialHoy.map((h) => {
                    const est = estiloFilaMarcaje(h, sucursal);
                    return (
                      <tr
                        key={h.id}
                        style={{
                          background: est.fondo,
                          boxShadow: `inset 4px 0 0 ${est.borde}`,
                        }}
                        title={`Turno: ${est.etiqueta}`}
                      >
                        <td>{h.created_at ? new Date(h.created_at).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—'}</td>
                        <td><BadgeTurnoMarcaje estilo={est} /></td>
                        <td>{h.nombre}</td>
                        <td><BadgeTipoMarcaje tipo={h.tipo} /></td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {pestana === 'resumen' && (
        <ResumenDiasAsistencia
          supabase={supabase}
          sucursal={sucursal}
          esAdmin={esAdmin}
          veTodasTiendas={veTodasTiendas}
          sucursalesLista={tiendas}
        />
      )}

      {pestana === 'historial' && (
        <div className="card" style={{ borderTop: '4px solid var(--brand-blue)' }}>
          <h3 style={{ margin: '0 0 0.5rem', color: 'var(--brand-blue)' }}>Historial de entradas y salidas</h3>
          {esAdmin && (
            <p className="muted" style={{ fontSize: '0.85rem', marginTop: 0 }}>
              El historial se agrupa por empleado y turno: entrada y salida quedan en un solo bloque. Como administrador puedes corregir hora/tipo de un marcaje o registrar varias entradas y salidas el mismo día. Busca al empleado con su PIN, aunque sea de otra tienda.
              {veTodasTiendas
                ? ' En MAIN puedes elegir cualquier tienda.'
                : ` Solo ves marcajes de ${etiquetaTienda(sucursal)}.`}
            </p>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem', alignItems: 'flex-end' }}>
            {veTodasTiendas && (
              <label className="muted" style={{ fontSize: '0.8rem' }}>
                Tienda
                <select className="select" style={{ display: 'block', marginTop: '0.2rem', minWidth: 160 }} value={filtroTiendaHist} onChange={(e) => setFiltroTiendaHist(e.target.value)}>
                  {tiendas.map((t) => (
                    <option key={t} value={t}>
                      {etiquetaTienda(t)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <FiltroPeriodo
              labelPeriodo="Periodo"
              presets={PRESETS_HISTORIAL}
              preset={presetHist}
              onPresetChange={setPresetHist}
              desde={histDesde}
              hasta={histHasta}
              onDesdeChange={setHistDesde}
              onHastaChange={setHistHasta}
              mostrarResumen={false}
              className="cal-picker-wrap--inline"
            />
            <button type="button" className="btn btn-primary" onClick={cargarHistorialCompleto} disabled={cargandoHist}>
              {cargandoHist ? 'Cargando…' : 'Actualizar'}
            </button>
            {esAdmin && (
              <button
                type="button"
                className="btn btn-gold"
                onClick={() => {
                  const hoy = new Date();
                  const pad = (n) => String(n).padStart(2, '0');
                  const fecha = `${hoy.getFullYear()}-${pad(hoy.getMonth() + 1)}-${pad(hoy.getDate())}`;
                  const hora = `${pad(hoy.getHours())}:${pad(hoy.getMinutes())}`;
                  setMostrarNuevoMarcaje(true);
                  setAjustando(null);
                  setFormNuevo({
                    usuario_id: empleadoPorPin ? String(empleadoPorPin.id) : '',
                    nombre: empleadoPorPin?.nombre || '',
                    tipo: 'ENTRADA',
                    fecha,
                    hora,
                  });
                }}
              >
                Registrar marcaje manual
              </button>
            )}
          </div>
          {msg && pestana === 'historial' && (
            <p style={{ margin: '0 0 0.75rem', color: msg.includes('actualizado') || msg.includes('registrado') || msg.includes('eliminado') || msg.includes('encontrado') ? 'var(--brand-green)' : 'var(--brand-red)' }}>
              {msg}
            </p>
          )}
          {esAdmin && mostrarNuevoMarcaje && (
            <div className="card" style={{ marginBottom: '0.75rem', background: 'rgba(200,180,68,0.1)', border: '1px solid rgba(200,180,68,0.35)' }}>
              <h4 style={{ margin: '0 0 0.5rem', color: 'var(--brand-blue-dark)' }}>Nuevo marcaje (administrador)</h4>
              <p className="muted" style={{ fontSize: '0.8rem', marginTop: 0 }}>
                Puedes registrar más de una entrada y una salida el mismo día. El PIN sirve para cualquier empleado, de cualquier tienda.
              </p>
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-end', flexWrap: 'wrap', marginBottom: '0.65rem' }}>
                <label className="muted" style={{ fontSize: '0.8rem', flex: '1 1 180px' }}>
                  PIN del empleado
                  <div style={{ marginTop: '0.2rem' }}>
                    <InputPin
                      value={pinManual}
                      onChange={(e) => setPinManual(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && !buscandoPinManual && buscarEmpleadoPorPin()}
                      placeholder="Cualquier empleado"
                      style={{ marginBottom: 0 }}
                    />
                  </div>
                </label>
                <button type="button" className="btn btn-primary btn-sm" onClick={buscarEmpleadoPorPin} disabled={buscandoPinManual || !pinManual.trim()}>
                  {buscandoPinManual ? 'Buscando…' : 'Buscar PIN'}
                </button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '0.5rem' }}>
                <label className="muted" style={{ fontSize: '0.8rem' }}>
                  Empleado
                  <select
                    className="select"
                    style={{ display: 'block', marginTop: '0.2rem', width: '100%' }}
                    value={formNuevo.usuario_id}
                    onChange={(e) => setFormNuevo((f) => ({ ...f, usuario_id: e.target.value }))}
                  >
                    <option value="">— Seleccionar —</option>
                    {opcionesEmpleadoManual.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.nombre} ({e.rol}){e.sucursal_id ? ` · ${etiquetaTienda(e.sucursal_id)}` : ''}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="muted" style={{ fontSize: '0.8rem' }}>
                  Tipo
                  <select className="select" style={{ display: 'block', marginTop: '0.2rem', width: '100%' }} value={formNuevo.tipo} onChange={(e) => setFormNuevo((f) => ({ ...f, tipo: e.target.value }))}>
                    <option value="ENTRADA">Entrada</option>
                    <option value="SALIDA">Salida</option>
                  </select>
                </label>
                <label className="muted" style={{ fontSize: '0.8rem' }}>
                  Fecha
                  <input className="input" type="date" style={{ display: 'block', marginTop: '0.2rem', width: '100%' }} value={formNuevo.fecha} onChange={(e) => setFormNuevo((f) => ({ ...f, fecha: e.target.value }))} />
                </label>
                <label className="muted" style={{ fontSize: '0.8rem' }}>
                  Hora
                  <input className="input" type="time" style={{ display: 'block', marginTop: '0.2rem', width: '100%' }} value={formNuevo.hora} onChange={(e) => setFormNuevo((f) => ({ ...f, hora: e.target.value }))} />
                </label>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.65rem', flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-primary btn-sm" onClick={guardarNuevoMarcaje} disabled={guardandoAjuste}>
                  {guardandoAjuste ? 'Guardando…' : 'Guardar marcaje'}
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMostrarNuevoMarcaje(false)} disabled={guardandoAjuste}>
                  Cancelar
                </button>
              </div>
            </div>
          )}
          {esAdmin && empleadoPorPin && (
            <div className="card" style={{ marginBottom: '0.75rem', background: 'rgba(59,105,181,0.06)', border: '1px solid var(--border)' }}>
              <p className="muted" style={{ fontSize: '0.8rem', margin: '0 0 0.35rem' }}>
                Marcajes de {empleadoPorPin.nombre} en este periodo ({marcajesEmpleadoPin.length})
              </p>
              {marcajesEmpleadoPin.length === 0 ? (
                <p className="muted" style={{ fontSize: '0.8rem', margin: 0 }}>Sin marcajes en el periodo. Puedes registrar el que falte.</p>
              ) : (
                marcajesEmpleadoPin.map((h) => (
                  <div key={h.id} style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap', marginBottom: '0.35rem' }}>
                    <span style={{ fontSize: '0.82rem' }}>
                      {h.created_at ? new Date(h.created_at).toLocaleString('es-MX', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—'}
                    </span>
                    <BadgeTipoMarcaje tipo={h.tipo} />
                    {h.sucursal_id && <span className="muted" style={{ fontSize: '0.78rem' }}>{etiquetaTienda(h.sucursal_id)}</span>}
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => abrirAjuste(h)} disabled={guardandoAjuste}>
                      Ajustar
                    </button>
                  </div>
                ))
              )}
            </div>
          )}
          {esAdmin && ajustando && (
            <div className="card" style={{ marginBottom: '0.75rem', background: 'rgba(59,105,181,0.08)', border: '1px solid var(--border)' }}>
              <h4 style={{ margin: '0 0 0.5rem', color: 'var(--brand-blue-dark)' }}>
                Ajustar marcaje · {ajustando.nombre}
              </h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '0.5rem' }}>
                <label className="muted" style={{ fontSize: '0.8rem' }}>
                  Tipo
                  <select className="select" style={{ display: 'block', marginTop: '0.2rem', width: '100%' }} value={formAjuste.tipo} onChange={(e) => setFormAjuste((f) => ({ ...f, tipo: e.target.value }))}>
                    <option value="ENTRADA">Entrada</option>
                    <option value="SALIDA">Salida</option>
                  </select>
                </label>
                <label className="muted" style={{ fontSize: '0.8rem' }}>
                  Fecha
                  <input className="input" type="date" style={{ display: 'block', marginTop: '0.2rem', width: '100%' }} value={formAjuste.fecha} onChange={(e) => setFormAjuste((f) => ({ ...f, fecha: e.target.value }))} />
                </label>
                <label className="muted" style={{ fontSize: '0.8rem' }}>
                  Hora
                  <input className="input" type="time" style={{ display: 'block', marginTop: '0.2rem', width: '100%' }} value={formAjuste.hora} onChange={(e) => setFormAjuste((f) => ({ ...f, hora: e.target.value }))} />
                </label>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.65rem', flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-primary btn-sm" onClick={guardarAjuste} disabled={guardandoAjuste}>
                  {guardandoAjuste ? 'Guardando…' : 'Guardar ajuste'}
                </button>
                <button type="button" className="btn btn-ghost btn-sm" style={{ color: 'var(--danger)' }} onClick={() => eliminarMarcaje(ajustando)} disabled={guardandoAjuste}>
                  Eliminar
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAjustando(null)} disabled={guardandoAjuste}>
                  Cancelar
                </button>
              </div>
            </div>
          )}
          <p className="muted" style={{ fontSize: '0.8rem', margin: '0 0 0.5rem' }}>
            {turnosHistorial} turno(s) · {turnosCumplidos} cumplido(s) · {etiquetaTienda(tiendaHistorial)}
          </p>
          <LeyendaTurnosHistorial sucursal={tiendaHistorial || sucursal} mostrarEstado />
          {gruposHistorial.length === 0 ? (
            <p className="muted">Sin registros en el periodo.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              {gruposHistorial.map((grupo) => (
                <section
                  key={grupo.key}
                  style={{
                    border: '1px solid var(--border)',
                    borderRadius: 10,
                    overflow: 'hidden',
                    background: 'var(--surface, #fff)',
                  }}
                >
                  <header
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: '0.5rem',
                      flexWrap: 'wrap',
                      padding: '0.55rem 0.75rem',
                      background: 'rgba(59,105,181,0.08)',
                    }}
                  >
                    <strong style={{ color: 'var(--brand-blue-dark)' }}>{grupo.nombre}</strong>
                    <span className="muted" style={{ fontSize: '0.8rem' }}>
                      {grupo.bloques.length} turno(s) · {grupo.cumplidos} cumplido(s)
                      {grupo.incompletos ? ` · ${grupo.incompletos} incompleto(s)` : ''}
                    </span>
                  </header>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', padding: '0.55rem' }}>
                    {grupo.bloques.map((bloque) => {
                      const tiendaFila = bloque.entrada?.sucursal_id || bloque.salida?.sucursal_id || tiendaHistorial || sucursal;
                      const ancla = bloque.entrada || bloque.salida;
                      const est = estiloFilaMarcaje(ancla, tiendaFila);
                      const cumplido = bloque.estado === 'cumplido';
                      const duracion = duracionBloqueHoras(bloque);
                      return (
                        <article
                          key={bloque.id}
                          style={{
                            background: cumplido ? est.fondo : 'color-mix(in srgb, #c62828 10%, var(--surface, #fff))',
                            boxShadow: `inset 5px 0 0 ${cumplido ? est.borde : '#c62828'}`,
                            border: `1px solid ${cumplido ? est.borde : '#c62828'}`,
                            borderRadius: 8,
                            padding: '0.55rem 0.7rem 0.55rem 0.85rem',
                          }}
                          title={`Turno: ${est.etiqueta}`}
                        >
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', alignItems: 'center', marginBottom: '0.4rem' }}>
                            <BadgeTurnoMarcaje estilo={est} />
                            <span style={{ fontSize: '0.82rem', fontWeight: 650 }}>{fmtFechaHistorial(ancla?.created_at)}</span>
                            <span
                              style={{
                                ...estiloEstadoBloque(bloque.estado),
                                fontSize: '0.72rem',
                                fontWeight: 700,
                                padding: '0.12rem 0.45rem',
                                borderRadius: 999,
                              }}
                            >
                              {etiquetaEstadoBloque(bloque.estado)}
                            </span>
                            {duracion && (
                              <span className="muted" style={{ fontSize: '0.78rem' }}>{duracion}</span>
                            )}
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                            <FilaMarcajeBloque
                              tipo="ENTRADA"
                              marcaje={bloque.entrada}
                              esAdmin={esAdmin}
                              onAjustar={abrirAjuste}
                            />
                            <FilaMarcajeBloque
                              tipo="SALIDA"
                              marcaje={bloque.salida}
                              esAdmin={esAdmin}
                              onAjustar={abrirAjuste}
                            />
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      )}

      {pestana === 'plan' && puedePlanHorario && (
        <PlanHorarioCalendario supabase={supabase} user={user} sucursal={sucursal} />
      )}

      {pestana === 'cubre' && puedePanelCt && (
        <PanelCubreSolicitudes supabase={supabase} user={user} sucursal={sucursal} />
      )}

      <VisorTutorialModal
        abierto={tutorialRelojAbierto}
        tutorial={TUTORIAL_RELOJ_EMPLEADO}
        onCerrar={() => setTutorialRelojAbierto(false)}
      />
    </div>
  );
}
