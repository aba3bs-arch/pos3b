/**
 * Roles del POS y permisos por módulo (id = nombre en sidebar / vista).
 * Valores en BD deben coincidir con estos textos (tras normalizar).
 */
import { leerPrivilegios } from './posConfig.js';
import {
  modulosPermitidosDesde,
  origenPrivilegios,
  describeOrigenPrivilegios,
  modulosEnEdicionPrivilegios,
  tieneListaPersonalizada,
  normalizarListaModulos,
} from './privilegios.js';

export {
  modulosEnEdicionPrivilegios,
  tieneListaPersonalizada,
  normalizarListaModulos,
  origenPrivilegios,
  describeOrigenPrivilegios,
} from './privilegios.js';

export const ROLES = ['Cajero', 'Auditor', 'Repartidor', 'Supervisor', 'Gerente', 'Técnico', 'Administrador', 'Cliente'];

/** Roles fijos del sistema (no eliminables). */
export const ROLES_SISTEMA = [...ROLES];

const LS_ROLES_EXTRA = 'pos3b_roles_extra';
export const EVENTO_ROLES = 'pos3b-roles-updated';

export function leerRolesPersonalizados() {
  try {
    const raw = localStorage.getItem(LS_ROLES_EXTRA);
    const arr = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(arr)) return [];
    return arr
      .map((r) => ({
        nombre: String(r?.nombre || '').trim(),
        plantilla: normalizarRolSistema(r?.plantilla || 'Cajero'),
        creado: r?.creado || null,
      }))
      .filter((r) => r.nombre.length >= 2);
  } catch {
    return [];
  }
}

function normalizarRolSistema(rol) {
  const r = String(rol ?? '').trim();
  if (ROLES.includes(r)) return r;
  const found = ROLES.find((x) => x.toLowerCase() === r.toLowerCase());
  return found || 'Cajero';
}

function guardarRolesPersonalizados(lista) {
  localStorage.setItem(LS_ROLES_EXTRA, JSON.stringify(lista));
  window.dispatchEvent(new CustomEvent(EVENTO_ROLES));
}

/** Todos los roles: sistema + personalizados. */
export function listarTodosLosRoles() {
  const extra = leerRolesPersonalizados().map((r) => r.nombre);
  const seen = new Set(ROLES.map((r) => r.toLowerCase()));
  const out = [...ROLES];
  for (const n of extra) {
    if (!seen.has(n.toLowerCase())) {
      seen.add(n.toLowerCase());
      out.push(n);
    }
  }
  return out;
}

export function esRolSistema(rol) {
  return ROLES.some((r) => r.toLowerCase() === String(rol || '').trim().toLowerCase());
}

export function agregarRolPersonalizado(nombre, opts = {}) {
  const { plantilla = 'Cajero', privilegios, guardarPrivilegios } = opts;
  const n = String(nombre || '').trim();
  if (n.length < 2) return { ok: false, error: 'El nombre del rol debe tener al menos 2 caracteres.' };
  if (n.length > 48) return { ok: false, error: 'Máximo 48 caracteres.' };
  if (esRolSistema(n)) return { ok: false, error: 'Ese nombre ya es un rol del sistema.' };
  const lista = leerRolesPersonalizados();
  if (lista.some((r) => r.nombre.toLowerCase() === n.toLowerCase())) {
    return { ok: false, error: 'Ya existe un rol con ese nombre.' };
  }
  lista.push({ nombre: n, plantilla: normalizarRolSistema(plantilla), creado: new Date().toISOString() });
  guardarRolesPersonalizados(lista);

  if (privilegios && guardarPrivilegios) {
    const plantillaNorm = normalizarRolSistema(plantilla);
    const mods = normalizarListaModulos(modulosDefaultRol(plantillaNorm));
    const next = { ...privilegios, porRol: { ...privilegios.porRol, [n]: mods } };
    guardarPrivilegios(next);
  }

  return { ok: true, nombre: n };
}

export function quitarRolPersonalizado(nombre) {
  const n = String(nombre || '').trim();
  if (esRolSistema(n)) return { ok: false, error: 'No se pueden quitar roles del sistema.' };
  const lista = leerRolesPersonalizados().filter((r) => r.nombre.toLowerCase() !== n.toLowerCase());
  if (lista.length === leerRolesPersonalizados().length) return { ok: false, error: 'Rol no encontrado.' };
  guardarRolesPersonalizados(lista);
  return { ok: true };
}

/** Submódulos bajo Contabilidad en el menú lateral. */
export const SUBMODULOS_CONTABILIDAD = [
  'Nómina',
  'Panel RT',
  'Liquidación recolecciones',
  'Tesorería',
  'Conciliaciones',
  'Consolidación',
  'Compras vs inventario',
  'Revisión de compras',
  'Registro de gastos',
  'Socio 3B',
  'RC Virtual',
  'RC Garage',
  'RC Abarrotes',
  'IE VIRTUAL',
  'IE ABARROTES',
  'Libro diario',
  'Auto Fin',
  'Crédito',
  'Cobranza',
  'RH ABA3B',
  'Contratación',
  'Archivo',
];

export const VISTA_HUB_CONTABILIDAD = 'Contabilidad';

/** Submódulos bajo Estadísticas (una área de negocio cada uno). */
export const SUBMODULOS_ESTADISTICAS = [
  'Estadísticas Abarrotes',
  'Estadísticas Virtual',
  'Estadísticas Garage',
];

export const VISTA_HUB_ESTADISTICAS = 'Estadisticas';

export const MODULOS_CORTES = ['Corte Virtual', 'Corte Abarrotes', 'Corte Garage'];

export const MODULOS_AGRUPADOS_CONTABILIDAD = new Set(SUBMODULOS_CONTABILIDAD);
export const MODULOS_AGRUPADOS_ESTADISTICAS = new Set(SUBMODULOS_ESTADISTICAS);

/** Orden fijo del menú lateral */
export const MODULOS_ORDEN = [
  'Inicio',
  'Mensajes',
  'Incidencias',
  'Ventas',
  'Escáner caja',
  'Ticket recepción',
  'Corte de caja',
  'Corte Virtual',
  'Corte Abarrotes',
  'Corte Garage',
  'Productos',
  'Venta en Ruta',
  'Compras',
  'Checar tickets',
  'Checador',
  'Check List',
  'Evaluación operativa',
  'Proveedores',
  'Clientes',
  'Usuarios',
  'Consultas',
  'Resumen operativo',
  'Reportes',
  'Auditoría',
  'Vales y Préstamos',
  'Configuracion',
  'Procesos',
  'Tutorial',
  'Ayuda',
];

/** Módulos que no van sueltos en el menú lateral (solo dentro de Contabilidad u otros grupos). */
export const MODULOS_SOLO_OFICINA = new Set([]);

export const MODULOS_PRIVILEGIOS_GENERAL = MODULOS_ORDEN.filter(
  (m) => !MODULOS_AGRUPADOS_CONTABILIDAD.has(m)
    && !MODULOS_AGRUPADOS_ESTADISTICAS.has(m)
    && !MODULOS_SOLO_OFICINA.has(m),
);

const ACCESO_POR_ROL = {
  Cajero: [
    'Inicio',
    'Mensajes',
    'Incidencias',
    'Ventas',
    'Escáner caja',
    'Ticket recepción',
    'Corte de caja',
    'Corte Virtual',
    'Corte Abarrotes',
    'Corte Garage',
    'Productos',
    'Compras',
    'Proveedores',
    'Consultas',
    'Reportes',
    'Vales y Préstamos',
    'Cobranza',
    'Venta en Ruta',
    'Checador',
    'Check List',
    'Procesos',
    'Tutorial',
    'Ayuda',
  ],
  Repartidor: ['Inicio', 'Mensajes', 'Incidencias', 'Productos', 'Venta en Ruta', 'Vales y Préstamos', 'Procesos', 'Tutorial', 'Ayuda'],
  Auditor: [
    'Inicio',
    'Mensajes',
    'Incidencias',
    'Corte de caja',
    'Productos',
    'Venta en Ruta',
    'Compras',
    'Checar tickets',
    'Checador',
    'Check List',
    'Evaluación operativa',
    'Proveedores',
    'Clientes',
    'Consultas',
    'Estadísticas Abarrotes',
    'Estadísticas Virtual',
    'Estadísticas Garage',
    'Reportes',
    'Vales y Préstamos',
    'Procesos',
    'Tutorial',
    'Ayuda',
  ],
  Supervisor: [
    'Inicio',
    'Mensajes',
    'Incidencias',
    'Ventas',
    'Escáner caja',
    'Ticket recepción',
    'Corte de caja',
    'Corte Virtual',
    'Corte Abarrotes',
    'Corte Garage',
    'Productos',
    'Venta en Ruta',
    'Compras',
    'Checador',
    'Check List',
    'Evaluación operativa',
    'Proveedores',
    'Clientes',
    'Consultas',
    'Estadísticas Abarrotes',
    'Estadísticas Virtual',
    'Estadísticas Garage',
    'Reportes',
    'Vales y Préstamos',
    'Procesos',
    'Tutorial',
    'Ayuda',
  ],
  Gerente: [
    'Inicio',
    'Mensajes',
    'Incidencias',
    'Ventas',
    'Escáner caja',
    'Ticket recepción',
    'Corte de caja',
    'Corte Virtual',
    'Corte Abarrotes',
    'Corte Garage',
    'Productos',
    'Venta en Ruta',
    'Compras',
    'Checador',
    'Check List',
    'Evaluación operativa',
    'Proveedores',
    'Clientes',
    'Consultas',
    'Estadísticas Abarrotes',
    'Estadísticas Virtual',
    'Estadísticas Garage',
    'Reportes',
    'Vales y Préstamos',
    'Configuracion',
    'Procesos',
    'Tutorial',
    'Ayuda',
  ],
  Técnico: ['Inicio', 'Mensajes', 'Incidencias', 'Checador', 'Check List', 'Procesos', 'Tutorial', 'Ayuda'],
  Administrador: [...MODULOS_ORDEN],
  /** Externos de Contabilidad → Socio 3B: solo su módulo (cortes V/G dentro). */
  Cliente: ['Socio 3B'],
};

/** Compatibilidad con filas antiguas en `usuarios.rol` */
const ALIAS_ROL = {
  cajero: 'Cajero',
  auditor: 'Auditor',
  repartidor: 'Repartidor',
  recolector: 'Repartidor',
  supervisor: 'Supervisor',
  gerente: 'Gerente',
  tecnico: 'Técnico',
  técnico: 'Técnico',
  administrador: 'Administrador',
  cliente: 'Cliente',
};

export function normalizarRol(rol) {
  const r = String(rol ?? '').trim();
  if (ROLES.includes(r)) return r;
  const porAlias = ALIAS_ROL[r.toLowerCase()];
  if (porAlias) return porAlias;
  const found = ROLES.find((x) => x.toLowerCase() === r.toLowerCase());
  if (found) return found;
  const custom = leerRolesPersonalizados().find((x) => x.nombre.toLowerCase() === r.toLowerCase());
  if (custom) return custom.nombre;
  return 'Cajero';
}

export function normalizarIdModulo(moduloId) {
  if (moduloId === 'Buzón') return 'Incidencias';
  if (moduloId === 'Recolecciones y traspasos') return 'Panel RT';
  if (moduloId === 'Cont Virtual') return 'IE VIRTUAL';
  if (moduloId === 'R Virtual') return 'RC Virtual';
  if (moduloId === 'R Garage') return 'RC Garage';
  if (moduloId === 'R Abarrotes') return 'RC Abarrotes';
  if (moduloId === 'Clientes máquinas') return 'Socio 3B';
  return moduloId;
}

/** Asegura Productos y quita módulos prohibidos aunque haya lista personalizada. */
function listaModulosEfectiva(rol, userId = null) {
  const r = normalizarRol(rol);
  let permitidos = modulosPermitidosDesde(leerPrivilegios(), r, userId, ACCESO_POR_ROL[r] || ACCESO_POR_ROL.Cajero);
  if (esRolRepartidor(rol)) {
    const set = new Set(permitidos);
    set.add('Productos');
    set.add('Vales y Préstamos');
    for (const m of MODULOS_BLOQUEADOS_REPARTIDOR) set.delete(m);
    permitidos = [...set];
  }
  // CT con PIN temporal no tiene usuario (id null): sin lista propia cae al rol
  // Cajero, que en Privilegios no trae Cobranza (los cajeros la tienen por usuario).
  if (sesionCubreTurnoSinUsuario(rol, userId) && !permitidos.includes('Cobranza')) {
    permitidos = [...permitidos, 'Cobranza'];
  }
  return permitidos;
}

function sesionCubreTurnoSinUsuario(rol, userId = null) {
  const u = sesionPrivilegios;
  if (!u?.esCubreTurno || u.id != null || userId != null) return false;
  return normalizarRol(rol) === normalizarRol(u.rol);
}

function normalizarNombrePrivilegio(nombre) {
  return String(nombre || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Andrés Marrero o AMR. Sigue en nómina como gerente y entra a toda la app,
 * Contabilidad incluida. La marca de administrador principal no le quita ese acceso.
 */
export function esAndresMarrero(user) {
  if (!user) return false;
  const n = normalizarNombrePrivilegio(user.nombre);
  if (!n) return false;
  if (n === 'amr') return true;
  return n.includes('marrero');
}

let sesionPrivilegios = null;

/** La sesión activa. Andrés Marrero hereda el acceso de Administrador sin cambiar su rol en nómina. */
export function fijarSesionPrivilegios(user) {
  if (!user) {
    sesionPrivilegios = null;
    return;
  }
  sesionPrivilegios = {
    id: user.id ?? null,
    nombre: user.nombre,
    rol: user.rol,
    es_admin_principal: user.es_admin_principal === true,
    esCubreTurno: user.esCubreTurno === true,
  };
}

/** Andrés Marrero en sesión: mismos privilegios que Administrador, sin cambiar su rol en nómina. */
export function sesionConPrivilegiosAdmin(rol, userId = null) {
  return sesionAndresCubre(rol, userId);
}

function sesionAndresCubre(rol, userId = null) {
  const u = sesionPrivilegios;
  if (!u || !esAndresMarrero(u)) return false;
  if (userId != null && u.id != null && String(u.id) !== String(userId)) return false;
  if (userId == null && rol != null && normalizarRol(rol) !== normalizarRol(u.rol)) return false;
  return true;
}

export function puedeVerModulo(rol, moduloId, userId = null) {
  const m = normalizarIdModulo(moduloId);
  if (sesionAndresCubre(rol, userId)) return true;
  const r = normalizarRol(rol);
  if (r === 'Administrador') return true;
  // Rastreo de uso: exclusivo Administrador (aunque se marque en Privilegios).
  if (m === 'Auditoría') return false;
  // Cliente máquinas: solo ese módulo (bloqueo duro).
  if (esRolCliente(rol)) return m === 'Socio 3B';
  // Solo módulos de administración del sistema siguen bloqueados para Cajero
  // (Usuarios, Configuración, RH…). El resto lo decide Configuración → Privilegios.
  if (esRolMostradorRestringido(rol) && MODULOS_BLOQUEADOS_MOSTRADOR.has(m)) return false;
  // Repartidor: bloqueo duro de módulos de caja/oficina (aunque haya privilegios personalizados).
  if (esRolRepartidor(rol) && MODULOS_BLOQUEADOS_REPARTIDOR.has(m)) return false;

  // Contabilidad: exclusivo Administrador (bloqueo duro, sin privilegios).
  // Cobranza del cajero sigue suelta y no abre el hub Contabilidad.
  if (MODULOS_AGRUPADOS_CONTABILIDAD.has(m)) {
    if (m === 'Cobranza' && esRolMostradorRestringido(rol)) {
      return listaModulosEfectiva(rol, userId).includes(m);
    }
    return false;
  }

  const permitidos = listaModulosEfectiva(rol, userId);
  return permitidos.includes(m);
}

export {
  modoVistaIncidencias,
  esAdminModuloIncidencias,
  rolSoloPestanaIncidencias,
  puedeAbrirBandejaIncidencias,
  puedeVerBandejaPendientesIncidencias,
  puedeVerHistorialIncidencias,
  puedeVerTodasIncidencias,
  puedeResolverAlgunaIncidencia,
  tieneAccionIncidencia,
} from './incidenciasPrivilegios.js';

/** @deprecated usar rolSoloPestanaIncidencias */
export function rolVeBuzonComoIncidencias(rol) {
  return rolSoloPestanaIncidencias(rol);
}

const ETIQUETA_MODULO = {
  Mensajes: 'msj soporte',
};

export function etiquetaModuloSidebar(_rol, moduloId) {
  return ETIQUETA_MODULO[moduloId] || moduloId;
}

export function modulosParaSidebar(rol, userId = null) {
  const cajero = esRolMostradorRestringido(rol);
  const veHubContabilidad = !cajero || puedeVerSeccionContabilidad(rol, userId);
  const filtrar = (lista) => lista.filter((m) => {
    if (MODULOS_AGRUPADOS_ESTADISTICAS.has(m)) return false;
    if (MODULOS_AGRUPADOS_CONTABILIDAD.has(m)) {
      // Cajero sin hub Contabilidad: Cobranza puede ir suelta.
      if (cajero && !veHubContabilidad && MODULOS_CONTABILIDAD_SUELTOS_CAJERO.has(m)) return true;
      return false;
    }
    return true;
  });
  const r = normalizarRol(rol);
  // Cliente: el hub Contabilidad aparece por subContabilidad; sin módulos sueltos.
  if (esRolCliente(rol)) return [];
  if (r === 'Administrador' || sesionAndresCubre(rol, userId)) return filtrar(MODULOS_ORDEN);

  const permitidos = listaModulosEfectiva(rol, userId);
  const base = filtrar(
    MODULOS_ORDEN.filter((m) => {
      if (cajero && MODULOS_BLOQUEADOS_MOSTRADOR.has(m)) return false;
      if (esRolRepartidor(rol) && MODULOS_BLOQUEADOS_REPARTIDOR.has(m)) return false;
      return permitidos.includes(m);
    }),
  );
  // Cobranza no está en MODULOS_ORDEN (vive bajo Contabilidad).
  // Para cajero se añade suelta al final del menú si está permitida y no hay hub.
  if (cajero && !veHubContabilidad) {
    for (const m of MODULOS_CONTABILIDAD_SUELTOS_CAJERO) {
      if (permitidos.includes(m) && !base.includes(m) && !MODULOS_BLOQUEADOS_MOSTRADOR.has(m)) {
        base.push(m);
      }
    }
  }
  return base;
}

export function submodulosContabilidadVisibles(rol, userId = null) {
  return SUBMODULOS_CONTABILIDAD.filter((m) => puedeVerModulo(rol, m, userId));
}

/**
 * Contabilidad por rol: solo Administrador.
 * Cajero / Repartidor / Técnico / Auditor / Supervisor / Gerente / Mantenimiento: no.
 */
export function esRolContabilidadPorDefecto(rol) {
  return rolSistemaEfectivo(rol) === 'Administrador';
}

/**
 * Hub Contabilidad visible:
 * - Solo Administrador.
 * - Cliente: Socio 3B (módulo externo, sin hub de oficina).
 * - Cajero con solo Cobranza: Cobranza va suelta, sin hub.
 */
export function puedeVerSeccionContabilidad(rol, userId = null) {
  if (esRolCliente(rol)) return puedeVerModulo(rol, 'Socio 3B', userId);
  if (sesionAndresCubre(rol, userId)) return true;
  if (!esRolContabilidadPorDefecto(rol)) return false;
  return submodulosContabilidadVisibles(rol, userId).length > 0;
}

export function submodulosEstadisticasVisibles(rol, userId = null) {
  return SUBMODULOS_ESTADISTICAS.filter((m) => puedeVerModulo(rol, m, userId));
}

export function puedeVerSeccionEstadisticas(rol, userId = null) {
  return submodulosEstadisticasVisibles(rol, userId).length > 0;
}

export function modulosDefaultRol(rol) {
  const r = normalizarRol(rol);
  if (ACCESO_POR_ROL[r]) return [...(ACCESO_POR_ROL[r] || ACCESO_POR_ROL.Cajero)];
  const custom = leerRolesPersonalizados().find((x) => x.nombre.toLowerCase() === r.toLowerCase());
  if (custom?.plantilla) return [...(ACCESO_POR_ROL[custom.plantilla] || ACCESO_POR_ROL.Cajero)];
  return [...ACCESO_POR_ROL.Cajero];
}

/** Privilegios por rol/usuario: administrador y gerente. */
export function puedeGestionarPrivilegios(rol) {
  const r = normalizarRol(rol);
  return r === 'Administrador' || r === 'Gerente';
}

/** Alta, baja y edición de cuentas PIN: solo administrador. */
export function puedeGestionarUsuarios(rol) {
  if (sesionAndresCubre(rol)) return true;
  return normalizarRol(rol) === 'Administrador';
}

/**
 * Andrés Marrero y el administrador principal tienen el mismo alcance que un Administrador
 * en vales, préstamos y autorizaciones con PIN.
 */
export function tienePrivilegiosCompletos(userOrRol) {
  if (userOrRol && typeof userOrRol === 'object') {
    if (userOrRol.es_admin_principal === true) return true;
    if (esAndresMarrero(userOrRol)) return true;
    if (normalizarRol(userOrRol.rol) === 'Administrador') return true;
    return sesionAndresCubre(userOrRol.rol, userOrRol.id);
  }
  if (normalizarRol(userOrRol) === 'Administrador') return true;
  return sesionAndresCubre(userOrRol);
}

/** Solo administrador puede cambiar turno de empleados (anti-fraude). */
export function puedeAsignarTurnos(rol) {
  if (sesionAndresCubre(rol)) return true;
  return normalizarRol(rol) === 'Administrador';
}

/** Alta de proveedores en catálogo: solo administrador. */
export function puedeCrearProveedor(rol) {
  if (sesionAndresCubre(rol)) return true;
  return normalizarRol(rol) === 'Administrador';
}

/** Eliminar productos del catálogo global: administrador y repartidor. */
export function puedeEliminarProductosCatalogo(rol) {
  if (sesionAndresCubre(rol)) return true;
  const r = rolSistemaEfectivo(rol);
  return r === 'Administrador' || r === 'Repartidor';
}

/** Roles de central MAIN que pueden elegir cualquier tienda en la sesión. */
export const ROLES_CAMBIO_TIENDA_CENTRAL = ['Auditor', 'Técnico', 'Repartidor', 'Supervisor'];

/** Rol de sistema efectivo (roles personalizados usan su plantilla). */
export function rolSistemaEfectivo(rol) {
  const r = normalizarRol(rol);
  if (ROLES.includes(r)) return r;
  const custom = leerRolesPersonalizados().find((x) => x.nombre.toLowerCase() === r.toLowerCase());
  if (custom?.plantilla && ROLES.includes(custom.plantilla)) return custom.plantilla;
  return r;
}

/**
 * Roles de mostrador (solo Cajero): restricciones de acción (catálogo, etc.).
 * Los módulos del menú se controlan desde Configuración → Privilegios
 * (salvo el bloqueo mínimo de administración del sistema abajo).
 */
export function esRolMostradorRestringido(rol) {
  return rolSistemaEfectivo(rol) === 'Cajero';
}

export function esRolRepartidor(rol) {
  return rolSistemaEfectivo(rol) === 'Repartidor';
}

/** Cliente externo (máquinas): solo Contabilidad → Socio 3B / cortes V·G. */
export function esRolCliente(rol) {
  return rolSistemaEfectivo(rol) === 'Cliente';
}

/**
 * Submódulos de Contabilidad que el cajero puede ver sueltos (sin hub Contabilidad)
 * cuando aún no tiene otros submódulos de Contabilidad asignados.
 */
export const MODULOS_CONTABILIDAD_SUELTOS_CAJERO = new Set([
  'Cobranza',
]);

/**
 * Módulos de administración del sistema que el cajero nunca puede abrir
 * (aunque se marquen en Privilegios). El resto sí se puede asignar desde Configuración.
 */
export const MODULOS_BLOQUEADOS_MOSTRADOR = new Set([
  'Usuarios',
  'Configuracion',
  'RH ABA3B',
  'Contratación',
  'Auditoría',
]);

/** Módulos que el repartidor nunca puede abrir (bloqueo duro). */
export const MODULOS_BLOQUEADOS_REPARTIDOR = new Set([
  'Ventas',
  'Escáner caja',
  'Ticket recepción',
  'Corte de caja',
  'Checador',
  'Usuarios',
  'Configuracion',
  'Cobranza',
  'Crédito',
  ...SUBMODULOS_CONTABILIDAD.filter((m) => m !== 'Cobranza' && m !== 'Crédito'),
  ...SUBMODULOS_ESTADISTICAS,
]);

/** Consultar productos / historial: sí. Crear, editar, borrar, precios: no (cajero/técnico). */
export function puedeEditarCatalogoProductos(rol) {
  if (esRolMostradorRestringido(rol)) return false;
  const r = rolSistemaEfectivo(rol);
  return r !== 'Técnico';
}

/** Entradas, retiros y conteos de ajuste (no vaciado). */
export function puedeAjustarInventario(rol) {
  if (esRolMostradorRestringido(rol)) return true;
  const r = rolSistemaEfectivo(rol);
  return ['Administrador', 'Gerente', 'Supervisor', 'Auditor', 'Repartidor'].includes(r);
}

/**
 * Captura manual de resultado de inventario para bono
 * (total, faltante, bonificación): solo Administrador o Auditor.
 * Las sucursales pueden verlo, no modificarlo.
 */
export function puedeCapturarResultadoInventarioBono(rol) {
  if (sesionAndresCubre(rol)) return true;
  const r = rolSistemaEfectivo(rol);
  return r === 'Administrador' || r === 'Auditor';
}

/** Traspasos entre tiendas / CEDIS. */
export function puedeTraspasarInventario(rol) {
  if (esRolMostradorRestringido(rol)) return true;
  return puedeAjustarInventario(rol);
}

/** Preinventario / conteos de existencias. */
export function puedeHacerPreinventario(rol) {
  if (esRolMostradorRestringido(rol)) return true;
  return puedeAjustarInventario(rol);
}

/** Administrador, gerente y personal de central pueden cambiar tienda (incl. móvil). */
export function puedeCambiarTiendaLibremente(rol) {
  const r = rolSistemaEfectivo(rol);
  if (r === 'Administrador' || r === 'Gerente' || ROLES_CAMBIO_TIENDA_CENTRAL.includes(r)) return true;
  // Rol personalizado “Contabilidad” (u homónimo) opera desde central MAIN.
  const nom = String(rol || '').trim().toLowerCase();
  return nom.includes('contabilidad') || nom.includes('administraci');
}

/** Vaciar inventario / operaciones multitienda sensibles: solo Admin o Gerente. */
export function puedeGestionarInventarioMultitienda(rol) {
  const r = rolSistemaEfectivo(rol);
  return r === 'Administrador' || r === 'Gerente';
}

/**
 * Ver inventario teórico negativo (ventas sin existencia).
 * Por defecto: Administrador y Auditor. Se otorga o quita en
 * Configuración → Privilegios → Productos — menú ⋮.
 * El descuento real en BD sigue pudiendo ir a negativo.
 */
export function puedeVerStockNegativo(rol, userId = null) {
  if (sesionAndresCubre(rol, userId)) return true;
  const r = rolSistemaEfectivo(rol);
  if (r === 'Administrador') return true;
  const p = leerPrivilegios();
  const acc = p.acciones?.prod_negativos;
  if (acc) {
    const uid = userId != null ? String(userId) : '';
    if (uid && Object.prototype.hasOwnProperty.call(acc.porUsuario || {}, uid)) {
      return Boolean(acc.porUsuario[uid]);
    }
    if (Object.prototype.hasOwnProperty.call(acc.porRol || {}, r)) {
      return Boolean(acc.porRol[r]);
    }
  }
  return r === 'Auditor';
}

/** Consolidar ventas vs piso: Admin, Gerente y Repartidor (no vaciar). */
export function puedeConsolidarVentasInventario(rol) {
  const r = rolSistemaEfectivo(rol);
  return r === 'Administrador' || r === 'Gerente' || r === 'Repartidor';
}

export function descripcionRol(rol) {
  const r = normalizarRol(rol);
  const textos = {
    Cajero: 'Mostrador: ventas, cortes, checador, compras, cobranza créditos ruta (PIN), abono de fin de año (lo aprueba el repartidor con PIN), consultas, reportes, ingreso/ajuste de inventario, traspasos y preinventario; catálogo solo consulta',
    Repartidor: 'Ruta: recolecciones, Venta en Ruta (POS camión), productos; en crédito fin de año ve las cuentas, ingresa mercancía y la retira si se equivoca; sin cobranza (la paga el cajero con PIN)',
    Auditor: 'Consultas, reportes, inventario e incidencias en todas las tiendas desde central MAIN; ve existencias negativas en Productos',
    Supervisor: 'Operación de tienda sin configuración ni usuarios',
    Gerente: 'Operación, configuración y gestión de incidencias en todas las tiendas',
    Técnico: 'Soporte e incidencias en todas las tiendas desde central MAIN',
    Administrador: 'Acceso total al POS y central de administración',
  };
  return textos[r] || r;
}
