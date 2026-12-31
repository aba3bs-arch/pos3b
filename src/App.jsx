import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase, supabaseConfigured } from './lib/supabase.js';
import Inicio from './modules/Inicio.jsx';
import Ventas from './modules/Ventas.jsx';
import EscanerMovil from './modules/EscanerMovil.jsx';
import TicketRecepcionMovil from './modules/TicketRecepcionMovil.jsx';
import Productos from './modules/Productos.jsx';
import Compras from './modules/Compras.jsx';
import Checador from './modules/Checador.jsx';
import CheckList from './modules/CheckList.jsx';
import EvaluacionOperativa from './modules/EvaluacionOperativa.jsx';
import Proveedores from './modules/Proveedores.jsx';
import Clientes from './modules/Clientes.jsx';
import Usuarios from './modules/Usuarios.jsx';
import Consultas from './modules/Consultas.jsx';
import Estadisticas from './modules/Estadisticas.jsx';
import EstadisticasArea from './components/EstadisticasArea.jsx';
import VolverEstadisticas from './components/VolverEstadisticas.jsx';
import ResumenOperativo from './modules/ResumenOperativo.jsx';
import AuditoriaUso from './modules/AuditoriaUso.jsx';
import Reportes from './modules/Reportes.jsx';
import Nomina from './modules/Nomina.jsx';
import RecoleccionesTraspasosContabilidad from './modules/RecoleccionesTraspasosContabilidad.jsx';
import Contabilidad from './modules/Contabilidad.jsx';
import Tesoreria from './modules/Tesoreria.jsx';
import ContVirtual from './modules/ContVirtual.jsx';
import LibroDiario from './modules/LibroDiario.jsx';
import VentaEnRuta from './modules/VentaEnRuta.jsx';
import CreditoRuta from './modules/CreditoRuta.jsx';
import CobranzaRuta from './modules/CobranzaRuta.jsx';
import AutoFin from './modules/AutoFin.jsx';
import VolverContabilidad from './components/VolverContabilidad.jsx';
import ValesPrestamos from './modules/ValesPrestamos.jsx';
import Archivo from './modules/Archivo.jsx';
import CorteVirtual from './modules/cortes/CorteVirtual.jsx';
import CorteAbarrotes from './modules/cortes/CorteAbarrotes.jsx';
import CorteGarage from './modules/cortes/CorteGarage.jsx';
import CorteCaja from './modules/CorteCaja.jsx';
import Configuracion from './modules/Configuracion.jsx';
import Buzon from './modules/Buzon.jsx';
import Mensajes from './modules/Mensajes.jsx';
import Ayuda from './modules/Ayuda.jsx';
import Tutorial from './modules/Tutorial.jsx';
import Procesos from './modules/Procesos.jsx';
import LiquidacionRecolecciones from './modules/LiquidacionRecolecciones.jsx';
import Conciliaciones from './modules/Conciliaciones.jsx';
import Consolidacion from './modules/Consolidacion.jsx';
import ConsolidacionComprasInventario from './modules/ConsolidacionComprasInventario.jsx';
import RevisionCompras from './modules/RevisionCompras.jsx';
import ChecarTickets from './modules/ChecarTickets.jsx';
import GastosEvidencia from './modules/GastosEvidencia.jsx';
import ClientesMaquinas from './modules/ClientesMaquinas.jsx';
import RcVirtual from './modules/RcVirtual.jsx';
import RhAba3b from './modules/RhAba3b.jsx';
import Contratacion from './modules/Contratacion.jsx';
import ContratacionPublica from './modules/ContratacionPublica.jsx';
import {
  listarSucursalesParaUI,
  etiquetaTienda,
  agregarSucursalExtra,
  quitarSucursalExtra,
  codigoTiendaValido,
  sucursalFijaPorEntorno,
  sucursalInicial,
  leerSucursalGuardada,
  guardarSucursalLocal,
  bloquearTiendaEnEsteEquipo,
  desbloquearTiendaEnEsteEquipo,
  tiendaBloqueadaEnEsteEquipo,
  codigoTiendaBloqueadaLocal,
  normalizarCodigoTienda,
  esAlmacenCentral,
  esCentralAdmin,
  sucursalFijaEsCajaFisica,
} from './constants/sucursales.js';
import { modulosParaSidebar, puedeVerModulo, normalizarRol, puedeCambiarTiendaLibremente, submodulosContabilidadVisibles, puedeVerSeccionContabilidad, SUBMODULOS_CONTABILIDAD, VISTA_HUB_CONTABILIDAD, submodulosEstadisticasVisibles, puedeVerSeccionEstadisticas, SUBMODULOS_ESTADISTICAS, VISTA_HUB_ESTADISTICAS, puedeAbrirBandejaIncidencias, puedeVerBandejaPendientesIncidencias, esRolCliente, esRolRepartidor, fijarSesionPrivilegios, etiquetaModuloSidebar } from './lib/roles.js';
import { inventarioParaSucursal, asegurarMapaStock } from './lib/inventarioMultitienda.js';
import { EVENTO_BRANDING, leerNombreNegocio } from './lib/branding.js';
import { leerTipoCambio, guardarTipoCambio, EVENTO_TIPO_CAMBIO, EVENTO_PRIVILEGIOS } from './lib/posConfig.js';
import { sincronizarPrivilegiosDesdeNube } from './lib/privilegiosSync.js';
import { sincronizarTipoCambioDesdeNube } from './lib/tipoCambioSync.js';
import { sincronizarVentanaRecoleccionDesdeNube } from './lib/ventanaRecoleccionSync.js';
import { sincronizarCandadoPostLiquidacionDesdeNube } from './lib/candadoPostLiquidacionSync.js';
import { sincronizarCandadoCancelarConsumoDesdeNube } from './lib/candadoCancelarConsumoSync.js';
import { sincronizarTurnosDesdeNube } from './lib/turnosSync.js';
import { sincronizarHoraLimiteValeDesdeNube } from './lib/horaLimiteValeSync.js';
import { sincronizarBonosConfigDesdeNube } from './lib/bonosConfig.js';
import {
  AVISO_SIN_TABLA_PIN_CUBRE,
  refrescarPinCubreTurnoSucursal,
  sincronizarPinsCubreTurnoDesdeNube,
  sucursalDePinCubreTurno,
} from './lib/cubreTurnoSync.js';
import { buscarUsuarioPorPinYSucursal, buscarUsuarioPorId, mensajePinSucursalIncorrecta, esAdministradorSinAnclaje, usuarioDesdePinRecolector } from './lib/usuariosAuth.js';
import { entrarConPun, olvidarPunSesion, recordarPunSesion } from './lib/punAdminPrincipal.js';
import {
  buscarSocioPorPinAcceso,
  esUsuarioSocio3B,
  usuarioSesionDesdeSocio3B,
} from './lib/clientesMaquinas.js';
import {
  autenticarConBiometria,
  convieneOfrecerBiometria,
  hayBiometriaParaSucursal,
  marcarOfertaBiometriaRespondida,
  plataformaBiometricaDisponible,
  registrarBiometriaTrasLogin,
  usuarioTieneBiometriaEnEquipo,
  yaSeOfrecioBiometria,
} from './lib/loginBiometrico.js';
import {
  evaluarVinculoDispositivo,
  vincularDispositivoUsuario,
  liberarDispositivoUsuario,
} from './lib/dispositivoUsuario.js';
import {
  auditarLogin,
  auditarLogout,
  auditarPinAdmin,
  auditarVista,
  configurarContextoAuditoria,
} from './lib/auditoriaUso.js';
import { usuarioAutorizadoLogin, turnoActual, turnoIdParaUsuario } from './lib/turnos.js';
import { esModoContratacionPublica } from './lib/contratacion.js';
import {
  construirUsuarioCubreTurno,
  datosCubreTurnoCompletos,
  esPinCubreTurno,
  esUsuarioCubreTurno,
  EVENTO_PIN_CUBRE_TURNO,
  pinCubreTurnoActivo,
  validarDatosCubreTurno,
} from './lib/cubreTurno.js';
import { verificarPinAdministradorGlobal } from './lib/autorizacionTurnoFueraHorario.js';
import {
  limpiarExtensionSesionTurno,
  MINUTOS_EXTENSION_SESION,
  otorgarExtensionSesionTurno,
} from './lib/extensionSesionTurno.js';
import {
  estadoSolicitudExtensionEmpleado,
  solicitarExtensionTurno,
} from './lib/solicitudExtensionTurno.js';
import BrandLogo from './components/BrandLogo.jsx';
import Icon, { BtnLabel } from './components/Icon.jsx';
import BotonLimpiarCache from './components/BotonLimpiarCache.jsx';
import RelojNogales from './components/RelojNogales.jsx';
import ModalExtensionTurno from './components/ModalExtensionTurno.jsx';
import ModalActivarBiometria from './components/ModalActivarBiometria.jsx';
import { EVENTO_CACHE_LIMPIADO } from './lib/limpiarCache.js';
import BadgeNotificacionesContabilidad from './components/BadgeNotificacionesContabilidad.jsx';
import AnuncioPosOverlay from './components/AnuncioPosOverlay.jsx';
import AlertaCtOverlay from './components/AlertaCtOverlay.jsx';
import AlertaConsumoLimiteOverlay from './components/AlertaConsumoLimiteOverlay.jsx';
import AlertaFondoServicioOverlay from './components/AlertaFondoServicioOverlay.jsx';
import AlertaCancelacionRutaOverlay from './components/AlertaCancelacionRutaOverlay.jsx';
import AlertaAprobacionCobroRutaOverlay from './components/AlertaAprobacionCobroRutaOverlay.jsx';
import AlertaAbonoFinAnioOverlay from './components/AlertaAbonoFinAnioOverlay.jsx';
import AlertaExtensionTurnoOverlay from './components/AlertaExtensionTurnoOverlay.jsx';
import AlertaPrestamoOverlay from './components/AlertaPrestamoOverlay.jsx';
import AlertaAsaltoOverlay from './components/AlertaAsaltoOverlay.jsx';
import ActualizacionPendienteOverlay from './components/ActualizacionPendienteOverlay.jsx';
import VentaAbarrotesEnVivo from './components/VentaAbarrotesEnVivo.jsx';
import CandadoCorteCajaOverlay from './components/CandadoCorteCajaOverlay.jsx';
import CorteCajaAutomatico from './components/CorteCajaAutomatico.jsx';
import ReleaseAvisoOverlay from './components/ReleaseAvisoOverlay.jsx';
import SelectorSucursal from './components/SelectorSucursal.jsx';
import { usePresenciaSucursales } from './hooks/usePresenciaSucursales.js';
import { instalarSeleccionCamposCantidad } from './lib/seleccionarCamposCantidad.js';
import { cargarTodosLosProductos } from './lib/cargarCatalogoProductos.js';
import { limpiarAnunciosVistos } from './lib/anunciosPos.js';
import {
  detectarMobile,
  puedeRecibirNotificacionesDispositivo,
  mostrarNotificacionDispositivo,
  limpiarNotificacionesDispositivoMostradas,
  registrarServiceWorkerNotificaciones,
} from './lib/notificacionesDispositivo.js';
import {
  actualizarVistaSesionPersistenteMovil,
  guardarSesionPersistenteMovil,
  leerSesionPersistenteMovil,
  limpiarSesionPersistenteMovil,
} from './lib/sesionPersistenteMovil.js';
import { EVENTO_NOTIFICACIONES, EVENTO_NOTIFICACION_DISPOSITIVO, iniciarMonitorNotificacionesDispositivo, TIPOS_NOTIF } from './lib/contabilidadNotificaciones.js';
import {
  crearDetectorTeclasAsalto,
  dispararAlertaAsalto,
  emitirAvisoOrigenAlertaAsalto,
} from './lib/alertaAsalto.js';
import FranjaAsaltoOrigenAviso from './components/FranjaAsaltoOrigenAviso.jsx';
import { registrarCapturaInstalacionPwa } from './lib/appMovil.js';
import BotonActivarNotificaciones from './components/BotonActivarNotificaciones.jsx';
import PantallaLogin from './components/PantallaLogin.jsx';
import MobileBottomNav from './components/MobileBottomNav.jsx';
import AppSidebarNav from './components/AppSidebarNav.jsx';
import { BannerModoOffline, BannerSyncPendiente } from './components/BannerModoOffline.jsx';
import { useMobileLayout } from './hooks/useMobileLayout.js';
import useModoOffline from './hooks/useModoOffline.js';
import {
  aplicarDescuentoStockLocal,
  guardarCatalogoOffline,
  leerCatalogoOffline,
  moduloPermitidoOffline,
} from './lib/ventasOffline.js';
import { EVENTO_TEMA_INTERFAZ, aplicarTemaInterfaz, leerTemaInterfaz } from './lib/temasInterfaz.js';
import { iconoDeModulo, colorDeModulo } from './lib/moduloIcons.js';

const SUCURSAL_FIJA_ENV = sucursalFijaPorEntorno();
/** MAIN como VITE_SUCURSAL_FIJA no bloquea el selector (es panel admin). */
const CAJA_FISICA_FIJA_ENV = sucursalFijaEsCajaFisica();

function App() {
  const mobile = useMobileLayout();
  const modoContratacionPublica = useMemo(() => esModoContratacionPublica(), []);
  const [sesion, setSesion] = useState(false);
  const [user, setUser] = useState(null);
  const [pin, setPin] = useState('');
  const [loginPinKey, setLoginPinKey] = useState(0);
  const [pendienteAutorizacionTurno, setPendienteAutorizacionTurno] = useState(null);
  const [pendienteAutorizacionDispositivo, setPendienteAutorizacionDispositivo] = useState(null);
  const [pinAdminAutorizacion, setPinAdminAutorizacion] = useState('');
  const [avisoExtensionTurno, setAvisoExtensionTurno] = useState(null);
  const [autorizandoTurno, setAutorizandoTurno] = useState(false);
  const [solicitandoMasTiempo, setSolicitandoMasTiempo] = useState(false);
  const [esperandoAprobacionTiempo, setEsperandoAprobacionTiempo] = useState(false);
  const [esperandoAprobacionSesion, setEsperandoAprobacionSesion] = useState(false);
  const [pendienteCubreTurno, setPendienteCubreTurno] = useState(false);
  const [nombreCubre, setNombreCubre] = useState('');
  const [telefonoCubre, setTelefonoCubre] = useState('');
  const [enviandoCubre, setEnviandoCubre] = useState(false);
  const [desbloqueandoTienda, setDesbloqueandoTienda] = useState(false);
  const [vista, setVista] = useState('Inicio');
  const [valesIrPendientes, setValesIrPendientes] = useState(false);
  const [valesNavOpts, setValesNavOpts] = useState(null);
  const [valesRetornoModulo, setValesRetornoModulo] = useState(null);
  const [buzonPestana, setBuzonPestana] = useState('pendientes');
  const [checadorPestana, setChecadorPestana] = useState('reloj');
  const [productosVistaInicial, setProductosVistaInicial] = useState(null);
  const [productosDestinoTraspaso, setProductosDestinoTraspaso] = useState(null);
  const [productosLineasTraspaso, setProductosLineasTraspaso] = useState(null);
  const [productosNotasTraspaso, setProductosNotasTraspaso] = useState(null);
  const [productosTraspasoIdInicial, setProductosTraspasoIdInicial] = useState(null);
  const [comprasCompraIdInicial, setComprasCompraIdInicial] = useState(null);
  const [rhAltaInicial, setRhAltaInicial] = useState(null);
  const [sucursal, setSucursal] = useState(sucursalInicial);
  const [tiendaFijadaParaAcceso, setTiendaFijadaParaAcceso] = useState(() => {
    if (CAJA_FISICA_FIJA_ENV) return true;
    // Limpia locks antiguos a MAIN.
    return Boolean(codigoTiendaBloqueadaLocal());
  });
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [tipoCambio, setTipoCambioRaw] = useState(() => leerTipoCambio());
  const [tickPrivilegios, setTickPrivilegios] = useState(0);
  const [tickCubreTurno, setTickCubreTurno] = useState(0);
  const [biometriaOk, setBiometriaOk] = useState(false);
  const [biometriaLista, setBiometriaLista] = useState(false);
  const [biometriaCargando, setBiometriaCargando] = useState(false);
  const [ofertaBiometria, setOfertaBiometria] = useState(null);
  const [registrandoBiometria, setRegistrandoBiometria] = useState(false);
  const [inventario, setInventario] = useState([]);
  const [busqueda, setBusqueda] = useState('');
  const [brandTitle, setBrandTitle] = useState(leerNombreNegocio);
  const [listaSucursales, setListaSucursales] = useState(() => listarSucursalesParaUI());

  // Latido: caja física fijada, O sesión activa en MAIN (admin) o CEDIS (almacén).
  // Si el admin solo "consulta" 3B5 desde MAIN sin fijar, NO latea 3B5 (evita falso “en línea”).
  const sucursalLatido =
    (CAJA_FISICA_FIJA_ENV ? SUCURSAL_FIJA_ENV : null) ||
    (tiendaFijadaParaAcceso ? codigoTiendaBloqueadaLocal() || null : null) ||
    (sesion && esCentralAdmin(sucursal) ? 'MAIN' : null) ||
    (sesion && esAlmacenCentral(sucursal) ? 'CEDIS' : null) ||
    null;

  const { presenciaMap, avisoPresencia, marcarPresenciaFueraDeLinea } = usePresenciaSucursales({
    supabase,
    sucursal: sucursalLatido,
    sesion,
    usuarioNombre: user?.nombre,
    habilitado: Boolean(supabase),
  });

  const refrescarListaSucursales = useCallback(() => {
    setListaSucursales(listarSucursalesParaUI());
  }, []);

  const setTipoCambio = useCallback((val) => {
    if (typeof val === 'function') {
      setTipoCambioRaw((prev) => guardarTipoCambio(val(prev)));
    } else {
      setTipoCambioRaw(guardarTipoCambio(val));
    }
  }, []);

  useEffect(() => {
    const onTc = () => setTipoCambioRaw(leerTipoCambio());
    const onPriv = () => setTickPrivilegios((n) => n + 1);
    const onCubre = () => setTickCubreTurno((n) => n + 1);
    const onTema = () => aplicarTemaInterfaz(leerTemaInterfaz());
    window.addEventListener(EVENTO_TIPO_CAMBIO, onTc);
    window.addEventListener(EVENTO_PRIVILEGIOS, onPriv);
    window.addEventListener(EVENTO_PIN_CUBRE_TURNO, onCubre);
    window.addEventListener(EVENTO_TEMA_INTERFAZ, onTema);
    return () => {
      window.removeEventListener(EVENTO_TIPO_CAMBIO, onTc);
      window.removeEventListener(EVENTO_PRIVILEGIOS, onPriv);
      window.removeEventListener(EVENTO_PIN_CUBRE_TURNO, onCubre);
      window.removeEventListener(EVENTO_TEMA_INTERFAZ, onTema);
    };
  }, []);

  useEffect(() => {
    return registrarCapturaInstalacionPwa();
  }, []);

  // Móvil admin/MAIN: restaurar sesión para seguir recibiendo alerta de asalto.
  useEffect(() => {
    let cancelado = false;
    const guardada = leerSesionPersistenteMovil();
    if (!guardada?.user?.id) return undefined;

    (async () => {
      let data = guardada.user;
      if (supabase) {
        const res = await buscarUsuarioPorId(supabase, guardada.user.id);
        if (cancelado) return;
        if (res.error || !res.user) {
          limpiarSesionPersistenteMovil();
          return;
        }
        data = res.user;
      }
      if (cancelado) return;
      const sucRestore = guardada.sucursal || data.sucursal_id || leerSucursalGuardada() || 'MAIN';
      setUser(data);
      setSesion(true);
      if (sucRestore) {
        setSucursal(sucRestore);
        guardarSucursalLocal(sucRestore);
      }
      const vistaRestore = guardada.vista && guardada.vista !== 'Socio 3B'
        ? guardada.vista
        : 'Inicio';
      setVista(vistaRestore);
      guardarSesionPersistenteMovil({ user: data, sucursal: sucRestore, vista: vistaRestore });
      // Re-registrar SW y renovar Web Push si ya tenían permiso (móviles admin).
      void registrarServiceWorkerNotificaciones().then(() => {
        if (!supabase) return;
        void import('./lib/webPush.js').then(({ publicarConfigPushEnServiceWorker, suscribirWebPush }) => {
          void publicarConfigPushEnServiceWorker({
            usuarioNombre: data?.nombre,
            usuarioId: data?.id,
            rol: data?.rol,
          });
          void suscribirWebPush(supabase, {
            usuarioNombre: data?.nombre,
            usuarioId: data?.id,
            rol: data?.rol,
            user: data,
          });
        });
      });
    })();

    return () => {
      cancelado = true;
    };
  }, []);

  useEffect(() => {
    if (!sesion || !user) return;
    actualizarVistaSesionPersistenteMovil(vista);
  }, [sesion, user, vista]);

  useEffect(() => {
    let ok = true;
    (async () => {
      if (!convieneOfrecerBiometria()) {
        if (ok) {
          setBiometriaOk(false);
          setBiometriaLista(false);
        }
        return;
      }
      const plat = await plataformaBiometricaDisponible();
      if (!ok) return;
      setBiometriaOk(Boolean(plat));
      setBiometriaLista(Boolean(plat) && hayBiometriaParaSucursal(sucursal));
    })();
    return () => { ok = false; };
  }, [sucursal, sesion]);

  useEffect(() => instalarSeleccionCamposCantidad(), []);

  useEffect(() => {
    if (CAJA_FISICA_FIJA_ENV) {
      setSucursal(SUCURSAL_FIJA_ENV);
      setTiendaFijadaParaAcceso(true);
    } else {
      // codigoTiendaBloqueadaLocal libera locks antiguos a MAIN.
      const locked = codigoTiendaBloqueadaLocal();
      setTiendaFijadaParaAcceso(Boolean(locked));
      setSucursal((s) => (codigoTiendaValido(s) ? s : 'MAIN'));
    }
  }, []);

  useEffect(() => {
    if (!codigoTiendaValido(sucursal)) {
      setSucursal(SUCURSAL_FIJA_ENV || listaSucursales[0] || 'MAIN');
    }
  }, [listaSucursales, sucursal]);

  const cargarDatosGenRef = React.useRef(0);

  const cargarDatos = useCallback(async () => {
    if (!supabase) return;
    const gen = ++cargarDatosGenRef.current;
    const r = await cargarTodosLosProductos(supabase);
    // Ignorar respuestas viejas si hubo otra recarga en paralelo.
    if (gen !== cargarDatosGenRef.current) return;
    if (!r.ok) {
      console.error(r.error);
      // No borrar catálogo en memoria si falló por red (modo offline).
      return;
    }
    setInventario(r.data || []);
  }, []);

  const {
    offline: modoOffline,
    pendientes: ventasOfflinePendientes,
    syncing: syncVentasOffline,
    ultimoSyncMsg,
    forzarOffline,
    intentarSync,
    catalogoRespaldo,
  } = useModoOffline({
    supabase,
    sesion,
    sucursal,
    inventario,
    cargarDatos,
  });

  const aplicarVentaOfflineLocal = useCallback(
    (articulos) => {
      setInventario((prev) => {
        const base = Array.isArray(prev) && prev.length ? prev : leerCatalogoOffline(sucursal);
        const next = aplicarDescuentoStockLocal(base, articulos, sucursal);
        guardarCatalogoOffline(sucursal, next);
        return next;
      });
    },
    [sucursal],
  );

  /** Fusiona o agrega un producto ya guardado sin esperar toda la recarga. */
  const fusionarProductoEnCatalogo = useCallback((row) => {
    if (!row?.id) return;
    setInventario((prev) => {
      const list = Array.isArray(prev) ? [...prev] : [];
      const i = list.findIndex((p) => String(p.id) === String(row.id));
      let merged = i >= 0 ? { ...list[i], ...row } : { ...row };
      // Canoniza claves (p. ej. "10" → "3B10") para que favoritos muestren el stock ingresado.
      if (merged.stock_sucursales != null) {
        try {
          merged = { ...merged, stock_sucursales: asegurarMapaStock(merged, sucursal) };
        } catch {
          /* ignore */
        }
      }
      if (i >= 0) list[i] = merged;
      else list.push(merged);
      return list;
    });
  }, [sucursal]);

  useEffect(() => {
    if (sesion) cargarDatos();
  }, [sesion, cargarDatos]);

  useEffect(() => {
    if (!sesion) return undefined;
    const onCacheLimpiado = () => {
      cargarDatos();
      window.dispatchEvent(new CustomEvent(EVENTO_NOTIFICACIONES));
    };
    window.addEventListener(EVENTO_CACHE_LIMPIADO, onCacheLimpiado);
    return () => window.removeEventListener(EVENTO_CACHE_LIMPIADO, onCacheLimpiado);
  }, [sesion, cargarDatos]);

  useEffect(() => {
    if (!sesion || !user || !supabase) return undefined;
    if (!puedeRecibirNotificacionesDispositivo(user)) return undefined;

    // Repartidor: push de cobro de crédito lo maneja AlertaAprobacionCobroRutaOverlay + Web Push.
    // No monitorear incidencias de tienda en el celular del vendedor.
    if (esRolRepartidor(user.rol)) {
      void registrarServiceWorkerNotificaciones();
      return undefined;
    }

    const abrirPendientes = (n) => {
      if (n?.tipo === TIPOS_NOTIF.RECOLECCION_POST_LIQ && puedeVerModulo(user?.rol, 'Liquidación recolecciones', user?.id)) {
        setVista('Liquidación recolecciones');
        return;
      }
      if (puedeAbrirBandejaIncidencias(user?.rol, user?.id) && puedeVerModulo(user?.rol, 'Incidencias', user?.id)) {
        setBuzonPestana('pendientes');
        setVista('Incidencias');
      } else if (puedeVerModulo(user?.rol, 'Vales y Préstamos', user?.id)) {
        setValesIrPendientes(true);
        setVista('Vales y Préstamos');
        setValesNavOpts({ pestana: 'pendientes', retorno: null });
      }
    };

    void registrarServiceWorkerNotificaciones();

    const detenerMonitor = iniciarMonitorNotificacionesDispositivo(supabase, {
      user,
      rol: user?.rol,
      veTodasTiendas: true,
      tipos: [TIPOS_NOTIF.INCIDENCIA],
      onClickNotificacion: abrirPendientes,
    });

    const channel = supabase
      .channel(`pos-notificaciones-${user.id || user.nombre || 'staff'}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'contabilidad_notificaciones' },
        (payload) => {
          const row = payload.new;
          if (!row || row.estado !== 'pendiente') return;
          window.dispatchEvent(new CustomEvent(EVENTO_NOTIFICACIONES));
          if (row.tipo !== TIPOS_NOTIF.INCIDENCIA) return;
          void mostrarNotificacionDispositivo({
            id: row.id,
            titulo: row.titulo,
            mensaje: row.mensaje || 'Hay un reporte nuevo en Incidencias.',
            onClick: () => abrirPendientes(row),
          });
        },
      )
      .subscribe();

    const onLocal = (e) => {
      const row = e.detail;
      if (!row?.titulo) return;
      if (row.tipo && row.tipo !== TIPOS_NOTIF.INCIDENCIA) return;
      void mostrarNotificacionDispositivo({
        id: row.id,
        titulo: row.titulo,
        mensaje: row.mensaje,
        onClick: () => abrirPendientes(row),
      });
    };
    window.addEventListener(EVENTO_NOTIFICACION_DISPOSITIVO, onLocal);

    return () => {
      detenerMonitor();
      supabase.removeChannel(channel);
      window.removeEventListener(EVENTO_NOTIFICACION_DISPOSITIVO, onLocal);
    };
  }, [sesion, user, supabase]);

  // Alarma de asalto: cualesquiera ≥3 teclas a la vez (al azar), o Escape ×5.
  // Caja origen: franja «Sistema en mantenimiento» (queda hasta tecla nueva tras soltar el acorde).
  useEffect(() => {
    if (!sesion || !user || user.esCtMovil) return undefined;
    const detector = crearDetectorTeclasAsalto({
      onActivar: ({ teclas, modo }) => {
        emitirAvisoOrigenAlertaAsalto({ teclas, modo: modo || 'teclas' });
        void dispararAlertaAsalto(supabase, {
          user,
          sucursal,
          teclas,
          modo: modo || 'teclas',
        });
      },
    });
    return detector.attach(window);
  }, [sesion, user, supabase, sucursal]);

  // Realtime de productos: no recargar el catálogo completo en cada tip.
  // Con N cajas abiertas eso satura Disk IO (Nano = 5 MB/s baseline).
  useEffect(() => {
    if (!supabase || !sesion) return undefined;
    let debounceTimer = null;
    let pendientePorHidden = false;

    const recargarCatalogo = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        pendientePorHidden = true;
        return;
      }
      pendientePorHidden = false;
      void cargarDatos();
    };

    const schedule = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        recargarCatalogo();
      }, 10_000);
    };

    const onVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (!pendientePorHidden && !debounceTimer) return;
      if (debounceTimer) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
      }
      recargarCatalogo();
    };

    const channel = supabase
      .channel('pos-productos-catalogo')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'productos' }, schedule)
      .subscribe();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      document.removeEventListener('visibilitychange', onVisible);
      supabase.removeChannel(channel);
    };
  }, [sesion, cargarDatos, supabase]);

  useEffect(() => {
    const syncBrand = () => setBrandTitle(leerNombreNegocio());
    syncBrand();
    window.addEventListener(EVENTO_BRANDING, syncBrand);
    return () => window.removeEventListener(EVENTO_BRANDING, syncBrand);
  }, [sesion]);

  useEffect(() => {
    if (!sesion || !user) return undefined;
    const vigilarTurno = () => {
      if (esUsuarioCubreTurno(user)) return;
      if (avisoExtensionTurno) return;
      const auth = usuarioAutorizadoLogin(user, new Date(), null, sucursal);
      if (!auth.ok) {
        setAvisoExtensionTurno({
          turnoId: turnoIdParaUsuario(user) || null,
        });
      }
    };
    vigilarTurno();
    const id = setInterval(vigilarTurno, 60_000);
    return () => clearInterval(id);
  }, [sesion, user, sucursal, avisoExtensionTurno]);

  useEffect(() => {
    guardarSucursalLocal(sucursal);
  }, [sucursal]);

  useEffect(() => {
    if (!supabase) return;
    // Solo consulta si esta tienda tiene PIN (no descarga ni guarda PIN de otras tiendas).
    sincronizarPinsCubreTurnoDesdeNube(supabase, sucursal).then((r) => {
      if (r.cambio) setTickCubreTurno((n) => n + 1);
    });
    // Antes del login: bajar horarios/tolerancia para no usar cache viejo en la caja.
    sincronizarTurnosDesdeNube(supabase, sucursal).catch(() => {});
  }, [supabase, sucursal]);

  useEffect(() => {
    if (!sesion || !supabase) return;
    sincronizarPrivilegiosDesdeNube(supabase).then((r) => {
      if (r.cambio) setTickPrivilegios((n) => n + 1);
    });
    sincronizarTipoCambioDesdeNube(supabase);
    sincronizarVentanaRecoleccionDesdeNube(supabase, sucursal);
    sincronizarCandadoPostLiquidacionDesdeNube(supabase);
    sincronizarCandadoCancelarConsumoDesdeNube(supabase);
    sincronizarTurnosDesdeNube(supabase, sucursal).catch(() => {});
    sincronizarHoraLimiteValeDesdeNube(supabase);
    sincronizarBonosConfigDesdeNube(supabase);
    sincronizarPinsCubreTurnoDesdeNube(supabase, sucursal).then((r) => {
      if (r.cambio) setTickCubreTurno((n) => n + 1);
    });
    // Corte diario abarrotes (medianoche): asegura ayer y días faltantes de esta tienda.
    import('./lib/corteAbarrotesDiario.js')
      .then(({ asegurarCortesDiariosAbarrotes }) => asegurarCortesDiariosAbarrotes(supabase, { sucursal }))
      .catch(() => {});
  }, [sesion, supabase, sucursal]);

  useEffect(() => {
    if (!supabase) return undefined;
    const sync = () => {
      // Turnos/tolerancia también sin sesión (cajeros bloqueados por horario).
      sincronizarTurnosDesdeNube(supabase, sucursal).catch(() => {});
      if (sesion) {
        sincronizarPrivilegiosDesdeNube(supabase).then((r) => {
          if (r.cambio) setTickPrivilegios((n) => n + 1);
        });
        sincronizarTipoCambioDesdeNube(supabase);
        sincronizarVentanaRecoleccionDesdeNube(supabase, sucursal);
        sincronizarCandadoPostLiquidacionDesdeNube(supabase);
        sincronizarCandadoCancelarConsumoDesdeNube(supabase);
        sincronizarHoraLimiteValeDesdeNube(supabase);
        sincronizarBonosConfigDesdeNube(supabase);
      }
      sincronizarPinsCubreTurnoDesdeNube(supabase, sucursal).then((r) => {
        if (r.cambio) setTickCubreTurno((n) => n + 1);
      });
    };
    // Config rara vez cambia; 2 min basta y baja mucho el Disk IO del plan Nano.
    const id = setInterval(sync, 120_000);
    return () => clearInterval(id);
  }, [sesion, supabase, sucursal]);

  useEffect(() => {
    fijarSesionPrivilegios(sesion ? user : null);
    return () => fijarSesionPrivilegios(null);
  }, [sesion, user]);

  useEffect(() => {
    if (!sesion || !user) return;
    const hubContab = vista === VISTA_HUB_CONTABILIDAD;
    const hubEstad = vista === VISTA_HUB_ESTADISTICAS;
    const permitido = hubContab
      ? puedeVerSeccionContabilidad(user.rol, user.id)
      : hubEstad
        ? puedeVerSeccionEstadisticas(user.rol, user.id)
        : puedeVerModulo(user.rol, vista, user.id);
    if (!permitido) {
      const nav = modulosParaSidebar(user.rol, user.id);
      const sub = submodulosContabilidadVisibles(user.rol, user.id);
      const subEst = submodulosEstadisticasVisibles(user.rol, user.id);
      setVista(nav[0] || sub[0] || subEst[0] || VISTA_HUB_CONTABILIDAD || 'Inicio');
    }
  }, [sesion, user, vista, tickPrivilegios]);

  useEffect(() => {
    if (mobile) setSidebarOpen(false);
  }, [mobile]);

  useEffect(() => {
    configurarContextoAuditoria({ supabase, user: user || null, sucursal });
  }, [supabase, user, sucursal]);

  const irAModulo = useCallback(
    (m, opts = {}) => {
      if (modoOffline && !moduloPermitidoOffline(m)) {
        alert(
          'Caja en MODO OFFLINE.\n\nSolo puedes usar Ventas.\nInventario, cortes y el resto están bloqueados hasta que regrese internet (las ventas se sincronizan solas).',
        );
        setVista('Ventas');
        setSidebarOpen(false);
        return;
      }
      const okHubContab = m === VISTA_HUB_CONTABILIDAD && puedeVerSeccionContabilidad(user?.rol, user?.id);
      const okHubEstad = m === VISTA_HUB_ESTADISTICAS && puedeVerSeccionEstadisticas(user?.rol, user?.id);
      if (!okHubContab && !okHubEstad && !puedeVerModulo(user?.rol, m, user?.id)) {
        if (m === 'Vales y Préstamos') {
          alert(
            'Tu usuario no tiene acceso a «Vales y Préstamos».\n\n' +
              'Pide al administrador: Configuración → Privilegios → marcar «Vales y Préstamos» para tu rol/usuario.\n\n' +
              'Mientras tanto, puedes aprobar vales desde Incidencias → Pendientes (botón Aprobar vale).',
          );
        }
        return;
      }
      if (m === 'Incidencias') {
        const abrePendientes = puedeVerBandejaPendientesIncidencias(user?.rol, user?.id);
        setBuzonPestana(opts.pestana || (abrePendientes ? 'pendientes' : 'incidencias'));
      }
      if (m === 'Checador') {
        setChecadorPestana(opts.pestana || 'reloj');
      }
      if (m === 'Productos') {
        setProductosVistaInicial(opts.vista || null);
        setProductosDestinoTraspaso(opts.destinoTraspaso || null);
        setProductosLineasTraspaso(opts.lineasTraspaso || null);
        setProductosNotasTraspaso(opts.notasTraspaso || null);
        setProductosTraspasoIdInicial(opts.traspasoId || null);
        const sucRec = normalizarCodigoTienda(opts.sucursalRecepcion);
        if (sucRec && sucRec !== normalizarCodigoTienda(sucursal)) {
          setSucursal(sucRec);
          guardarSucursalLocal(sucRec);
        }
      }
      if (m === 'Compras') {
        setComprasCompraIdInicial(opts.compraId || null);
        const sucRec = normalizarCodigoTienda(opts.sucursalRecepcion);
        if (sucRec && sucRec !== normalizarCodigoTienda(sucursal)) {
          setSucursal(sucRec);
          guardarSucursalLocal(sucRec);
        }
      }
      if (m === 'Vales y Préstamos' && (opts.pestana || opts.retorno)) {
        setValesNavOpts({ pestana: opts.pestana || null, retorno: opts.retorno || null });
        if (opts.retorno) setValesRetornoModulo(opts.retorno);
      }
      if (m === 'RH ABA3B' && opts.alta) {
        setRhAltaInicial(opts.alta);
      }
      setVista(m);
      setSidebarOpen(false);
      if (user) {
        void auditarVista(supabase, { user, sucursal, vista: m });
      }
    },
    [user, modoOffline, sucursal, supabase],
  );

  const irAIncidencias = useCallback(() => {
    setBuzonPestana('incidencias');
    irAModulo('Incidencias', { pestana: 'incidencias' });
  }, [irAModulo]);

  const completarLogin = useCallback(
    async (data, { ajustarSucursal, autorizacionAdmin = false, autorizacionAdminDispositivo = false, cubreTurno = false, socio3b = false } = {}) => {
      const esSocioSesion = socio3b || esUsuarioSocio3B(data);
      const terminalFijada = Boolean(CAJA_FISICA_FIJA_ENV || tiendaFijadaParaAcceso);
      let sucursalLogin = sucursal;

      if (!esSocioSesion) {
        const vinculo = evaluarVinculoDispositivo(data, {
          terminalFijada,
          autorizacionAdminDispositivo,
          esMovil: detectarMobile(),
        });
        if (vinculo.requiereAutorizacionAdminDispositivo) {
          // Si venimos de «fuera de horario», quitar ese panel para que se vea
          // el de segundo dispositivo (si no, Autorizar entrada se queda trabado).
          setPendienteAutorizacionTurno(null);
          setPendienteAutorizacionDispositivo({ user: data, ajustarSucursal, error: vinculo.error });
          setPinAdminAutorizacion('');
          setPin('');
          return false;
        }
        if (!vinculo.ok) {
          setPendienteAutorizacionTurno(null);
          setPinAdminAutorizacion('');
          alert(vinculo.error);
          setPin('');
          return false;
        }
        // Administrador: nunca anclar a dispositivo; liberar vínculo residual si existiera.
        if (esAdministradorSinAnclaje(data.rol) && data.id && data.dispositivo_id) {
          void liberarDispositivoUsuario(supabase, data.id);
          data.dispositivo_id = null;
        }
        // No mover la caja a la sucursal del admin: el admin entra en la tienda seleccionada.
        if (
          !esAdministradorSinAnclaje(data.rol) &&
          ajustarSucursal &&
          normalizarCodigoTienda(ajustarSucursal) !== normalizarCodigoTienda(sucursal)
        ) {
          sucursalLogin = ajustarSucursal;
          setSucursal(ajustarSucursal);
          guardarSucursalLocal(ajustarSucursal);
          if (tiendaFijadaParaAcceso) bloquearTiendaEnEsteEquipo(ajustarSucursal);
        }
        if (vinculo.vincular && data.id && !esAdministradorSinAnclaje(data.rol)) {
          const resVinculo = await vincularDispositivoUsuario(supabase, data.id, vinculo.deviceId, data, {
            autorizacionAdminDispositivo,
          });
          if (!resVinculo.ok) {
            setPendienteAutorizacionTurno(null);
            setPinAdminAutorizacion('');
            alert(resVinculo.error);
            setPin('');
            return false;
          }
          if (resVinculo.dispositivo_id) data.dispositivo_id = resVinculo.dispositivo_id;
          if (resVinculo.dispositivo_id_2) data.dispositivo_id_2 = resVinculo.dispositivo_id_2;
        }
        // El móvil del cajero queda como equipo de esta tienda, para Ticket recepción.
        if (
          normalizarRol(data.rol) === 'Cajero'
          && detectarMobile()
          && sucursalLogin
          && !esCentralAdmin(sucursalLogin)
        ) {
          bloquearTiendaEnEsteEquipo(sucursalLogin);
          setTiendaFijadaParaAcceso(true);
        }
      }

      fijarSesionPrivilegios(data);
      setUser(data);
      setSesion(true);
      setPin('');
      setAvisoExtensionTurno(null);
      setPendienteAutorizacionTurno(null);
      setPendienteAutorizacionDispositivo(null);
      setPinAdminAutorizacion('');
      setEsperandoAprobacionTiempo(false);
      setEsperandoAprobacionSesion(false);
      setSolicitandoMasTiempo(false);
      setPendienteCubreTurno(false);
      setNombreCubre('');
      setTelefonoCubre('');
      limpiarAnunciosVistos();
      if (esRolCliente(data.rol) || esSocioSesion) {
        setVista('Socio 3B');
      } else if (data.esCtMovil) {
        // PIN móvil del CT: solo bandeja de solicitudes en el celular.
        setChecadorPestana('cubre');
        setVista('Checador');
      } else if (cubreTurno || data.esCubreTurno) {
        // PIN temporal / PIN de tienda cubre: entrar directo a caja (Ventas).
        setVista('Ventas');
      } else if (puedeVerModulo(data.rol, 'Checador', data.id)) {
        setChecadorPestana('reloj');
        setVista('Checador');
      } else {
        setVista('Inicio');
      }
      // Móvil admin/MAIN: mantener sesión abierta para recibir alerta de asalto.
      guardarSesionPersistenteMovil({
        user: data,
        sucursal: sucursalLogin,
        vista: esRolCliente(data.rol) || esSocioSesion
          ? 'Socio 3B'
          : data.esCtMovil
            ? 'Checador'
            : (cubreTurno || data.esCubreTurno)
              ? 'Ventas'
              : puedeVerModulo(data.rol, 'Checador', data.id)
                ? 'Checador'
                : 'Inicio',
      });
      const loginRow = {
        usuario_id: typeof data.id === 'string' && data.id.startsWith('socio-') ? null : (data.id || null),
        nombre: data.nombre,
        sucursal: sucursalLogin,
        evento: esSocioSesion
          ? 'SOCIO_3B'
          : cubreTurno
            ? 'CUBRE_TURNO'
            : autorizacionAdmin || autorizacionAdminDispositivo
              ? 'ENTRADA_AUTORIZADA'
              : 'ENTRADA',
        turno_id: turnoActual()?.id || null,
      };
      if (cubreTurno && data.telefono) loginRow.telefono = data.telefono;
      void supabase.from('logins').insert([loginRow]).then(({ error }) => {
        if (error?.message?.includes('telefono')) {
          const { telefono: _t, ...sinTel } = loginRow;
          void supabase.from('logins').insert([sinTel]);
        }
      });
      configurarContextoAuditoria({ supabase, user: data, sucursal: sucursalLogin });
      void auditarLogin(supabase, {
        user: data,
        sucursal: sucursalLogin,
        evento: loginRow.evento,
        extra: {
          autorizacion_admin: Boolean(autorizacionAdmin),
          autorizacion_admin_dispositivo: Boolean(autorizacionAdminDispositivo),
          cubre_turno: Boolean(cubreTurno),
          socio_3b: Boolean(esSocioSesion),
        },
      });

      // Tras PIN exitoso en móvil/PWA: ofrecer Face ID / huella (modal con gesto real; no cubre turno / socio).
      if (
        !cubreTurno
        && !esSocioSesion
        && data.id
        && convieneOfrecerBiometria()
        && !usuarioTieneBiometriaEnEquipo(data.id, sucursalLogin)
        && !yaSeOfrecioBiometria(data.id, sucursalLogin)
      ) {
        setOfertaBiometria({ user: data, sucursal: sucursalLogin });
      }

      return true;
    },
    [sucursal, tiendaFijadaParaAcceso, supabase],
  );

  const aceptarOfertaBiometria = useCallback(async () => {
    if (!ofertaBiometria?.user?.id) return;
    setRegistrandoBiometria(true);
    try {
      const reg = await registrarBiometriaTrasLogin({
        user: ofertaBiometria.user,
        sucursal: ofertaBiometria.sucursal,
      });
      if (reg.ok) {
        setBiometriaLista(true);
        setOfertaBiometria(null);
        alert('Biometría activada en este teléfono. También puedes seguir entrando con PIN.');
        return;
      }
      if (reg.cancelado) {
        marcarOfertaBiometriaRespondida(ofertaBiometria.user.id, ofertaBiometria.sucursal, 'rechazada');
        setOfertaBiometria(null);
        return;
      }
      alert(reg.error || 'No se pudo activar la biometría. Puedes intentarlo de nuevo la próxima vez que entres con PIN.');
      setOfertaBiometria(null);
    } finally {
      setRegistrandoBiometria(false);
    }
  }, [ofertaBiometria]);

  const omitirOfertaBiometria = useCallback(() => {
    if (ofertaBiometria?.user?.id) {
      marcarOfertaBiometriaRespondida(ofertaBiometria.user.id, ofertaBiometria.sucursal, 'rechazada');
    }
    setOfertaBiometria(null);
  }, [ofertaBiometria]);

  const manejarLogin = async () => {
    if (!supabase) {
      alert('Configura VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en el archivo .env y reinicia el servidor de desarrollo.');
      return;
    }
    if (!codigoTiendaValido(sucursal)) {
      alert('La tienda actual no es válida. Vuelve a fijar la sucursal o revisa Configuración.');
      return;
    }
    const p = pin.trim();
    if (!p) return;

    // PIN temporal de cobertura CT (aceptada: solo esa tienda/fecha).
    try {
      const { validarPinTemporalCt, construirUsuarioDesdeSolicitudCt } = await import('./lib/cubreSolicitudes.js');
      const pinTemp = await validarPinTemporalCt(supabase, p, sucursal);
      if (pinTemp.ok && pinTemp.solicitud) {
        const u = construirUsuarioDesdeSolicitudCt(pinTemp.solicitud);
        await completarLogin(u, { cubreTurno: true });
        return;
      }
      // PIN reconocido pero no usable ahora (otra tienda / día futuro / vencido).
      if (pinTemp.error && pinTemp.razon && pinTemp.razon !== 'falta_tabla') {
        alert(pinTemp.error);
        setPin('');
        return;
      }
    } catch {
      /* tabla aún no migrada: seguir flujo normal */
    }

    // PIN personal CT (solo celular / PWA): bandeja de solicitudes.
    try {
      const { validarPinMovilCt } = await import('./lib/cubreTurnoPinMovil.js');
      const pinMovil = await validarPinMovilCt(supabase, p);
      if (pinMovil.ok && pinMovil.usuario) {
        await completarLogin(pinMovil.usuario, { cubreTurno: true });
        return;
      }
      // Solo bloquear si el PIN sí es de un CT (no cortar login de admin/cajero).
      if (pinMovil.pinCt && (pinMovil.soloMovil || pinMovil.dispositivoAjeno || pinMovil.accesoBloqueado)) {
        alert(pinMovil.error);
        setPin('');
        return;
      }
    } catch {
      /* best-effort */
    }

    // Siempre refrescar el PIN de esta tienda desde Supabase antes de validar (todas las cajas).
    const syncPin = await refrescarPinCubreTurnoSucursal(supabase, sucursal);
    setTickCubreTurno((n) => n + 1);
    const pinCubreRemoto = String(syncPin.pin || '').trim();
    if (esPinCubreTurno(p, pinCubreRemoto)) {
      setPendienteCubreTurno(true);
      setPendienteAutorizacionTurno(null);
      setPendienteAutorizacionDispositivo(null);
      setPin('');
      return;
    }

    // PIN Socio 3B (Configuración): acceso sin nómina / sin RH
    const socioPin = await buscarSocioPorPinAcceso(supabase, p);
    if (socioPin.aviso && !socioPin.data) {
      // columna faltante: no bloquear login normal
      console.warn(socioPin.aviso);
    }
    if (socioPin.data) {
      const u = usuarioSesionDesdeSocio3B(socioPin.data);
      await completarLogin(u, { socio3b: true });
      return;
    }

    let { user: data, error, avisoSucursal, sinColumnaSucursal, ajustarSucursal, sucursalReal } =
      await buscarUsuarioPorPinYSucursal(supabase, p, sucursal);
    olvidarPunSesion();
    if (!data && !error) {
      const porPun = await entrarConPun(supabase, p);
      if (porPun.ok) {
        recordarPunSesion(p);
        data = porPun.user;
      }
    }
    if (!data && !error && esCentralAdmin(sucursal)) {
      const rec = await usuarioDesdePinRecolector(supabase, p);
      if (rec.error) {
        alert(rec.error);
        setPin('');
        return;
      }
      if (rec.user) data = rec.user;
    }
    if (error) {
      alert(error);
      setPin('');
      return;
    }
    if (sinColumnaSucursal) {
      console.warn('Ejecuta supabase/fix_usuarios_sucursal.sql para ligar usuarios a sucursal.');
    }
    if (data) {
      // Refresca horarios/tolerancia de esta tienda antes de validar ventana.
      try {
        await sincronizarTurnosDesdeNube(supabase, sucursal);
      } catch {
        /* no bloquear login */
      }
      // Autorización remota del panel admin (nube) → local.
      try {
        const { sincronizarAutorizacionFueraHorarioDesdeNube } = await import('./lib/autorizacionTurnoFueraHorario.js');
        await sincronizarAutorizacionFueraHorarioDesdeNube(supabase, data.id, sucursal);
      } catch {
        /* tabla opcional */
      }
      const accesoTurno = usuarioAutorizadoLogin(data, new Date(), null, sucursal);
      if (!accesoTurno.ok) {
        setPendienteAutorizacionTurno({ user: data, error: accesoTurno.error, ajustarSucursal });
        setPendienteAutorizacionDispositivo(null);
        setPin('');
        return;
      }
      await completarLogin(data, { ajustarSucursal, autorizacionAdmin: Boolean(accesoTurno.autorizacionAdmin) });
      return;
    }

    // PIN no es de usuario ni de cubre turno: mensajes claros (tabla faltante / sync / otra tienda).
    if (syncPin.sinTabla) {
      alert(
        `PIN incorrecto.\n\n${syncPin.aviso || AVISO_SIN_TABLA_PIN_CUBRE}\n\nSin esa tabla, el PIN de cubre turno no se puede verificar en la nube.`,
      );
    } else if (syncPin.ok === false && syncPin.error) {
      alert(`PIN incorrecto.\n\nNo se pudo verificar el PIN de cubre turno en la nube: ${syncPin.error}`);
    } else {
      let otraTienda = null;
      try {
        const cruzado = await sucursalDePinCubreTurno(supabase, p);
        if (cruzado.sucursal && normalizarCodigoTienda(cruzado.sucursal) !== normalizarCodigoTienda(sucursal)) {
          otraTienda = cruzado.sucursal;
        }
      } catch {
        /* ignore */
      }
      if (otraTienda) {
        alert(
          `PIN incorrecto en ${etiquetaTienda(sucursal)}.\n\nEse PIN de cubre turno corresponde a ${etiquetaTienda(otraTienda)}. Cambia la tienda de esta caja o usa el PIN de esta sucursal.`,
        );
      } else {
        alert(avisoSucursal ? mensajePinSucursalIncorrecta(etiquetaTienda(sucursal), sucursalReal) : 'PIN incorrecto');
      }
    }
    setPin('');
  };

  const manejarLoginBiometrico = async () => {
    if (!supabase) {
      alert('Configura VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en el archivo .env y reinicia el servidor de desarrollo.');
      return;
    }
    if (!codigoTiendaValido(sucursal)) {
      alert('La tienda actual no es válida. Vuelve a fijar la sucursal o revisa Configuración.');
      return;
    }
    setBiometriaCargando(true);
    try {
      const bio = await autenticarConBiometria(sucursal);
      if (!bio.ok) {
        if (bio.sinLlave) setBiometriaLista(false);
        if (!bio.cancelado) alert(bio.error || 'Biometría no disponible.');
        return;
      }
      const { user: data, error } = await buscarUsuarioPorId(supabase, bio.userId);
      if (error || !data) {
        alert(error || 'Usuario no encontrado. Entra con PIN.');
        return;
      }
      try {
        await sincronizarTurnosDesdeNube(supabase, sucursal);
      } catch {
        /* no bloquear */
      }
      try {
        const { sincronizarAutorizacionFueraHorarioDesdeNube } = await import('./lib/autorizacionTurnoFueraHorario.js');
        await sincronizarAutorizacionFueraHorarioDesdeNube(supabase, data.id, sucursal);
      } catch {
        /* opcional */
      }
      const accesoTurno = usuarioAutorizadoLogin(data, new Date(), null, sucursal);
      if (!accesoTurno.ok) {
        setPendienteAutorizacionTurno({ user: data, error: accesoTurno.error, ajustarSucursal: false });
        setPendienteAutorizacionDispositivo(null);
        return;
      }
      await completarLogin(data, { autorizacionAdmin: Boolean(accesoTurno.autorizacionAdmin) });
    } finally {
      setBiometriaCargando(false);
    }
  };

  const manejarEntradaCubreTurno = async () => {
    const val = validarDatosCubreTurno({ nombre: nombreCubre, telefono: telefonoCubre });
    if (!val.ok) return alert(val.error);
    setEnviandoCubre(true);
    try {
      const data = construirUsuarioCubreTurno({
        nombre: val.nombre,
        telefono: val.telefono,
        sucursal,
      });
      await completarLogin(data, { cubreTurno: true });
    } finally {
      setEnviandoCubre(false);
    }
  };

  const manejarSolicitarMasTiempoLogin = async () => {
    if (!pendienteAutorizacionTurno?.user) return;
    if (!supabase) return alert('Sin conexión. No se puede enviar la solicitud.');
    setSolicitandoMasTiempo(true);
    try {
      const res = await solicitarExtensionTurno(supabase, {
        usuario: pendienteAutorizacionTurno.user,
        sucursal,
        origen: 'login',
      });
      if (!res.ok) {
        alert(res.error || 'No se pudo enviar la solicitud.');
        return;
      }
      setEsperandoAprobacionTiempo(true);
      if (res.reutilizada) {
        /* ya había solicitud pendiente */
      } else if (res.mensaje) {
        /* ok */
      }
    } finally {
      setSolicitandoMasTiempo(false);
    }
  };

  const manejarAutorizacionAdminDispositivo = async () => {
    if (!pendienteAutorizacionDispositivo?.user || !supabase) return;
    const p = pinAdminAutorizacion.trim();
    if (!p) return alert('Indica el PIN del administrador.');
    setAutorizandoTurno(true);
    const auth = await verificarPinAdministradorGlobal(supabase, p);
    setAutorizandoTurno(false);
    if (!auth.ok) return alert(auth.error);
    void auditarPinAdmin(supabase, {
      admin: auth.user,
      usuarioObjetivo: pendienteAutorizacionDispositivo.user,
      sucursal,
      motivo: 'segundo_dispositivo',
    });
    await completarLogin(pendienteAutorizacionDispositivo.user, {
      ajustarSucursal: pendienteAutorizacionDispositivo.ajustarSucursal,
      autorizacionAdminDispositivo: true,
    });
  };

  const forzarCierreSesionPorTurno = useCallback(() => {
    if (user?.id && sucursal) limpiarExtensionSesionTurno(user.id, sucursal);
    olvidarPunSesion();
    setAvisoExtensionTurno(null);
    setEsperandoAprobacionSesion(false);
    setSolicitandoMasTiempo(false);
    setOfertaBiometria(null);
    setSesion(false);
    setUser(null);
    setVista('Inicio');
    setPin('');
  }, [user, sucursal]);

  const aceptarExtensionTurno = useCallback(() => {
    if (!user?.id || !sucursal) return;
    otorgarExtensionSesionTurno({
      usuarioId: user.id,
      sucursal,
      minutos: MINUTOS_EXTENSION_SESION,
      turnoId: avisoExtensionTurno?.turnoId || turnoIdParaUsuario(user) || null,
    });
    setAvisoExtensionTurno(null);
  }, [user, sucursal, avisoExtensionTurno]);

  /** Desde sesión abierta (turno vencido): pide más tiempo al admin por notificación. */
  const solicitarMasTiempoSesion = useCallback(async () => {
    if (!user?.id || !sucursal) return;
    if (!supabase) {
      alert('Sin conexión. No se puede enviar la solicitud.');
      return;
    }
    setSolicitandoMasTiempo(true);
    try {
      const res = await solicitarExtensionTurno(supabase, {
        usuario: user,
        sucursal,
        origen: 'sesion',
      });
      if (!res.ok) {
        alert(res.error || 'No se pudo enviar la solicitud.');
        return;
      }
      setEsperandoAprobacionSesion(true);
    } finally {
      setSolicitandoMasTiempo(false);
    }
  }, [user, sucursal, supabase]);

  // Login: espera aprobación remota (admin en celular) → sincroniza y entra.
  useEffect(() => {
    if (!esperandoAprobacionTiempo || !pendienteAutorizacionTurno?.user || !supabase || !sucursal) {
      return undefined;
    }
    let cancelado = false;
    const uid = pendienteAutorizacionTurno.user.id;
    const userPend = pendienteAutorizacionTurno.user;
    const ajustar = pendienteAutorizacionTurno.ajustarSucursal;

    const tick = async () => {
      try {
        const { sincronizarAutorizacionFueraHorarioDesdeNube } = await import(
          './lib/autorizacionTurnoFueraHorario.js'
        );
        const sync = await sincronizarAutorizacionFueraHorarioDesdeNube(supabase, uid, sucursal);
        if (cancelado) return;
        if (sync.vigente) {
          setEsperandoAprobacionTiempo(false);
          setPendienteAutorizacionTurno(null);
          await completarLogin(userPend, { ajustarSucursal: ajustar, autorizacionAdmin: true });
          return;
        }
        const st = await estadoSolicitudExtensionEmpleado(supabase, { usuarioId: uid, sucursal });
        if (cancelado) return;
        if (st.data?.estado === 'rechazada') {
          setEsperandoAprobacionTiempo(false);
          alert(
            st.data.motivo_rechazo
              ? `Solicitud rechazada: ${st.data.motivo_rechazo}`
              : 'El administrador rechazó la solicitud de más tiempo.',
          );
        }
      } catch {
        /* reintentar */
      }
    };

    void tick();
    const id = setInterval(() => void tick(), 6_000);
    return () => {
      cancelado = true;
      clearInterval(id);
    };
  }, [
    esperandoAprobacionTiempo,
    pendienteAutorizacionTurno,
    supabase,
    sucursal,
    completarLogin,
  ]);

  // Sesión abierta: espera aprobación → cierra modal de turno vencido.
  useEffect(() => {
    if (!esperandoAprobacionSesion || !user?.id || !sucursal || !supabase) return undefined;
    let cancelado = false;
    const tick = async () => {
      try {
        const { sincronizarAutorizacionFueraHorarioDesdeNube } = await import(
          './lib/autorizacionTurnoFueraHorario.js'
        );
        const sync = await sincronizarAutorizacionFueraHorarioDesdeNube(supabase, user.id, sucursal);
        if (cancelado) return;
        if (sync.vigente) {
          limpiarExtensionSesionTurno(user.id, sucursal);
          setAvisoExtensionTurno(null);
          setEsperandoAprobacionSesion(false);
          return;
        }
        const st = await estadoSolicitudExtensionEmpleado(supabase, {
          usuarioId: user.id,
          sucursal,
        });
        if (cancelado) return;
        if (st.data?.estado === 'rechazada') {
          setEsperandoAprobacionSesion(false);
          alert(
            st.data.motivo_rechazo
              ? `Solicitud rechazada: ${st.data.motivo_rechazo}`
              : 'El administrador rechazó la solicitud de más tiempo.',
          );
        }
      } catch {
        /* reintentar */
      }
    };
    void tick();
    const id = setInterval(() => void tick(), 6_000);
    return () => {
      cancelado = true;
      clearInterval(id);
    };
  }, [esperandoAprobacionSesion, user, sucursal, supabase]);

  const cerrarSesion = () => {
    if (sucursalLatido) void marcarPresenciaFueraDeLinea();
    if (user?.id && sucursal) limpiarExtensionSesionTurno(user.id, sucursal);
    if (user) {
      void auditarLogout(supabase, { user, sucursal });
    }
    limpiarAnunciosVistos();
    limpiarNotificacionesDispositivoMostradas();
    limpiarSesionPersistenteMovil();
    olvidarPunSesion();
    setAvisoExtensionTurno(null);
    setOfertaBiometria(null);
    setSesion(false);
    setUser(null);
    setVista('Inicio');
    setPin('');
    setPendienteCubreTurno(false);
    setNombreCubre('');
    setTelefonoCubre('');
    setPendienteAutorizacionTurno(null);
    setPendienteAutorizacionDispositivo(null);
    setPinAdminAutorizacion('');
    setEnviandoCubre(false);
    setAutorizandoTurno(false);
    setSolicitandoMasTiempo(false);
    setEsperandoAprobacionTiempo(false);
    setEsperandoAprobacionSesion(false);
    configurarContextoAuditoria({ user: null });
    // Remonta el campo PIN vacío para que el navegador no reutilice el valor anterior.
    setLoginPinKey((n) => n + 1);
  };

  const aplicarDesbloqueoTienda = () => {
    if (CAJA_FISICA_FIJA_ENV) return;
    desbloquearTiendaEnEsteEquipo();
    setTiendaFijadaParaAcceso(false);
    setSucursal('MAIN');
    guardarSucursalLocal('MAIN');
    refrescarListaSucursales();
    cerrarSesion();
    setPin('');
    setLoginPinKey((n) => n + 1);
  };

  /** Desbloqueo en login: solo con PIN de Administrador (si lo pulsa la sucursal sin PIN, no funciona). */
  const desbloquearTiendaConPinAdmin = async (pinAdmin) => {
    if (CAJA_FISICA_FIJA_ENV) return false;
    if (!supabase) {
      alert('Sin conexión a Supabase.');
      return false;
    }
    const p = String(pinAdmin || '').trim();
    if (!p) {
      alert('Indica el PIN del administrador.');
      return false;
    }
    setDesbloqueandoTienda(true);
    const auth = await verificarPinAdministradorGlobal(supabase, p);
    setDesbloqueandoTienda(false);
    if (!auth.ok) {
      alert(auth.error || 'PIN incorrecto. Solo un administrador puede desbloquear la tienda.');
      return false;
    }
    if (
      !confirm(
        `Autorizado por ${auth.nombre}.\n\n¿Desbloquear la tienda de este equipo?\nPodrás elegir MAIN, CEDIS u otra sucursal.`,
      )
    ) {
      return false;
    }
    void auditarPinAdmin(supabase, {
      admin: auth.user,
      sucursal,
      motivo: 'desbloquear_tienda',
    });
    aplicarDesbloqueoTienda();
    return true;
  };

  /** Desde Configuración: siempre exige PIN de administrador (aunque la sesión ya sea admin). */
  const desbloquearTiendaDesdeConfig = async (pinAdmin) => desbloquearTiendaConPinAdmin(pinAdmin);

  const agregarNuevaTienda = (raw) => {
    const r = agregarSucursalExtra(raw);
    if (r.ok) {
      refrescarListaSucursales();
      setSucursal(r.codigo);
    }
    return r;
  };

  const quitarTiendaExtra = (codigo) => {
    const c = normalizarCodigoTienda(codigo);
    const r = quitarSucursalExtra(codigo);
    if (r.ok) {
      refrescarListaSucursales();
      if (normalizarCodigoTienda(sucursal) === c) setSucursal('MAIN');
    }
    return r;
  };

  const puedeIngresarPin = Boolean(supabase) && codigoTiendaValido(sucursal) && !pendienteCubreTurno;
  const cubreTurnoHabilitado = useMemo(() => pinCubreTurnoActivo(sucursal), [sucursal, tickCubreTurno]);
  const cubreDatosListos = useMemo(
    () => datosCubreTurnoCompletos({ nombre: nombreCubre, telefono: telefonoCubre }),
    [nombreCubre, telefonoCubre],
  );

  const inventarioFuente = useMemo(() => {
    if (sesion && modoOffline && catalogoRespaldo?.length && !(inventario || []).length) {
      return catalogoRespaldo;
    }
    return inventario;
  }, [sesion, modoOffline, catalogoRespaldo, inventario]);

  const inventarioTienda = useMemo(
    () => (sesion ? inventarioParaSucursal(inventarioFuente, sucursal) : []),
    [sesion, inventarioFuente, sucursal],
  );

  useEffect(() => {
    if (modoOffline && vista !== 'Ventas') setVista('Ventas');
  }, [modoOffline, vista]);

  // La sesión de privilegios se lee al armar el menú. Tiene que estar puesta
  // en este render: si solo se fija en un efecto, Contabilidad no aparece.
  fijarSesionPrivilegios(sesion && user ? user : null);

  const modulosNav = useMemo(() => {
    if (!user) return [];
    // CT con PIN móvil: Checador + guías (procesos / tutorial CT).
    if (user.esCtMovil) return ['Checador', 'Procesos', 'Tutorial'];
    const all = modulosParaSidebar(user.rol, user.id);
    if (modoOffline) return all.filter((m) => moduloPermitidoOffline(m));
    return all;
  }, [user, modoOffline]);

  const subContabilidad = useMemo(() => {
    if (!user || modoOffline || user.esCtMovil) return [];
    // Cajero con solo Cobranza no debe ver el botón Contabilidad.
    if (!puedeVerSeccionContabilidad(user.rol, user.id)) return [];
    return submodulosContabilidadVisibles(user.rol, user.id);
  }, [user, modoOffline, tickPrivilegios]);

  const subEstadisticas = useMemo(() => {
    if (!user || modoOffline || user.esCtMovil) return [];
    return submodulosEstadisticasVisibles(user.rol, user.id);
  }, [user, modoOffline]);

  if (modoContratacionPublica) {
    return <ContratacionPublica supabase={supabaseConfigured ? supabase : null} />;
  }

  if (!sesion) {
    return (
      <PantallaLogin
        brandTitle={brandTitle}
        tiendaFijadaParaAcceso={tiendaFijadaParaAcceso}
        sucursal={sucursal}
        listaSucursales={listaSucursales}
        presenciaMap={presenciaMap}
        avisoPresencia={avisoPresencia}
        onCambiarSucursal={(codigo) => {
          setSucursal(codigo);
          setPin('');
          setPendienteCubreTurno(false);
          setNombreCubre('');
          setTelefonoCubre('');
          setPendienteAutorizacionTurno(null);
          setPendienteAutorizacionDispositivo(null);
          setPinAdminAutorizacion('');
          setLoginPinKey((n) => n + 1);
        }}
        onFijarTienda={() => {
          if (esCentralAdmin(sucursal)) {
            alert(
              'Central de administración (MAIN) no se fija en el equipo.\n\nEs el panel administrativo. Para almacén elige CEDIS (sí se puede fijar). Para caja de venta elige 3B5, 3B7, etc.',
            );
            return;
          }
          bloquearTiendaEnEsteEquipo(sucursal);
          if (!codigoTiendaBloqueadaLocal()) {
            alert('No se pudo fijar esa tienda.');
            return;
          }
          guardarSucursalLocal(sucursal);
          setTiendaFijadaParaAcceso(true);
        }}
        sucursalFijaEnv={CAJA_FISICA_FIJA_ENV ? SUCURSAL_FIJA_ENV : null}
        onDesbloquearTiendaConAdmin={!CAJA_FISICA_FIJA_ENV && tiendaFijadaParaAcceso ? desbloquearTiendaConPinAdmin : undefined}
        desbloqueandoTienda={desbloqueandoTienda}
        supabaseConfigured={supabaseConfigured}
        pin={pin}
        pinFieldKey={loginPinKey}
        onPinChange={(e) => setPin(e.target.value)}
        onLogin={manejarLogin}
        onLoginBiometrico={biometriaOk ? manejarLoginBiometrico : undefined}
        biometriaDisponible={biometriaLista}
        biometriaCargando={biometriaCargando}
        puedeIngresarPin={puedeIngresarPin}
        pendienteCubreTurno={pendienteCubreTurno}
        nombreCubre={nombreCubre}
        telefonoCubre={telefonoCubre}
        onNombreCubreChange={(e) => setNombreCubre(e.target.value)}
        onTelefonoCubreChange={(e) => setTelefonoCubre(e.target.value)}
        onConfirmarCubreTurno={manejarEntradaCubreTurno}
        onCancelarCubreTurno={() => {
          setPendienteCubreTurno(false);
          setNombreCubre('');
          setTelefonoCubre('');
          setPin('');
          setLoginPinKey((n) => n + 1);
        }}
        enviandoCubre={enviandoCubre}
        cubreDatosListos={cubreDatosListos}
        cubreTurnoHabilitado={cubreTurnoHabilitado}
        pendienteAutorizacionTurno={pendienteAutorizacionTurno}
        pendienteAutorizacionDispositivo={pendienteAutorizacionDispositivo}
        pinAdminAutorizacion={pinAdminAutorizacion}
        onPinAdminChange={(e) => setPinAdminAutorizacion(e.target.value)}
        onSolicitarMasTiempo={manejarSolicitarMasTiempoLogin}
        onAutorizarDispositivo={manejarAutorizacionAdminDispositivo}
        onCancelarAutorizacion={() => {
          setPendienteAutorizacionTurno(null);
          setPendienteAutorizacionDispositivo(null);
          setPinAdminAutorizacion('');
          setEsperandoAprobacionTiempo(false);
          setSolicitandoMasTiempo(false);
          setPin('');
          setLoginPinKey((n) => n + 1);
        }}
        autorizandoTurno={autorizandoTurno}
        solicitandoMasTiempo={solicitandoMasTiempo}
        esperandoAprobacionTiempo={esperandoAprobacionTiempo}
      />
    );
  }

  const puedeCambiarTienda = puedeCambiarTiendaLibremente(user?.rol);
  const rolNorm = normalizarRol(user?.rol);
  const esAdminOGerente = rolNorm === 'Administrador' || rolNorm === 'Gerente';
  // Admin/Gerente SIEMPRE pueden cambiar tienda en la sesión (necesario en celular / central).
  const puedeCambiarTiendaSesion = Boolean(puedeCambiarTienda || esAdminOGerente);
  const tiendaCajaFisicaBloqueada = Boolean(CAJA_FISICA_FIJA_ENV || tiendaFijadaParaAcceso);
  /** Solo panel central (MAIN / equipo sin caja de sucursal fijada). Las sucursales no ven valorización de inventario. */
  const consolaCentral = !tiendaCajaFisicaBloqueada;
  const contabilidadActiva = !modoOffline && (vista === VISTA_HUB_CONTABILIDAD || SUBMODULOS_CONTABILIDAD.includes(vista));
  const estadisticasActiva = !modoOffline && (vista === VISTA_HUB_ESTADISTICAS || SUBMODULOS_ESTADISTICAS.includes(vista));
  const puedeHubContabilidad = puedeVerSeccionContabilidad(user?.rol, user?.id);
  const volverContabilidadBtn = puedeHubContabilidad ? (
    <VolverContabilidad onClick={() => irAModulo(VISTA_HUB_CONTABILIDAD)} />
  ) : null;

  return (
    <div className={`app-shell${mobile ? ' app-shell--mobile' : ''}`}>
      {sidebarOpen && (
        <button
          type="button"
          className="app-sidebar-backdrop"
          aria-label="Cerrar menú"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <aside
        className={`app-sidebar app-sidebar--drawer${sidebarOpen ? ' app-sidebar--open' : ''}`}
        aria-hidden={!sidebarOpen}
      >
          <div className="app-sidebar-brand">
            <BrandLogo alt="" maxHeight={56} style={{ marginBottom: '0.35rem' }} />
            <div className="app-sidebar-title">{brandTitle}</div>
            <div className="brand-credit">By: A.Marrero</div>
            <button type="button" className="app-sidebar-close btn btn-ghost" onClick={() => setSidebarOpen(false)} aria-label="Cerrar">
              <Icon name="x" size={20} />
            </button>
          </div>
          <AppSidebarNav
            modulosNav={modulosNav}
            vista={vista}
            subContabilidad={subContabilidad}
            contabilidadActiva={contabilidadActiva}
            subEstadisticas={subEstadisticas}
            estadisticasActiva={estadisticasActiva}
            onNavigate={irAModulo}
            onItemClick={() => setSidebarOpen(false)}
          />
          {mobile && (
            <div style={{ padding: '0.75rem 1rem 1.25rem', marginTop: 'auto', borderTop: '1px solid rgba(0,0,0,0.08)' }}>
              <button
                type="button"
                className="btn btn-danger"
                style={{ width: '100%' }}
                onClick={() => {
                  setSidebarOpen(false);
                  cerrarSesion();
                }}
              >
                <BtnLabel icon="logOut">Cerrar sesión</BtnLabel>
              </button>
            </div>
          )}
      </aside>

      <main className="app-main">
        <header className="app-header">
          <div className="app-header-top">
            <button type="button" className="btn btn-ghost app-header-menu" onClick={() => setSidebarOpen((o) => !o)} aria-label="Menú">
              <Icon name="menu" size={20} />
            </button>
            <h2 className="header-title app-header-title" style={{ color: colorDeModulo(vista) }}>
              <Icon name={iconoDeModulo(vista)} size={22} style={{ color: colorDeModulo(vista) }} />
              {etiquetaModuloSidebar(null, vista)}
            </h2>
            <RelojNogales />
            <div className="app-header-quick">
              {puedeRecibirNotificacionesDispositivo(user) && (
                <BotonActivarNotificaciones supabase={supabase} user={user} />
              )}
              <BadgeNotificacionesContabilidad
                supabase={supabase}
                sucursal={sucursal}
                user={user}
                onClick={() => {
                  // Campanita = solo incidencias del formulario de reporte.
                  if (puedeAbrirBandejaIncidencias(user?.rol, user?.id) && puedeVerModulo(user?.rol, 'Incidencias', user?.id)) {
                    setBuzonPestana('pendientes');
                    irAModulo('Incidencias');
                    return;
                  }
                  setValesIrPendientes(true);
                  if (puedeVerModulo(user?.rol, 'Vales y Préstamos', user?.id)) {
                    irAModulo('Vales y Préstamos', { pestana: 'pendientes' });
                    return;
                  }
                  alert('No tienes acceso a Incidencias. Revisa privilegios de Incidencias o Vales y Préstamos.');
                }}
              />
            </div>
          </div>
          <div className="app-header-meta">
            {puedeCambiarTiendaSesion ? (
              <div className="app-header-tienda">
                <SelectorSucursal
                  className="select app-header-select"
                  value={sucursal}
                  onChange={setSucursal}
                  lista={listaSucursales}
                  presenciaMap={presenciaMap}
                  avisoPresencia={avisoPresencia}
                  title="Cambiar tienda activa · punto verde = POS abierto en esa sucursal"
                />
              </div>
            ) : (
              <span className="badge app-header-badge" title={avisoPresencia || undefined}>
                <span
                  className={`sucursal-dot ${presenciaMap?.[normalizarCodigoTienda(sucursal)]?.online ? 'is-online' : 'is-offline'}`}
                  style={{ display: 'inline-block', marginRight: '0.35rem', verticalAlign: 'middle' }}
                  aria-hidden
                />
                {etiquetaTienda(sucursal)}
              </span>
            )}
            <div className="app-header-meta-scroll">
            {avisoPresencia && (
              <span className="muted" style={{ fontSize: '0.72rem', maxWidth: 220 }} title={avisoPresencia}>
                {avisoPresencia.includes('Falta la tabla') ? 'Presencia: falta SQL en Supabase' : 'Presencia: aviso'}
              </span>
            )}
            <span className="app-header-user">{user?.nombre}</span>
            {modoOffline && (
              <span className="badge" style={{ background: '#991b1b', color: '#fff', fontWeight: 800 }}>
                OFFLINE
              </span>
            )}
            {esUsuarioCubreTurno(user) && (
              <span className="badge" style={{ background: 'rgba(225,153,41,0.15)', color: 'var(--brand-gold)' }}>
                Cubre turno
              </span>
            )}
            <span className="muted app-header-rol">{normalizarRol(user?.rol)}</span>
            <span className="muted app-header-dolar">Dólar: ${Number(tipoCambio).toFixed(2)}</span>
            <div className="app-header-tools">
              <BotonLimpiarCache />
              <button type="button" className="btn btn-danger btn-sm-mobile" onClick={cerrarSesion}>
                <BtnLabel icon="logOut">Salir</BtnLabel>
              </button>
            </div>
            </div>
          </div>
        </header>

        {modoOffline ? (
          <BannerModoOffline
            pendientes={ventasOfflinePendientes}
            syncing={syncVentasOffline}
            ultimoSyncMsg={ultimoSyncMsg}
            onSyncAhora={intentarSync}
          />
        ) : (
          <BannerSyncPendiente
            pendientes={ventasOfflinePendientes}
            syncing={syncVentasOffline}
            onSyncAhora={intentarSync}
          />
        )}

        <div key={vista} className="app-content app-page-enter">
          {vista === 'Inicio' && (
            <Inicio
              supabase={supabase}
              sucursal={sucursal}
              inventario={inventarioTienda}
              inventarioCompleto={inventario}
              user={user}
              cargarDatos={cargarDatos}
              onNavigate={irAModulo}
              onIrIncidencias={irAIncidencias}
              puedeModulo={(m) => puedeVerModulo(user?.rol, m, user?.id)}
              consolaCentral={consolaCentral}
            />
          )}
          {vista === 'Incidencias' && (
            <Buzon
              supabase={supabase}
              sucursal={sucursal}
              user={user}
              pestanaInicial={buzonPestana}
              onNavigate={irAModulo}
              onIrValesPendientes={(notif) => {
                const sid = notif?.sucursal_id;
                if (sid && String(sid).toUpperCase() !== String(sucursal || '').toUpperCase()) {
                  setSucursal(String(sid).toUpperCase());
                }
                setValesIrPendientes(true);
                if (puedeVerModulo(user?.rol, 'Vales y Préstamos', user?.id)) {
                  irAModulo('Vales y Préstamos', { pestana: 'pendientes' });
                } else {
                  alert('No tienes acceso al módulo Vales y Préstamos. Pide al administrador que te lo habilite.');
                }
              }}
            />
          )}
          {vista === 'Ventas' && (
            <Ventas
              supabase={supabase}
              user={user}
              sucursal={sucursal}
              tipoCambio={tipoCambio}
              inventario={inventarioTienda}
              cargarDatos={cargarDatos}
              fusionarProducto={fusionarProductoEnCatalogo}
              busqueda={busqueda}
              setBusqueda={setBusqueda}
              modoOffline={modoOffline}
              forzarOffline={forzarOffline}
              onVentaOfflineLocal={aplicarVentaOfflineLocal}
            />
          )}
          {vista === 'Escáner caja' && (
            <EscanerMovil
              supabase={supabase}
              user={user}
              sucursal={sucursal}
              inventario={inventarioTienda}
              onVolver={() => irAModulo('Ventas')}
            />
          )}
          {vista === 'Ticket recepción' && (
            <TicketRecepcionMovil
              supabase={supabase}
              user={user}
              sucursal={sucursal}
              onVolver={() => irAModulo('Compras')}
            />
          )}
          {vista === 'Corte de caja' && (
            <CorteCaja supabase={supabase} sucursal={sucursal} user={user} inventario={inventarioTienda} inventarioCompleto={inventario} cargarDatos={cargarDatos} />
          )}
          {vista === VISTA_HUB_CONTABILIDAD && (
            <Contabilidad submodulosVisibles={subContabilidad} onNavigate={irAModulo} />
          )}
          {vista === 'Tesorería' && (
            <>
              <VolverContabilidad onClick={() => irAModulo(VISTA_HUB_CONTABILIDAD)} />
              <Tesoreria supabase={supabase} user={user} />
            </>
          )}
          {vista === 'Liquidación recolecciones' && (
            <>
              <VolverContabilidad onClick={() => irAModulo(VISTA_HUB_CONTABILIDAD)} />
              <LiquidacionRecolecciones supabase={supabase} user={user} />
            </>
          )}
          {vista === 'Conciliaciones' && (
            <>
              <VolverContabilidad onClick={() => irAModulo(VISTA_HUB_CONTABILIDAD)} />
              <Conciliaciones supabase={supabase} user={user} />
            </>
          )}
          {vista === 'Consolidación' && (
            <>
              <VolverContabilidad onClick={() => irAModulo(VISTA_HUB_CONTABILIDAD)} />
              <Consolidacion supabase={supabase} user={user} />
            </>
          )}
          {vista === 'Compras vs inventario' && (
            <>
              <VolverContabilidad onClick={() => irAModulo(VISTA_HUB_CONTABILIDAD)} />
              <ConsolidacionComprasInventario supabase={supabase} user={user} />
            </>
          )}
          {vista === 'Revisión de compras' && (
            <>
              <VolverContabilidad onClick={() => irAModulo(VISTA_HUB_CONTABILIDAD)} />
              <RevisionCompras supabase={supabase} user={user} />
            </>
          )}
          {vista === 'Checar tickets' && (
            <ChecarTickets supabase={supabase} user={user} />
          )}
          {vista === 'Registro de gastos' && (
            <>
              <VolverContabilidad onClick={() => irAModulo(VISTA_HUB_CONTABILIDAD)} />
              <GastosEvidencia supabase={supabase} user={user} sucursal={sucursal} />
            </>
          )}
          {vista === 'Socio 3B' && (
            <>
              {!esRolCliente(user?.rol) ? (
                <VolverContabilidad onClick={() => irAModulo(VISTA_HUB_CONTABILIDAD)} />
              ) : null}
              <ClientesMaquinas supabase={supabase} user={user} sucursal={sucursal} />
            </>
          )}
          {vista === 'RC Virtual' && (
            <>
              <VolverContabilidad onClick={() => irAModulo(VISTA_HUB_CONTABILIDAD)} />
              <RcVirtual supabase={supabase} user={user} area="virtual" />
            </>
          )}
          {vista === 'RC Garage' && (
            <>
              <VolverContabilidad onClick={() => irAModulo(VISTA_HUB_CONTABILIDAD)} />
              <RcVirtual supabase={supabase} user={user} area="garage" />
            </>
          )}
          {vista === 'RC Abarrotes' && (
            <>
              <VolverContabilidad onClick={() => irAModulo(VISTA_HUB_CONTABILIDAD)} />
              <RcVirtual supabase={supabase} user={user} area="abarrotes" />
            </>
          )}
          {vista === 'Venta en Ruta' && (
            <VentaEnRuta
              supabase={supabase}
              user={user}
              inventario={inventario}
              sucursal={sucursal}
              onNavigate={irAModulo}
              cargarDatos={cargarDatos}
              fusionarProducto={fusionarProductoEnCatalogo}
            />
          )}
          {vista === 'Productos' && (
            <Productos
              supabase={supabase}
              inventario={inventarioTienda}
              inventarioCompleto={inventario}
              cargarDatos={cargarDatos}
              fusionarProducto={fusionarProductoEnCatalogo}
              user={user}
              sucursal={sucursal}
              consolaCentral={consolaCentral}
              vistaInicial={productosVistaInicial}
              destinoTraspasoInicial={productosDestinoTraspaso}
              lineasTraspasoInicial={productosLineasTraspaso}
              notasTraspasoInicial={productosNotasTraspaso}
              traspasoIdInicial={productosTraspasoIdInicial}
              onVistaInicialConsumida={() => {
                setProductosVistaInicial(null);
                setProductosDestinoTraspaso(null);
                setProductosLineasTraspaso(null);
                setProductosNotasTraspaso(null);
                setProductosTraspasoIdInicial(null);
              }}
            />
          )}
          {vista === 'Compras' && (
            <Compras
              supabase={supabase}
              sucursal={sucursal}
              inventario={inventarioTienda}
              cargarDatos={cargarDatos}
              fusionarProducto={fusionarProductoEnCatalogo}
              onNavigate={irAModulo}
              user={user}
              compraIdInicial={comprasCompraIdInicial}
              onCompraInicialConsumida={() => setComprasCompraIdInicial(null)}
            />
          )}
          {vista === 'Checador' && (
            <Checador
              supabase={supabase}
              sucursal={sucursal}
              user={user}
              sucursalesLista={listaSucursales}
              pestanaInicial={checadorPestana}
            />
          )}
          {vista === 'Check List' && (
            <CheckList
              supabase={supabase}
              sucursal={sucursal}
              user={user}
              onIrIncidencias={() => {
                setBuzonPestana('incidencias');
                irAModulo('Incidencias', { pestana: 'incidencias' });
              }}
            />
          )}
          {vista === 'Evaluación operativa' && (
            <EvaluacionOperativa supabase={supabase} sucursal={sucursal} user={user} />
          )}
          {vista === 'Proveedores' && (
            <Proveedores supabase={supabase} inventario={inventario} user={user} sucursal={sucursal} cargarDatos={cargarDatos} />
          )}
          {vista === 'Clientes' && <Clientes supabase={supabase} />}
          {vista === 'Usuarios' && (
            <Usuarios
              supabase={supabase}
              actor={user}
              sucursal={sucursal}
              sucursalesLista={listaSucursales}
              onUsuarioActualizado={(patch) => setUser((prev) => (prev && patch?.id != null && prev.id === patch.id ? { ...prev, ...patch } : prev))}
            />
          )}
          {vista === 'Consultas' && (
            <Consultas supabase={supabase} inventario={inventario} sucursal={sucursal} sucursalesLista={listaSucursales} cargarDatos={cargarDatos} user={user} />
          )}
          {vista === VISTA_HUB_ESTADISTICAS && (
            <Estadisticas submodulosVisibles={subEstadisticas} onNavigate={irAModulo} />
          )}
          {vista === 'Estadísticas Abarrotes' && (
            <>
              <VolverEstadisticas onClick={() => irAModulo(VISTA_HUB_ESTADISTICAS)} />
              <EstadisticasArea supabase={supabase} area="abarrotes" inventario={inventario} />
            </>
          )}
          {vista === 'Estadísticas Virtual' && (
            <>
              <VolverEstadisticas onClick={() => irAModulo(VISTA_HUB_ESTADISTICAS)} />
              <EstadisticasArea supabase={supabase} area="virtual" inventario={inventario} />
            </>
          )}
          {vista === 'Estadísticas Garage' && (
            <>
              <VolverEstadisticas onClick={() => irAModulo(VISTA_HUB_ESTADISTICAS)} />
              <EstadisticasArea supabase={supabase} area="garage" inventario={inventario} />
            </>
          )}
          {vista === 'Resumen operativo' && <ResumenOperativo supabase={supabase} inventarioCompleto={inventario} />}
          {vista === 'Auditoría' && (
            <AuditoriaUso supabase={supabase} user={user} sucursal={sucursal} />
          )}
          {vista === 'Reportes' && (
            <Reportes
              supabase={supabase}
              inventario={inventarioTienda}
              inventarioCompleto={inventario}
              sucursal={sucursal}
              sucursalesLista={listaSucursales}
              user={user}
              cargarDatos={cargarDatos}
            />
          )}
          {vista === 'Nómina' && (
            <>
              <VolverContabilidad onClick={() => irAModulo(VISTA_HUB_CONTABILIDAD)} />
              <Nomina supabase={supabase} sucursal={sucursal} user={user} />
            </>
          )}
          {vista === 'Panel RT' && (
            <RecoleccionesTraspasosContabilidad supabase={supabase} user={user} onVolverContabilidad={() => irAModulo(VISTA_HUB_CONTABILIDAD)} />
          )}
          {vista === 'IE VIRTUAL' && (
            <>
              <VolverContabilidad onClick={() => irAModulo(VISTA_HUB_CONTABILIDAD)} />
              <ContVirtual supabase={supabase} user={user} libro="antonio" sucursal={sucursal} />
            </>
          )}
          {vista === 'IE ABARROTES' && (
            <>
              <VolverContabilidad onClick={() => irAModulo(VISTA_HUB_CONTABILIDAD)} />
              <ContVirtual supabase={supabase} user={user} libro="francisco" sucursal={sucursal} />
            </>
          )}
          {vista === 'Libro diario' && (
            <>
              <VolverContabilidad onClick={() => irAModulo(VISTA_HUB_CONTABILIDAD)} />
              <LibroDiario supabase={supabase} sucursal={sucursal} />
            </>
          )}
          {vista === 'Auto Fin' && (
            <>
              <VolverContabilidad onClick={() => irAModulo(VISTA_HUB_CONTABILIDAD)} />
              <AutoFin supabase={supabase} user={user} />
            </>
          )}
          {vista === 'Crédito' && (
            <>
              <VolverContabilidad onClick={() => irAModulo(VISTA_HUB_CONTABILIDAD)} />
              <CreditoRuta supabase={supabase} user={user} />
            </>
          )}
          {vista === 'Cobranza' && (
            <>
              <VolverContabilidad onClick={() => irAModulo(VISTA_HUB_CONTABILIDAD)} />
              <CobranzaRuta supabase={supabase} user={user} sucursal={sucursal} />
            </>
          )}
          {vista === 'RH ABA3B' && (
            <>
              <VolverContabilidad onClick={() => irAModulo(VISTA_HUB_CONTABILIDAD)} />
              <RhAba3b
                supabase={supabase}
                user={user}
                sucursal={sucursal}
                altaInicial={rhAltaInicial}
                onAltaInicialConsumida={() => setRhAltaInicial(null)}
              />
            </>
          )}
          {vista === 'Contratación' && (
            <>
              <VolverContabilidad onClick={() => irAModulo(VISTA_HUB_CONTABILIDAD)} />
              <Contratacion supabase={supabase} user={user} onNavigate={irAModulo} />
            </>
          )}
          {vista === 'Archivo' && (
            <>
              <VolverContabilidad onClick={() => irAModulo(VISTA_HUB_CONTABILIDAD)} />
              <Archivo supabase={supabase} user={user} />
            </>
          )}
          {vista === 'Vales y Préstamos' && (
            <ValesPrestamos
              supabase={supabase}
              sucursal={sucursal}
              user={user}
              irAPendientes={valesIrPendientes}
              onPendientesVisto={() => setValesIrPendientes(false)}
              navOpts={valesNavOpts}
              onNavOptsVisto={() => setValesNavOpts(null)}
              retornoModulo={valesRetornoModulo}
              onRegresarCorte={
                valesRetornoModulo
                  ? () => {
                      irAModulo(valesRetornoModulo);
                      setValesRetornoModulo(null);
                    }
                  : undefined
              }
            />
          )}
          {vista === 'Corte Virtual' && <CorteVirtual supabase={supabase} sucursal={sucursal} user={user} onNavigate={irAModulo} />}
          {vista === 'Corte Abarrotes' && <CorteAbarrotes supabase={supabase} sucursal={sucursal} user={user} />}
          {vista === 'Corte Garage' && <CorteGarage supabase={supabase} sucursal={sucursal} user={user} />}
          {vista === 'Configuracion' && (
            <Configuracion
              supabase={supabase}
              tipoCambio={tipoCambio}
              setTipoCambio={setTipoCambio}
              sucursal={sucursal}
              setSucursal={setSucursal}
              sucursalesLista={listaSucursales}
              onAgregarSucursal={agregarNuevaTienda}
              onQuitarSucursalExtra={quitarTiendaExtra}
              tiendaNoCambiable={tiendaCajaFisicaBloqueada && !puedeCambiarTiendaSesion}
              bloqueoPorEntorno={Boolean(CAJA_FISICA_FIJA_ENV)}
              onDesbloquearTiendaBrowser={
                !CAJA_FISICA_FIJA_ENV && tiendaFijadaParaAcceso ? desbloquearTiendaDesdeConfig : undefined
              }
              desbloqueandoTienda={desbloqueandoTienda}
              puedeCambiarTiendaSesion={puedeCambiarTiendaSesion}
              onCambiarTiendaSesion={puedeCambiarTiendaSesion ? setSucursal : undefined}
              presenciaMap={presenciaMap}
              avisoPresencia={avisoPresencia}
              user={user}
              inventario={inventario}
              cargarDatos={cargarDatos}
            />
          )}
          {vista === 'Mensajes' && (
            <Mensajes supabase={supabase} sucursal={sucursal} user={user} />
          )}
          {vista === 'Procesos' && (
            <Procesos onNavigate={irAModulo} user={user} supabase={supabase} />
          )}
          {vista === 'Tutorial' && (
            <Tutorial
              tutorialIdInicial={user?.esCtMovil ? 'portal-ct' : null}
              soloIds={user?.esCtMovil ? ['portal-ct'] : null}
            />
          )}
          {vista === 'Ayuda' && <Ayuda user={user} />}
        </div>
        {user ? <ReleaseAvisoOverlay user={user} /> : null}
        {user ? <ActualizacionPendienteOverlay user={user} supabase={supabase} /> : null}
        {user && sucursal ? <VentaAbarrotesEnVivo supabase={supabase} sucursal={sucursal} /> : null}
        {user && sucursal ? <CorteCajaAutomatico supabase={supabase} sucursal={sucursal} user={user} /> : null}
        {user && sucursal ? (
          <CandadoCorteCajaOverlay
            supabase={supabase}
            user={user}
            sucursal={sucursal}
            vista={vista}
            onIrCorteCaja={() => {
              if (!puedeVerModulo(user?.rol, 'Corte de caja', user?.id)) {
                alert('Tu usuario no tiene acceso a Corte de caja. Pide al administrador que te lo habilite en Privilegios.');
                return;
              }
              irAModulo('Corte de caja');
            }}
            onSalir={cerrarSesion}
          />
        ) : null}
        <AnuncioPosOverlay supabase={supabase} onIrVentas={() => irAModulo('Ventas')} />
        {user && !user.esCtMovil ? (
          <AlertaConsumoLimiteOverlay supabase={supabase} user={user} />
        ) : null}
        {user && !user.esCtMovil ? (
          <AlertaCtOverlay
            supabase={supabase}
            user={user}
            sucursal={sucursal}
            onIrCubreTurnos={() => irAModulo('Checador', { pestana: 'cubre' })}
          />
        ) : null}
        {user ? (
          <AlertaFondoServicioOverlay
            supabase={supabase}
            user={user}
            sucursal={sucursal}
          />
        ) : null}
        {user && !user.esCtMovil ? (
          <AlertaCancelacionRutaOverlay
            supabase={supabase}
            user={user}
          />
        ) : null}
        {user && !user.esCtMovil && esRolRepartidor(user.rol) ? (
          <AlertaAprobacionCobroRutaOverlay
            supabase={supabase}
            user={user}
          />
        ) : null}
        {user && !user.esCtMovil && esRolRepartidor(user.rol) ? (
          <AlertaAbonoFinAnioOverlay
            supabase={supabase}
            user={user}
          />
        ) : null}
        {user && !user.esCtMovil ? (
          <AlertaExtensionTurnoOverlay
            supabase={supabase}
            user={user}
          />
        ) : null}
        {user && !user.esCtMovil ? (
          <AlertaPrestamoOverlay supabase={supabase} user={user} sucursal={sucursal} />
        ) : null}
        {/* Overlay de asalto: también sin sesión (push persistente / ?alerta=asalto). */}
        {!user?.esCtMovil ? (
          <AlertaAsaltoOverlay supabase={supabase} user={user} />
        ) : null}
        {user && !user.esCtMovil ? <FranjaAsaltoOrigenAviso /> : null}
        <ModalActivarBiometria
          open={Boolean(ofertaBiometria)}
          nombre={ofertaBiometria?.user?.nombre}
          registrando={registrandoBiometria}
          onActivar={aceptarOfertaBiometria}
          onOmitir={omitirOfertaBiometria}
        />
        <ModalExtensionTurno
          open={Boolean(avisoExtensionTurno)}
          minutos={MINUTOS_EXTENSION_SESION}
          onAceptar={aceptarExtensionTurno}
          onRechazar={forzarCierreSesionPorTurno}
          onSolicitarMasTiempo={solicitarMasTiempoSesion}
          solicitandoMasTiempo={solicitandoMasTiempo}
          esperandoAprobacion={esperandoAprobacionSesion}
        />
        {mobile && (
          <MobileBottomNav
            modulos={modulosNav}
            vista={vista}
            onNavigate={irAModulo}
            onOpenMenu={() => setSidebarOpen(true)}
          />
        )}
      </main>
    </div>
  );
}

export default App;
