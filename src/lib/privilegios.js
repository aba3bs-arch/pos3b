/** IDs de módulo válidos (menú + submódulos de Contabilidad; alinear con roles.js MODULOS_ORDEN). */
export const MODULOS_IDS = [
  'Inicio',
  'Mensajes',
  'Incidencias',
  'Ventas',
  'Escáner caja',
  'Ticket recepción',
  'Corte de caja',
  'Liquidación recolecciones',
  'Tesorería',
  'Conciliaciones',
  'Consolidación',
  'Compras vs inventario',
  'Revisión de compras',
  'Registro de gastos',
  'Socio 3B',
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
  'Vales y Préstamos',
  'Nómina',
  'Panel RT',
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
  'Estadísticas Abarrotes',
  'Estadísticas Virtual',
  'Estadísticas Garage',
  'Configuracion',
  'Procesos',
  'Tutorial',
  'Ayuda',
];

const VALIDOS = new Set(MODULOS_IDS);

const ALIAS_MODULO = {
  'Recolecciones y traspasos': 'Panel RT',
  Buzón: 'Incidencias',
  Estadísticas: 'Estadísticas Abarrotes',
  Estadisticas: 'Estadísticas Abarrotes',
  Configuración: 'Configuracion',
  'Corte de Caja': 'Corte de caja',
  'Cont Virtual': 'IE VIRTUAL',
  'R Virtual': 'RC Virtual',
  'R Garage': 'RC Garage',
  'R Abarrotes': 'RC Abarrotes',
  'Gastos evidencia': 'Registro de gastos',
  'Clientes máquinas': 'Socio 3B',
};

export function normalizarListaModulos(lista) {
  if (!Array.isArray(lista)) return [];
  const vistos = new Set();
  const out = [];
  for (const raw of lista) {
    const m = ALIAS_MODULO[raw] || raw;
    if (!VALIDOS.has(m) || vistos.has(m)) continue;
    vistos.add(m);
    out.push(m);
  }
  // Si tenían el hub viejo «Estadisticas», habilitar las 3 áreas.
  if (lista.includes('Estadisticas') || lista.includes('Estadísticas')) {
    for (const m of ['Estadísticas Abarrotes', 'Estadísticas Virtual', 'Estadísticas Garage']) {
      if (!vistos.has(m) && VALIDOS.has(m)) {
        vistos.add(m);
        out.push(m);
      }
    }
  }
  return MODULOS_IDS.filter((m) => vistos.has(m));
}

/** Módulos nuevos que se agregan a listas personalizadas si faltan (una vez). */
const MODULOS_MIGRA_PRIVILEGIOS = [
  'Mensajes',
  'Check List',
  'Evaluación operativa',
  'Consolidación',
  'Compras vs inventario',
  'Revisión de compras',
  'Conciliaciones',
  'Registro de gastos',
  'Socio 3B',
];

function conModulosMigrados(lista) {
  const set = new Set(normalizarListaModulos(lista));
  for (const m of MODULOS_MIGRA_PRIVILEGIOS) {
    if (VALIDOS.has(m)) set.add(m);
  }
  // Consolidación / Registro de gastos / Socio 3B: si ya opera Contabilidad de cortes/IE, habilitarlas.
  if (
    set.has('IE VIRTUAL') ||
    set.has('IE ABARROTES') ||
    set.has('Panel RT') ||
    set.has('Conciliaciones') ||
    set.has('Consolidación')
  ) {
    if (VALIDOS.has('Consolidación')) set.add('Consolidación');
    if (VALIDOS.has('Compras vs inventario')) set.add('Compras vs inventario');
    if (VALIDOS.has('Revisión de compras')) set.add('Revisión de compras');
    if (VALIDOS.has('Registro de gastos')) set.add('Registro de gastos');
    if (VALIDOS.has('Socio 3B')) set.add('Socio 3B');
  }
  return MODULOS_IDS.filter((m) => set.has(m));
}

function aplicarMigraRcGarage(lista) {
  const set = new Set(lista);
  if (set.has('RC Virtual')) set.add('RC Garage');
  return MODULOS_IDS.filter((m) => set.has(m));
}

function aplicarMigraRcAbarrotes(lista) {
  const set = new Set(lista);
  if (set.has('IE ABARROTES') || set.has('RC Virtual')) set.add('RC Abarrotes');
  return MODULOS_IDS.filter((m) => set.has(m));
}

function esRolAuditorPrivilegio(rol) {
  const n = String(rol || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return n === 'auditor';
}

/** El tablero vive en el menú del auditor, no en Contabilidad. */
function aplicarMigraChecarTickets(lista) {
  const set = new Set(lista);
  set.add('Checar tickets');
  return MODULOS_IDS.filter((m) => set.has(m));
}

function rolRecibeTicketRecepcion(rol) {
  const n = String(rol || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return (
    n === 'cajero'
    || n === 'supervisor'
    || n === 'gerente'
    || n === 'administrador'
    || n === 'mantenimiento'
    || n.includes('mercadotecnia')
  );
}

/** Foto de ticket desde el celular: roles de piso o quien ya tiene Escáner caja. */
function aplicarMigraTicketRecepcion(lista, rol = null) {
  const set = new Set(lista);
  if (set.has('Escáner caja') || rolRecibeTicketRecepcion(rol)) {
    set.add('Ticket recepción');
  }
  return MODULOS_IDS.filter((m) => set.has(m));
}

export function sanitizarPrivilegios(data) {
  const porRol = {};
  const porUsuario = {};
  const migrados = new Set(
    Array.isArray(data?._migratedModulos) ? data._migratedModulos.map(String) : [],
  );
  const faltaMigra = MODULOS_MIGRA_PRIVILEGIOS.some((m) => !migrados.has(m));
  const faltaRcGarage = !migrados.has('RC Garage');
  const faltaRcAbarrotes = !migrados.has('RC Abarrotes');
  const faltaChecarTickets = !migrados.has('Checar tickets');
  const faltaTicketRecepcion = !migrados.has('Ticket recepción');

  if (data?.porRol && typeof data.porRol === 'object') {
    for (const [rol, lista] of Object.entries(data.porRol)) {
      if (Array.isArray(lista)) {
        let base = faltaMigra ? conModulosMigrados(lista) : normalizarListaModulos(lista);
        if (faltaRcGarage) base = aplicarMigraRcGarage(base);
        if (faltaRcAbarrotes) base = aplicarMigraRcAbarrotes(base);
        if (faltaChecarTickets && esRolAuditorPrivilegio(rol)) base = aplicarMigraChecarTickets(base);
        if (faltaTicketRecepcion) base = aplicarMigraTicketRecepcion(base, rol);
        porRol[rol] = base;
      }
    }
  }
  if (data?.porUsuario && typeof data.porUsuario === 'object') {
    for (const [uid, lista] of Object.entries(data.porUsuario)) {
      if (Array.isArray(lista)) {
        let base = faltaMigra
          ? conModulosMigrados(lista)
          : normalizarListaModulos(lista);
        if (faltaRcGarage) base = aplicarMigraRcGarage(base);
        if (faltaRcAbarrotes) base = aplicarMigraRcAbarrotes(base);
        if (faltaTicketRecepcion) base = aplicarMigraTicketRecepcion(base);
        porUsuario[String(uid)] = base;
      }
    }
  }
  for (const m of MODULOS_MIGRA_PRIVILEGIOS) migrados.add(m);
  migrados.add('RC Garage');
  migrados.add('RC Abarrotes');
  migrados.add('Ticket recepción');
  migrados.add('Checar tickets');
  return {
    porRol,
    porUsuario,
    acciones: data?.acciones && typeof data.acciones === 'object' ? data.acciones : {},
    _updatedAt: data?._updatedAt || null,
    _migratedModulos: [...migrados],
  };
}

export function tieneListaPersonalizada(store, key, data) {
  if (!key || !data?.[store]) return false;
  return Object.prototype.hasOwnProperty.call(data[store], key);
}

export function modulosEnEdicionPrivilegios({ privilegios, store, key, defaults }) {
  if (key && tieneListaPersonalizada(store, key, privilegios)) {
    return normalizarListaModulos(privilegios[store][key]);
  }
  return normalizarListaModulos(defaults);
}

export function modulosPermitidosDesde(privilegios, rol, userId, defaultsRol) {
  const uid = userId != null ? String(userId) : '';
  if (uid && tieneListaPersonalizada('porUsuario', uid, privilegios)) {
    return normalizarListaModulos(privilegios.porUsuario[uid]);
  }
  if (tieneListaPersonalizada('porRol', rol, privilegios)) {
    return normalizarListaModulos(privilegios.porRol[rol]);
  }
  return normalizarListaModulos(defaultsRol);
}

export function origenPrivilegios(rol, userId, privilegios, esAdmin = false) {
  if (esAdmin) return 'administrador';
  const uid = userId != null ? String(userId) : '';
  if (uid && tieneListaPersonalizada('porUsuario', uid, privilegios)) return 'usuario';
  if (tieneListaPersonalizada('porRol', rol, privilegios)) return 'rol';
  return 'defecto';
}

export function describeOrigenPrivilegios(rol, userId, privilegios, esAdmin = false) {
  const o = origenPrivilegios(rol, userId, privilegios, esAdmin);
  if (o === 'administrador') return 'Acceso total (Administrador)';
  if (o === 'usuario') return 'Lista personalizada de este empleado (tiene prioridad sobre el rol)';
  if (o === 'rol') return `Lista personalizada del rol ${rol}`;
  return `Permisos por defecto del rol ${rol}`;
}
