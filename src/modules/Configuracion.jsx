import React, { useEffect, useState, useCallback } from 'react';
import { SUCURSALES_BASE, etiquetaTienda, listarSucursalesParaUI, listarSucursalesOperativas } from '../constants/sucursales.js';
import {
  DIAS_INVENTARIO,
  asignarDiaInventarioSucursal,
  listarCalendarioInventarioUI,
  quitarDiaInventarioOverride,
} from '../lib/calendarioInventario.js';
import {
  CONEXIONES_PERIFERICO,
  TIPOS_PERIFERICO,
  ANCHOS_PAPEL,
  TIPOS_DOCUMENTO_IMPRESION,
  guardarMetodosPago,
  guardarPerifericos,
  leerMetodosPagoTodos,
  leerPerifericos,
  leerConfigImpresion,
  guardarConfigImpresion,
  nuevoIdConfig,
  etiquetaConexionPeriferico,
  etiquetaTipoPeriferico,
  leerConfigAudio,
  guardarConfigAudio,
  leerPrivilegios,
  guardarPrivilegios,
  guardarPrivilegiosLocal,
  persistirPrivilegios,
  limpiarPrivilegiosRol,
  limpiarPrivilegiosUsuario,
  ACCIONES_PRIVILEGIO_PANEL_RT,
  leerAccionPrivilegio,
  guardarAccionPrivilegio,
  guardarAccionPrivilegioExplicit,
  persistirTipoCambio,
  leerTiendasValesPermitidas,
  guardarTiendasValesPermitidas,
} from '../lib/posConfig.js';
import {
  DIAS_ARCHIVO_DEFAULT,
  guardarDiasArchivoOperativo,
  leerDiasArchivoOperativo,
} from '../lib/archivo.js';
import {
  leerProveedoresCostoPrecioRuta,
  guardarProveedoresCostoPrecioRuta,
  PROVEEDORES_COSTO_PRECIO_RUTA_DEFAULT,
} from '../lib/proveedoresCostoRuta.js';
import {
  EVENTO_HORA_LIMITE_VALE,
  HORA_LIMITE_VALE_DEFAULT_ETIQUETA,
  etiquetaHoraLimiteVale,
  opcionesHoraLimiteValeCuartos,
} from '../lib/contabilidadConstants.js';
import {
  aplicarHoraLimiteValeNube,
  sincronizarHoraLimiteValeDesdeNube,
} from '../lib/horaLimiteValeSync.js';
import {
  EVENTO_PERIFERICOS,
  conectarDispositivoUsb,
  conectarPuertoSerial,
  desconectarPuertoSerial,
  puertoSerialConectado,
  registrarEscanerHid,
  resumenCompatibilidad,
  soportaWebSerial,
  soportaWebUsb,
} from '../lib/perifericosPnP.js';
import { imprimirPrueba } from '../lib/impresion.js';
import {
  EVENTO_BRANDING,
  LOGO_DEFAULT,
  guardarLogoUrl,
  guardarNombreNegocio,
  guardarPieTicket,
  leerArchivoComoDataUrl,
  leerLogoUrl,
  leerNombreNegocio,
  leerPieTicket,
  logoEsPersonalizado,
  restaurarLogoPorDefecto,
} from '../lib/branding.js';
import {
  EVENTO_TURNOS,
  TIPOS_HORARIO,
  TIPOS_HORARIO_LIST,
  DIAS_SEMANA,
  leerTurnos,
  guardarTurnos,
  leerConfigHorario,
  guardarConfigHorario,
  aplicarPlantillaHorario,
  esHorarioPersonalizado,
  esRotacion3Activa,
  leerPatronesRotacion3,
  actualizarDiaPatronRotacion,
  restaurarPatronesRotacion3Default,
  sincronizarUsuariosConPatron,
  sincronizarTodosPatronesRotacion,
  aplicarRotacion3Empleados,
  horarioDesdePatronRotacion,
  patronRotacionPorId,
  patronRotacionUsuario,
  grillaSemanaPatron,
  etiquetaCeldaRotacion,
  turnoActual,
  nombreTurnoLegible,
  nuevoIdTurno,
  normalizarHora,
  diasHorarioUsuario,
  construirTurnoHorarioDesdeDias,
  resumenHorarioUsuario,
  etiquetaDuracionTurno,
  TURNO_AMBOS_ID,
  etiquetaTurno,
  leerToleranciaTurnos,
  guardarToleranciaTurnos,
  turnoConTolerancia,
  turnosDiurnoNocturnoInvertidos,
  corregirTurnosDiurnoNocturno,
  leerPaqueteTurnos,
  plantillaPaquete12x12,
  sucursalTurnosActiva,
} from '../lib/turnos.js';
import {
  aplicarTurnosATiendas,
  cargarTurnosTiendaDesdeNube,
} from '../lib/turnosSync.js';
import {
  listarAutorizacionesFueraHorarioVigentes,
  revocarAutorizacionFueraHorarioNube,
} from '../lib/autorizacionTurnoFueraHorario.js';
import {
  persistirPinCubreTurno,
  pinCubreTurnoActivo,
} from '../lib/cubreTurno.js';
import { pinUsuarioOcupadoEnSucursal } from '../lib/usuariosAuth.js';
import { puedeAsignarTurnos, puedeGestionarUsuarios, puedeGestionarPrivilegios, puedeGestionarInventarioMultitienda, MODULOS_PRIVILEGIOS_GENERAL, MODULOS_CORTES, SUBMODULOS_CONTABILIDAD, SUBMODULOS_ESTADISTICAS, ROLES, listarTodosLosRoles, leerRolesPersonalizados, agregarRolPersonalizado, quitarRolPersonalizado, esRolSistema, EVENTO_ROLES, modulosDefaultRol, modulosEnEdicionPrivilegios, tieneListaPersonalizada, normalizarListaModulos, describeOrigenPrivilegios, normalizarRol, esRolMostradorRestringido, esRolRepartidor, MODULOS_BLOQUEADOS_MOSTRADOR, MODULOS_BLOQUEADOS_REPARTIDOR } from '../lib/roles.js';
import { puedeRecibirNotificacionesDispositivo } from '../lib/notificacionesDispositivo.js';
import { sincronizarPrivilegiosDesdeNube } from '../lib/privilegiosSync.js';
import { cargarPinsCubreTurnoDesdeNube, AVISO_SIN_TABLA_PIN_CUBRE } from '../lib/cubreTurnoSync.js';
import BrandLogo from '../components/BrandLogo.jsx';
import SubcomandosHub from '../components/SubcomandosHub.jsx';
import SelectorTemaInterfaz from '../components/SelectorTemaInterfaz.jsx';
import PanelCatalogoIncidencias from '../components/PanelCatalogoIncidencias.jsx';
import PanelNotificacionesAlertas from '../components/PanelNotificacionesAlertas.jsx';
import InputPin from '../components/InputPin.jsx';
import {
  AVISO_FALTA_CLIENTES_MAQUINAS,
  codigoSucursalClienteMaquinas,
  guardarPinAccesoSocio,
  listarClientesMaquinas,
} from '../lib/clientesMaquinas.js';
import SelectorSucursal from '../components/SelectorSucursal.jsx';
import AdminInventarioCentral from './AdminInventarioCentral.jsx';
import {
  ACCIONES_INCIDENCIAS_PRIVILEGIO,
  ACCIONES_DEFAULT_INCIDENCIAS_POR_ROL,
  PRESET_INCIDENCIAS_CAMPO,
  PRESET_INCIDENCIAS_CENTRAL_MAIN,
  DESCRIPCION_MODULO_INCIDENCIAS,
  tieneAccionIncidencia,
} from '../lib/incidenciasPrivilegios.js';
import {
  ACCIONES_PRODUCTOS_PRIVILEGIO,
  ACCIONES_DEFAULT_PRODUCTOS_POR_ROL,
  DESCRIPCION_MODULO_PRODUCTOS,
  tieneAccionProducto,
} from '../lib/productosAcciones.js';
import {
  ACCIONES_CHECADOR_PRIVILEGIO,
  ACCIONES_DEFAULT_CHECADOR_POR_ROL,
  DESCRIPCION_MODULO_CHECADOR,
  tieneAccionPlanHorario,
} from '../lib/planHorarioAcciones.js';
import {
  ACCIONES_VENTA_RUTA_PRIVILEGIO,
  ACCIONES_DEFAULT_VENTA_RUTA_POR_ROL,
  tieneAccionVentaRuta,
} from '../lib/ventaEnRutaAcciones.js';
import {
  ACCIONES_CUADRE_PRIVILEGIO,
  esLuzElenaCuadre,
  puedeAjustarCuadre,
} from '../lib/cuadrePrivilegios.js';
import {
  leerVentanaRecoleccion,
  guardarVentanaRecoleccion,
  etiquetaVentanaRecoleccion,
  HORA_INICIO_RECOLECCION_DEFAULT,
  HORA_FIN_RECOLECCION_DEFAULT,
} from '../lib/ventanaRecoleccion.js';
import {
  aplicarVentanaRecoleccionATiendas,
  sincronizarVentanaRecoleccionDesdeNube,
  AVISO_FALTA_VENTANA_RECOLECCION,
} from '../lib/ventanaRecoleccionSync.js';
import {
  leerCandadoPostLiquidacion,
  etiquetaCandadoPostLiquidacion,
  EVENTO_CANDADO_POST_LIQUIDACION,
} from '../lib/candadoPostLiquidacion.js';
import {
  aplicarCandadoPostLiquidacionNube,
  sincronizarCandadoPostLiquidacionDesdeNube,
  AVISO_FALTA_CANDADO_POST_LIQUIDACION,
} from '../lib/candadoPostLiquidacionSync.js';
import {
  leerCandadoCancelarConsumo,
  etiquetaRegistroConsumo,
  quitarEmpleadoCandadoConsumo,
  EVENTO_CANDADO_CANCELAR_CONSUMO,
} from '../lib/candadoCancelarConsumo.js';
import { resolverTipoEmpleado } from '../lib/empleadosVisibles.js';
import {
  aplicarCandadoCancelarConsumoNube,
  sincronizarCandadoCancelarConsumoDesdeNube,
  AVISO_FALTA_CANDADO_CANCELAR_CONSUMO,
} from '../lib/candadoCancelarConsumoSync.js';
import PanelBonosConfig from '../components/PanelBonosConfig.jsx';

export default function Configuracion({
  supabase,
  tipoCambio,
  setTipoCambio,
  sucursal,
  setSucursal,
  sucursalesLista,
  onAgregarSucursal,
  onQuitarSucursalExtra,
  tiendaNoCambiable,
  bloqueoPorEntorno,
  onDesbloquearTiendaBrowser,
  desbloqueandoTienda = false,
  puedeCambiarTiendaSesion = false,
  onCambiarTiendaSesion,
  presenciaMap,
  avisoPresencia,
  user,
  inventario,
  cargarDatos,
}) {
  const [negocio, setNegocio] = useState('');
  const [ticketFooter, setTicketFooter] = useState('');
  const [nuevaTienda, setNuevaTienda] = useState('');
  const [diaNuevaTienda, setDiaNuevaTienda] = useState(1);
  const [calendarioInvTick, setCalendarioInvTick] = useState(0);
  const [audioCfg, setAudioCfg] = useState(() => leerConfigAudio());
  const [privilegios, setPrivilegios] = useState(() => leerPrivilegios());
  const [privModo, setPrivModo] = useState('rol');
  const [privRol, setPrivRol] = useState('Cajero');
  const [privUserId, setPrivUserId] = useState('');
  const [privGuardando, setPrivGuardando] = useState(false);
  const [privAvisoNube, setPrivAvisoNube] = useState('');
  const [rolesLista, setRolesLista] = useState(() => listarTodosLosRoles());
  const [nuevoRolNombre, setNuevoRolNombre] = useState('');
  const [nuevoRolPlantilla, setNuevoRolPlantilla] = useState('Cajero');
  const [pinsCubreTurno, setPinsCubreTurno] = useState({});
  const [pinsCubreGuardando, setPinsCubreGuardando] = useState(null);
  const [pinsCubreAvisoNube, setPinsCubreAvisoNube] = useState('');
  const [pinsCubreVisibles, setPinsCubreVisibles] = useState(() => new Set());
  const [pinsCubreCargando, setPinsCubreCargando] = useState(false);
  const [pinCubreEnEdicion, setPinCubreEnEdicion] = useState(null);
  const [nuevoPinCubreDraft, setNuevoPinCubreDraft] = useState('');
  const [socios3b, setSocios3b] = useState([]);
  const [socios3bCargando, setSocios3bCargando] = useState(false);
  const [socios3bAviso, setSocios3bAviso] = useState('');
  const [pinSocioEnEdicion, setPinSocioEnEdicion] = useState(null);
  const [nuevoPinSocioDraft, setNuevoPinSocioDraft] = useState('');
  const [pinsSocioGuardando, setPinsSocioGuardando] = useState(null);
  const [pinsSocioVisibles, setPinsSocioVisibles] = useState(() => new Set());
  const [pedirPinDesbloqueo, setPedirPinDesbloqueo] = useState(false);
  const [pinDesbloqueoTienda, setPinDesbloqueoTienda] = useState('');
  const [ventanaRec, setVentanaRec] = useState(() => leerVentanaRecoleccion());
  const [ventanaTiendas, setVentanaTiendas] = useState(() => listarSucursalesOperativas());
  const [ventanaGuardando, setVentanaGuardando] = useState(false);
  const [candadoPostLiq, setCandadoPostLiq] = useState(() => leerCandadoPostLiquidacion());
  const [candadoGuardando, setCandadoGuardando] = useState(false);
  const [candadoConsumo, setCandadoConsumo] = useState(() => leerCandadoCancelarConsumo());
  const [candadoConsumoGuardando, setCandadoConsumoGuardando] = useState(false);
  const [empleadosConsumo, setEmpleadosConsumo] = useState([]);
  const [empleadoConsumoId, setEmpleadoConsumoId] = useState('');
  const [filtroEmpleadoConsumo, setFiltroEmpleadoConsumo] = useState('');
  const [modoRegistroEmp, setModoRegistroEmp] = useState('bloqueado');
  const [limiteEmpConsumo, setLimiteEmpConsumo] = useState('');
  const [diasArchivo, setDiasArchivo] = useState(() => leerDiasArchivoOperativo());
  const [panelCfg, setPanelCfg] = useState(null);
  const esAdmin = puedeGestionarUsuarios(user?.rol);
  const puedePrivilegios = puedeGestionarPrivilegios(user?.rol);
  const recibeAlertas = puedeRecibirNotificacionesDispositivo(user?.rol);

  useEffect(() => {
    const syncRoles = () => setRolesLista(listarTodosLosRoles());
    window.addEventListener(EVENTO_ROLES, syncRoles);
    return () => window.removeEventListener(EVENTO_ROLES, syncRoles);
  }, []);

  useEffect(() => {
    if (!puedePrivilegios || !supabase) return;
    sincronizarPrivilegiosDesdeNube(supabase).then((r) => {
      if (r.cambio) setPrivilegios(leerPrivilegios());
      if (r.aviso) setPrivAvisoNube(r.aviso);
    });
  }, [puedePrivilegios, supabase]);

  useEffect(() => {
    if (!esAdmin || !supabase) return;
    let ok = true;
    setPinsCubreCargando(true);
    cargarPinsCubreTurnoDesdeNube(supabase).then((r) => {
      if (!ok) return;
      setPinsCubreCargando(false);
      if (r.pins) setPinsCubreTurno(r.pins);
      if (r.sinTabla) setPinsCubreAvisoNube(r.aviso || AVISO_SIN_TABLA_PIN_CUBRE);
      else if (r.aviso) setPinsCubreAvisoNube(r.aviso);
      else if (r.ok === false && r.error) setPinsCubreAvisoNube(r.error);
      else setPinsCubreAvisoNube('');
    });
    return () => {
      ok = false;
    };
  }, [esAdmin, supabase]);

  useEffect(() => {
    if (!esAdmin || panelCfg !== 'pin_socio_3b') return;
    let ok = true;
    setSocios3bCargando(true);
    listarClientesMaquinas(supabase, { soloActivos: true }).then((r) => {
      if (!ok) return;
      setSocios3bCargando(false);
      setSocios3b(r.data || []);
      if (r.aviso) setSocios3bAviso(r.aviso);
      else if (r.error) setSocios3bAviso(r.error);
      else setSocios3bAviso('');
    });
    return () => {
      ok = false;
    };
  }, [esAdmin, supabase, panelCfg]);

  const guardarPinSocio3b = async (socioId, pinRaw) => {
    setPinsSocioGuardando(socioId);
    const r = await guardarPinAccesoSocio(supabase, socioId, pinRaw);
    setPinsSocioGuardando(null);
    if (!r.ok) {
      alert(r.error || 'No se pudo guardar el PIN.');
      return;
    }
    if (r.aviso) setSocios3bAviso(r.aviso);
    setSocios3b((prev) => prev.map((s) => (String(s.id) === String(socioId) ? { ...s, ...r.data } : s)));
    setPinSocioEnEdicion(null);
    setNuevoPinSocioDraft('');
    alert(
      String(pinRaw || '').trim()
        ? 'PIN Socio 3B guardado. El socio entra en MAIN con ese PIN (sin nómina).'
        : 'PIN Socio 3B desactivado.',
    );
  };

  const guardarPinCubreYSubir = async (tienda, pinRaw) => {
    const p = String(pinRaw ?? '').trim();
    if (p) {
      const choque = await pinUsuarioOcupadoEnSucursal(supabase, p, tienda);
      if (choque.error) {
        alert(choque.error);
        return;
      }
      if (choque.ocupado) {
        alert(
          `Ese PIN ya lo usa el empleado fijo «${choque.usuario?.nombre || 'usuario'}» en ${etiquetaTienda(tienda)}. Elige otro PIN para cubre turno.`,
        );
        return;
      }
    }
    setPinsCubreGuardando(tienda);
    const res = await persistirPinCubreTurno(tienda, p, supabase);
    setPinsCubreGuardando(null);
    if (!res.ok && res.error) {
      alert(res.error);
      return;
    }
    if (res.remoto?.sinTabla) {
      setPinsCubreAvisoNube(res.remoto.aviso || AVISO_SIN_TABLA_PIN_CUBRE);
      alert(
        `No se pudo guardar en la nube.\n\n${res.remoto.aviso || AVISO_SIN_TABLA_PIN_CUBRE}`,
      );
    } else if (res.remoto?.ok === false && res.remoto?.error) {
      setPinsCubreAvisoNube(res.remoto.error);
      alert(`No se pudo guardar el PIN: ${res.remoto.error}`);
    } else if (res.remoto?.ok) {
      setPinsCubreAvisoNube('');
      setPinsCubreTurno((prev) => ({ ...prev, [tienda]: String(res.remoto.pin || '').trim() }));
      setPinCubreEnEdicion(null);
      setNuevoPinCubreDraft('');
      setPinsCubreVisibles((prev) => {
        const next = new Set(prev);
        next.delete(tienda);
        return next;
      });
      alert(
        p
          ? `PIN de cubre turno guardado en la nube para ${etiquetaTienda(tienda)}.`
          : `PIN de cubre turno desactivado en ${etiquetaTienda(tienda)}.`,
      );
    }
  };

  const togglePinCubreVisible = (tienda) => {
    setPinsCubreVisibles((prev) => {
      const next = new Set(prev);
      if (next.has(tienda)) next.delete(tienda);
      else next.add(tienda);
      return next;
    });
  };

  const guardarPrivilegiosYSubir = async (data) => {
    setPrivGuardando(true);
    const res = await persistirPrivilegios(data, supabase);
    setPrivilegios(leerPrivilegios());
    setPrivGuardando(false);
    if (res.remoto?.sinTabla) setPrivAvisoNube(res.remoto.aviso);
    else if (res.remoto?.error) alert(`Guardado local OK. Nube: ${res.remoto.error}`);
    else return true;
    return true;
  };

  const puedeInventarioGlobal = puedeGestionarInventarioMultitienda(user?.rol);
  const [metodosPago, setMetodosPago] = useState([]);
  const [perifericos, setPerifericos] = useState([]);
  const [nuevoMetodo, setNuevoMetodo] = useState('');
  const [perifForm, setPerifForm] = useState({
    nombre: '',
    tipo: 'escaner',
    conexion: 'usb',
    notas: '',
  });
  const [configImpresion, setConfigImpresion] = useState(() => leerConfigImpresion());
  const [conectandoPnP, setConectandoPnP] = useState(false);
  const [serialActivo, setSerialActivo] = useState(() => puertoSerialConectado());
  const [logoUrlCustom, setLogoUrlCustom] = useState('');
  const [logoPreviewKey, setLogoPreviewKey] = useState(0);
  const [turnosTienda, setTurnosTienda] = useState(() => {
    const activa = sucursalTurnosActiva(sucursal);
    if (activa && activa !== 'GLOBAL') return activa;
    return listarSucursalesOperativas()[0] || 'FUSION';
  });
  const [turnosTiendasSel, setTurnosTiendasSel] = useState(() => []);
  const [turnosGuardandoNube, setTurnosGuardandoNube] = useState(false);
  const [turnosAvisoNube, setTurnosAvisoNube] = useState('');
  const [turnos, setTurnos] = useState(() => leerTurnos(turnosTienda));
  const [toleranciaTurnos, setToleranciaTurnos] = useState(() => leerToleranciaTurnos(turnosTienda));
  const [configHorario, setConfigHorario] = useState(() => leerConfigHorario(turnosTienda));
  const [patronesRotacion, setPatronesRotacion] = useState(() => leerPatronesRotacion3(turnosTienda));
  const [usuariosTurno, setUsuariosTurno] = useState([]);
  const [authFhLista, setAuthFhLista] = useState([]);
  const [authFhAviso, setAuthFhAviso] = useState('');
  const [authFhCargando, setAuthFhCargando] = useState(false);
  const [nuevoTurnoForm, setNuevoTurnoForm] = useState({ nombre: '', hora_inicio: '08:00', hora_fin: '16:00' });
  const [filtroUsuariosTurno, setFiltroUsuariosTurno] = useState('');
  const [valesTiendas, setValesTiendas] = useState(() => leerTiendasValesPermitidas() || listarSucursalesParaUI());
  const [horaLimiteValeCfg, setHoraLimiteValeCfg] = useState(() => etiquetaHoraLimiteVale());
  const [proveedoresCostoRuta, setProveedoresCostoRuta] = useState(() => leerProveedoresCostoPrecioRuta());
  const [listaProveedoresCfg, setListaProveedoresCfg] = useState([]);
  const puedeAsignarTurnoEmpleados = puedeAsignarTurnos(user?.rol);

  const cargarEstadoTurnosTienda = useCallback((tienda) => {
    const suc = sucursalTurnosActiva(tienda);
    setTurnos(leerTurnos(suc));
    setToleranciaTurnos(leerToleranciaTurnos(suc));
    setConfigHorario(leerConfigHorario(suc));
    setPatronesRotacion(leerPatronesRotacion3(suc));
  }, []);

  const syncBrandingForm = () => {
    setNegocio(leerNombreNegocio());
    setTicketFooter(leerPieTicket());
    setLogoUrlCustom(logoEsPersonalizado() ? leerLogoUrl() : '');
    setLogoPreviewKey((k) => k + 1);
  };

  useEffect(() => {
    syncBrandingForm();
    setMetodosPago(leerMetodosPagoTodos());
    setPerifericos(leerPerifericos());
    setConfigImpresion(leerConfigImpresion());
    const onBrand = () => syncBrandingForm();
    const onPeriph = () => {
      setPerifericos(leerPerifericos());
      setSerialActivo(puertoSerialConectado());
    };
    const onHoraVale = () => setHoraLimiteValeCfg(etiquetaHoraLimiteVale());
    const onCandado = () => setCandadoPostLiq(leerCandadoPostLiquidacion());
    const onCandadoConsumo = () => setCandadoConsumo(leerCandadoCancelarConsumo());
    window.addEventListener(EVENTO_BRANDING, onBrand);
    window.addEventListener(EVENTO_PERIFERICOS, onPeriph);
    window.addEventListener(EVENTO_HORA_LIMITE_VALE, onHoraVale);
    window.addEventListener(EVENTO_CANDADO_POST_LIQUIDACION, onCandado);
    window.addEventListener(EVENTO_CANDADO_CANCELAR_CONSUMO, onCandadoConsumo);
    if (supabase) {
      sincronizarHoraLimiteValeDesdeNube(supabase).then((r) => {
        if (r.cambio) setHoraLimiteValeCfg(etiquetaHoraLimiteVale());
      });
      sincronizarCandadoPostLiquidacionDesdeNube(supabase).then((r) => {
        if (r.cambio) setCandadoPostLiq(leerCandadoPostLiquidacion());
      });
      sincronizarCandadoCancelarConsumoDesdeNube(supabase).then((r) => {
        if (r.cambio) setCandadoConsumo(leerCandadoCancelarConsumo());
      });
    }
    return () => {
      window.removeEventListener(EVENTO_BRANDING, onBrand);
      window.removeEventListener(EVENTO_PERIFERICOS, onPeriph);
      window.removeEventListener(EVENTO_HORA_LIMITE_VALE, onHoraVale);
      window.removeEventListener(EVENTO_CANDADO_POST_LIQUIDACION, onCandado);
      window.removeEventListener(EVENTO_CANDADO_CANCELAR_CONSUMO, onCandadoConsumo);
    };
  }, [supabase]);

  useEffect(() => {
    if (panelCfg !== 'operacion' || !supabase) return undefined;
    let cancelado = false;
    (async () => {
      const intentos = [
        'id, nombre, rol, sucursal_id, tipo_empleado, turno_id, turno_horario, activo',
        'id, nombre, rol, sucursal_id, tipo_empleado, activo',
        'id, nombre, rol, sucursal_id, activo',
      ];
      for (const cols of intentos) {
        const res = await supabase.from('usuarios').select(cols).order('nombre').limit(500);
        if (res.error) continue;
        if (cancelado) return;
        const list = (res.data || [])
          .filter((u) => u?.activo !== false && normalizarRol(u.rol) !== 'Administrador')
          .sort((a, b) => String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es'));
        setEmpleadosConsumo(list);
        return;
      }
    })();
    return () => { cancelado = true; };
  }, [panelCfg, supabase]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!supabase || !esAdmin) return;
      const { data } = await supabase.from('proveedores').select('id, nombre').order('nombre');
      if (cancelled) return;
      setListaProveedoresCfg(Array.isArray(data) ? data : []);
      setProveedoresCostoRuta(leerProveedoresCostoPrecioRuta());
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase, esAdmin, panelCfg]);

  useEffect(() => {
    const sync = () => cargarEstadoTurnosTienda(turnosTienda);
    window.addEventListener(EVENTO_TURNOS, sync);
    return () => window.removeEventListener(EVENTO_TURNOS, sync);
  }, [turnosTienda, cargarEstadoTurnosTienda]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      cargarEstadoTurnosTienda(turnosTienda);
      if (!supabase) return;
      const r = await cargarTurnosTiendaDesdeNube(supabase, turnosTienda, { aplicarLocal: true });
      if (cancelled) return;
      if (r.aviso) setTurnosAvisoNube(r.aviso);
      cargarEstadoTurnosTienda(turnosTienda);
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase, turnosTienda, cargarEstadoTurnosTienda]);

  const cargarUsuariosTurno = useCallback(async () => {
    if (!supabase) {
      setUsuariosTurno([]);
      return;
    }
    const { data, error } = await supabase
      .from('usuarios')
      .select('id,nombre,rol,sucursal_id,turno_id,turno_horario,activo')
      .order('sucursal_id')
      .order('nombre');
    if (error) {
      if (String(error.message || '').includes('activo')) {
        const retry = await supabase
          .from('usuarios')
          .select('id,nombre,rol,sucursal_id,turno_id,turno_horario')
          .order('sucursal_id')
          .order('nombre');
        if (retry.error) {
          console.error(retry.error);
          setUsuariosTurno([]);
          return;
        }
        setUsuariosTurno(retry.data || []);
        return;
      }
      console.error(error);
      setUsuariosTurno([]);
      return;
    }
    setUsuariosTurno((data || []).filter((u) => u?.activo !== false));
  }, [supabase]);

  useEffect(() => {
    cargarUsuariosTurno();
  }, [cargarUsuariosTurno]);

  const cargarAuthFh = useCallback(async () => {
    if (!supabase || !puedeAsignarTurnoEmpleados) {
      setAuthFhLista([]);
      return;
    }
    setAuthFhCargando(true);
    const res = await listarAutorizacionesFueraHorarioVigentes(supabase, { sucursal: turnosTienda });
    setAuthFhCargando(false);
    if (res.aviso) setAuthFhAviso(res.aviso);
    else setAuthFhAviso('');
    if (!res.ok && res.error) {
      setAuthFhLista([]);
      return;
    }
    setAuthFhLista(res.data || []);
  }, [supabase, turnosTienda, puedeAsignarTurnoEmpleados]);

  useEffect(() => {
    cargarAuthFh();
  }, [cargarAuthFh]);

  const persistirTurnos = async (lista, opts = {}) => {
    const invalido = (lista || []).find((t) => !normalizarHora(t.hora_inicio) || !normalizarHora(t.hora_fin));
    if (invalido) return alert(`Indica entrada y salida válidas para "${invalido.nombre}".`);
    const r = guardarTurnos(lista, turnosTienda);
    if (!r.ok) return alert(r.error);
    setTurnos(r.turnos);
    guardarConfigHorario(configHorario, turnosTienda, { silent: true });
    guardarToleranciaTurnos(toleranciaTurnos, turnosTienda, { silent: true });
    if (opts.soloLocal) {
      alert(`Horarios guardados en este equipo para ${etiquetaTienda(turnosTienda)}.`);
      return;
    }
    if (!supabase) {
      alert(`Horarios guardados en este equipo para ${etiquetaTienda(turnosTienda)} (sin nube).`);
      return;
    }
    setTurnosGuardandoNube(true);
    try {
      const paquete = {
        ...leerPaqueteTurnos(turnosTienda),
        turnos: r.turnos,
        config: leerConfigHorario(turnosTienda),
        tolerancia: leerToleranciaTurnos(turnosTienda),
      };
      const destinos = opts.tiendas?.length ? opts.tiendas : [turnosTienda];
      const up = await aplicarTurnosATiendas(supabase, {
        paquete,
        tiendas: destinos,
        incluirGlobal: opts.incluirGlobal === true,
        tiendaActiva: turnosTienda,
      });
      if (!up.ok) {
        alert(up.error || 'No se pudo sincronizar en la nube.');
        if (up.aviso) setTurnosAvisoNube(up.aviso);
        return;
      }
      if (up.aviso) setTurnosAvisoNube(up.aviso);
      alert(
        `Horarios de ${etiquetaTienda(turnosTienda)} guardados y sincronizados` +
          (destinos.length > 1 ? ` (${destinos.length} tiendas).` : '.'),
      );
    } finally {
      setTurnosGuardandoNube(false);
    }
  };

  const actualizarCampoTurno = (id, campo, valor) => {
    setTurnos((prev) => prev.map((t) => (t.id === id ? { ...t, [campo]: valor } : t)));
  };

  const agregarTurno = () => {
    const nombre = nuevoTurnoForm.nombre.trim();
    if (!nombre) return alert('Indica el nombre del turno (ej. Vespertino).');
    const id = nuevoIdTurno(nombre);
    if (turnos.some((t) => t.id === id)) return alert('Ya existe un turno con ese identificador.');
    const next = [
      ...turnos,
      {
        id,
        nombre,
        hora_inicio: nuevoTurnoForm.hora_inicio || '08:00',
        hora_fin: nuevoTurnoForm.hora_fin || '16:00',
      },
    ];
    setNuevoTurnoForm({ nombre: '', hora_inicio: '08:00', hora_fin: '16:00' });
    persistirTurnos(next);
  };

  const quitarTurno = (id) => {
    if (turnos.length <= 1) return alert('Debe quedar al menos un turno configurado.');
    if (!confirm('¿Quitar este turno? Reasigna a los empleados que lo usen.')) return;
    persistirTurnos(turnos.filter((t) => t.id !== id));
  };

  const restaurarTurnosPorDefecto = () => {
    if (!confirm(`¿Aplicar plantilla 8×24 (3 turnos de 8 h) a ${etiquetaTienda(turnosTienda)}?`)) return;
    const r = aplicarPlantillaHorario('8x24', TIPOS_HORARIO['8x24'].inicioDefault, turnosTienda);
    if (r.ok) {
      setTurnos(r.turnos);
      setConfigHorario(r.config);
      alert('Plantilla 8×24 aplicada. Pulsa «Guardar y sincronizar» para subirla a la nube.');
    } else alert(r.error);
  };

  const cambiarTipoHorario = (tipo) => {
    if (tipo === configHorario.tipo) return;
    if (tipo === 'personalizado') {
      const cfg = guardarConfigHorario({ ...configHorario, tipo: 'personalizado', subtipo: null }, turnosTienda);
      setConfigHorario(cfg);
      if (
        confirm(
          '¿Configurar la rotación de 3 empleados?\n\n· Turno 1: Lun–Vie diurno\n· Turno 2: Mié–Dom nocturno (5 días)\n· Turno 3: Sáb–Dom día, Lun–Mar noche',
        )
      ) {
        const r = aplicarRotacion3Empleados(configHorario.inicio || '07:00', turnosTienda);
        if (r.ok) {
          setTurnos(r.turnos);
          setConfigHorario(r.config);
          setPatronesRotacion(r.patrones || leerPatronesRotacion3(turnosTienda));
        }
      }
      return;
    }
    const meta = TIPOS_HORARIO[tipo];
    if (!confirm(`¿Cambiar a ${meta.label} en ${etiquetaTienda(turnosTienda)}? Se reemplazarán los turnos actuales por la plantilla (${meta.descripcion}).`)) return;
    const r = aplicarPlantillaHorario(tipo, configHorario.inicio || meta.inicioDefault, turnosTienda);
    if (!r.ok) return alert(r.error);
    setTurnos(r.turnos);
    setConfigHorario(r.config);
    alert(`Plantilla ${meta.label} aplicada. Pulsa «Guardar y sincronizar» para subirla a la nube.`);
  };

  const aplicarPlantillaConInicio = () => {
    if (configHorario.tipo === 'personalizado') return;
    const inicioAntes = normalizarHora(configHorario.inicio);
    const r = aplicarPlantillaHorario(configHorario.tipo, configHorario.inicio, turnosTienda);
    if (!r.ok) return alert(r.error);
    setTurnos(r.turnos);
    setConfigHorario(r.config);
    if (r.inicioAjustado || (inicioAntes && r.config?.inicio && r.config.inicio !== inicioAntes)) {
      alert(
        `Horarios actualizados para ${etiquetaTienda(turnosTienda)}.\n\n` +
          `La entrada del turno diurno debe ser de mañana (antes de las 16:00).\n` +
          `Se usó ${r.config.inicio} como entrada diurna ` +
          `(diurno ${r.config.inicio}–${r.turnos?.find((t) => t.id === 'diurno')?.hora_fin || '—'}; ` +
          `nocturno ${r.turnos?.find((t) => t.id === 'nocturno')?.hora_inicio || '—'}–${r.config.inicio}).\n\n` +
          `Pulsa «Guardar y sincronizar» para que las demás cajas lo reciban.`,
      );
      return;
    }
    alert('Horarios de turno actualizados. Pulsa «Guardar y sincronizar» para subirlos a la nube.');
  };

  const corregirTurnosInvertidos = () => {
    const r = corregirTurnosDiurnoNocturno(turnos);
    if (!r.corregido) return alert('Los turnos diurno/nocturno ya tienen horarios coherentes.');
    const saved = guardarTurnos(r.turnos, turnosTienda);
    if (!saved.ok) return alert(saved.error);
    setTurnos(saved.turnos);
    const diurno = saved.turnos.find((t) => t.id === 'diurno');
    if (diurno?.hora_inicio) {
      const cfg = guardarConfigHorario({ ...configHorario, inicio: diurno.hora_inicio }, turnosTienda);
      setConfigHorario(cfg);
    }
    alert(
      `Horarios corregidos en ${etiquetaTienda(turnosTienda)}.\n\n` +
        `Turno diurno: ${diurno?.hora_inicio} – ${diurno?.hora_fin}\n` +
        `Turno nocturno: ${saved.turnos.find((t) => t.id === 'nocturno')?.hora_inicio} – ${saved.turnos.find((t) => t.id === 'nocturno')?.hora_fin}\n\n` +
        `Pulsa «Guardar y sincronizar» para subirlos.`,
    );
  };

  const asignarTurnoUsuario = async (userId, turnoId) => {
    if (!puedeAsignarTurnoEmpleados) return alert('Solo el administrador puede cambiar el turno de un empleado.');
    if (!supabase) return alert('Conecta Supabase para asignar turnos a empleados.');
    const { error } = await supabase
      .from('usuarios')
      .update({ turno_id: turnoId || null, turno_horario: null })
      .eq('id', userId);
    if (error) {
      if (String(error.message).includes('turno_id') || String(error.message).includes('turno_horario')) {
        return alert('Ejecuta supabase/fix_turnos_seguridad.sql en Supabase (columnas turno_id y turno_horario).');
      }
      return alert(error.message);
    }
    cargarUsuariosTurno();
  };

  const asignarDiaHorarioUsuario = async (user, diaId, turnoId) => {
    if (!puedeAsignarTurnoEmpleados) return alert('Solo el administrador puede cambiar el turno de un empleado.');
    if (!supabase) return alert('Conecta Supabase para asignar turnos a empleados.');
    const dias = diasHorarioUsuario(user);
    if (turnoId) dias[String(diaId)] = turnoId;
    else delete dias[String(diaId)];
    const turno_horario = construirTurnoHorarioDesdeDias(dias, {
      subtipo: esRotacion3 ? 'rotacion_3' : undefined,
    });
    const payload =
      Object.keys(turno_horario.dias).length > 0
        ? { turno_horario, turno_id: null }
        : { turno_horario: null, turno_id: null };
    const { error } = await supabase.from('usuarios').update(payload).eq('id', user.id);
    if (error) {
      if (String(error.message).includes('turno_horario')) {
        return alert('Ejecuta supabase/fix_turnos.sql para agregar turno_horario (jsonb).');
      }
      return alert(error.message);
    }
    cargarUsuariosTurno();
  };

  const asignarPatronRotacion = async (user, patronId) => {
    if (!puedeAsignarTurnoEmpleados) return alert('Solo el administrador puede cambiar el turno de un empleado.');
    if (!supabase) return alert('Conecta Supabase para asignar turnos a empleados.');
    if (!patronId) {
      const { error } = await supabase.from('usuarios').update({ turno_horario: null, turno_id: null }).eq('id', user.id);
      if (error) return alert(error.message);
      cargarUsuariosTurno();
      return;
    }
    if (patronId === 'manual') {
      const { error } = await supabase
        .from('usuarios')
        .update({ turno_horario: { tipo: 'personalizado', subtipo: 'rotacion_3', dias: {} }, turno_id: null })
        .eq('id', user.id);
      if (error) return alert(error.message);
      cargarUsuariosTurno();
      return;
    }
    const turno_horario = horarioDesdePatronRotacion(patronId);
    if (!turno_horario) return;
    const { error } = await supabase.from('usuarios').update({ turno_horario, turno_id: null }).eq('id', user.id);
    if (error) return alert(error.message);
    cargarUsuariosTurno();
  };

  const configurarRotacion3 = () => {
    if (!confirm(`¿Aplicar rotación de 3 empleados en ${etiquetaTienda(turnosTienda)}?\n\n· Turno 1: Lun–Vie diurno\n· Turno 2: Mié–Dom nocturno\n· Turno 3: Sáb–Dom día, Lun–Mar noche\n\nLuego asigna cada empleado abajo y sincroniza.`)) return;
    const r = aplicarRotacion3Empleados(configHorario.inicio || '07:00', turnosTienda);
    if (!r.ok) return alert(r.error);
    setTurnos(r.turnos);
    setConfigHorario(r.config);
    setPatronesRotacion(r.patrones || leerPatronesRotacion3(turnosTienda));
    alert('Rotación configurada. Asigna Turno 1, 2 o 3 a cada empleado y pulsa «Guardar y sincronizar».');
  };

  const cambiarDiaPatronRotacion = async (patronId, diaId, valor) => {
    const r = actualizarDiaPatronRotacion(patronId, diaId, valor || null, turnosTienda);
    if (!r.ok) return alert(r.error);
    setPatronesRotacion(r.patrones);
    if (supabase) {
      const sync = await sincronizarUsuariosConPatron(supabase, patronId);
      if (sync.count > 0) cargarUsuariosTurno();
    }
  };

  const restaurarPatronesRotacion = async () => {
    if (!confirm('¿Restaurar los 3 turnos a la configuración recomendada?\n\nTurno 2 quedará Mié–Dom nocturno (5 días).')) return;
    const r = restaurarPatronesRotacion3Default(turnosTienda);
    if (!r.ok) return alert(r.error);
    setPatronesRotacion(r.patrones);
    if (supabase) {
      await sincronizarTodosPatronesRotacion(supabase);
      cargarUsuariosTurno();
    }
    alert('Patrones restaurados y empleados actualizados.');
  };

  const turnoEnCurso = turnoActual(turnos);
  const esPersonalizado = esHorarioPersonalizado(configHorario);
  const esRotacion3 = esRotacion3Activa(configHorario);
  const metaTipo = TIPOS_HORARIO[configHorario.tipo] || TIPOS_HORARIO['8x24'];
  const usuariosFiltradosTurno = filtroUsuariosTurno
    ? usuariosTurno.filter((u) => String(u.sucursal_id || '') === filtroUsuariosTurno)
    : usuariosTurno;

  const guardarLocal = () => {
    guardarNombreNegocio(negocio);
    guardarPieTicket(ticketFooter);
    alert('Preferencias guardadas en este navegador.');
  };

  const guardarLogoDesdeArchivo = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await leerArchivoComoDataUrl(file);
      guardarLogoUrl(dataUrl);
      setLogoUrlCustom(dataUrl);
      setLogoPreviewKey((k) => k + 1);
      alert('Logo actualizado.');
    } catch (err) {
      alert(err.message || String(err));
    }
  };

  const guardarLogoDesdeUrl = () => {
    const u = logoUrlCustom.trim();
    if (!u) return alert('Pega una URL de imagen o sube un archivo.');
    guardarLogoUrl(u);
    setLogoPreviewKey((k) => k + 1);
    alert('Logo actualizado.');
  };

  const usarLogoPorDefecto = () => {
    restaurarLogoPorDefecto();
    setLogoUrlCustom('');
    setLogoPreviewKey((k) => k + 1);
    alert('Se restauró el logo Abarrotes Las 3B.');
  };

  const extras = (sucursalesLista || []).filter((c) => !SUCURSALES_BASE.includes(c));

  const agregar = () => {
    if (typeof onAgregarSucursal !== 'function') return;
    const r = onAgregarSucursal(nuevaTienda);
    if (r.ok) {
      const cal = asignarDiaInventarioSucursal(r.codigo, diaNuevaTienda);
      setNuevaTienda('');
      setCalendarioInvTick((n) => n + 1);
      if (cal.ok) {
        alert(`Tienda "${r.codigo}" agregada. Inventario semanal: ${DIAS_INVENTARIO.find((d) => d.id === diaNuevaTienda)?.label || ''}.`);
      } else {
        alert(`Tienda "${r.codigo}" agregada. Asigna su día de inventario abajo.`);
      }
    } else alert(r.error);
  };

  const quitar = (cod) => {
    if (typeof onQuitarSucursalExtra !== 'function') return;
    if (!confirm(`¿Quitar "${cod}" de la lista de este navegador?`)) return;
    const r = onQuitarSucursalExtra(cod);
    if (r.ok) {
      quitarDiaInventarioOverride(cod);
      setCalendarioInvTick((n) => n + 1);
      alert('Tienda quitada de la lista.');
    } else alert(r.error);
  };

  const guardarMetodos = (lista) => {
    guardarMetodosPago(lista);
    setMetodosPago(leerMetodosPagoTodos());
  };

  const toggleMetodo = (id) => {
    const activos = metodosPago.filter((m) => m.activo).length;
    const target = metodosPago.find((m) => m.id === id);
    if (target?.activo && activos <= 1) {
      alert('Debe quedar al menos un método de pago activo.');
      return;
    }
    guardarMetodos(metodosPago.map((m) => (m.id === id ? { ...m, activo: !m.activo } : m)));
  };

  const renombrarMetodo = (id, label) => {
    guardarMetodos(metodosPago.map((m) => (m.id === id ? { ...m, label } : m)));
  };

  const agregarMetodoPago = () => {
    const label = nuevoMetodo.trim();
    if (!label) return alert('Escribe el nombre del método (ej. Vale, CoDi, PayPal).');
    if (metodosPago.some((m) => m.label.toLowerCase() === label.toLowerCase())) {
      return alert('Ya existe un método con ese nombre.');
    }
    guardarMetodos([
      ...metodosPago,
      { id: nuevoIdConfig(), label, tipo: 'electronico', activo: true, fijo: false },
    ]);
    setNuevoMetodo('');
    alert(`Método "${label}" agregado. Ya aparece en Ventas al cobrar.`);
  };

  const quitarMetodoCustom = (id) => {
    const m = metodosPago.find((x) => x.id === id);
    if (!m || m.fijo) return;
    if (!confirm(`¿Quitar el método "${m.label}"?`)) return;
    guardarMetodos(metodosPago.filter((x) => x.id !== id));
  };

  const guardarListaPerifericos = (lista) => {
    guardarPerifericos(lista);
    setPerifericos(leerPerifericos());
  };

  const agregarPeriferico = () => {
    const nombre = perifForm.nombre.trim();
    if (!nombre) return alert('Indica un nombre para el periférico (ej. Lector Honeywell USB).');
    guardarListaPerifericos([
      ...perifericos,
      {
        id: nuevoIdConfig(),
        nombre,
        tipo: perifForm.tipo,
        conexion: perifForm.conexion,
        notas: perifForm.notas.trim(),
        activo: true,
      },
    ]);
    setPerifForm({ nombre: '', tipo: 'escaner', conexion: 'usb', notas: '' });
    alert('Periférico registrado en este equipo.');
  };

  const togglePeriferico = (id) => {
    guardarListaPerifericos(perifericos.map((p) => (p.id === id ? { ...p, activo: !p.activo } : p)));
  };

  const quitarPeriferico = (id) => {
    const p = perifericos.find((x) => x.id === id);
    if (!p || !confirm(`¿Quitar "${p.nombre}" de la lista?`)) return;
    guardarListaPerifericos(perifericos.filter((x) => x.id !== id));
  };

  const compat = resumenCompatibilidad();

  const conectarSerialPnP = async () => {
    setConectandoPnP(true);
    const r = await conectarPuertoSerial();
    setConectandoPnP(false);
    if (!r.ok) return alert(r.error);
    setSerialActivo(true);
    alert(`Conectado: ${r.nombre}`);
  };

  const conectarUsbPnP = async () => {
    setConectandoPnP(true);
    const r = await conectarDispositivoUsb();
    setConectandoPnP(false);
    if (!r.ok) return alert(r.error);
    alert(`Conectado: ${r.nombre}`);
  };

  const registrarLectorHid = () => {
    const nombre = prompt('Nombre del lector (opcional):', 'Lector USB HID');
    if (nombre === null) return;
    const r = registrarEscanerHid(nombre);
    alert(r.mensaje);
    setPerifericos(leerPerifericos());
  };

  const desconectarSerial = async () => {
    await desconectarPuertoSerial();
    setSerialActivo(false);
    alert('Puerto serial desconectado.');
  };

  const guardarImpresion = () => {
    const guardada = guardarConfigImpresion(configImpresion);
    setConfigImpresion(guardada);
    alert('Preferencias de impresión guardadas.');
  };

  const toggleDocImpresion = (id) => {
    const nextModos = { ...configImpresion.modos, [id]: !configImpresion.modos[id] };
    setConfigImpresion({
      ...configImpresion,
      modos: nextModos,
      // Si desactivan el documento venta, no imprimir en automático.
      ...(id === 'venta' && nextModos.venta === false
        ? { autoVenta: false, entregaVenta: 'ninguno' }
        : {}),
    });
  };

  const probarImpresion = async () => {
    const r = await imprimirPrueba();
    if (!r.ok) alert(r.error);
  };

  if (!panelCfg) {
    const seccionesCfg = [
      puedeInventarioGlobal && {
        id: 'inventario',
        label: 'Inventario multitienda',
        desc: 'Stock y ajustes entre sucursales',
        ayuda: 'Administra inventario central: existencias, ajustes y movimientos entre todas las tiendas.',
        icon: 'package',
        color: '#8b5cf6',
      },
      {
        id: 'operacion',
        label: 'Operación',
        desc: 'Tipo de cambio, archivo, recolección, candados y tienda',
        ayuda: 'Configura tipo de cambio USD→MXN, días de retención del Archivo, ventana de recolección, candado post-liquidación, quién puede registrar consumo y la tienda activa de esta caja.',
        icon: 'settings',
        color: 'var(--brand-blue)',
      },
      {
        id: 'bonos',
        label: 'Bonos por recolección',
        desc: 'Rangos, reglas y monitoreo',
        ayuda: 'Parámetros del bono (rangos de recolección, % por cumplimiento, faltante, merma, evaluación y check list) y monitoreo por sucursal.',
        icon: 'dollar',
        color: '#b45309',
      },
      {
        id: 'sonidos',
        label: 'Sonidos del sistema',
        desc: 'Menú y escaneo',
        ayuda: 'Activa o desactiva sonidos al pasar el mouse en el menú y al escanear productos en Ventas.',
        icon: 'smartphone',
        color: '#0ea5e9',
      },
      recibeAlertas && {
        id: 'notificaciones',
        label: 'Notificaciones y alertas',
        desc: 'Avisos en este dispositivo',
        ayuda: 'Suscripción a notificaciones push y preferencias de alertas para este rol/dispositivo.',
        icon: 'alert',
        color: '#dc2626',
      },
      esAdmin && {
        id: 'roles',
        label: 'Roles personalizados',
        desc: 'Crear roles adicionales',
        ayuda: 'Crea roles nuevos copiando permisos de un rol existente; luego asígnalos en Usuarios o ajusta módulos.',
        icon: 'users',
        color: 'var(--brand-blue)',
      },
      puedePrivilegios && {
        id: 'privilegios',
        label: 'Privilegios por rol o usuario',
        desc: 'Módulos visibles y acciones',
        ayuda: 'Define qué módulos ve cada rol o empleado. Al guardar se sincroniza en la nube para todas las cajas.',
        icon: 'userCog',
        color: 'var(--brand-gold)',
      },
      esAdmin && {
        id: 'incidencias',
        label: 'Catálogo de incidencias',
        desc: 'Tipos y catálogo',
        ayuda: 'Administra el catálogo de tipos de incidencia usados en el módulo Incidencias.',
        icon: 'file',
        color: '#dc2626',
      },
      esAdmin && {
        id: 'vales',
        label: 'Vales y préstamos — tiendas',
        desc: 'Tiendas autorizadas a generar vales',
        ayuda: 'Marca qué sucursales pueden generar vales desde el módulo Vales y Préstamos.',
        icon: 'dollar',
        color: '#b45309',
      },
      esAdmin && {
        id: 'costo_precio_ruta',
        label: 'Costo compra · precio ruta',
        desc: 'Proveedores que usan Precio Venta en Ruta',
        ayuda: 'Para estos proveedores el costo de compra (gasto / consultas) toma el Precio Venta en Ruta del producto. Empieza con Smoking; ve sumando otros cuando sus precios estén listos.',
        icon: 'dollar',
        color: '#0d9488',
      },
      {
        id: 'tiendas',
        label: 'Catálogo de tiendas',
        desc: 'Alta y baja de sucursales',
        ayuda: 'Agrega o quita tiendas del catálogo operativo y asigna día de inventario semanal.',
        icon: 'building',
        color: 'var(--brand-gold)',
      },
      {
        id: 'calendario',
        label: 'Calendario de inventarios',
        desc: 'Día semanal por tienda',
        ayuda: 'Define o ajusta el día de inventario semanal de cada sucursal.',
        icon: 'chart',
        color: 'var(--brand-red)',
      },
      esAdmin && {
        id: 'pin_cubre',
        label: 'PIN de cubre turno',
        desc: 'PIN por tienda para cubre',
        ayuda: 'Configura el PIN de cubre turno por sucursal (sincronizado en la nube).',
        icon: 'lock',
        color: 'var(--brand-gold)',
      },
      esAdmin && {
        id: 'pin_socio_3b',
        label: 'PIN Socio 3B',
        desc: 'PIN de acceso por socio',
        ayuda: 'PIN para socios externos. Entran solo a Socio 3B (cortes V/G). No van a nómina ni RH.',
        icon: 'building',
        color: '#1d4ed8',
      },
      {
        id: 'turnos',
        label: 'Turnos de caja',
        desc: 'Horarios, tolerancia y asignación',
        ayuda: 'Define turnos, tolerancia de entrada, rotaciones y asignación de turno a empleados.',
        icon: 'register',
        color: 'var(--brand-blue)',
      },
      {
        id: 'metodos_pago',
        label: 'Métodos de pago',
        desc: 'Formas de cobro en Ventas',
        ayuda: 'Activa, desactiva o agrega métodos de pago disponibles en el cobro de Ventas.',
        icon: 'cart',
        color: 'var(--brand-blue)',
      },
      {
        id: 'perifericos',
        label: 'Periféricos',
        desc: 'Escáneres, impresoras y terminales',
        ayuda: 'Conecta y administra escáneres HID, impresoras térmicas y otros periféricos plug and play.',
        icon: 'scan',
        color: 'var(--brand-green)',
      },
      {
        id: 'impresion',
        label: 'Impresión de documentos',
        desc: 'Ancho, impresora y modos',
        ayuda: 'Configura ancho de papel, impresora predeterminada y qué documentos se imprimen.',
        icon: 'print',
        color: 'var(--brand-blue)',
      },
      {
        id: 'caratula',
        label: 'Carátula e interfaz',
        desc: 'Tema de login y menú',
        ayuda: 'Elige la apariencia del login y del menú principal (se guarda en este navegador).',
        icon: 'eye',
        color: 'var(--brand-gold)',
      },
      {
        id: 'marca',
        label: 'Marca, logo y ticket',
        desc: 'Nombre, logo y pie de ticket',
        ayuda: 'Personaliza nombre del negocio, logo y texto al pie del ticket de venta.',
        icon: 'camera',
        color: 'var(--brand-red)',
      },
      {
        id: 'integracion',
        label: 'Integración',
        desc: 'Variables y scripts Supabase',
        ayuda: 'Referencia de variables de entorno y scripts SQL necesarios para sincronización.',
        icon: 'link',
        color: '#64748b',
      },
    ].filter(Boolean);

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div>
          <h2 style={{ margin: 0, color: 'var(--brand-blue)' }}>Configuración</h2>
          <p className="muted" style={{ margin: '0.35rem 0 0', fontSize: '0.85rem' }}>
            Elige un subcomando. Solo se muestra el panel que selecciones.
          </p>
        </div>
        <SubcomandosHub
          items={seccionesCfg}
          onSelect={(id) => setPanelCfg(id)}
          color="var(--brand-blue)"
        />
      </div>
    );
  }

  return (
    <div style={{ maxWidth: panelCfg === 'inventario' || panelCfg === 'privilegios' || panelCfg === 'turnos' || panelCfg === 'bonos' ? '100%' : '720px', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <button type="button" className="btn btn-ghost" style={{ alignSelf: 'flex-start', padding: '0.35rem 0.65rem', fontSize: '0.85rem' }} onClick={() => setPanelCfg(null)}>
        ← Volver a Configuración
      </button>
      {panelCfg === 'inventario' && puedeInventarioGlobal && (
        <AdminInventarioCentral
          supabase={supabase}
          inventario={inventario || []}
          cargarDatos={cargarDatos}
          user={user}
          sucursalesLista={sucursalesLista}
        />
      )}
      {panelCfg === 'bonos' && (
        <PanelBonosConfig
          supabase={supabase}
          inventario={inventario || []}
          esAdmin={esAdmin}
          user={user}
        />
      )}

      {panelCfg === 'operacion' && (
      <div className="card">
        <h3 style={{ margin: '0 0 0.75rem', color: 'var(--brand-blue)' }}>Operación</h3>
        <label className="muted">
          Tipo de cambio (1 USD → MXN)
          <input
            type="number"
            step="0.01"
            className="input"
            style={{ marginTop: '0.35rem' }}
            value={tipoCambio}
            onChange={(e) => setTipoCambio(parseFloat(e.target.value) || 0)}
          />
        </label>
        <button
          type="button"
          className="btn btn-primary"
          style={{ marginTop: '0.5rem' }}
          onClick={async () => {
            const r = await persistirTipoCambio(tipoCambio, supabase);
            const v = r.local;
            setTipoCambio(v);
            if (r.remoto?.sinTabla) {
              alert(
                `Tipo de cambio guardado en este equipo: $${v.toFixed(2)} MXN por USD.\n\n` +
                  'Para aplicarlo en todas las sucursales, ejecute supabase/fix_tipo_cambio_global.sql en Supabase.',
              );
              return;
            }
            if (r.remoto && !r.remoto.ok) {
              alert(`Guardado local ($${v.toFixed(2)}), pero no se pudo sincronizar: ${r.remoto.error || 'error desconocido'}`);
              return;
            }
            alert(`Tipo de cambio guardado y sincronizado: $${v.toFixed(2)} MXN por USD (todas las sucursales).`);
          }}
        >
          Guardar tipo de cambio
        </button>
        <p className="muted" style={{ fontSize: '0.85rem' }}>
          El cambio al cliente se calcula en pesos según este valor. Se sincroniza en la nube para todas las sucursales; cada caja lo descarga al iniciar sesión.
        </p>

        {esAdmin && (
          <>
            <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '1.25rem 0' }} />
            <h4 style={{ margin: '0 0 0.5rem', color: 'var(--brand-blue)' }}>Archivo operativo</h4>
            <p className="muted" style={{ fontSize: '0.85rem', marginTop: 0 }}>
              Días que los registros (cortes, gastos, vales, pagarés, préstamos, nóminas) permanecen visibles en sus módulos
              antes de pasar a <strong>Contabilidad → Archivo</strong>. Default {DIAS_ARCHIVO_DEFAULT}. IE VIRTUAL / IE ABARROTES no se afectan.
            </p>
            <label className="muted">
              Días de retención (1–365)
              <input
                type="number"
                min={1}
                max={365}
                className="input"
                style={{ marginTop: '0.35rem', maxWidth: 120 }}
                value={diasArchivo}
                onChange={(e) => setDiasArchivo(e.target.value)}
              />
            </label>
            <button
              type="button"
              className="btn btn-primary"
              style={{ marginTop: '0.5rem', display: 'block' }}
              onClick={() => {
                const n = guardarDiasArchivoOperativo(diasArchivo);
                setDiasArchivo(n);
                alert(`Retención del Archivo: ${n} día(s). Los módulos usarán este plazo al archivar.`);
              }}
            >
              Guardar días de Archivo
            </button>
          </>
        )}

        <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '1.25rem 0' }} />
        <h4 style={{ margin: '0 0 0.5rem', color: 'var(--brand-blue)' }}>Ventana de recolección</h4>
        <p className="muted" style={{ fontSize: '0.85rem', marginTop: 0 }}>
          Horario en que se puede cobrar efectivo / CFE en ruta (hora Sonora). Norma: {String(HORA_INICIO_RECOLECCION_DEFAULT).padStart(2, '0')}:00 –{' '}
          {String(HORA_FIN_RECOLECCION_DEFAULT).padStart(2, '0')}:00. Crédito / reparto siguen permitidos fuera de ventana.
          Puedes guardar solo en este equipo o <strong>aplicar a todas / tiendas seleccionadas</strong> (sincroniza en la nube).
        </p>
        <div className="grid-2" style={{ gap: '0.75rem', marginTop: '0.5rem' }}>
          <label className="muted">
            Hora inicio (0–23)
            <input
              type="number"
              min={0}
              max={22}
              className="input"
              style={{ marginTop: '0.35rem' }}
              value={ventanaRec.horaInicio}
              onChange={(e) => setVentanaRec((v) => ({ ...v, horaInicio: Number(e.target.value) }))}
            />
          </label>
          <label className="muted">
            Hora fin (1–23, exclusiva)
            <input
              type="number"
              min={1}
              max={23}
              className="input"
              style={{ marginTop: '0.35rem' }}
              value={ventanaRec.horaFin}
              onChange={(e) => setVentanaRec((v) => ({ ...v, horaFin: Number(e.target.value) }))}
            />
          </label>
        </div>
        <p className="muted" style={{ fontSize: '0.82rem', margin: '0.5rem 0 0' }}>
          Actual en este equipo: <strong>{etiquetaVentanaRecoleccion(ventanaRec)}</strong> (abierta desde inicio hasta un minuto antes del fin).
        </p>

        <div style={{ marginTop: '0.85rem', padding: '0.75rem', borderRadius: 8, background: 'var(--surface)', border: '1px solid var(--border)' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center', justifyContent: 'space-between' }}>
            <strong style={{ fontSize: '0.9rem' }}>Aplicar a tiendas</strong>
            <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-ghost"
                style={{ fontSize: '0.8rem', padding: '0.25rem 0.5rem' }}
                onClick={() => setVentanaTiendas(listarSucursalesOperativas())}
              >
                Todas
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                style={{ fontSize: '0.8rem', padding: '0.25rem 0.5rem' }}
                onClick={() => setVentanaTiendas([])}
              >
                Ninguna
              </button>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: '0.35rem', marginTop: '0.65rem' }}>
            {listarSucursalesOperativas().map((t) => {
              const activa = ventanaTiendas.includes(t);
              return (
                <label key={t} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.85rem' }}>
                  <input
                    type="checkbox"
                    checked={activa}
                    onChange={() => {
                      setVentanaTiendas((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));
                    }}
                  />
                  {etiquetaTienda(t)}
                </label>
              );
            })}
          </div>
          <p className="muted" style={{ fontSize: '0.78rem', margin: '0.5rem 0 0' }}>
            Seleccionadas: <strong>{ventanaTiendas.length || 'ninguna'}</strong>
            {ventanaTiendas.length === 0 ? ' — usa «Todas» o marca tiendas para sincronizar.' : ''}
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.75rem' }}>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={ventanaGuardando}
            onClick={() => {
              try {
                const next = guardarVentanaRecoleccion(ventanaRec);
                setVentanaRec(next);
                alert(`Guardada solo en este equipo: ${etiquetaVentanaRecoleccion(next)} (hora Sonora).`);
              } catch (e) {
                alert(e?.message || String(e));
              }
            }}
          >
            Guardar en este equipo
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={ventanaGuardando || !supabase}
            onClick={async () => {
              const tiendas = ventanaTiendas.length ? ventanaTiendas : listarSucursalesOperativas();
              if (!tiendas.length) return alert('No hay tiendas para aplicar.');
              if (!confirm(`¿Aplicar ${etiquetaVentanaRecoleccion(ventanaRec)} a ${tiendas.length} tienda(s)?\n\n${tiendas.map(etiquetaTienda).join(', ')}`)) {
                return;
              }
              setVentanaGuardando(true);
              try {
                const r = await aplicarVentanaRecoleccionATiendas(supabase, { cfg: ventanaRec, tiendas });
                if (!r.ok) {
                  alert(r.aviso || r.error || 'No se pudo sincronizar.');
                  if (r.sinTabla) alert(AVISO_FALTA_VENTANA_RECOLECCION);
                  return;
                }
                setVentanaRec(r.cfg);
                alert(
                  `Ventana aplicada y sincronizada: ${etiquetaVentanaRecoleccion(r.cfg)}\n\n` +
                    `Tiendas: ${r.tiendas.map(etiquetaTienda).join(', ')}\n\n` +
                    'Cada caja descargará el horario al iniciar sesión.',
                );
              } finally {
                setVentanaGuardando(false);
              }
            }}
          >
            {ventanaGuardando ? 'Aplicando…' : ventanaTiendas.length && ventanaTiendas.length < listarSucursalesOperativas().length
              ? `Aplicar a ${ventanaTiendas.length} seleccionada(s)`
              : 'Aplicar a todas las tiendas'}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={ventanaGuardando}
            onClick={async () => {
              const next = {
                horaInicio: HORA_INICIO_RECOLECCION_DEFAULT,
                horaFin: HORA_FIN_RECOLECCION_DEFAULT,
              };
              setVentanaRec(next);
              if (supabase && confirm('¿También restaurar 8:00–20:00 en la nube para las tiendas seleccionadas (o todas)?')) {
                setVentanaGuardando(true);
                try {
                  const tiendas = ventanaTiendas.length ? ventanaTiendas : listarSucursalesOperativas();
                  const r = await aplicarVentanaRecoleccionATiendas(supabase, { cfg: next, tiendas });
                  if (!r.ok) alert(r.aviso || r.error || 'No se pudo sincronizar.');
                  else alert(`Restaurada la norma en ${r.tiendas.length} tienda(s): ${etiquetaVentanaRecoleccion(next)}.`);
                } finally {
                  setVentanaGuardando(false);
                }
                return;
              }
              guardarVentanaRecoleccion(next);
              alert(`Restaurada la norma en este equipo: ${etiquetaVentanaRecoleccion(next)}.`);
            }}
          >
            Restaurar 8:00 – 20:00
          </button>
          {supabase && (
            <button
              type="button"
              className="btn btn-ghost"
              disabled={ventanaGuardando}
              onClick={async () => {
                const r = await sincronizarVentanaRecoleccionDesdeNube(supabase, sucursal);
                if (r.aviso) alert(r.aviso);
                if (r.cfg) setVentanaRec(r.cfg);
                else setVentanaRec(leerVentanaRecoleccion());
                alert(r.cambio ? 'Ventana actualizada desde la nube.' : 'Sin cambios en la nube para esta tienda.');
              }}
            >
              Descargar de la nube
            </button>
          )}
        </div>

        <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '1.25rem 0' }} />
        <h4 style={{ margin: '0 0 0.5rem', color: 'var(--brand-blue)' }}>Candado post-liquidación</h4>
        <p className="muted" style={{ fontSize: '0.85rem', marginTop: 0 }}>
          Si el recolector ya liquidó hoy, el candado <strong>ON</strong> bloquea más cobros de efectivo (solo crédito).
          Con <strong>OFF</strong> se puede seguir cobrando efectivo; el administrador sigue recibiendo el aviso.
          Se sincroniza en todas las cajas.
        </p>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '0.75rem',
            alignItems: 'center',
            marginTop: '0.65rem',
            padding: '0.85rem',
            borderRadius: 8,
            background: 'var(--surface)',
            border: '1px solid var(--border)',
          }}
        >
          <strong style={{ fontSize: '0.9rem', minWidth: '7rem' }}>
            Estado: {candadoPostLiq ? 'ON' : 'OFF'}
          </strong>
          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className={candadoPostLiq ? 'btn btn-success' : 'btn btn-ghost'}
              style={{ padding: '0.35rem 0.85rem', fontSize: '0.85rem', fontWeight: 700 }}
              disabled={candadoGuardando}
              onClick={async () => {
                if (candadoPostLiq) return;
                setCandadoGuardando(true);
                try {
                  const r = await aplicarCandadoPostLiquidacionNube(supabase, true);
                  setCandadoPostLiq(r.activo !== false);
                  if (r.sinTabla) alert(AVISO_FALTA_CANDADO_POST_LIQUIDACION);
                  else if (r.soloLocal) alert(r.aviso || 'Guardado solo en este equipo.');
                  else alert(`Candado ${etiquetaCandadoPostLiquidacion(true)}. Sincronizado en todas las cajas.`);
                } finally {
                  setCandadoGuardando(false);
                }
              }}
            >
              ON
            </button>
            <button
              type="button"
              className={!candadoPostLiq ? 'btn btn-danger' : 'btn btn-ghost'}
              style={{ padding: '0.35rem 0.85rem', fontSize: '0.85rem', fontWeight: 700 }}
              disabled={candadoGuardando}
              onClick={async () => {
                if (!candadoPostLiq) return;
                if (!confirm('¿Apagar el candado?\n\nLos recolectores podrán cobrar efectivo aunque ya hayan liquidado hoy.')) {
                  return;
                }
                setCandadoGuardando(true);
                try {
                  const r = await aplicarCandadoPostLiquidacionNube(supabase, false);
                  setCandadoPostLiq(r.activo !== false);
                  if (r.sinTabla) alert(AVISO_FALTA_CANDADO_POST_LIQUIDACION);
                  else if (r.soloLocal) alert(r.aviso || 'Guardado solo en este equipo.');
                  else alert(`Candado ${etiquetaCandadoPostLiquidacion(false)}. Sincronizado en todas las cajas.`);
                } finally {
                  setCandadoGuardando(false);
                }
              }}
            >
              OFF
            </button>
          </div>
          {supabase && (
            <button
              type="button"
              className="btn btn-ghost"
              style={{ fontSize: '0.8rem', padding: '0.25rem 0.5rem' }}
              disabled={candadoGuardando}
              onClick={async () => {
                const r = await sincronizarCandadoPostLiquidacionDesdeNube(supabase);
                if (r.aviso) alert(r.aviso);
                setCandadoPostLiq(leerCandadoPostLiquidacion());
                alert(r.cambio ? 'Candado actualizado desde la nube.' : 'Sin cambios en la nube.');
              }}
            >
              Descargar de la nube
            </button>
          )}
        </div>
        <p className="muted" style={{ fontSize: '0.82rem', margin: '0.5rem 0 0' }}>
          Actual: <strong>{etiquetaCandadoPostLiquidacion(candadoPostLiq)}</strong>
          {candadoGuardando ? ' · Guardando…' : ''}
        </p>

        <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '1.25rem 0' }} />
        <h4 style={{ margin: '0 0 0.5rem', color: 'var(--brand-blue)' }}>Registrar consumo</h4>
        <p className="muted" style={{ fontSize: '0.85rem', marginTop: 0 }}>
          Elige al empleado. <strong>No registrar</strong> no le deja cargar consumo.
          <strong> Con límite</strong> solo deja hasta ese monto <strong>del día de hoy</strong> (no la suma de la semana).
          Solo aplica a <strong>CONSUMO</strong> (no proveedores, faltantes ni otros gastos).
          Si intentan pasarse, sale aviso en pantalla y no se guarda.
          <strong> Quitar</strong> lo saca de la lista y vuelve a poder registrar sin tope.
          Se sincroniza en todas las cajas.
        </p>
        <label className="muted" style={{ display: 'block', marginTop: '0.65rem' }}>
          Buscar empleado
          <input
            className="input"
            style={{ marginTop: '0.35rem' }}
            value={filtroEmpleadoConsumo}
            placeholder="Nombre"
            onChange={(e) => setFiltroEmpleadoConsumo(e.target.value)}
          />
        </label>
        <label className="muted" style={{ display: 'block', marginTop: '0.65rem' }}>
          Empleado
          <select
            className="select"
            style={{ marginTop: '0.35rem' }}
            value={empleadoConsumoId}
            onChange={(e) => {
              const id = e.target.value;
              setEmpleadoConsumoId(id);
              const guardado = (candadoConsumo.empleados || {})[id];
              setModoRegistroEmp(guardado?.registrar === 'limite' ? 'limite' : 'bloqueado');
              setLimiteEmpConsumo(guardado?.limite == null ? '' : String(guardado.limite));
            }}
          >
            <option value="">— Elige a quién —</option>
            {empleadosConsumo
              .filter((u) => {
                const q = filtroEmpleadoConsumo.trim().toLowerCase();
                if (!q) return true;
                return String(u.nombre || '').toLowerCase().includes(q);
              })
              .map((u) => {
                const tipo = resolverTipoEmpleado(u) === 'indirecto' ? 'Indirecto' : 'Directo';
                return (
                  <option key={u.id} value={u.id}>
                    {u.nombre} · {tipo} · {etiquetaTienda(u.sucursal_id) || u.sucursal_id || '—'}
                  </option>
                );
              })}
          </select>
        </label>
        {empleadoConsumoId && (
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '0.75rem',
              alignItems: 'center',
              marginTop: '0.75rem',
              padding: '0.85rem',
              borderRadius: 8,
              background: 'var(--surface)',
              border: '1px solid var(--border)',
            }}
          >
            <strong style={{ fontSize: '0.9rem' }}>Registro</strong>
            <div style={{ display: 'flex', gap: '0.35rem' }}>
              <button
                type="button"
                className={modoRegistroEmp === 'bloqueado' ? 'btn btn-danger' : 'btn btn-ghost'}
                style={{ padding: '0.35rem 0.85rem', fontSize: '0.85rem', fontWeight: 700 }}
                disabled={candadoConsumoGuardando}
                onClick={() => setModoRegistroEmp('bloqueado')}
              >
                No registrar
              </button>
              <button
                type="button"
                className={modoRegistroEmp === 'limite' ? 'btn btn-primary' : 'btn btn-ghost'}
                style={{ padding: '0.35rem 0.85rem', fontSize: '0.85rem', fontWeight: 700 }}
                disabled={candadoConsumoGuardando}
                onClick={() => setModoRegistroEmp('limite')}
              >
                Con límite
              </button>
            </div>
            {modoRegistroEmp === 'limite' && (
              <label className="muted" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                Límite de hoy
                <input
                  className="input"
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="0.00"
                  style={{ width: 120 }}
                  value={limiteEmpConsumo}
                  onChange={(e) => setLimiteEmpConsumo(e.target.value)}
                />
              </label>
            )}
            <button
              type="button"
              className="btn btn-primary"
              style={{ padding: '0.35rem 0.85rem', fontSize: '0.85rem' }}
              disabled={candadoConsumoGuardando}
              onClick={async () => {
                const emp = empleadosConsumo.find((u) => String(u.id) === String(empleadoConsumoId));
                if (!emp) return;
                const conLimite = modoRegistroEmp === 'limite';
                const limite = conLimite ? Number(String(limiteEmpConsumo).trim()) : null;
                if (conLimite && (!(limite >= 0) || !Number.isFinite(limite))) {
                  alert('Escribe el límite de hoy, en cero o mayor.');
                  return;
                }
                if (!conLimite && !confirm(`¿No dejar que ${emp.nombre} registre consumo?`)) return;
                setCandadoConsumoGuardando(true);
                try {
                  const previo = leerCandadoCancelarConsumo();
                  const ficha = {
                    id: emp.id,
                    nombre: emp.nombre,
                    registrar: conLimite ? 'limite' : 'bloqueado',
                    limite: conLimite ? limite : null,
                  };
                  const r = await aplicarCandadoCancelarConsumoNube(supabase, {
                    empleados: {
                      ...previo.empleados,
                      [emp.id]: ficha,
                    },
                  });
                  setCandadoConsumo(leerCandadoCancelarConsumo());
                  if (r.sinTabla) alert(AVISO_FALTA_CANDADO_CANCELAR_CONSUMO);
                  else if (r.soloLocal) alert(r.aviso || 'Guardado solo en este equipo.');
                  else if (!r.ok) alert(r.error || 'No se pudo guardar.');
                  else alert(`${emp.nombre}: ${etiquetaRegistroConsumo(ficha)}.`);
                } finally {
                  setCandadoConsumoGuardando(false);
                }
              }}
            >
              Guardar
            </button>
          </div>
        )}
        {Object.keys(candadoConsumo.empleados || {}).length > 0 && (
          <div style={{ marginTop: '0.75rem' }}>
            <p className="muted" style={{ margin: '0 0 0.35rem', fontSize: '0.82rem' }}>Ya configurados</p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
              {Object.values(candadoConsumo.empleados).map((row) => (
                <span
                  key={row.id}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.15rem',
                    border: '1px solid var(--border)',
                    borderRadius: 8,
                    padding: '0.1rem 0.15rem 0.1rem 0.35rem',
                  }}
                >
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ fontSize: '0.78rem', padding: '0.2rem 0.35rem' }}
                    disabled={candadoConsumoGuardando}
                    onClick={() => {
                      setEmpleadoConsumoId(row.id);
                      setModoRegistroEmp(row.registrar === 'limite' ? 'limite' : 'bloqueado');
                      setLimiteEmpConsumo(row.limite == null ? '' : String(row.limite));
                    }}
                  >
                    {row.nombre || row.id} · {etiquetaRegistroConsumo(row)}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ fontSize: '0.78rem', padding: '0.2rem 0.4rem', color: 'var(--danger, #c62828)', fontWeight: 700 }}
                    disabled={candadoConsumoGuardando}
                    onClick={async () => {
                      const nombre = row.nombre || 'este empleado';
                      if (!confirm(`¿Quitar a ${nombre} de la lista de consumo?\n\nVolverá a poder registrar consumo sin límite.`)) return;
                      setCandadoConsumoGuardando(true);
                      try {
                        const previo = leerCandadoCancelarConsumo();
                        const r = await aplicarCandadoCancelarConsumoNube(
                          supabase,
                          quitarEmpleadoCandadoConsumo(previo, row.id),
                        );
                        setCandadoConsumo(leerCandadoCancelarConsumo());
                        if (String(empleadoConsumoId) === String(row.id)) {
                          setEmpleadoConsumoId('');
                          setModoRegistroEmp('bloqueado');
                          setLimiteEmpConsumo('');
                        }
                        if (r.sinTabla) alert(AVISO_FALTA_CANDADO_CANCELAR_CONSUMO);
                        else if (r.soloLocal) alert(r.aviso || 'Quitado solo en este equipo.');
                        else if (!r.ok) alert(r.error || 'No se pudo quitar.');
                        else alert(`${nombre} ya no está en la lista de consumo.`);
                      } finally {
                        setCandadoConsumoGuardando(false);
                      }
                    }}
                  >
                    Quitar
                  </button>
                </span>
              ))}
            </div>
          </div>
        )}
        {supabase && (
          <button
            type="button"
            className="btn btn-ghost"
            style={{ fontSize: '0.8rem', padding: '0.25rem 0.5rem', marginTop: '0.65rem' }}
            disabled={candadoConsumoGuardando}
            onClick={async () => {
              const r = await sincronizarCandadoCancelarConsumoDesdeNube(supabase);
              if (r.aviso) alert(r.aviso);
              setCandadoConsumo(leerCandadoCancelarConsumo());
              alert(r.cambio ? 'Candado de consumo actualizado desde la nube.' : 'Sin cambios en la nube.');
            }}
          >
            Descargar de la nube
          </button>
        )}

        <div style={{ marginTop: '0.75rem' }}>
          <label className="muted" style={{ display: 'block' }}>
            Tienda / sucursal activa
          </label>
          {tiendaNoCambiable ? (
            <div style={{ marginTop: '0.35rem', padding: '0.85rem', borderRadius: '10px', background: 'var(--surface)', border: '1px solid var(--border)' }}>
              <div style={{ fontWeight: 700, color: 'var(--brand-blue)', marginBottom: '0.35rem' }}>{etiquetaTienda(sucursal)}</div>
              {bloqueoPorEntorno ? (
                <p className="muted" style={{ fontSize: '0.85rem', margin: 0 }}>
                  Fijada por instalación (<code>VITE_SUCURSAL_FIJA</code> en <code>.env</code>). Para otra tienda use otro despliegue o quite esa variable y vuelva a generar el build.
                </p>
              ) : (
                <>
                  <p className="muted" style={{ fontSize: '0.85rem', margin: '0 0 0.75rem' }}>
                    Esta caja quedó ligada a una sola tienda para no registrar ventas en sucursal equivocada.
                  </p>
                  {puedeCambiarTiendaSesion && typeof onCambiarTiendaSesion === 'function' && (
                    <label className="muted" style={{ display: 'block', marginBottom: '0.75rem' }}>
                      Consultar otra tienda (solo esta sesión)
                      <SelectorSucursal
                        className="select"
                        style={{ marginTop: '0.35rem' }}
                        value={sucursal}
                        onChange={onCambiarTiendaSesion}
                        lista={sucursalesLista || []}
                        presenciaMap={presenciaMap}
                        title="Consultar otra tienda"
                        mostrarLeyenda
                        avisoPresencia={avisoPresencia}
                      />
                    </label>
                  )}
                  {typeof onDesbloquearTiendaBrowser === 'function' && !pedirPinDesbloqueo && (
                    <button
                      type="button"
                      className="btn btn-danger"
                      onClick={() => {
                        setPedirPinDesbloqueo(true);
                        setPinDesbloqueoTienda('');
                      }}
                    >
                      Cambiar tienda de este equipo (requiere PIN admin)
                    </button>
                  )}
                  {typeof onDesbloquearTiendaBrowser === 'function' && pedirPinDesbloqueo && (
                    <div
                      style={{
                        marginTop: '0.35rem',
                        padding: '0.85rem',
                        borderRadius: '10px',
                        border: '1px solid rgba(220,38,38,0.35)',
                        background: 'rgba(220,38,38,0.06)',
                      }}
                    >
                      <strong style={{ color: 'var(--brand-red)' }}>Autorización de administrador</strong>
                      <p className="muted" style={{ fontSize: '0.82rem', margin: '0.35rem 0 0.65rem' }}>
                        Ingresa el PIN de un <strong>Administrador</strong>. No se guarda en este equipo.
                      </p>
                      <label className="muted" style={{ display: 'block' }}>
                        PIN del administrador
                        <InputPin
                          value={pinDesbloqueoTienda}
                          onChange={(e) => setPinDesbloqueoTienda(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key !== 'Enter' || desbloqueandoTienda || !pinDesbloqueoTienda.trim()) return;
                            void onDesbloquearTiendaBrowser(pinDesbloqueoTienda).then((ok) => {
                              if (ok) {
                                setPedirPinDesbloqueo(false);
                                setPinDesbloqueoTienda('');
                              }
                            });
                          }}
                          placeholder="PIN admin"
                          autoFocus
                          name="config-desbloqueo-tienda-admin"
                          style={{ marginTop: '0.35rem', marginBottom: '0.65rem' }}
                        />
                      </label>
                      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-danger"
                          disabled={desbloqueandoTienda || !pinDesbloqueoTienda.trim()}
                          onClick={() => {
                            void onDesbloquearTiendaBrowser(pinDesbloqueoTienda).then((ok) => {
                              if (ok) {
                                setPedirPinDesbloqueo(false);
                                setPinDesbloqueoTienda('');
                              }
                            });
                          }}
                        >
                          {desbloqueandoTienda ? 'Verificando…' : 'Desbloquear'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost"
                          disabled={desbloqueandoTienda}
                          onClick={() => {
                            setPedirPinDesbloqueo(false);
                            setPinDesbloqueoTienda('');
                          }}
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  )}
                  {typeof onDesbloquearTiendaBrowser !== 'function' && !bloqueoPorEntorno && (
                    <p className="muted" style={{ fontSize: '0.82rem', margin: 0 }}>
                      Solo con <strong>PIN de administrador</strong> se puede desbloquear la tienda de esta caja.
                    </p>
                  )}
                </>
              )}
            </div>
          ) : (
            <SelectorSucursal
              className="select"
              style={{ marginTop: '0.35rem' }}
              value={sucursal}
              onChange={setSucursal}
              lista={sucursalesLista || []}
              presenciaMap={presenciaMap}
              title="Tienda / sucursal activa"
              mostrarLeyenda
              avisoPresencia={avisoPresencia}
            />
          )}
        </div>
      </div>
      )}

      {panelCfg === 'sonidos' && (
      <div className="card">
        <h3 style={{ margin: '0 0 0.75rem', color: 'var(--brand-blue)' }}>Sonidos del sistema</h3>
        <p className="muted" style={{ marginTop: 0, fontSize: '0.85rem' }}>
          Activa o desactiva los sonidos al pasar el mouse por el menú de módulos y al escanear un producto en Ventas.
        </p>
        <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.65rem' }}>
          <input type="checkbox" checked={audioCfg.sonidoMenu !== false} onChange={(e) => setAudioCfg({ ...audioCfg, sonidoMenu: e.target.checked })} />
          Sonido al pasar el mouse en módulos del menú
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.5rem' }}>
          <input type="checkbox" checked={audioCfg.sonidoEscaneo !== false} onChange={(e) => setAudioCfg({ ...audioCfg, sonidoEscaneo: e.target.checked })} />
          Sonido al escanear producto (lector o cámara del celular)
        </label>
        <button type="button" className="btn btn-primary" style={{ marginTop: '0.75rem' }} onClick={() => { guardarConfigAudio(audioCfg); alert('Preferencias de sonido guardadas.'); }}>
          Guardar sonidos
        </button>
        <p className="muted" style={{ margin: '1rem 0 0.35rem', fontSize: '0.85rem' }}>
          La alarma de asalto <strong>no</strong> se silencia con estas opciones.
          En la caja origen no suena sirena; aparece una <strong>franja roja/amarilla</strong>
          discreta («Sistema en mantenimiento») que permanece hasta una tecla nueva
          (tras soltar el acorde). Suena / notifica en admin / MAIN (push persistente en móvil).
          Se activa con <strong>cualesquiera 3 teclas a la vez</strong> (al azar, sin memorizar)
          o Escape ×5. También: <strong>Configuración → Notificaciones → Probar alarma</strong>.
        </p>
      </div>
      )}

      {panelCfg === 'notificaciones' && recibeAlertas && (
        <PanelNotificacionesAlertas supabase={supabase} user={user} sucursal={sucursal} />
      )}

      {panelCfg === 'roles' && esAdmin && (
        <div className="card" style={{ borderTop: '4px solid var(--brand-blue)' }}>
          <h3 style={{ margin: '0 0 0.75rem', color: 'var(--brand-blue)' }}>Roles personalizados</h3>
          <p className="muted" style={{ marginTop: 0, fontSize: '0.85rem' }}>
            Cree roles adicionales (ej. Auxiliar, Encargado) copiando los permisos de un rol existente. Luego asígnelos en <strong>Usuarios</strong> o ajuste módulos abajo.
          </p>
          <p className="muted" style={{ margin: '0.5rem 0', fontSize: '0.8rem', color: 'var(--brand-gold)' }}>
            Si aún no lo hizo: ejecute en Supabase el script <code>supabase/fix_usuarios_rol_libre.sql</code> para permitir nombres de rol personalizados.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'flex-end', marginBottom: '1rem' }}>
            <label className="muted" style={{ flex: '1 1 180px' }}>
              Nombre del nuevo rol
              <input
                className="input"
                style={{ marginTop: '0.35rem' }}
                value={nuevoRolNombre}
                onChange={(e) => setNuevoRolNombre(e.target.value)}
                placeholder="Ej. Auxiliar mostrador"
                maxLength={48}
              />
            </label>
            <label className="muted" style={{ flex: '1 1 160px' }}>
              Copiar permisos de
              <select className="select" style={{ marginTop: '0.35rem' }} value={nuevoRolPlantilla} onChange={(e) => setNuevoRolPlantilla(e.target.value)}>
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="btn btn-primary"
              onClick={async () => {
                const res = agregarRolPersonalizado(nuevoRolNombre, {
                  plantilla: nuevoRolPlantilla,
                  privilegios,
                  guardarPrivilegios: guardarPrivilegiosYSubir,
                });
                if (!res.ok) {
                  alert(res.error);
                  return;
                }
                setNuevoRolNombre('');
                setRolesLista(listarTodosLosRoles());
                setPrivRol(res.nombre);
                alert(`Rol «${res.nombre}» creado. Puede asignarlo en Usuarios o ajustar módulos en Privilegios.`);
              }}
            >
              Crear rol
            </button>
          </div>
          {leerRolesPersonalizados().length > 0 ? (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Rol</th>
                    <th>Plantilla</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {leerRolesPersonalizados().map((r) => (
                    <tr key={r.nombre}>
                      <td style={{ fontWeight: 600 }}>{r.nombre}</td>
                      <td className="muted">{r.plantilla}</td>
                      <td style={{ textAlign: 'right' }}>
                        <button
                          type="button"
                          className="btn btn-ghost"
                          style={{ fontSize: '0.8rem', color: 'var(--brand-red)' }}
                          onClick={() => {
                            if (!confirm(`¿Quitar el rol «${r.nombre}»? Los usuarios que lo tengan seguirán con ese texto en BD.`)) return;
                            const res = quitarRolPersonalizado(r.nombre);
                            if (!res.ok) alert(res.error);
                            else setRolesLista(listarTodosLosRoles());
                          }}
                        >
                          Quitar
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted" style={{ margin: 0, fontSize: '0.85rem' }}>
              Solo roles del sistema: {ROLES.join(', ')}.
            </p>
          )}
        </div>
      )}

      {panelCfg === 'incidencias' && esAdmin && <PanelCatalogoIncidencias supabase={supabase} />}

      {panelCfg === 'privilegios' && puedePrivilegios && (
        <div className="card" style={{ borderTop: '4px solid var(--brand-gold)' }}>
          <h3 style={{ margin: '0 0 0.75rem', color: 'var(--brand-blue)' }}>Privilegios por rol o usuario</h3>
          <p className="muted" style={{ marginTop: 0, fontSize: '0.85rem' }}>
            Cada cambio (módulo o acción) se guarda y sincroniza de inmediato en Supabase para que <strong>todas las cajas</strong> lo apliquen desde ese momento.
            Si un empleado tiene lista <strong>por usuario</strong>, esa lista tiene prioridad sobre su rol.
            No hace falta editar código para quitar o poner privilegios.
          </p>
          {privAvisoNube && (
            <p className="muted" style={{ margin: '0.5rem 0', fontSize: '0.82rem', color: 'var(--brand-gold)' }}>{privAvisoNube}</p>
          )}
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', margin: '0.75rem 0' }}>
            <button type="button" className={privModo === 'rol' ? 'btn btn-primary' : 'btn btn-ghost'} onClick={() => setPrivModo('rol')}>
              Por rol
            </button>
            <button type="button" className={privModo === 'usuario' ? 'btn btn-primary' : 'btn btn-ghost'} onClick={() => setPrivModo('usuario')}>
              Por usuario
            </button>
          </div>
          {privModo === 'rol' ? (
            <label className="muted" style={{ display: 'block', marginBottom: '0.75rem' }}>
              Rol
              <select className="select" style={{ marginTop: '0.35rem', maxWidth: '280px' }} value={privRol} onChange={(e) => setPrivRol(e.target.value)}>
                {rolesLista.map((r) => (
                  <option key={r} value={r}>
                    {r}
                    {!esRolSistema(r) ? ' (personalizado)' : ''}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label className="muted" style={{ display: 'block', marginBottom: '0.75rem' }}>
              Usuario
              <select className="select" style={{ marginTop: '0.35rem', maxWidth: '320px' }} value={privUserId} onChange={(e) => setPrivUserId(e.target.value)}>
                <option value="">— Elegir empleado —</option>
                {usuariosTurno.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.nombre} ({u.rol})
                  </option>
                ))}
              </select>
            </label>
          )}
          {(() => {
            const privKey = privModo === 'usuario' ? privUserId : privRol;
            const store = privModo === 'usuario' ? 'porUsuario' : 'porRol';
            const rolBase = privModo === 'usuario'
              ? usuariosTurno.find((u) => String(u.id) === String(privKey))?.rol || 'Cajero'
              : privRol;
            const baseModulos = modulosDefaultRol(rolBase);
            const esPersonalizado = privKey ? tieneListaPersonalizada(store, privKey, privilegios) : false;
            const activos = privKey
              ? modulosEnEdicionPrivilegios({ privilegios, store, key: privKey, defaults: baseModulos })
              : baseModulos;
            const subActivos = SUBMODULOS_CONTABILIDAD.filter((m) => activos.includes(m));
            const todosSub = SUBMODULOS_CONTABILIDAD.every((m) => activos.includes(m));
            const algunoSub = subActivos.length > 0;
            const subEstActivos = SUBMODULOS_ESTADISTICAS.filter((m) => activos.includes(m));
            const todosSubEst = SUBMODULOS_ESTADISTICAS.every((m) => activos.includes(m));
            const algunoSubEst = subEstActivos.length > 0;
            const usuariosConOverride =
              privModo === 'rol'
                ? usuariosTurno.filter((u) => normalizarRol(u.rol) === normalizarRol(privRol) && tieneListaPersonalizada('porUsuario', u.id, privilegios))
                : [];

            const moduloBloqueadoDuro = (mod) => {
              if (esRolMostradorRestringido(rolBase) && MODULOS_BLOQUEADOS_MOSTRADOR.has(mod)) return true;
              if (esRolRepartidor(rolBase) && MODULOS_BLOQUEADOS_REPARTIDOR.has(mod)) return true;
              // Contabilidad: exclusivo Administrador (Cobranza del cajero es excepción suelta).
              if (SUBMODULOS_CONTABILIDAD.includes(mod)) {
                if (normalizarRol(rolBase) === 'Administrador') return false;
                if (mod === 'Cobranza' && esRolMostradorRestringido(rolBase)) return false;
                return true;
              }
              return false;
            };

            const aplicarModulos = async (next) => {
              if (!privKey) return;
              const limpio = next.filter((m) => !moduloBloqueadoDuro(m));
              const normalizado = normalizarListaModulos(limpio);
              const data = { ...privilegios, [store]: { ...privilegios[store], [privKey]: normalizado } };
              setPrivilegios(data);
              await guardarPrivilegiosYSubir(data);
            };

            const toggleModulo = (mod) => {
              if (!privKey || moduloBloqueadoDuro(mod)) return;
              const actual = modulosEnEdicionPrivilegios({ privilegios, store, key: privKey, defaults: baseModulos });
              const next = actual.includes(mod) ? actual.filter((m) => m !== mod) : [...actual, mod];
              void aplicarModulos(next);
            };

            const aplicarAccionYSubir = (next) => {
              setPrivilegios(next);
              void guardarPrivilegiosYSubir(next);
            };

            const toggleTodosContabilidad = (marcar) => {
              if (!privKey) return;
              const actual = modulosEnEdicionPrivilegios({ privilegios, store, key: privKey, defaults: baseModulos });
              const sinSub = actual.filter((m) => !SUBMODULOS_CONTABILIDAD.includes(m));
              const next = marcar
                ? [...sinSub, ...SUBMODULOS_CONTABILIDAD.filter((m) => !moduloBloqueadoDuro(m))]
                : sinSub;
              void aplicarModulos(next);
            };

            const toggleTodosEstadisticas = (marcar) => {
              if (!privKey) return;
              const actual = modulosEnEdicionPrivilegios({ privilegios, store, key: privKey, defaults: baseModulos });
              const sinSub = actual.filter((m) => !SUBMODULOS_ESTADISTICAS.includes(m));
              const next = marcar
                ? [...sinSub, ...SUBMODULOS_ESTADISTICAS.filter((m) => !moduloBloqueadoDuro(m))]
                : sinSub;
              void aplicarModulos(next);
            };

            const marcarSoloCortes = () => {
              if (!privKey) return;
              const actual = modulosEnEdicionPrivilegios({ privilegios, store, key: privKey, defaults: baseModulos });
              const sinCortes = actual.filter((m) => !MODULOS_CORTES.includes(m));
              void aplicarModulos([...sinCortes, ...MODULOS_CORTES]);
            };

            return (
              <>
                {privKey && (
                  <div style={{ marginBottom: '0.65rem', padding: '0.5rem 0.65rem', borderRadius: 8, background: 'var(--surface)', border: '1px solid var(--border)', fontSize: '0.82rem' }}>
                    <strong>{esPersonalizado ? 'Lista personalizada' : 'Permisos por defecto del rol'}</strong>
                    <span className="muted"> — {activos.length} módulo(s) activo(s)</span>
                    {privModo === 'usuario' && privKey && (
                      <div className="muted" style={{ marginTop: '0.25rem' }}>
                        {describeOrigenPrivilegios(rolBase, privKey, privilegios)}
                      </div>
                    )}
                    {usuariosConOverride.length > 0 && (
                      <div style={{ marginTop: '0.35rem', color: 'var(--brand-gold)' }}>
                        {usuariosConOverride.length} empleado(s) de este rol tienen lista <strong>por usuario</strong> (no siguen estos cambios):{' '}
                        {usuariosConOverride.map((u) => u.nombre).join(', ')}
                      </div>
                    )}
                    {(esRolMostradorRestringido(rolBase) || esRolRepartidor(rolBase)) && (
                      <div className="muted" style={{ marginTop: '0.35rem', fontSize: '0.78rem', lineHeight: 1.35 }}>
                        {esRolMostradorRestringido(rolBase)
                          ? 'Cajero: puedes marcar casi todos los módulos. Solo quedan bloqueados Usuarios, Configuración, RH ABA3B y Contratación (administración del sistema). El catálogo de productos sigue en solo consulta.'
                          : 'Algunos módulos están bloqueados de forma fija para este rol (seguridad). Aparecen deshabilitados y no se pueden activar desde aquí.'}
                      </div>
                    )}
                  </div>
                )}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '0.5rem' }}>
                  {MODULOS_PRIVILEGIOS_GENERAL.map((mod) => {
                    const bloqueado = moduloBloqueadoDuro(mod);
                    return (
                    <div key={mod} style={{ padding: '0.35rem 0', fontSize: '0.88rem', opacity: bloqueado ? 0.55 : 1 }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <input type="checkbox" checked={!bloqueado && activos.includes(mod)} disabled={!privKey || bloqueado} onChange={() => toggleModulo(mod)} />
                        <strong>{mod}</strong>
                        {bloqueado && <span className="muted" style={{ fontSize: '0.72rem' }}>(bloqueado)</span>}
                      </label>
                      {mod === 'Incidencias' && (
                        <p className="muted" style={{ margin: '0.2rem 0 0 1.45rem', fontSize: '0.78rem', lineHeight: 1.35 }}>
                          {DESCRIPCION_MODULO_INCIDENCIAS} Configure el detalle en <strong>Incidencias — acciones</strong> más abajo.
                        </p>
                      )}
                      {mod === 'Productos' && (
                        <p className="muted" style={{ margin: '0.2rem 0 0 1.45rem', fontSize: '0.78rem', lineHeight: 1.35 }}>
                          {DESCRIPCION_MODULO_PRODUCTOS}
                        </p>
                      )}
                      {mod === 'Checador' && (
                        <p className="muted" style={{ margin: '0.2rem 0 0 1.45rem', fontSize: '0.78rem', lineHeight: 1.35 }}>
                          {DESCRIPCION_MODULO_CHECADOR}
                        </p>
                      )}
                    </div>
                    );
                  })}
                </div>
                {privKey && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.5rem' }}>
                    <button type="button" className="btn btn-ghost" style={{ padding: '0.3rem 0.55rem', fontSize: '0.78rem' }} onClick={marcarSoloCortes}>
                      Marcar cortes (Virtual, Abarrotes, Garage)
                    </button>
                  </div>
                )}

                <div
                  style={{
                    marginTop: '1rem',
                    padding: '0.85rem',
                    borderRadius: '10px',
                    background: 'rgba(124,58,237,0.06)',
                    border: '1px solid rgba(124,58,237,0.25)',
                    borderLeft: '4px solid #7c3aed',
                  }}
                >
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
                    <h4 style={{ margin: 0, fontSize: '0.95rem', color: '#7c3aed', flex: '1 1 160px' }}>Contabilidad</h4>
                    {privKey && (
                      <span className="badge" style={{ fontSize: '0.72rem' }}>
                        {subActivos.length} / {SUBMODULOS_CONTABILIDAD.length} submódulos
                      </span>
                    )}
                  </div>
                  <p className="muted" style={{ margin: '0 0 0.65rem', fontSize: '0.82rem' }}>
                    Contabilidad es <strong>exclusivo de Administrador</strong>.
                    No aplica a Cajero, Repartidor, Técnico, Mantenimiento, Auditor, Supervisor ni Gerente
                    (aunque se marque aquí, el sistema lo bloquea).
                    El cajero conserva <strong>Cobranza</strong> suelta en el menú. Subcomandos del Panel RT: Acciones especiales abajo.
                  </p>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.9rem', fontWeight: 600, marginBottom: '0.5rem' }}>
                    <input
                      type="checkbox"
                      checked={todosSub}
                      disabled={!privKey}
                      onChange={() => toggleTodosContabilidad(!todosSub)}
                    />
                    Todos los submódulos de Contabilidad
                  </label>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '0.35rem', paddingLeft: '1.25rem' }}>
                    {SUBMODULOS_CONTABILIDAD.map((mod) => {
                      const bloqueado = moduloBloqueadoDuro(mod);
                      return (
                      <label key={mod} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.88rem', opacity: bloqueado ? 0.55 : 1 }}>
                        <input type="checkbox" checked={!bloqueado && activos.includes(mod)} disabled={!privKey || bloqueado} onChange={() => toggleModulo(mod)} />
                        {mod}{bloqueado ? ' (bloqueado)' : ''}
                      </label>
                      );
                    })}
                  </div>
                  {privKey && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.65rem' }}>
                      <button type="button" className="btn btn-ghost" style={{ padding: '0.3rem 0.55rem', fontSize: '0.78rem' }} onClick={() => toggleTodosContabilidad(true)}>
                        Marcar todos
                      </button>
                      <button type="button" className="btn btn-ghost" style={{ padding: '0.3rem 0.55rem', fontSize: '0.78rem' }} onClick={() => toggleTodosContabilidad(false)}>
                        Quitar todos
                      </button>
                    </div>
                  )}
                  {privKey && !algunoSub && (
                    <p className="muted" style={{ margin: '0.5rem 0 0', fontSize: '0.8rem', color: 'var(--brand-red)' }}>
                      Sin submódulos activos: el menú Contabilidad no se mostrará para este {privModo === 'usuario' ? 'usuario' : 'rol'}.
                    </p>
                  )}
                </div>

                <div
                  style={{
                    marginTop: '0.85rem',
                    padding: '0.75rem 0.85rem',
                    borderRadius: 10,
                    background: 'rgba(22,163,74,0.06)',
                    border: '1px solid rgba(22,163,74,0.25)',
                    borderLeft: '4px solid #16a34a',
                  }}
                >
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
                    <h4 style={{ margin: 0, fontSize: '0.95rem', color: '#16a34a', flex: '1 1 160px' }}>Estadísticas</h4>
                    {privKey && (
                      <span className="badge" style={{ fontSize: '0.72rem' }}>
                        {subEstActivos.length} / {SUBMODULOS_ESTADISTICAS.length} áreas
                      </span>
                    )}
                  </div>
                  <p className="muted" style={{ margin: '0 0 0.65rem', fontSize: '0.82rem' }}>
                    Tres tableros separados: <strong>Abarrotes</strong>, <strong>Virtual</strong> y <strong>Garage</strong>.
                  </p>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.9rem', fontWeight: 600, marginBottom: '0.5rem' }}>
                    <input
                      type="checkbox"
                      checked={todosSubEst}
                      disabled={!privKey}
                      onChange={() => toggleTodosEstadisticas(!todosSubEst)}
                    />
                    Todas las áreas de Estadísticas
                  </label>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '0.35rem', paddingLeft: '1.25rem' }}>
                    {SUBMODULOS_ESTADISTICAS.map((mod) => {
                      const bloqueado = moduloBloqueadoDuro(mod);
                      return (
                      <label key={mod} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.88rem', opacity: bloqueado ? 0.55 : 1 }}>
                        <input type="checkbox" checked={!bloqueado && activos.includes(mod)} disabled={!privKey || bloqueado} onChange={() => toggleModulo(mod)} />
                        {mod}{bloqueado ? ' (bloqueado)' : ''}
                      </label>
                      );
                    })}
                  </div>
                  {privKey && !algunoSubEst && (
                    <p className="muted" style={{ margin: '0.5rem 0 0', fontSize: '0.8rem', color: 'var(--brand-red)' }}>
                      Sin áreas activas: el menú Estadísticas no se mostrará.
                    </p>
                  )}
                </div>

                <div style={{ marginTop: '1rem', paddingTop: '0.75rem', borderTop: '1px solid var(--border)' }}>
                  <h4 style={{ margin: '0 0 0.5rem', fontSize: '0.95rem', color: 'var(--brand-blue)' }}>Panel RT — acciones especiales</h4>
                  <p className="muted" style={{ margin: '0 0 0.5rem', fontSize: '0.82rem' }}>
                    Recolección en cortes y cada subcomando del Panel RT (reporte, servicios, recolectores, etc.). El administrador siempre tiene acceso.
                  </p>
                  {ACCIONES_PRIVILEGIO_PANEL_RT.map((acc) => {
                    const checked = privKey ? leerAccionPrivilegio(acc.id, privModo, privKey) : false;
                    return (
                      <label key={acc.id} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.88rem', marginBottom: '0.35rem' }}>
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={!privKey}
                          onChange={(e) => {
                            if (!privKey) return;
                            const next = guardarAccionPrivilegio(acc.id, privModo, privKey, e.target.checked);
                            aplicarAccionYSubir(next);
                          }}
                        />
                        {acc.label}
                      </label>
                    );
                  })}
                </div>

                <div
                  style={{
                    marginTop: '1rem',
                    padding: '0.85rem',
                    borderRadius: '10px',
                    background: 'rgba(15,118,110,0.06)',
                    border: '1px solid rgba(15,118,110,0.22)',
                    borderLeft: '4px solid #0f766e',
                  }}
                >
                  <h4 style={{ margin: '0 0 0.5rem', fontSize: '0.95rem', color: '#0f766e' }}>Venta en Ruta — panel del repartidor</h4>
                  <p className="muted" style={{ margin: '0 0 0.65rem', fontSize: '0.82rem' }}>
                    Qué ve cada rol en el hub de <strong>Venta en Ruta</strong> (POS, preinventario, carga, corte, etc.).
                    El <strong>administrador</strong> siempre tiene todo. Marca o desmarca para otorgar o quitar al rol / empleado
                    (el checkbox manda sobre el default: Repartidor → POS + preinventario; Cajero → créditos; Gerente → hub;
                    «Limpiar consultas» solo Admin por defecto — otórgalo aquí si alguien más lo necesita).
                  </p>
                  {ACCIONES_VENTA_RUTA_PRIVILEGIO.map((acc) => {
                    const uidPriv = privModo === 'usuario' ? privKey : null;
                    const checked = privKey ? tieneAccionVentaRuta(acc.id, rolBase, uidPriv, privilegios) : false;
                    const esDefecto = privKey && (ACCIONES_DEFAULT_VENTA_RUTA_POR_ROL[normalizarRol(rolBase)] || []).includes(acc.id);
                    const explicito = privKey ? leerAccionPrivilegio(acc.id, privModo, privKey) : false;
                    return (
                      <div key={acc.id} style={{ marginBottom: '0.5rem' }}>
                        <label style={{ display: 'flex', alignItems: 'flex-start', gap: '0.4rem', fontSize: '0.88rem' }}>
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={!privKey}
                            style={{ marginTop: '0.2rem' }}
                            onChange={(e) => {
                              if (!privKey) return;
                              const next = guardarAccionPrivilegioExplicit(acc.id, privModo, privKey, e.target.checked);
                              aplicarAccionYSubir(next);
                            }}
                          />
                          <span>
                            <strong>{acc.label}</strong>
                            {esDefecto && !explicito && checked && (
                              <span className="muted" style={{ marginLeft: '0.35rem', fontSize: '0.72rem' }}>(por defecto del rol)</span>
                            )}
                            <div className="muted" style={{ fontSize: '0.78rem', marginTop: '0.15rem', lineHeight: 1.35 }}>{acc.desc}</div>
                          </span>
                        </label>
                      </div>
                    );
                  })}
                </div>

                <div
                  style={{
                    marginTop: '1rem',
                    padding: '0.85rem',
                    borderRadius: '10px',
                    background: 'rgba(25,118,210,0.06)',
                    border: '1px solid rgba(25,118,210,0.22)',
                    borderLeft: '4px solid var(--brand-blue)',
                  }}
                >
                  <h4 style={{ margin: '0 0 0.5rem', fontSize: '0.95rem', color: 'var(--brand-blue)' }}>Productos — menú ⋮</h4>
                  <p className="muted" style={{ margin: '0 0 0.65rem', fontSize: '0.82rem' }}>
                    Cada opción del menú de tres puntos en <strong>Productos</strong> (ajuste, traspasos, negativos, precios, etc.).
                    El administrador siempre tiene acceso. <strong>Auditor</strong> ve inventario negativo por defecto.
                    Marca o desmarca para otorgar o quitar al rol / empleado.
                  </p>
                  {ACCIONES_PRODUCTOS_PRIVILEGIO.map((acc) => {
                    const uidPriv = privModo === 'usuario' ? privKey : null;
                    const checked = privKey ? tieneAccionProducto(acc.id, rolBase, uidPriv, privilegios) : false;
                    const esDefecto = privKey && (ACCIONES_DEFAULT_PRODUCTOS_POR_ROL[normalizarRol(rolBase)] || []).includes(acc.id);
                    const explicito = privKey ? leerAccionPrivilegio(acc.id, privModo, privKey) : false;
                    return (
                      <div key={acc.id} style={{ marginBottom: '0.5rem' }}>
                        <label style={{ display: 'flex', alignItems: 'flex-start', gap: '0.4rem', fontSize: '0.88rem' }}>
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={!privKey}
                            style={{ marginTop: '0.2rem' }}
                            onChange={(e) => {
                              if (!privKey) return;
                              const next = guardarAccionPrivilegioExplicit(acc.id, privModo, privKey, e.target.checked);
                              aplicarAccionYSubir(next);
                            }}
                          />
                          <span>
                            <strong>{acc.label}</strong>
                            {esDefecto && !explicito && checked && (
                              <span className="muted" style={{ marginLeft: '0.35rem', fontSize: '0.72rem' }}>(por defecto del rol)</span>
                            )}
                            <div className="muted" style={{ fontSize: '0.78rem', marginTop: '0.15rem', lineHeight: 1.35 }}>{acc.desc}</div>
                          </span>
                        </label>
                      </div>
                    );
                  })}
                </div>

                <div
                  style={{
                    marginTop: '1rem',
                    padding: '0.85rem',
                    borderRadius: '10px',
                    background: 'rgba(196,127,21,0.08)',
                    border: '1px solid rgba(196,127,21,0.28)',
                    borderLeft: '4px solid var(--brand-gold)',
                  }}
                >
                  <h4 style={{ margin: '0 0 0.5rem', fontSize: '0.95rem', color: 'var(--brand-gold-dark)' }}>Checador — Plan horario</h4>
                  <p className="muted" style={{ margin: '0 0 0.65rem', fontSize: '0.82rem' }}>
                    Calendario semanal de todas las tiendas (turnos, descansos, colores y cubre turnos).
                    El <strong>administrador</strong> siempre lo ve. Marca el privilegio para Gerente u otros roles / empleados.
                  </p>
                  {ACCIONES_CHECADOR_PRIVILEGIO.map((acc) => {
                    const uidPriv = privModo === 'usuario' ? privKey : null;
                    const checked = privKey ? tieneAccionPlanHorario(rolBase, uidPriv, privilegios) : false;
                    const esDefecto = privKey && (ACCIONES_DEFAULT_CHECADOR_POR_ROL[normalizarRol(rolBase)] || []).includes(acc.id);
                    const explicito = privKey ? leerAccionPrivilegio(acc.id, privModo, privKey) : false;
                    return (
                      <div key={acc.id} style={{ marginBottom: '0.5rem' }}>
                        <label style={{ display: 'flex', alignItems: 'flex-start', gap: '0.4rem', fontSize: '0.88rem' }}>
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={!privKey}
                            style={{ marginTop: '0.2rem' }}
                            onChange={(e) => {
                              if (!privKey) return;
                              const next = guardarAccionPrivilegioExplicit(acc.id, privModo, privKey, e.target.checked);
                              aplicarAccionYSubir(next);
                            }}
                          />
                          <span>
                            <strong>{acc.label}</strong>
                            {esDefecto && !explicito && checked && (
                              <span className="muted" style={{ marginLeft: '0.35rem', fontSize: '0.72rem' }}>(por defecto del rol)</span>
                            )}
                            <div className="muted" style={{ fontSize: '0.78rem', marginTop: '0.15rem', lineHeight: 1.35 }}>{acc.desc}</div>
                          </span>
                        </label>
                      </div>
                    );
                  })}
                </div>

                <div
                  style={{
                    marginTop: '1rem',
                    padding: '0.85rem',
                    borderRadius: '10px',
                    background: 'rgba(15,118,110,0.06)',
                    border: '1px solid rgba(15,118,110,0.22)',
                    borderLeft: '4px solid #0f766e',
                  }}
                >
                  <h4 style={{ margin: '0 0 0.5rem', fontSize: '0.95rem', color: '#0f766e' }}>Consultas — Cuadre de piezas</h4>
                  <p className="muted" style={{ margin: '0 0 0.65rem', fontSize: '0.82rem' }}>
                    Baja del piso las piezas vendidas que el inventario no descontó.
                    El administrador siempre puede. Luz Elena también.
                    Márcalo aquí para dárselo a otro rol o empleado.
                  </p>
                  {ACCIONES_CUADRE_PRIVILEGIO.map((acc) => {
                    const usuarioPriv = privModo === 'usuario'
                      ? usuariosTurno.find((u) => String(u.id) === String(privKey))
                      : null;
                    const sujeto = privModo === 'usuario'
                      ? { id: privKey, nombre: usuarioPriv?.nombre, rol: rolBase }
                      : { rol: rolBase };
                    const checked = privKey ? puedeAjustarCuadre(sujeto, privilegios) : false;
                    const porLuz = Boolean(usuarioPriv && esLuzElenaCuadre(sujeto) && !leerAccionPrivilegio(acc.id, privModo, privKey));
                    return (
                      <div key={acc.id} style={{ marginBottom: '0.5rem' }}>
                        <label style={{ display: 'flex', alignItems: 'flex-start', gap: '0.4rem', fontSize: '0.88rem' }}>
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={!privKey}
                            style={{ marginTop: '0.2rem' }}
                            onChange={(e) => {
                              if (!privKey) return;
                              const next = guardarAccionPrivilegioExplicit(acc.id, privModo, privKey, e.target.checked);
                              aplicarAccionYSubir(next);
                            }}
                          />
                          <span>
                            <strong>{acc.label}</strong>
                            {porLuz && checked && (
                              <span className="muted" style={{ marginLeft: '0.35rem', fontSize: '0.72rem' }}>(Luz Elena)</span>
                            )}
                            <div className="muted" style={{ fontSize: '0.78rem', marginTop: '0.15rem', lineHeight: 1.35 }}>{acc.desc}</div>
                          </span>
                        </label>
                      </div>
                    );
                  })}
                </div>

                <div
                  style={{
                    marginTop: '1rem',
                    padding: '0.85rem',
                    borderRadius: '10px',
                    background: 'rgba(220,38,38,0.05)',
                    border: '1px solid rgba(220,38,38,0.2)',
                    borderLeft: '4px solid var(--danger)',
                  }}
                >
                  <h4 style={{ margin: '0 0 0.5rem', fontSize: '0.95rem', color: 'var(--danger)' }}>Incidencias — acciones (central MAIN y campo)</h4>
                  <p className="muted" style={{ margin: '0 0 0.65rem', fontSize: '0.82rem' }}>
                    Definen si el rol solo <strong>reporta</strong> fallas o también <strong>atiende y resuelve</strong> incidencias.
                    Personal de <strong>central MAIN</strong> suele necesitar ver todas las sucursales y resolver cualquier reporte.
                    <strong> Auditor</strong>, <strong>Técnico</strong> y <strong>Repartidor</strong> tienen por defecto gestión completa de incidencias y pueden cambiar de tienda en MAIN.
                  </p>
                  {privKey && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        style={{ padding: '0.3rem 0.55rem', fontSize: '0.78rem' }}
                        onClick={() => {
                          let data = privilegios;
                          for (const id of PRESET_INCIDENCIAS_CENTRAL_MAIN) {
                            data = guardarAccionPrivilegio(id, privModo, privKey, true);
                          }
                          if (!activos.includes('Incidencias')) {
                            const actual = modulosEnEdicionPrivilegios({ privilegios: data, store, key: privKey, defaults: baseModulos });
                            data = { ...data, [store]: { ...data[store], [privKey]: normalizarListaModulos([...actual, 'Incidencias']) } };
                            guardarPrivilegiosLocal(data);
                          }
                          setPrivilegios(data);
                          void guardarPrivilegiosYSubir(data);
                        }}
                      >
                        Preset: Central MAIN (gestión completa)
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        style={{ padding: '0.3rem 0.55rem', fontSize: '0.78rem' }}
                        onClick={() => {
                          let data = privilegios;
                          for (const id of PRESET_INCIDENCIAS_CAMPO) {
                            data = guardarAccionPrivilegio(id, privModo, privKey, true);
                          }
                          if (!activos.includes('Incidencias')) {
                            const actual = modulosEnEdicionPrivilegios({ privilegios: data, store, key: privKey, defaults: baseModulos });
                            data = { ...data, [store]: { ...data[store], [privKey]: normalizarListaModulos([...actual, 'Incidencias']) } };
                            guardarPrivilegiosLocal(data);
                          }
                          setPrivilegios(data);
                          void guardarPrivilegiosYSubir(data);
                        }}
                      >
                        Preset: Campo (resolver asignadas)
                      </button>
                    </div>
                  )}
                  {ACCIONES_INCIDENCIAS_PRIVILEGIO.map((acc) => {
                    const checked = privKey ? tieneAccionIncidencia(acc.id, rolBase, privModo === 'usuario' ? privKey : null) : false;
                    const esDefecto = privKey && (ACCIONES_DEFAULT_INCIDENCIAS_POR_ROL[normalizarRol(rolBase)] || []).includes(acc.id);
                    return (
                      <div key={acc.id} style={{ marginBottom: '0.55rem' }}>
                        <label style={{ display: 'flex', alignItems: 'flex-start', gap: '0.4rem', fontSize: '0.88rem' }}>
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={!privKey}
                            style={{ marginTop: '0.2rem' }}
                            onChange={(e) => {
                              if (!privKey) return;
                              const next = guardarAccionPrivilegio(acc.id, privModo, privKey, e.target.checked);
                              aplicarAccionYSubir(next);
                            }}
                          />
                          <span>
                            <strong>{acc.label}</strong>
                            {esDefecto && !leerAccionPrivilegio(acc.id, privModo, privKey) && (
                              <span className="muted" style={{ marginLeft: '0.35rem', fontSize: '0.72rem' }}>(por defecto del rol)</span>
                            )}
                            <div className="muted" style={{ fontSize: '0.78rem', marginTop: '0.15rem', lineHeight: 1.35 }}>{acc.desc}</div>
                          </span>
                        </label>
                      </div>
                    );
                  })}
                </div>
              </>
            );
          })()}
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.75rem' }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={privGuardando || (privModo === 'usuario' && !privUserId)}
              onClick={async () => {
                const ok = await guardarPrivilegiosYSubir(privilegios);
                if (ok) alert('Privilegios guardados y sincronizados.');
              }}
            >
              {privGuardando ? 'Guardando…' : 'Sincronizar ahora'}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={privGuardando || (privModo === 'usuario' && !privUserId)}
              onClick={async () => {
                let data;
                if (privModo === 'usuario' && privUserId) {
                  data = limpiarPrivilegiosUsuario(privUserId);
                } else if (privModo === 'rol') {
                  data = limpiarPrivilegiosRol(privRol);
                }
                if (data) {
                  setPrivilegios(data);
                  await guardarPrivilegiosYSubir(data);
                }
                alert('Se restauraron los permisos por defecto para esta selección.');
              }}
            >
              Usar permisos por defecto
            </button>
          </div>
        </div>
      )}

      {panelCfg === 'vales' && esAdmin && (
        <div className="card" style={{ borderTop: '4px solid var(--brand-blue)' }}>
          <h3 style={{ margin: '0 0 0.5rem', color: 'var(--brand-blue)' }}>Vales y préstamos — tiendas autorizadas</h3>
          <p className="muted" style={{ marginTop: 0, fontSize: '0.85rem' }}>
            Solo las tiendas marcadas pueden <strong>generar vales</strong> desde el módulo Vales y Préstamos. Si ninguna está marcada al guardar, se permiten todas.
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '0.35rem', marginTop: '0.75rem' }}>
            {listarSucursalesParaUI().map((t) => {
              const activa = valesTiendas.includes(t);
              return (
                <label key={t} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.88rem' }}>
                  <input
                    type="checkbox"
                    checked={activa}
                    onChange={() => {
                      setValesTiendas((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));
                    }}
                  />
                  {etiquetaTienda(t)}
                </label>
              );
            })}
          </div>
          <button
            type="button"
            className="btn btn-primary"
            style={{ marginTop: '0.75rem' }}
            onClick={() => {
              guardarTiendasValesPermitidas(valesTiendas);
              alert('Tiendas autorizadas para vales guardadas.');
            }}
          >
            Guardar permisos de vales
          </button>

          <hr style={{ margin: '1.25rem 0', border: 0, borderTop: '1px solid var(--border)' }} />
          <h4 style={{ margin: '0 0 0.35rem', color: 'var(--brand-blue)' }}>Horario sin autorización</h4>
          <p className="muted" style={{ marginTop: 0, fontSize: '0.85rem' }}>
            Hasta esta hora inclusive (Sonora), gasolina / herramienta / accesorios se registran <strong>sin autorización</strong> de admin.
            Después de esa hora el admin debe aprobar. Consumo siempre requiere admin.
            Por defecto: {HORA_LIMITE_VALE_DEFAULT_ETIQUETA}. Intervalos de 15 min (ej. 10:15, 10:30, 10:45).
            Se sincroniza a <strong>todas las cajas</strong> al guardar (nube).
          </p>
          <label className="muted" style={{ display: 'inline-block', marginTop: '0.5rem' }}>
            Hora límite
            <select
              className="select"
              style={{ display: 'block', marginTop: '0.35rem', minWidth: 120 }}
              value={horaLimiteValeCfg}
              onChange={(e) => setHoraLimiteValeCfg(e.target.value)}
            >
              {opcionesHoraLimiteValeCuartos().map((o) => (
                <option key={o.etiqueta} value={o.etiqueta}>{o.etiqueta}</option>
              ))}
            </select>
          </label>
          <div style={{ marginTop: '0.65rem' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={async () => {
                const res = await aplicarHoraLimiteValeNube(supabase, horaLimiteValeCfg);
                if (!res.ok) {
                  alert(res.error || 'No se pudo guardar.');
                  return;
                }
                setHoraLimiteValeCfg(res.cfg.etiqueta);
                if (res.soloLocal || res.aviso) {
                  alert(
                    `Hora límite ${res.cfg.etiqueta} guardada en ESTE equipo.\n\n`
                    + `${res.aviso || 'Para sincronizar todas las cajas ejecuta supabase/fix_hora_limite_vale.sql y vuelve a Guardar.'}`,
                  );
                  return;
                }
                alert(
                  `Hora límite sincronizada: hasta las ${res.cfg.etiqueta} inclusive sin autorización (todas las cajas).\n`
                  + 'Las demás cajas la tomarán al iniciar sesión o al recargar.',
                );
              }}
            >
              Guardar hora límite (todas las cajas)
            </button>
          </div>
        </div>
      )}

      {panelCfg === 'costo_precio_ruta' && esAdmin && (
        <div className="card" style={{ borderTop: '4px solid #0d9488' }}>
          <h3 style={{ margin: '0 0 0.5rem', color: '#0d9488' }}>Costo de compra · Precio Venta en Ruta</h3>
          <p className="muted" style={{ marginTop: 0, fontSize: '0.85rem' }}>
            El <em>Precio Venta en Ruta</em> es lo que <strong>CEDIS / Smoking cobran por el cigarro</strong>
            {' '}a la tienda (Marlboro y Pall Mall <strong>$6</strong>, Smoking <strong>$2.10</strong>).
            Consultas e ingresos usan siempre ese precio — nunca el costo de compra al proveedor ($5.25).
            Captúralo en cada producto; si falta, el sistema aplica la tarifa de la marca.
          </p>
          {!listaProveedoresCfg.length ? (
            <p className="muted" style={{ fontSize: '0.85rem' }}>
              No hay proveedores cargados. Revisa el módulo Proveedores o la conexión a la nube.
              Mientras tanto se usa el default: {PROVEEDORES_COSTO_PRECIO_RUTA_DEFAULT.join(', ')}.
            </p>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '0.35rem', marginTop: '0.75rem' }}>
              {listaProveedoresCfg.map((p) => {
                const nom = String(p.nombre || '').trim();
                if (!nom) return null;
                const activa = proveedoresCostoRuta.some(
                  (x) => String(x).trim().toLowerCase() === nom.toLowerCase(),
                );
                return (
                  <label key={p.id || nom} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.88rem' }}>
                    <input
                      type="checkbox"
                      checked={activa}
                      onChange={() => {
                        setProveedoresCostoRuta((prev) => {
                          const tiene = prev.some((x) => String(x).trim().toLowerCase() === nom.toLowerCase());
                          if (tiene) return prev.filter((x) => String(x).trim().toLowerCase() !== nom.toLowerCase());
                          return [...prev, nom];
                        });
                      }}
                    />
                    {nom}
                  </label>
                );
              })}
            </div>
          )}
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.85rem' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                const saved = guardarProveedoresCostoPrecioRuta(proveedoresCostoRuta);
                setProveedoresCostoRuta(saved);
                alert(
                  saved.length
                    ? `Proveedores con costo = precio ruta:\n• ${saved.join('\n• ')}`
                    : 'Lista vacía: se restaurará Smoking al recargar. Marca al menos uno.',
                );
              }}
            >
              Guardar proveedores
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setProveedoresCostoRuta([...PROVEEDORES_COSTO_PRECIO_RUTA_DEFAULT]);
              }}
            >
              Restaurar default (Smoking)
            </button>
          </div>
        </div>
      )}

      {panelCfg === 'tiendas' && (
      <div className="card" style={{ borderTop: '4px solid var(--brand-gold)' }}>
        <h3 style={{ margin: '0 0 0.5rem', color: 'var(--brand-blue)' }}>Catálogo de tiendas</h3>
        <p className="muted" style={{ marginTop: 0, fontSize: '0.85rem' }}>
          Tiendas base: <strong>MAIN</strong> (central de administración), <strong>FUSION</strong>, <strong>3B2, 3B3, 3B5, 3B6, 3B7, 3B9, 3B10</strong>. Puedes añadir más códigos; se guardan solo en este navegador.
        </p>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.75rem', alignItems: 'flex-end' }}>
          <label className="muted" style={{ flex: '1 1 200px' }}>
            Nueva tienda (código corto)
            <input
              className="input"
              style={{ marginTop: '0.35rem' }}
              value={nuevaTienda}
              onChange={(e) => setNuevaTienda(e.target.value)}
              placeholder="Ej. 3B12 o ALMACEN_NORTE"
              maxLength={32}
            />
          </label>
          <label className="muted" style={{ flex: '0 1 160px' }}>
            Día de inventario
            <select
              className="select"
              style={{ marginTop: '0.35rem', width: '100%' }}
              value={diaNuevaTienda}
              onChange={(e) => setDiaNuevaTienda(Number(e.target.value))}
            >
              {DIAS_INVENTARIO.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="btn btn-primary" onClick={agregar}>
            Agregar tienda
          </button>
        </div>
        {extras.length > 0 && (
          <div className="table-wrap" style={{ marginTop: '1rem' }}>
            <table className="data">
              <thead>
                <tr>
                  <th>Código</th>
                  <th>Etiqueta</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {extras.map((c) => (
                  <tr key={c}>
                    <td>{c}</td>
                    <td>{etiquetaTienda(c)}</td>
                    <td>
                      <button type="button" className="btn btn-danger" style={{ padding: '0.25rem 0.45rem', fontSize: '0.75rem' }} onClick={() => quitar(c)}>
                        Quitar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      )}

      {panelCfg === 'calendario' && (
      <div className="card" style={{ borderTop: '4px solid var(--brand-red)' }}>
        <h3 style={{ margin: '0 0 0.5rem', color: 'var(--brand-blue)' }}>Calendario de inventarios semanales</h3>
        <p className="muted" style={{ marginTop: 0, fontSize: '0.85rem' }}>
          Cada sucursal tiene un día fijo. La proyección de faltante en Inicio acumula desde ese día hasta el próximo inventario.
          Base: 3B5 lun · 3B2 mar · FUSION jue · 3B6/3B7 vie · 3B9/3B10 sáb. Puedes cambiar el día o asignar una tienda nueva.
        </p>
        <div className="table-wrap" style={{ marginTop: '0.75rem' }}>
          <table className="data">
            <thead>
              <tr>
                <th>Sucursal</th>
                <th>Día de inventario</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {listarCalendarioInventarioUI().map((row) => (
                <tr key={`${row.codigo}-${calendarioInvTick}`}>
                  <td>
                    {etiquetaTienda(row.codigo)}
                    {!row.esBase && <span className="muted" style={{ marginLeft: '0.35rem', fontSize: '0.75rem' }}>(extra)</span>}
                  </td>
                  <td>
                    <select
                      className="select"
                      value={row.dia == null ? '' : row.dia}
                      onChange={(e) => {
                        const v = e.target.value;
                        if (v === '') return;
                        const r = asignarDiaInventarioSucursal(row.codigo, Number(v));
                        if (!r.ok) alert(r.error);
                        else setCalendarioInvTick((n) => n + 1);
                      }}
                    >
                      {row.dia == null && <option value="">Sin día…</option>}
                      {DIAS_INVENTARIO.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    {!row.esBase && (
                      <button
                        type="button"
                        className="btn btn-ghost"
                        style={{ padding: '0.25rem 0.45rem', fontSize: '0.75rem' }}
                        onClick={() => {
                          quitarDiaInventarioOverride(row.codigo);
                          setCalendarioInvTick((n) => n + 1);
                        }}
                      >
                        Quitar día
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {panelCfg === 'pin_cubre' && esAdmin && (
        <div className="card" style={{ borderTop: '4px solid var(--brand-gold)' }}>
          <h3 style={{ margin: '0 0 0.5rem', color: 'var(--brand-blue)' }}>PIN de cubre turno</h3>
          <p className="muted" style={{ marginTop: 0, fontSize: '0.85rem' }}>
            Un <strong>PIN universal por sucursal</strong> para quien cubre turno sin usuario propio. Al usarlo, el POS y el
            checador exigen <strong>nombre y apellido + teléfono</strong> (permisos de <strong>cajero</strong>, sin vincular equipo).
            Debe ser distinto de los PIN personales de esa tienda. Vacío = desactivado.
            El PIN <strong>solo se guarda en la nube</strong> (no en el navegador) para que funcione igual en todas las cajas.
            Hay que usarlo en la <strong>misma tienda</strong> donde lo configuraste (p. ej. PIN de 3B3 solo en la caja 3B3).
            No usa «Liberar equipo» porque el cubre turno no queda ligado a la caja.
          </p>
          {pinsCubreAvisoNube && (
            <p className="muted" style={{ margin: '0 0 0.5rem', fontSize: '0.82rem', color: 'var(--brand-gold)' }}>
              {pinsCubreAvisoNube}
            </p>
          )}
          {pinsCubreCargando ? (
            <p className="muted">Cargando PIN desde la nube…</p>
          ) : (
            <div className="table-wrap" style={{ marginTop: '0.75rem' }}>
              <table className="data">
                <thead>
                  <tr>
                    <th>Tienda</th>
                    <th>PIN cubre turno</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {listarSucursalesParaUI().map((t) => (
                    <tr key={t}>
                      <td>{etiquetaTienda(t)}</td>
                      <td>
                        {pinCubreEnEdicion === t ? (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', alignItems: 'center' }}>
                            <InputPin
                              value={nuevoPinCubreDraft}
                              onChange={(e) => setNuevoPinCubreDraft(e.target.value)}
                              placeholder="Nuevo PIN o vacío"
                              autoComplete="off"
                              name={`pin-cubre-edit-${t}`}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') void guardarPinCubreYSubir(t, nuevoPinCubreDraft);
                              }}
                              style={{ width: '160px', fontSize: '0.95rem', letterSpacing: '0.1em', marginBottom: 0 }}
                              disabled={pinsCubreGuardando === t}
                            />
                            <button
                              type="button"
                              className="btn btn-primary"
                              style={{ padding: '0.35rem 0.5rem', fontSize: '0.8rem' }}
                              disabled={Boolean(pinsCubreGuardando)}
                              onClick={() => void guardarPinCubreYSubir(t, nuevoPinCubreDraft)}
                            >
                              {pinsCubreGuardando === t ? 'Guardando…' : 'Guardar'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost"
                              style={{ padding: '0.35rem 0.5rem', fontSize: '0.8rem' }}
                              disabled={pinsCubreGuardando === t}
                              onClick={() => {
                                setPinCubreEnEdicion(null);
                                setNuevoPinCubreDraft('');
                              }}
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <span
                            style={{
                              fontFamily: 'ui-monospace, monospace',
                              letterSpacing: pinsCubreVisibles.has(t) ? '0.05em' : '0.15em',
                            }}
                          >
                            {pinsCubreTurno[t]
                              ? pinsCubreVisibles.has(t)
                                ? pinsCubreTurno[t]
                                : '••••'
                              : 'Sin PIN'}
                          </span>
                        )}
                      </td>
                      <td>
                        {pinCubreEnEdicion !== t && (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', justifyContent: 'flex-end' }}>
                            <button
                              type="button"
                              className="btn btn-gold"
                              style={{ padding: '0.35rem 0.5rem', fontSize: '0.8rem' }}
                              onClick={() => togglePinCubreVisible(t)}
                              disabled={pinsCubreGuardando === t || !pinsCubreTurno[t]}
                            >
                              {pinsCubreVisibles.has(t) ? 'Ocultar' : 'Ver PIN'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-primary"
                              style={{ padding: '0.35rem 0.5rem', fontSize: '0.8rem' }}
                              disabled={Boolean(pinsCubreGuardando)}
                              onClick={() => {
                                setPinCubreEnEdicion(t);
                                setNuevoPinCubreDraft(pinsCubreTurno[t] || '');
                              }}
                            >
                              Cambiar PIN
                            </button>
                            {pinsCubreTurno[t] && (
                              <button
                                type="button"
                                className="btn btn-danger"
                                style={{ padding: '0.35rem 0.5rem', fontSize: '0.8rem' }}
                                disabled={Boolean(pinsCubreGuardando)}
                                onClick={() => {
                                  if (
                                    confirm(
                                      `¿Desactivar el PIN de cubre turno de ${etiquetaTienda(t)}? Quedará vacío hasta que configures uno nuevo.`,
                                    )
                                  ) {
                                    void guardarPinCubreYSubir(t, '');
                                  }
                                }}
                              >
                                Desactivar
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {pinCubreTurnoActivo(sucursal) && (
            <p className="muted" style={{ margin: '0.65rem 0 0', fontSize: '0.82rem' }}>
              Esta tienda ({etiquetaTienda(sucursal)}) tiene PIN de cubre turno activo en la nube.
            </p>
          )}
        </div>
      )}

      {panelCfg === 'pin_socio_3b' && esAdmin && (
        <div className="card" style={{ borderTop: '4px solid #1d4ed8' }}>
          <h3 style={{ margin: '0 0 0.5rem', color: '#1d4ed8' }}>PIN Socio 3B</h3>
          <p className="muted" style={{ marginTop: 0, fontSize: '0.85rem' }}>
            PIN de acceso por socio (Contabilidad → Socio 3B). Entran al POS con ese PIN (en MAIN), ven solo sus cortes
            Virtual y Garage. <strong>No van a nómina ni RH</strong>. Vacío = sin acceso.
          </p>
          {socios3bAviso ? (
            <p className="muted" style={{ margin: '0 0 0.5rem', fontSize: '0.82rem', color: 'var(--brand-gold)' }}>
              {socios3bAviso}
            </p>
          ) : null}
          {socios3bCargando ? (
            <p className="muted">Cargando socios…</p>
          ) : !socios3b.length ? (
            <p className="muted" style={{ margin: 0 }}>
              Aún no hay socios. Créalos en Contabilidad → Socio 3B.
            </p>
          ) : (
            <div className="table-wrap" style={{ marginTop: '0.75rem' }}>
              <table className="data">
                <thead>
                  <tr>
                    <th>Socio</th>
                    <th>Espacio</th>
                    <th>PIN acceso</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {socios3b.map((s) => (
                    <tr key={s.id}>
                      <td>
                        <strong>{s.nombre}</strong>
                        {s.negocio ? <div className="muted" style={{ fontSize: '0.78rem' }}>{s.negocio}</div> : null}
                      </td>
                      <td className="muted" style={{ fontSize: '0.82rem' }}>{codigoSucursalClienteMaquinas(s)}</td>
                      <td>
                        {pinSocioEnEdicion === s.id ? (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', alignItems: 'center' }}>
                            <InputPin
                              value={nuevoPinSocioDraft}
                              onChange={(e) => setNuevoPinSocioDraft(e.target.value)}
                              placeholder="Nuevo PIN o vacío"
                              autoComplete="off"
                              name={`pin-socio-edit-${s.id}`}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') void guardarPinSocio3b(s.id, nuevoPinSocioDraft);
                              }}
                              style={{ width: '160px', fontSize: '0.95rem', letterSpacing: '0.1em', marginBottom: 0 }}
                              disabled={pinsSocioGuardando === s.id}
                            />
                            <button
                              type="button"
                              className="btn btn-primary"
                              style={{ padding: '0.35rem 0.55rem', fontSize: '0.8rem' }}
                              disabled={Boolean(pinsSocioGuardando)}
                              onClick={() => void guardarPinSocio3b(s.id, nuevoPinSocioDraft)}
                            >
                              {pinsSocioGuardando === s.id ? 'Guardando…' : 'Guardar'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost"
                              style={{ padding: '0.35rem 0.55rem', fontSize: '0.8rem' }}
                              disabled={pinsSocioGuardando === s.id}
                              onClick={() => { setPinSocioEnEdicion(null); setNuevoPinSocioDraft(''); }}
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <span
                            style={{
                              fontFamily: 'ui-monospace, monospace',
                              letterSpacing: pinsSocioVisibles.has(s.id) ? '0.05em' : '0.15em',
                            }}
                          >
                            {s.pin_acceso
                              ? pinsSocioVisibles.has(s.id)
                                ? s.pin_acceso
                                : '••••••'
                              : '—'}
                          </span>
                        )}
                      </td>
                      <td>
                        {pinSocioEnEdicion !== s.id ? (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                            <button
                              type="button"
                              className="btn btn-gold"
                              style={{ padding: '0.35rem 0.5rem', fontSize: '0.8rem' }}
                              onClick={() => {
                                setPinsSocioVisibles((prev) => {
                                  const n = new Set(prev);
                                  if (n.has(s.id)) n.delete(s.id);
                                  else n.add(s.id);
                                  return n;
                                });
                              }}
                              disabled={!s.pin_acceso}
                            >
                              {pinsSocioVisibles.has(s.id) ? 'Ocultar' : 'Ver PIN'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost"
                              style={{ padding: '0.35rem 0.5rem', fontSize: '0.8rem' }}
                              onClick={() => {
                                setPinSocioEnEdicion(s.id);
                                setNuevoPinSocioDraft(s.pin_acceso || '');
                              }}
                            >
                              Editar
                            </button>
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {panelCfg === 'turnos' && (
      <div className="card" style={{ borderTop: '4px solid var(--brand-blue)' }}>
        <h3 style={{ margin: '0 0 0.5rem', color: 'var(--brand-blue)' }}>Turnos de caja por tienda</h3>
        <p className="muted" style={{ marginTop: 0, fontSize: '0.85rem' }}>
          Cada sucursal puede tener su propio horario (ej. Fusion 07:00–19:00 y otra tienda 08:00–20:00).
          Los cambios se <strong>sincronizan en la nube</strong> para que el panel admin y la PC de la tienda vean lo mismo.
          Por seguridad solo se permite <strong>un corte por turno</strong> (tienda + fecha + turno).
          {turnoEnCurso && (
            <>
              {' '}
              Turno actual en <strong>{etiquetaTienda(turnosTienda)}</strong>:{' '}
              <span className="badge">{nombreTurnoLegible(turnoEnCurso)}</span>{' '}
              <span className="muted" style={{ fontSize: '0.85rem' }}>
                entrada {turnoEnCurso.hora_inicio} · salida {turnoEnCurso.hora_fin}
              </span>
            </>
          )}
        </p>

        <div style={{ marginTop: '0.85rem', padding: '0.85rem', borderRadius: '10px', background: 'rgba(22,160,133,0.06)', border: '1px solid rgba(22,160,133,0.3)' }}>
          <strong style={{ color: '#0f766e' }}>Tienda a configurar</strong>
          <p className="muted" style={{ margin: '0.35rem 0 0.65rem', fontSize: '0.82rem' }}>
            Elige la sucursal cuyos horarios quieres editar. Al guardar se suben a la nube para esa tienda.
          </p>
          <label className="muted" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            Tienda
            <select
              className="select"
              style={{ minWidth: '160px' }}
              value={turnosTienda}
              onChange={(e) => setTurnosTienda(e.target.value)}
            >
              {listarSucursalesOperativas().map((s) => (
                <option key={s} value={s}>
                  {etiquetaTienda(s)}
                </option>
              ))}
            </select>
          </label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginTop: '0.75rem' }}>
            {listarSucursalesOperativas().map((t) => {
              const activa = turnosTiendasSel.includes(t);
              return (
                <button
                  key={t}
                  type="button"
                  className={activa ? 'btn btn-primary' : 'btn btn-ghost'}
                  style={{ padding: '0.3rem 0.55rem', fontSize: '0.78rem' }}
                  onClick={() =>
                    setTurnosTiendasSel((prev) =>
                      prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t],
                    )
                  }
                  title="Marca para aplicar el mismo horario a varias tiendas al sincronizar"
                >
                  {etiquetaTienda(t)}
                </button>
              );
            })}
            <button
              type="button"
              className="btn btn-ghost"
              style={{ padding: '0.3rem 0.55rem', fontSize: '0.78rem' }}
              onClick={() => setTurnosTiendasSel(listarSucursalesOperativas())}
            >
              Todas
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              style={{ padding: '0.3rem 0.55rem', fontSize: '0.78rem' }}
              onClick={() => setTurnosTiendasSel([])}
            >
              Ninguna
            </button>
          </div>
          <p className="muted" style={{ margin: '0.5rem 0 0', fontSize: '0.78rem' }}>
            Seleccionadas para copiar horario: <strong>{turnosTiendasSel.length || 'solo la tienda del selector'}</strong>
          </p>
          {turnosAvisoNube && (
            <p style={{ margin: '0.5rem 0 0', fontSize: '0.8rem', color: '#b45309' }}>{turnosAvisoNube}</p>
          )}
        </div>

        <div style={{ marginTop: '1rem', padding: '0.85rem', borderRadius: '10px', background: 'rgba(59,105,181,0.06)', border: '1px solid rgba(59,105,181,0.25)' }}>
          <strong style={{ color: 'var(--brand-blue)' }}>Tolerancia de entrada (login)</strong>
          <p className="muted" style={{ margin: '0.35rem 0 0.75rem', fontSize: '0.82rem' }}>
            Solo afecta cuándo puede <strong>entrar al POS</strong>: unos minutos antes de la entrada o después de la salida.
            La <strong>entrega de turno / corte</strong> ya no se cierra por este reloj: el turno saliente queda pendiente
            hasta que se registre el corte (el cajero entrante o un gerente pueden cerrarlo aunque el relevo llegue tarde).
            Si el cajero no puede entrar, un <strong>administrador o gerente</strong> autoriza con PIN en el login
            o desde este panel (válido 8 h en esa tienda, en todas las cajas).
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'flex-end' }}>
            <label className="muted">
              Minutos antes de la entrada
              <input
                type="number"
                min={0}
                max={180}
                className="input"
                style={{ marginTop: '0.35rem', width: '5rem', display: 'block' }}
                value={toleranciaTurnos.minutos_antes}
                disabled={!puedeAsignarTurnoEmpleados}
                onChange={(e) =>
                  setToleranciaTurnos({
                    ...toleranciaTurnos,
                    minutos_antes: e.target.value === '' ? '' : Number(e.target.value),
                  })
                }
              />
            </label>
            <label className="muted">
              Minutos después de la salida
              <input
                type="number"
                min={0}
                max={180}
                className="input"
                style={{ marginTop: '0.35rem', width: '5rem', display: 'block' }}
                value={toleranciaTurnos.minutos_despues_fin}
                disabled={!puedeAsignarTurnoEmpleados}
                onChange={(e) =>
                  setToleranciaTurnos({
                    ...toleranciaTurnos,
                    minutos_despues_fin: e.target.value === '' ? '' : Number(e.target.value),
                  })
                }
              />
            </label>
            {puedeAsignarTurnoEmpleados && (
              <button
                type="button"
                className="btn btn-gold"
                disabled={turnosGuardandoNube}
                onClick={async () => {
                  const guardada = guardarToleranciaTurnos(toleranciaTurnos, turnosTienda);
                  setToleranciaTurnos(leerToleranciaTurnos(turnosTienda));
                  setTurnosGuardandoNube(true);
                  const destinos = (turnosTiendasSel.length ? turnosTiendasSel : [turnosTienda])
                    .map((t) => String(t || '').trim())
                    .filter(Boolean);
                  const up = await aplicarTurnosATiendas(supabase, {
                    paquete: { ...leerPaqueteTurnos(turnosTienda), tolerancia: guardada },
                    tiendas: destinos,
                    // También GLOBAL: las cajas sin fila propia heredan la tolerancia.
                    incluirGlobal: true,
                    tiendaActiva: turnosTienda,
                  });
                  setTurnosGuardandoNube(false);
                  if (!up.ok) {
                    alert(`Tolerancia guardada solo en este equipo.\nNube: ${up.error || 'error'}\nInclúyela al sincronizar horarios.`);
                    return;
                  }
                  alert(
                    `Tolerancia guardada (${guardada.minutos_antes} min antes / ${guardada.minutos_despues_fin} min después) para: ${
                      (up.tiendas || destinos).map(etiquetaTienda).join(', ')
                    }.\nLas cajas la toman al abrir el login (máx. ~1 min).`,
                  );
                }}
              >
                Guardar tolerancia
              </button>
            )}
          </div>
          {turnoEnCurso && (
            <p className="muted" style={{ margin: '0.65rem 0 0', fontSize: '0.78rem' }}>
              Ejemplo {nombreTurnoLegible(turnoEnCurso)}: ventana de login{' '}
              <strong>{turnoConTolerancia(turnoEnCurso, toleranciaTurnos)?.hora_inicio}–{turnoConTolerancia(turnoEnCurso, toleranciaTurnos)?.hora_fin}</strong>
              {' '}(incluye el minuto final).
            </p>
          )}
        </div>

        {puedeAsignarTurnoEmpleados && (
          <div style={{ marginTop: '1rem', padding: '0.85rem', borderRadius: '10px', background: 'rgba(180,83,9,0.06)', border: '1px solid rgba(180,83,9,0.28)' }}>
            <strong style={{ color: '#b45309' }}>Más tiempo / fuera de horario</strong>
            <p className="muted" style={{ margin: '0.35rem 0 0.75rem', fontSize: '0.82rem' }}>
              El empleado pide <strong>Solicitar más tiempo</strong> en el login. Tú recibes la alerta en el celular
              (o aquí si estás en sesión), autorizas con PIN y eliges 2, 4, 6, 8 o 12 horas.
              Abajo solo ves las autorizaciones vigentes de <strong>{etiquetaTienda(turnosTienda)}</strong> para revocarlas.
            </p>
            {authFhAviso ? (
              <p style={{ color: '#c0392b', fontSize: '0.8rem', margin: '0 0 0.5rem' }}>{authFhAviso}</p>
            ) : null}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
              <button type="button" className="btn btn-ghost" onClick={() => cargarAuthFh()} disabled={authFhCargando}>
                Actualizar vigentes
              </button>
            </div>
            {authFhCargando && <p className="muted" style={{ marginTop: '0.5rem', fontSize: '0.8rem' }}>Cargando…</p>}
            {!authFhCargando && authFhLista.length === 0 && !authFhAviso && (
              <p className="muted" style={{ marginTop: '0.5rem', fontSize: '0.8rem' }}>No hay autorizaciones vigentes en esta tienda.</p>
            )}
            {authFhLista.length > 0 && (
              <ul style={{ margin: '0.65rem 0 0', paddingLeft: '1.1rem', fontSize: '0.82rem' }}>
                {authFhLista.map((a) => {
                  const nom = (usuariosTurno || []).find((u) => String(u.id) === String(a.usuario_id))?.nombre || a.usuario_id;
                  const exp = a.expira_en ? new Date(a.expira_en) : null;
                  const restante = exp ? Math.max(0, exp.getTime() - Date.now()) : 0;
                  const h = Math.floor(restante / 3600000);
                  const m = Math.floor((restante % 3600000) / 60000);
                  return (
                    <li key={`${a.usuario_id}|${a.sucursal_id}`} style={{ marginBottom: '0.35rem' }}>
                      <strong>{nom}</strong>
                      {' · por '}
                      {a.admin_nombre || 'admin'}
                      {' · queda '}
                      {h > 0 ? `${h} h ${m} min` : `${m} min`}
                      {' '}
                      <button
                        type="button"
                        className="btn btn-ghost"
                        style={{ padding: '0.1rem 0.35rem', color: 'var(--danger)', fontSize: '0.75rem' }}
                        onClick={async () => {
                          if (!confirm(`¿Revocar autorización de ${nom}?`)) return;
                          const r = await revocarAutorizacionFueraHorarioNube(supabase, a.usuario_id, a.sucursal_id);
                          if (!r.ok) return alert(r.error);
                          await cargarAuthFh();
                        }}
                      >
                        Revocar
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        <div style={{ marginTop: '1rem', padding: '0.85rem', borderRadius: '10px', background: 'var(--surface)', border: '1px solid var(--border)' }}>
          <label className="muted" style={{ display: 'block', fontWeight: 600, marginBottom: '0.5rem' }}>
            Tipo de horario
          </label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
            {TIPOS_HORARIO_LIST.map((t) => (
              <button
                key={t.id}
                type="button"
                className={configHorario.tipo === t.id ? 'btn btn-primary' : 'btn btn-ghost'}
                style={{ padding: '0.45rem 0.75rem', fontSize: '0.85rem' }}
                onClick={() => cambiarTipoHorario(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
          <p className="muted" style={{ margin: '0.5rem 0 0', fontSize: '0.82rem' }}>{metaTipo.descripcion}</p>
          {!esPersonalizado && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', marginTop: '0.75rem', alignItems: 'flex-end' }}>
              <label className="muted">
                Entrada del turno diurno (mañana, p. ej. 07:00 u 08:00)
                <input
                  type="time"
                  className="input"
                  style={{ marginTop: '0.35rem', width: '7rem', display: 'block' }}
                  value={configHorario.inicio}
                  onChange={(e) => setConfigHorario({ ...configHorario, inicio: e.target.value })}
                />
              </label>
              <button type="button" className="btn btn-gold" onClick={aplicarPlantillaConInicio}>
                Calcular turnos {metaTipo.label}
              </button>
              <p className="muted" style={{ margin: 0, fontSize: '0.8rem', flex: '1 1 220px' }}>
                La plantilla pone <strong>diurno</strong> de esa hora + 12 h y <strong>nocturno</strong> el resto.
                No uses 20:00 aquí: eso intercambia día y noche.
              </p>
            </div>
          )}
          {turnosDiurnoNocturnoInvertidos(turnos) && (
            <div
              role="alert"
              style={{
                marginTop: '0.75rem',
                padding: '0.85rem',
                borderRadius: '10px',
                background: 'rgba(185, 28, 28, 0.08)',
                border: '1px solid rgba(185, 28, 28, 0.35)',
              }}
            >
              <strong style={{ color: 'var(--brand-red, #b91c1c)' }}>Diurno y nocturno están intercambiados</strong>
              <p className="muted" style={{ margin: '0.35rem 0 0.65rem', fontSize: '0.85rem' }}>
                El turno diurno debe ser de día (p. ej. 08:00–20:00) y el nocturno de noche (20:00–08:00).
                Como está ahora, un cajero «diurno» solo podría entrar de noche.
              </p>
              <button type="button" className="btn btn-primary" onClick={corregirTurnosInvertidos}>
                Corregir horarios ahora
              </button>
            </div>
          )}
          {esPersonalizado && !esRotacion3 && (
            <div style={{ marginTop: '0.75rem' }}>
              <button type="button" className="btn btn-primary" onClick={configurarRotacion3}>
                Configurar rotación 3 empleados
              </button>
              <p className="muted" style={{ margin: '0.5rem 0 0', fontSize: '0.82rem' }}>
                Recomendado si trabajan 3 personas: Turno 1 (Lun–Vie día), Turno 2 (Mié–Dom noche), Turno 3 (fin de semana día + Lun–Mar noche).
              </p>
            </div>
          )}
          {esRotacion3 && (
            <div style={{ marginTop: '0.75rem', padding: '0.85rem', borderRadius: '10px', background: 'rgba(59,105,181,0.06)', border: '1px solid rgba(59,105,181,0.25)' }}>
              <strong style={{ color: 'var(--brand-blue)' }}>Rotación 3 empleados — ajusta días y descansos</strong>
              <p className="muted" style={{ margin: '0.35rem 0 0.75rem', fontSize: '0.82rem' }}>
                En cada día elige: <strong>Diurno</strong>, <strong>Nocturno</strong> o <strong>Descanso (—)</strong>. Los cambios aplican al instante a empleados con ese turno asignado.
              </p>
              <div style={{ display: 'grid', gap: '0.75rem', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))' }}>
                {patronesRotacion.map((p) => (
                  <div key={p.id} style={{ padding: '0.65rem', borderRadius: '8px', background: 'var(--surface)', border: '1px solid var(--border)' }}>
                    <div style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--brand-blue)' }}>{p.nombre}</div>
                    <div className="muted" style={{ fontSize: '0.78rem', marginBottom: '0.5rem' }}>{p.subtitulo}</div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '0.25rem' }}>
                      {grillaSemanaPatron(p.dias).map(({ dia, turnoId }) => (
                        <label key={dia.id} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.15rem' }}>
                          <span style={{ fontSize: '0.65rem', fontWeight: 600, color: 'var(--muted)' }}>{dia.corto}</span>
                          <select
                            className="select"
                            style={{ padding: '0.15rem', fontSize: '0.68rem', width: '100%', minWidth: 0 }}
                            value={turnoId || ''}
                            onChange={(e) => cambiarDiaPatronRotacion(p.id, dia.id, e.target.value)}
                            title={`${dia.largo} — ${p.nombre}`}
                          >
                            <option value="">—</option>
                            <option value="diurno">D</option>
                            <option value="nocturno">N</option>
                          </select>
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.65rem', alignItems: 'center' }}>
                <button type="button" className="btn btn-ghost" onClick={restaurarPatronesRotacion}>
                  Restaurar patrones recomendados
                </button>
                <span className="muted" style={{ fontSize: '0.78rem' }}>
                  <strong>—</strong> descanso · <strong>D</strong> diurno · <strong>N</strong> nocturno
                </span>
              </div>
            </div>
          )}
        </div>

        <h4 style={{ margin: '1rem 0 0.35rem', color: 'var(--brand-blue)', fontSize: '0.95rem' }}>Entrada y salida por turno</h4>
        <p className="muted" style={{ margin: '0 0 0.5rem', fontSize: '0.82rem' }}>
          Configura la <strong>hora de entrada</strong> y la <strong>hora de salida</strong> de cada turno. El corte de caja usa estos horarios para saber qué turno está activo.
        </p>
        <div className="table-wrap" style={{ marginTop: '0.35rem' }}>
          <table className="data">
            <thead>
              <tr>
                <th>Turno</th>
                <th>Entrada</th>
                <th>Salida</th>
                <th>Duración</th>
                {esPersonalizado && !esRotacion3 && <th />}
              </tr>
            </thead>
            <tbody>
              {turnos.map((t) => (
                <tr key={t.id}>
                  <td>
                    {esPersonalizado && !esRotacion3 ? (
                      <input className="input" style={{ padding: '0.35rem 0.5rem', fontSize: '0.9rem' }} value={t.nombre} onChange={(e) => actualizarCampoTurno(t.id, 'nombre', e.target.value)} />
                    ) : (
                      <strong>{t.nombre}</strong>
                    )}
                  </td>
                  <td>
                    <input
                      type="time"
                      className="input"
                      style={{ padding: '0.35rem 0.5rem', fontSize: '0.9rem', width: '7.5rem' }}
                      value={t.hora_inicio}
                      onChange={(e) => actualizarCampoTurno(t.id, 'hora_inicio', e.target.value)}
                      title={`Entrada — ${t.nombre}`}
                    />
                  </td>
                  <td>
                    <input
                      type="time"
                      className="input"
                      style={{ padding: '0.35rem 0.5rem', fontSize: '0.9rem', width: '7.5rem' }}
                      value={t.hora_fin}
                      onChange={(e) => actualizarCampoTurno(t.id, 'hora_fin', e.target.value)}
                      title={`Salida — ${t.nombre}`}
                    />
                  </td>
                  <td className="muted" style={{ fontSize: '0.85rem', whiteSpace: 'nowrap' }}>
                    {etiquetaDuracionTurno(t)}
                  </td>
                  {esPersonalizado && !esRotacion3 && (
                    <td>
                      <button type="button" className="btn btn-danger" style={{ padding: '0.25rem 0.45rem', fontSize: '0.75rem' }} onClick={() => quitarTurno(t.id)}>
                        Quitar
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.75rem', alignItems: 'center' }}>
          <button
            type="button"
            className="btn btn-gold"
            disabled={turnosGuardandoNube}
            onClick={() =>
              persistirTurnos(turnos, {
                tiendas: turnosTiendasSel.length ? turnosTiendasSel : [turnosTienda],
              })
            }
          >
            {turnosGuardandoNube ? 'Sincronizando…' : 'Guardar y sincronizar'}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={turnosGuardandoNube}
            onClick={() => persistirTurnos(turnos, { soloLocal: true })}
          >
            Solo este equipo
          </button>
          {!esPersonalizado && (
            <button type="button" className="btn btn-ghost" onClick={restaurarTurnosPorDefecto}>
              Restaurar plantilla 8×24
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary"
            disabled={turnosGuardandoNube || !supabase}
            onClick={async () => {
              if (
                !confirm(
                  `¿Aplicar 12×12 (diurno 07:00–19:00 / nocturno 19:00–07:00) a ${
                    turnosTiendasSel.length ? turnosTiendasSel.map(etiquetaTienda).join(', ') : etiquetaTienda(turnosTienda)
                  } y sincronizar en la nube?`,
                )
              ) {
                return;
              }
              const pack = {
                ...plantillaPaquete12x12('07:00'),
                // No resetear tolerancia custom a 30 al aplicar plantilla de horarios.
                tolerancia: leerToleranciaTurnos(turnosTienda),
              };
              const destinos = turnosTiendasSel.length ? turnosTiendasSel : [turnosTienda];
              setTurnosGuardandoNube(true);
              try {
                const up = await aplicarTurnosATiendas(supabase, {
                  paquete: pack,
                  tiendas: destinos,
                  incluirGlobal: true,
                  tiendaActiva: turnosTienda,
                });
                if (!up.ok) {
                  alert(up.error || 'No se pudo sincronizar.');
                  if (up.aviso) setTurnosAvisoNube(up.aviso);
                  return;
                }
                if (up.aviso) setTurnosAvisoNube(up.aviso);
                cargarEstadoTurnosTienda(turnosTienda);
                alert(`12×12 (07–19) aplicado a ${destinos.length} tienda(s) y sincronizado.`);
              } finally {
                setTurnosGuardandoNube(false);
              }
            }}
          >
            Aplicar 12×12 (07–19) y sincronizar
          </button>
        </div>
        {esPersonalizado && !esRotacion3 && (
          <>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.75rem', alignItems: 'flex-end' }}>
              <label className="muted" style={{ flex: '1 1 140px' }}>
                Nuevo turno
                <input className="input" style={{ marginTop: '0.35rem' }} value={nuevoTurnoForm.nombre} onChange={(e) => setNuevoTurnoForm({ ...nuevoTurnoForm, nombre: e.target.value })} placeholder="Ej. Diurno 12 h" />
              </label>
              <label className="muted">
                Entrada
                <input type="time" className="input" style={{ marginTop: '0.35rem', width: '7rem' }} value={nuevoTurnoForm.hora_inicio} onChange={(e) => setNuevoTurnoForm({ ...nuevoTurnoForm, hora_inicio: e.target.value })} />
              </label>
              <label className="muted">
                Salida
                <input type="time" className="input" style={{ marginTop: '0.35rem', width: '7rem' }} value={nuevoTurnoForm.hora_fin} onChange={(e) => setNuevoTurnoForm({ ...nuevoTurnoForm, hora_fin: e.target.value })} />
              </label>
              <button type="button" className="btn btn-primary" onClick={agregarTurno}>
                Agregar turno
              </button>
            </div>
            <div style={{ marginTop: '0.5rem' }}>
              <button type="button" className="btn btn-ghost" onClick={() => cambiarTipoHorario('12x12')}>
                Usar plantilla 12×12
              </button>
            </div>
          </>
        )}

        <h4 style={{ margin: '1.25rem 0 0.5rem', color: 'var(--brand-blue)', fontSize: '1rem' }}>Empleados por turno</h4>
        <p className="muted" style={{ marginTop: 0, fontSize: '0.85rem' }}>
          {esRotacion3
            ? 'Asigna a cada empleado el Turno 1, 2 o 3. Solo puede hacer corte en los días y horario que le corresponda.'
            : esPersonalizado
              ? 'Asigna por día de la semana qué turno le corresponde a cada empleado.'
              : 'Asigna Diurno o Nocturno a cada cajero. Solo el administrador puede modificar estas asignaciones.'}
          {' '}Los dados de baja no aparecen aquí (ni en nómina ni en Usuarios).
        </p>
        {!puedeAsignarTurnoEmpleados && (
          <p className="muted" style={{ margin: '0.5rem 0 0', fontSize: '0.85rem', color: 'var(--brand-red)' }}>
            Estás viendo turnos en solo lectura. Pide al administrador para cambiar la asignación de un cajero.
          </p>
        )}
        {!supabase ? (
          <p className="muted" style={{ fontSize: '0.85rem' }}>Configura Supabase para asignar turnos a empleados.</p>
        ) : (
          <>
            <label className="muted" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.5rem' }}>
              Filtrar tienda
              <select className="select" style={{ minWidth: '140px' }} value={filtroUsuariosTurno} onChange={(e) => setFiltroUsuariosTurno(e.target.value)}>
                <option value="">Todas</option>
                {(sucursalesLista || []).map((s) => (
                  <option key={s} value={s}>
                    {etiquetaTienda(s)}
                  </option>
                ))}
              </select>
            </label>
            <div className="table-wrap" style={{ marginTop: '0.75rem', overflowX: 'auto' }}>
              <table className="data" style={{ minWidth: esPersonalizado && !esRotacion3 ? '720px' : undefined }}>
                <thead>
                  <tr>
                    <th>Empleado</th>
                    <th>Tienda</th>
                    <th>Rol</th>
                    {esRotacion3 ? (
                      <>
                        <th>Rotación</th>
                        <th>Semana (D= día · N= noche)</th>
                      </>
                    ) : esPersonalizado ? (
                      <>
                        {DIAS_SEMANA.map((d) => (
                          <th key={d.id} style={{ fontSize: '0.75rem', whiteSpace: 'nowrap' }}>
                            {d.corto}
                          </th>
                        ))}
                        <th>Resumen</th>
                      </>
                    ) : (
                      <th>Turno asignado</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {usuariosFiltradosTurno.length === 0 ? (
                    <tr>
                      <td colSpan={esRotacion3 ? 5 : esPersonalizado ? 11 : 4} className="muted">
                        Sin empleados. Alta en Usuarios o ejecuta el seed.
                      </td>
                    </tr>
                  ) : (
                    usuariosFiltradosTurno.map((u) => {
                      const diasUser = diasHorarioUsuario(u);
                      const patronId = patronRotacionUsuario(u);
                      return (
                        <tr key={u.id}>
                          <td>{u.nombre}</td>
                          <td>{etiquetaTienda(u.sucursal_id)}</td>
                          <td>
                            <span className="badge">{u.rol}</span>
                          </td>
                          {esRotacion3 ? (
                            <>
                              <td>
                                <select
                                  className="select"
                                  style={{ padding: '0.35rem 0.5rem', fontSize: '0.85rem', minWidth: '11rem' }}
                                  value={patronId || (Object.keys(diasUser).length ? 'manual' : '')}
                                  onChange={(e) => asignarPatronRotacion(u, e.target.value)}
                                >
                                  <option value="">Sin asignar</option>
                                  {patronesRotacion.map((p) => (
                                    <option key={p.id} value={p.id}>
                                      {p.nombre} — {p.subtitulo}
                                    </option>
                                  ))}
                                  <option value="manual">Manual (día a día)</option>
                                </select>
                              </td>
                              <td>
                                <div style={{ display: 'flex', gap: '0.2rem', flexWrap: 'wrap' }}>
                                  {grillaSemanaPatron(patronId ? patronRotacionPorId(patronId)?.dias : diasUser).map(
                                    ({ dia, turnoId }) => (
                                      <span
                                        key={dia.id}
                                        style={{
                                          fontSize: '0.72rem',
                                          padding: '0.15rem 0.35rem',
                                          borderRadius: '4px',
                                          fontWeight: 700,
                                          background: turnoId === 'diurno' ? 'rgba(255,193,7,0.35)' : turnoId === 'nocturno' ? 'rgba(59,105,181,0.25)' : 'var(--border)',
                                        }}
                                      >
                                        {dia.corto} {etiquetaCeldaRotacion(turnoId)}
                                      </span>
                                    ),
                                  )}
                                </div>
                              </td>
                            </>
                          ) : esPersonalizado ? (
                            <>
                              {DIAS_SEMANA.map((d) => (
                                <td key={d.id}>
                                  <select
                                    className="select"
                                    style={{ padding: '0.2rem', fontSize: '0.72rem', minWidth: '4.5rem', maxWidth: '5.5rem' }}
                                    value={diasUser[String(d.id)] || ''}
                                    onChange={(e) => asignarDiaHorarioUsuario(u, d.id, e.target.value || null)}
                                    title={`${d.largo} — ${u.nombre}`}
                                  >
                                    <option value="">—</option>
                                    {turnos.map((t) => (
                                      <option key={t.id} value={t.id}>
                                        {t.nombre.split(' ')[0]}
                                      </option>
                                    ))}
                                  </select>
                                </td>
                              ))}
                              <td className="muted" style={{ fontSize: '0.78rem', whiteSpace: 'nowrap' }}>
                                {resumenHorarioUsuario(u, turnos)}
                              </td>
                            </>
                          ) : (
                            <td>
                              <select
                                className="select"
                                style={{ padding: '0.35rem 0.5rem', fontSize: '0.85rem', minWidth: '160px' }}
                                value={u.turno_id || ''}
                                disabled={!puedeAsignarTurnoEmpleados}
                                onChange={(e) => asignarTurnoUsuario(u.id, e.target.value || null)}
                              >
                                <option value="">Sin turno</option>
                                <option value={TURNO_AMBOS_ID}>Ambos turnos</option>
                                {turnos.map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.nombre} (E {t.hora_inicio} · S {t.hora_fin})
                                  </option>
                                ))}
                              </select>
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
      )}

      {panelCfg === 'metodos_pago' && (
      <div className="card" style={{ borderTop: '4px solid var(--brand-blue)' }}>
        <h3 style={{ margin: '0 0 0.5rem', color: 'var(--brand-blue)' }}>Métodos de pago</h3>
        <p className="muted" style={{ marginTop: 0, fontSize: '0.85rem' }}>
          Activa o desactiva formas de cobro en <strong>Ventas</strong>. Incluye efectivo, tarjeta, transferencia, QR y métodos personalizados.
        </p>
        <div className="table-wrap" style={{ marginTop: '0.75rem' }}>
          <table className="data">
            <thead>
              <tr>
                <th>Método</th>
                <th>Tipo</th>
                <th>Activo</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {metodosPago.map((m) => (
                <tr key={m.id}>
                  <td>{m.fijo ? <strong>{m.label}</strong> : <input className="input" style={{ padding: '0.35rem 0.5rem', fontSize: '0.9rem' }} value={m.label} onChange={(e) => renombrarMetodo(m.id, e.target.value)} />}</td>
                  <td className="muted" style={{ fontSize: '0.85rem' }}>{m.tipo === 'efectivo' ? 'Efectivo / cambio' : 'Electrónico'}</td>
                  <td>
                    <button type="button" className={m.activo ? 'btn btn-success' : 'btn btn-ghost'} style={{ padding: '0.25rem 0.55rem', fontSize: '0.75rem' }} onClick={() => toggleMetodo(m.id)}>
                      {m.activo ? 'Sí' : 'No'}
                    </button>
                  </td>
                  <td>{!m.fijo && <button type="button" className="btn btn-danger" style={{ padding: '0.25rem 0.45rem', fontSize: '0.75rem' }} onClick={() => quitarMetodoCustom(m.id)}>Quitar</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.75rem', alignItems: 'flex-end' }}>
          <label className="muted" style={{ flex: '1 1 200px' }}>
            Nuevo método
            <input className="input" style={{ marginTop: '0.35rem' }} value={nuevoMetodo} onChange={(e) => setNuevoMetodo(e.target.value)} placeholder="Ej. CoDi, Vale, PayPal" maxLength={40} />
          </label>
          <button type="button" className="btn btn-primary" onClick={agregarMetodoPago}>Agregar método</button>
        </div>
      </div>
      )}

      {panelCfg === 'perifericos' && (
      <div className="card" style={{ borderTop: '4px solid var(--brand-green)' }}>
        <h3 style={{ margin: '0 0 0.5rem', color: 'var(--brand-blue)' }}>Periféricos plug and play</h3>
        <p className="muted" style={{ marginTop: 0, fontSize: '0.85rem' }}>
          Conecta escáneres, impresoras térmicas y terminales. Los lectores <strong>HID</strong> (la mayoría USB) funcionan al instante como teclado.
          Impresoras por <strong>USB/Serial</strong> requieren Chrome o Edge en Windows.
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginTop: '0.5rem' }}>
          <span className="badge" style={{ fontSize: '0.72rem' }}>Web Serial: {compat.serial ? 'Sí' : 'No'}</span>
          <span className="badge" style={{ fontSize: '0.72rem' }}>WebUSB: {compat.usb ? 'Sí' : 'No'}</span>
          <span className="badge" style={{ fontSize: '0.72rem' }}>Serial activo: {serialActivo ? 'Conectado' : '—'}</span>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.75rem' }}>
          <button type="button" className="btn btn-primary" onClick={conectarSerialPnP} disabled={conectandoPnP || !soportaWebSerial()}>
            {conectandoPnP ? 'Conectando…' : 'Conectar impresora / serial'}
          </button>
          <button type="button" className="btn btn-primary" onClick={conectarUsbPnP} disabled={conectandoPnP || !soportaWebUsb()}>
            Conectar USB (impresora POS)
          </button>
          <button type="button" className="btn btn-gold" onClick={registrarLectorHid}>
            Registrar lector HID
          </button>
          {serialActivo && (
            <button type="button" className="btn btn-ghost" onClick={desconectarSerial}>
              Desconectar serial
            </button>
          )}
        </div>

        <h4 style={{ margin: '1rem 0 0.35rem', color: 'var(--brand-blue)', fontSize: '0.95rem' }}>Alta manual</h4>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: '0.65rem', marginTop: '0.35rem' }}>
          <label className="muted" style={{ gridColumn: '1 / -1' }}>
            Nombre del equipo
            <input className="input" style={{ marginTop: '0.35rem' }} value={perifForm.nombre} onChange={(e) => setPerifForm({ ...perifForm, nombre: e.target.value })} placeholder="Ej. Lector Honeywell USB" />
          </label>
          <label className="muted">
            Tipo
            <select className="select" style={{ marginTop: '0.35rem' }} value={perifForm.tipo} onChange={(e) => setPerifForm({ ...perifForm, tipo: e.target.value })}>
              {TIPOS_PERIFERICO.map((t) => (
                <option key={t.id} value={t.id}>{t.label}</option>
              ))}
            </select>
          </label>
          <label className="muted">
            Conexión
            <select className="select" style={{ marginTop: '0.35rem' }} value={perifForm.conexion} onChange={(e) => setPerifForm({ ...perifForm, conexion: e.target.value })}>
              {CONEXIONES_PERIFERICO.map((c) => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </select>
          </label>
          <label className="muted" style={{ gridColumn: '1 / -1' }}>
            Notas
            <input className="input" style={{ marginTop: '0.35rem' }} value={perifForm.notas} onChange={(e) => setPerifForm({ ...perifForm, notas: e.target.value })} placeholder="Puerto, IP, ubicación…" />
          </label>
        </div>
        <button type="button" className="btn btn-gold" style={{ marginTop: '0.75rem' }} onClick={agregarPeriferico}>Agregar periférico</button>
        {perifericos.length > 0 && (
          <div className="table-wrap" style={{ marginTop: '1rem' }}>
            <table className="data">
              <thead>
                <tr>
                  <th>Nombre</th>
                  <th>Tipo</th>
                  <th>Conexión</th>
                  <th>Estado</th>
                  <th>Notas</th>
                  <th>Activo</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {perifericos.map((p) => (
                  <tr key={p.id}>
                    <td>{p.nombre}</td>
                    <td>{etiquetaTipoPeriferico(p.tipo)}</td>
                    <td>{etiquetaConexionPeriferico(p.conexion)}</td>
                    <td>
                      {p.plugAndPlay ? (
                        <span className="badge" style={{ fontSize: '0.7rem', background: p.conectado ? 'rgba(34,197,94,0.2)' : 'var(--surface)' }}>
                          {p.conectado ? 'En línea' : 'Registrado'}
                        </span>
                      ) : (
                        <span className="muted" style={{ fontSize: '0.8rem' }}>Manual</span>
                      )}
                    </td>
                    <td className="muted" style={{ fontSize: '0.85rem' }}>{p.notas || '—'}</td>
                    <td>
                      <button type="button" className={p.activo !== false ? 'btn btn-success' : 'btn btn-ghost'} style={{ padding: '0.25rem 0.55rem', fontSize: '0.75rem' }} onClick={() => togglePeriferico(p.id)}>
                        {p.activo !== false ? 'Sí' : 'No'}
                      </button>
                    </td>
                    <td>
                      <button type="button" className="btn btn-danger" style={{ padding: '0.25rem 0.45rem', fontSize: '0.75rem' }} onClick={() => quitarPeriferico(p.id)}>Quitar</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      )}

      {panelCfg === 'impresion' && (
      <div className="card" style={{ borderTop: '4px solid var(--brand-blue)' }}>
        <h3 style={{ margin: '0 0 0.5rem', color: 'var(--brand-blue)' }}>Impresión de documentos</h3>
        <p className="muted" style={{ marginTop: 0, fontSize: '0.85rem' }}>
          Tickets de venta, órdenes y recepciones de compra, inventarios, reportes y cortes de caja. Usa la impresora del sistema o térmica serial/USB conectada arriba.
        </p>
        <div className="grid-2" style={{ marginTop: '0.75rem' }}>
          <label className="muted">
            Ancho de papel
            <select className="select" style={{ marginTop: '0.35rem' }} value={configImpresion.ancho} onChange={(e) => setConfigImpresion({ ...configImpresion, ancho: e.target.value })}>
              {ANCHOS_PAPEL.map((a) => (
                <option key={a.id} value={a.id}>{a.label}</option>
              ))}
            </select>
          </label>
          <label className="muted">
            Impresora predeterminada
            <select className="select" style={{ marginTop: '0.35rem' }} value={configImpresion.impresoraId || ''} onChange={(e) => setConfigImpresion({ ...configImpresion, impresoraId: e.target.value || null })}>
              <option value="">Automática (conectada o primera)</option>
              {perifericos.filter((p) => p.tipo === 'impresora').map((p) => (
                <option key={p.id} value={p.id}>{p.nombre}</option>
              ))}
            </select>
          </label>
          <label className="muted">
            Copias por documento
            <input type="number" min={1} max={5} className="input" style={{ marginTop: '0.35rem' }} value={configImpresion.copias} onChange={(e) => setConfigImpresion({ ...configImpresion, copias: Math.max(1, parseInt(e.target.value, 10) || 1) })} />
          </label>
        </div>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', marginTop: '0.65rem', cursor: 'pointer' }} className="muted">
          <input
            type="checkbox"
            checked={Boolean(configImpresion.autoVenta) && configImpresion.entregaVenta !== 'ninguno' && configImpresion.modos?.venta !== false}
            onChange={(e) => {
              const on = e.target.checked;
              setConfigImpresion({
                ...configImpresion,
                autoVenta: on,
                entregaVenta: on ? (configImpresion.entregaVenta === 'ninguno' ? 'imprimir' : configImpresion.entregaVenta) : 'ninguno',
                modos: {
                  ...configImpresion.modos,
                  ...(on ? { venta: true } : {}),
                },
              });
            }}
          />
          Imprimir ticket automáticamente al cobrar
        </label>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', marginLeft: '1rem', cursor: 'pointer' }} className="muted">
          <input type="checkbox" checked={configImpresion.autoCorte} onChange={(e) => setConfigImpresion({ ...configImpresion, autoCorte: e.target.checked })} />
          Imprimir al guardar corte de caja
        </label>
        <p className="muted" style={{ margin: '0.45rem 0 0', fontSize: '0.8rem' }}>
          Si desactivas la impresión automática (o pones «No» en la tabla para Venta), <strong>no se abre el ticket</strong> al cobrar.
          Puedes imprimirlo después con el botón «Imprimir ticket».
        </p>

        <div
          style={{
            marginTop: '0.85rem',
            padding: '0.75rem 0.85rem',
            borderRadius: 10,
            border: '1px solid var(--border)',
            background: 'rgba(59, 105, 181, 0.05)',
          }}
        >
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }} className="muted">
            <input
              type="checkbox"
              checked={Boolean(configImpresion.ventaPorMonto?.activo) || Number(configImpresion.ventaPorMonto?.umbralMinimo) > 0}
              disabled={!configImpresion.autoVenta || configImpresion.entregaVenta === 'ninguno'}
              onChange={(e) =>
                setConfigImpresion({
                  ...configImpresion,
                  ventaPorMonto: {
                    ...(configImpresion.ventaPorMonto || {}),
                    activo: e.target.checked,
                    umbralMinimo: e.target.checked
                      ? Math.max(Number(configImpresion.ventaPorMonto?.umbralMinimo) || 0, 150)
                      : Number(configImpresion.ventaPorMonto?.umbralMinimo) || 0,
                  },
                })
              }
            />
            Imprimir ticket de venta según el monto
          </label>
          <p className="muted" style={{ margin: '0.35rem 0 0.65rem', fontSize: '0.8rem' }}>
            Ej.: mínimo $150 — ventas menores <strong>no abren ticket</strong> (opción «No imprimir»). Requiere impresión automática al cobrar.
          </p>
          {(Boolean(configImpresion.ventaPorMonto?.activo) || Number(configImpresion.ventaPorMonto?.umbralMinimo) > 0) &&
            configImpresion.autoVenta &&
            configImpresion.entregaVenta !== 'ninguno' && (
            <div className="grid-2" style={{ gap: '0.65rem' }}>
              <label className="muted">
                Monto mínimo para imprimir (MXN)
                <input
                  type="number"
                  min={0}
                  step={1}
                  className="input"
                  style={{ marginTop: '0.35rem' }}
                  value={configImpresion.ventaPorMonto?.umbralMinimo ?? 0}
                  onChange={(e) =>
                    setConfigImpresion({
                      ...configImpresion,
                      ventaPorMonto: {
                        ...(configImpresion.ventaPorMonto || {}),
                        activo: true,
                        umbralMinimo: Math.max(0, parseFloat(e.target.value) || 0),
                      },
                    })
                  }
                />
              </label>
              <label className="muted">
                Si la venta es menor al mínimo
                <select
                  className="select"
                  style={{ marginTop: '0.35rem' }}
                  value={configImpresion.ventaPorMonto?.debajoDelUmbral || 'no_imprimir'}
                  onChange={(e) =>
                    setConfigImpresion({
                      ...configImpresion,
                      ventaPorMonto: {
                        ...(configImpresion.ventaPorMonto || {}),
                        debajoDelUmbral: e.target.value,
                      },
                    })
                  }
                >
                  <option value="no_imprimir">No imprimir (sin ventana)</option>
                  <option value="preguntar">Preguntar</option>
                </select>
              </label>
              <label className="muted">
                A partir de este monto, más copias (opcional)
                <input
                  type="number"
                  min={0}
                  step={1}
                  className="input"
                  style={{ marginTop: '0.35rem' }}
                  placeholder="Vacío = desactivado"
                  value={configImpresion.ventaPorMonto?.umbralCopiasExtra ?? ''}
                  onChange={(e) => {
                    const raw = e.target.value.trim();
                    setConfigImpresion({
                      ...configImpresion,
                      ventaPorMonto: {
                        ...(configImpresion.ventaPorMonto || {}),
                        umbralCopiasExtra: raw === '' ? null : Math.max(0, parseFloat(raw) || 0),
                      },
                    });
                  }}
                />
              </label>
              <label className="muted">
                Copias en ventas de alto monto
                <input
                  type="number"
                  min={1}
                  max={5}
                  className="input"
                  style={{ marginTop: '0.35rem' }}
                  disabled={configImpresion.ventaPorMonto?.umbralCopiasExtra == null || configImpresion.ventaPorMonto?.umbralCopiasExtra === ''}
                  value={configImpresion.ventaPorMonto?.copiasAltoMonto ?? 2}
                  onChange={(e) =>
                    setConfigImpresion({
                      ...configImpresion,
                      ventaPorMonto: {
                        ...(configImpresion.ventaPorMonto || {}),
                        copiasAltoMonto: Math.max(1, Math.min(5, parseInt(e.target.value, 10) || 2)),
                      },
                    })
                  }
                />
              </label>
            </div>
          )}
        </div>

        <div className="table-wrap" style={{ marginTop: '0.85rem' }}>
          <table className="data">
            <thead>
              <tr>
                <th>Documento</th>
                <th>Imprimir</th>
              </tr>
            </thead>
            <tbody>
              {TIPOS_DOCUMENTO_IMPRESION.map((d) => (
                <tr key={d.id}>
                  <td>{d.label}</td>
                  <td>
                    <button type="button" className={configImpresion.modos[d.id] !== false ? 'btn btn-success' : 'btn btn-ghost'} style={{ padding: '0.25rem 0.55rem', fontSize: '0.75rem' }} onClick={() => toggleDocImpresion(d.id)}>
                      {configImpresion.modos[d.id] !== false ? 'Sí' : 'No'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.75rem' }}>
          <button type="button" className="btn btn-gold" onClick={guardarImpresion}>Guardar impresión</button>
          <button type="button" className="btn btn-primary" onClick={probarImpresion}>Imprimir ticket de prueba</button>
        </div>
      </div>
      )}

      {panelCfg === 'caratula' && (
      <div className="card" style={{ borderTop: '4px solid var(--brand-gold)' }}>
        <h3 style={{ margin: '0 0 0.5rem', color: 'var(--brand-blue)' }}>Carátula e interfaz</h3>
        <p className="muted" style={{ marginTop: 0, fontSize: '0.85rem' }}>
          Elige la apariencia del login y del menú principal. Se guarda en este navegador (cada equipo puede usar una distinta).
        </p>
        <SelectorTemaInterfaz />
      </div>
      )}

      {panelCfg === 'marca' && (
      <div className="card" style={{ borderTop: '4px solid var(--brand-red)' }}>
        <h3 style={{ margin: '0 0 0.5rem', color: 'var(--brand-blue)' }}>Marca, logo y ticket</h3>
        <p className="muted" style={{ marginTop: 0, fontSize: '0.85rem' }}>
          Colores del POS basados en Abarrotes Las 3B (rojo, naranja, azul, oliva). El logo se guarda en este navegador.
        </p>
        <div style={{ display: 'flex', gap: '1.25rem', flexWrap: 'wrap', marginTop: '1rem', alignItems: 'flex-start' }}>
          <div className="brand-logo-wrap" style={{ padding: '0.75rem', background: 'var(--surface)', borderRadius: '12px', minWidth: '140px' }}>
            <BrandLogo key={logoPreviewKey} alt="Vista previa" maxHeight={100} />
            <p className="muted" style={{ fontSize: '0.75rem', margin: '0.5rem 0 0', textAlign: 'center' }}>
              {logoEsPersonalizado() ? 'Logo personalizado' : 'Logo por defecto (3B)'}
            </p>
          </div>
          <div style={{ flex: '1 1 240px' }}>
            <label className="muted" style={{ display: 'block' }}>
              Subir imagen (PNG, JPG… máx. 2 MB)
              <input type="file" accept="image/*" className="input" style={{ marginTop: '0.35rem' }} onChange={guardarLogoDesdeArchivo} />
            </label>
            <label className="muted" style={{ display: 'block', marginTop: '0.75rem' }}>
              O URL del logo
              <input className="input" style={{ marginTop: '0.35rem' }} value={logoUrlCustom} onChange={(e) => setLogoUrlCustom(e.target.value)} placeholder="https://…" />
            </label>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.5rem' }}>
              <button type="button" className="btn btn-primary" onClick={guardarLogoDesdeUrl}>
                Aplicar URL
              </button>
              <button type="button" className="btn btn-ghost" onClick={usarLogoPorDefecto}>
                Restaurar logo 3B
              </button>
            </div>
          </div>
        </div>
        <label className="muted" style={{ display: 'block', marginTop: '1rem' }}>
          Nombre mostrado en login / cabecera
          <input className="input" style={{ marginTop: '0.35rem' }} value={negocio} onChange={(e) => setNegocio(e.target.value)} placeholder="ABARROTES LAS 3B" />
        </label>
        <label className="muted" style={{ display: 'block', marginTop: '0.75rem' }}>
          Pie de ticket (texto informativo)
          <input className="input" style={{ marginTop: '0.35rem' }} value={ticketFooter} onChange={(e) => setTicketFooter(e.target.value)} />
        </label>
        <button type="button" className="btn btn-gold" style={{ marginTop: '0.75rem' }} onClick={guardarLocal}>
          Guardar nombre y ticket
        </button>
        <p className="muted" style={{ fontSize: '0.78rem', marginTop: '0.5rem' }}>
          Logo por defecto: <code>{LOGO_DEFAULT}</code>
        </p>
      </div>
      )}

      {panelCfg === 'integracion' && (
      <div className="card">
        <h3 style={{ margin: '0 0 0.5rem', color: 'var(--brand-blue)' }}>Integración</h3>
        <ul className="muted" style={{ margin: 0, paddingLeft: '1.1rem' }}>
          <li>
            Variables <code>VITE_SUPABASE_URL</code> y <code>VITE_SUPABASE_ANON_KEY</code> en archivo <code>.env</code> (no subir a GitHub).
          </li>
          <li>
            Opcional: <code>VITE_SUCURSAL_FIJA</code> (ej. <code>3B10</code>) fija una caja de venta. Si pones <code>MAIN</code>, el panel central sigue pudiendo elegir todas las sucursales.
          </li>
          <li>
            Ejecuta <code>supabase/fix_turnos.sql</code> para turnos en corte de caja (un corte por turno).
          </li>
          <li>
            Ejecuta <code>supabase/fix_bonos_config.sql</code> para sincronizar parámetros del bono por recolección entre sucursales.
          </li>
          <li>
            Ejecuta <code>supabase/fix_bonos_reactivaciones.sql</code> para reactivar el bono de un empleado de tienda (Administrador / Gerente).
          </li>
          <li>
            Ejecuta <code>supabase/fix_bonos_bloqueos.sql</code> para bloquear el bono de un empleado de tienda por N días (Administrador / Gerente).
          </li>
          <li>
            Ejecuta <code>supabase/schema.sql</code> para tablas de clientes, proveedores y compras.
          </li>
        </ul>
      </div>
      )}
    </div>
  );
}
