/**
 * Catálogo semilla de procesos digitalizados (piezas cortas).
 * Adaptados al POS CONTROL 3B actual (no Excel / Drive / SicarX legacy).
 * Documento .docx = solo para imprimir / descargar.
 */

export const PROCESOS_SEMILLA = [
  {
    id: 'pa3b-001-normas',
    codigo: 'PA3B-001',
    titulo: 'Normas operativas',
    resumen:
      'Las 8 normas diarias de tienda (derivadas de las 5S). Son la base del Check List operativo.',
    tags: ['5S', 'tienda', 'checklist', 'diario'],
    documentoUrl: '/procesos/PA3B-001-Normas-Operativas.docx',
    documentoNombre: 'PA3B-001 Normas Operativas.docx',
    moduloRelacionado: 'Check List',
    intro:
      'El cumplimiento de las normas operativas de ABARROTES 3B mejora la operación de tienda. Participan colaboradores directos e indirectos. Síguelas día a día.',
    piezas: [
      {
        id: 'disciplina',
        numero: 1,
        titulo: 'Disciplina',
        clave: 'Cumplir normas todos los días, sin excepción.',
        responsable: 'Todos (directos e indirectos)',
        ref: null,
        bullets: [
          'Autorresponsabilidad: cada quien aplica las normas.',
          'La repetición constante genera eficiencia y mejora continua.',
        ],
      },
      {
        id: 'estandarizacion',
        numero: 2,
        titulo: 'Estandarización',
        clave: 'Misma forma de operar en todas las sucursales · usa el POS.',
        responsable: 'Personal directo e indirecto',
        ref: 'Módulo Procesos · Tutorial',
        bullets: [
          'Los procesos del POS estandarizan la operación entre tiendas.',
          'Capacita con Tutorial y Procesos; no improvisar formatos viejos.',
        ],
      },
      {
        id: 'limpieza',
        numero: 3,
        titulo: 'Limpieza',
        clave: 'Piso de venta y área de máquinas limpios cada turno.',
        responsable: 'Personal de tienda · ambos turnos',
        ref: 'Check List',
        bullets: [
          'Hábitos diarios = ambiente seguro y agradable.',
          'Al limpiar se detectan fallas; regístralas en Check List / Incidencias.',
        ],
      },
      {
        id: 'orden',
        numero: 4,
        titulo: 'Orden',
        clave: 'Mercancía por caducidad · PEPS (lo primero que entra, sale primero).',
        responsable: 'Personal de ambos turnos',
        ref: 'Productos · planos de piso',
        bullets: [
          'Acomodo en góndolas según caducidad.',
          'Lo recién recibido va atrás de lo que ya está en piso.',
        ],
      },
      {
        id: 'clasificacion',
        numero: 5,
        titulo: 'Clasificación',
        clave: 'Separar lo necesario de lo innecesario y quitar lo que no sirve.',
        responsable: 'Encargado de turno',
        ref: 'Check List · Bitácora',
        bullets: [
          'Menos desorden = más espacio y velocidad en piso.',
          'Clasifica caducados/dañados y repórtalos.',
        ],
      },
      {
        id: 'abasto',
        numero: 6,
        titulo: 'Abasto',
        clave: 'Mercancía, máquinas y limpieza siempre surtidos.',
        responsable: 'CEDIS · tienda solicita',
        ref: 'Compras · Productos',
        bullets: [
          'Sin abasto no hay orden ni limpieza sostenibles.',
          'Solicita y recibe en el POS; no dejes altas pendientes.',
        ],
      },
      {
        id: 'mantenimiento',
        numero: 7,
        titulo: 'Mantenimiento',
        clave: 'Instalaciones y equipos revisados; falla → folio / Incidencias.',
        responsable: 'Equipo de Mantenimiento · tienda reporta',
        ref: 'Incidencias · Mensajes',
        bullets: [
          'Ambiente seguro y con buena apariencia para el cliente.',
          'Reporta a tiempo; no esperes al siguiente turno.',
        ],
      },
      {
        id: 'comunicacion',
        numero: 8,
        titulo: 'Comunicación',
        clave: 'Gerencia ↔ tienda por canales oficiales del POS.',
        responsable: 'Todo el personal',
        ref: 'Mensajes · Incidencias · Folios',
        bullets: [
          'Usa Mensajes / Incidencias; no dejes acuerdos solo de palabra.',
          'La comunicación estandarizada mejora la operación.',
        ],
      },
    ],
  },

  {
    id: 'pa3b-002-operativo',
    codigo: 'PA3B-002',
    titulo: 'Proceso operativo',
    resumen:
      'Rutina del turno en el POS: checar entrada/salida, preparar caja, vender, checklist, cortes y entrega.',
    tags: ['turno', 'checador', 'diario', 'caja'],
    documentoUrl: '/procesos/PA3B-002-Proceso-Operativo.docx',
    documentoNombre: 'PA3B-002 Proceso Operativo.docx',
    moduloRelacionado: 'Checador',
    intro:
      'Tiendas 24/7 · turnos ~12 h. Todo el flujo operativo vive en el POS (ya no Drive/Excel para lo diario).',
    piezas: [
      {
        id: 'entrada',
        numero: 1,
        titulo: 'Entrada · Checador',
        clave: 'Checador → Reloj → marca ENTRADA con tu PIN al llegar.',
        responsable: 'Encargado de turno / CT',
        ref: 'Checador · Reloj',
        bullets: [
          'Confirma tu hora en el reloj de la app (Nogales).',
          'Admin puede corregir marcajes; el cajero marca una entrada/salida al día.',
          'Revisa «Resumen días» e «Historial» si dudas de tu asistencia (afecta bonos/retardos).',
        ],
      },
      {
        id: 'apertura',
        numero: 2,
        titulo: 'Apertura de turno',
        clave: 'Luces, equipos, POS y fondo listos antes de vender.',
        responsable: 'Encargado que recibe',
        ref: 'Ventas · Check List',
        bullets: [
          'Verifica cámaras, luces, máquinas y que el POS cargue (Ventas).',
          'Cuenta efectivo / fondos al recibir (cuadra con el corte del turno anterior).',
          'Fallas → Incidencias o Check List (Reportar), no las dejes sin registrar.',
        ],
      },
      {
        id: 'plan-ct',
        numero: 3,
        titulo: 'Plan horario y CT',
        clave: 'Descansos y cubre turnos se ven en Checador (no en Drive).',
        responsable: 'Encargado · admin',
        ref: 'Checador · Cubre turnos',
        bullets: [
          'Revisa si hay CT solicitado/aceptado para tu día.',
          'Si cubres con CT: al terminar → Cumplida + evaluación para liberarlo.',
        ],
      },
      {
        id: 'venta',
        numero: 4,
        titulo: 'Punto de venta',
        clave: 'Toda venta va en Ventas del POS (protocolo de atención).',
        responsable: 'Cajero / encargado',
        ref: 'Ventas · Tutorial',
        bullets: [
          'Saluda → monto → billete recibido → cambio → agradece.',
          'Cancelaciones del día: Corte de caja → Cancelaciones.',
          'Sin sistema: anota y captura apenas recuperes el POS.',
        ],
      },
      {
        id: 'inventario-turno',
        numero: 5,
        titulo: 'Pre-inventario al entregar',
        clave: 'Cigarros y sodas siempre; críticos al azar. Diferencias → Incidencias.',
        responsable: 'Quien entrega y quien recibe',
        ref: 'Productos · Check List',
        bullets: [
          'Quien recibe valida el conteo.',
          'Compras/CEDIS: alta al momento en Productos/Compras.',
          'Caducado o dañado: aislar y reportar.',
        ],
      },
      {
        id: 'checklist',
        numero: 6,
        titulo: 'Check List operativo',
        clave: 'Check List → Llenar turno → Cumple / No cumple / Reportar → Cerrar.',
        responsable: 'Ambos turnos',
        ref: 'Check List',
        bullets: [
          'Prioriza productos críticos e incidentes.',
          'Cerrar el checklist del turno; impacta medidores de bono.',
        ],
      },
      {
        id: 'cortes',
        numero: 7,
        titulo: 'Cortes al entregar',
        clave: 'Corte de caja (+ Virtual / Abarrotes / Garage según aplique) en el POS.',
        responsable: 'Encargado que entrega',
        ref: 'Corte de caja · PA3B-005',
        bullets: [
          'Separa fondos; cuenta venta; registra gastos y PCT en el módulo.',
          'Revisa el resumen (efectivo esperado) antes de cerrar.',
        ],
      },
      {
        id: 'salida',
        numero: 8,
        titulo: 'Salida · Checador',
        clave: 'Checador → Reloj → marca SALIDA al terminar.',
        responsable: 'Encargado / CT',
        ref: 'Checador · Resumen días',
        bullets: [
          'Sin salida el sistema puede marcar retardo/falta en medidores.',
          'Verifica tu resumen de asistencia cuando puedas.',
        ],
      },
    ],
  },

  {
    id: 'pa3b-003-arqueo',
    codigo: 'PA3B-003',
    titulo: 'Arqueo de caja',
    resumen:
      'Cuadrar efectivo físico vs lo que dice el POS en el cambio de turno (o auditoría sorpresa).',
    tags: ['caja', 'turno', 'auditoría'],
    documentoUrl: '/procesos/PA3B-003-Arqueo-de-Caja.docx',
    documentoNombre: 'PA3B-003 Arqueo de Caja.docx',
    moduloRelacionado: 'Corte de caja',
    intro:
      'En el POS el arqueo de turno se apoya en Corte de caja (efectivo esperado, movimientos, gastos). Admin/auditoría puede arqueo imprevisto.',
    piezas: [
      {
        id: 'que-es',
        numero: 1,
        titulo: 'Qué compruebas',
        clave: 'Efectivo + comprobantes de gastos/compras/pagos = saldo del sistema.',
        responsable: 'Encargado · auditor',
        ref: 'Corte de caja',
        bullets: [
          'Caja cuadrada / faltante / sobrante.',
          'Usa el resumen de Corte de caja como referencia contable del turno.',
        ],
      },
      {
        id: 'cuando',
        numero: 2,
        titulo: 'Cuándo',
        clave: 'Obligatorio en cada cambio de turno; también imprevisto o en auditoría.',
        responsable: 'Turno · supervisor/admin',
        ref: 'Corte de caja · Auditoría',
        bullets: [
          'Deslinda al turno anterior: no omitas el arqueo al recibir.',
          'Si acumulas mucho efectivo, arquea por seguridad.',
        ],
      },
      {
        id: 'como',
        numero: 3,
        titulo: 'Cómo en el POS',
        clave: 'Cuenta físico → contrasta con Corte de caja → registra diferencia.',
        responsable: 'Quien entrega y quien recibe',
        ref: 'Corte de caja',
        bullets: [
          'Cuenta billetes/monedas y junta tickets de gasto/compra del turno.',
          'Si no cuadra: revisa ventas, cambio, comprobantes; reporta en Incidencias.',
          'Sobrante: documenta; faltante: responsabiliza al turno según política.',
        ],
      },
    ],
  },

  {
    id: 'pa3b-004-reclutamiento',
    codigo: 'PA3B-004',
    titulo: 'Filtros de reclutamiento',
    resumen:
      'Criterios para postular y filtrar aspirantes en Contratación (planta y cubre turno).',
    tags: ['RH', 'contratación', 'CT'],
    documentoUrl: '/procesos/PA3B-004-Filtros-Reclutamiento.docx',
    documentoNombre: 'PA3B-004 Filtros de Reclutamiento.docx',
    moduloRelacionado: 'Contratación',
    intro:
      'El portal de Contratación aplica filtros automáticos (edad, colonia, perfil laboral, FA3B-003). La entrevista y el alta siguen en admin / RH ABA3B.',
    piezas: [
      {
        id: 'inicial',
        numero: 1,
        titulo: 'Filtros iniciales (POS)',
        clave: 'Planta: ≥18 · CT: ≥16 · colonia válida · aviso de privacidad.',
        responsable: 'Portal público',
        ref: 'Contratación · portal QR',
        bullets: [
          'Marca vacantes por tienda y comparte enlace/QR.',
          'Colonias no contratables las rechaza el sistema.',
        ],
      },
      {
        id: 'perfil-eval',
        numero: 2,
        titulo: 'Perfil laboral + FA3B-003',
        clave: 'Checklist laboral + evaluación con tiempo (90 s/pregunta) · mín. 60 %.',
        responsable: 'Aspirante',
        ref: 'Contratación',
        bullets: [
          'Primeras 5 mal → no califica.',
          'Cumple perfil + eval → bolsa de trabajo; si no → no califica.',
        ],
      },
      {
        id: 'admin',
        numero: 3,
        titulo: 'Revisión admin',
        clave: 'Contratación: seguimiento, entrevista, aceptar/rechazar, alta RH.',
        responsable: 'Administración / RH',
        ref: 'Contratación · RH ABA3B',
        bullets: [
          'Agenda entrevista y mensajes de estatus (código del candidato).',
          'Al aceptar: Dar de alta en RH ABA3B (CT: sucursales + día/noche).',
        ],
      },
      {
        id: 'entrevista',
        numero: 4,
        titulo: 'Entrevista (guía)',
        clave: 'Actitud, honestidad, servicio y disponibilidad real de horario.',
        responsable: 'Entrevistador',
        ref: 'Contratación',
        bullets: [
          'Pregunta manejo de clientes difíciles y compromiso de turno.',
          'Puede haber re-evaluación si se sospecha ayuda en el portal.',
        ],
      },
    ],
  },

  {
    id: 'pa3b-005-corte',
    codigo: 'PA3B-005',
    titulo: 'Corte de caja',
    resumen:
      'Cerrar el turno en el POS: Corte de caja + cortes Virtual / Abarrotes / Garage. Ya no se usa Excel ni SicarX para el corte diario.',
    tags: ['caja', 'turno', 'cortes'],
    documentoUrl: '/procesos/PA3B-005-Corte-de-Caja.docx',
    documentoNombre: 'PA3B-005 Corte de Caja.docx',
    moduloRelacionado: 'Corte de caja',
    intro:
      'Al entregar turno haz los cortes en el POS. Fondos fijos se separan; la venta se cuenta aparte. El documento PA3B-005 (Rev. D) ya trae capturas reales del POS (no Excel). Tutorial «Cómo cerrar el corte de caja» tiene el paso a paso.',
    piezas: [
      {
        id: 'preparar',
        numero: 1,
        titulo: 'Preparar',
        clave: 'Separa fondos (virtual, abarrotes, garage) · cuenta venta por departamento.',
        responsable: 'Encargado que entrega',
        ref: 'Corte de caja',
        bullets: [
          'El fondo no es venta: debe quedar completo para cambio.',
          'Ten a la mano tickets PCT, gastos y evidencias.',
        ],
      },
      {
        id: 'corte-caja',
        numero: 2,
        titulo: 'Corte de caja (POS)',
        clave: 'Menú → Corte de caja: revisa movimientos, efectivo esperado y cierra el turno.',
        responsable: 'Cajero / encargado',
        ref: 'Corte de caja · Tutorial',
        bullets: [
          'Revisa ventas del turno y cancelaciones si aplican.',
          'Contrasta el efectivo contado vs el resumen del módulo.',
          'Si hay CT: paga/cierra su cobertura según proceso de Checador.',
        ],
      },
      {
        id: 'otros-cortes',
        numero: 3,
        titulo: 'Virtual · Abarrotes · Garage',
        clave: 'Completa Corte Virtual, Corte Abarrotes y/o Corte Garage según la tienda.',
        responsable: 'Encargado',
        ref: 'Corte Virtual · Corte Abarrotes · Corte Garage',
        bullets: [
          'Virtual: moneda inicial/final y gastos del turno en el módulo.',
          'Abarrotes: la venta del sistema se toma del Corte de caja cuando aplica.',
          'No dejes cortes abiertos de otro turno (evita descuadres).',
        ],
      },
      {
        id: 'entrega',
        numero: 4,
        titulo: 'Entrega a compañero',
        clave: 'Cuenta caja chica / acumulado juntos · deja evidencias claras.',
        responsable: 'Ambos turnos',
        ref: 'PA3B-003 Arqueo',
        bullets: [
          'Sobrantes: documenta y fotografía si la política lo pide.',
          'Marca salida en Checador al terminar.',
        ],
      },
    ],
  },

  {
    id: 'pa3b-006-bonos',
    codigo: 'PA3B-006',
    titulo: 'Bonos por recolección',
    resumen:
      'El bono se calcula solo en la app (Inicio / Configuración → Bonos) con recolección, faltantes, checklist, evaluación, merma y retardos.',
    tags: ['bonos', 'recolección', 'nómina'],
    documentoUrl: '/procesos/PA3B-006-Bonos-Recoleccion.docx',
    documentoNombre: 'PA3B-006 Bonos por recolección.docx',
    moduloRelacionado: 'Inicio',
    intro:
      'Ya no se arma el bono a mano en recolección. El POS toma montos y medidores automáticos. Los parámetros se ajustan en Configuración → Bonos (admin).',
    piezas: [
      {
        id: 'quien',
        numero: 1,
        titulo: 'Quién',
        clave: 'Dependientes de planta de abarrotes (según reglas activas en la app).',
        responsable: 'Nómina / admin',
        ref: 'Inicio · Bonos',
        bullets: [
          'Revisa en Inicio el cálculo de tu sucursal/periodo.',
          'CT y roles fuera de regla no aplican al tabulador de planta.',
        ],
      },
      {
        id: 'tabulador',
        numero: 2,
        titulo: 'Tabulador (base)',
        clave: 'Según monto de recolección del periodo (ej. $3,000–$4,000 → $100 c/u).',
        responsable: 'App automática',
        ref: 'Configuración → Bonos',
        bullets: [
          'Rangos configurables; la app elige el bono base del tabulador.',
          'El monto de recolección lo toma de los registros del POS (o ajuste admin si existe).',
        ],
      },
      {
        id: 'medidores',
        numero: 3,
        titulo: 'Medidores automáticos',
        clave: 'Faltante cero, checklist, evaluación ≥70 %, merma, retardos (reloj).',
        responsable: 'App · tienda cumple en el día a día',
        ref: 'Checador · Check List · Evaluación operativa',
        bullets: [
          'Cada factor activo reparte el % del tabulador; fallar uno resta su parte.',
          'Falta de asistencia puede dejar bono en 0 por días (regla de la app).',
          'Checklist cerrado y marcajes a tiempo protegen tu %.',
        ],
      },
      {
        id: 'ver',
        numero: 4,
        titulo: 'Dónde se ve',
        clave: 'Inicio (bono de sucursal) · admin ajusta reglas en Configuración → Bonos.',
        responsable: 'Todos leen · admin configura',
        ref: 'Inicio · Configuracion',
        bullets: [
          'No negocies el tabulador en piso: lo define la configuración publicada.',
          'Dudas de un medidor: revisa Check List, Checador o el último inventario.',
        ],
      },
    ],
  },

  {
    id: 'pa3b-007-inventario',
    codigo: 'PA3B-007',
    titulo: 'Proceso de inventario',
    resumen:
      'Inventario en POS CONTROL 3B: pre-conteo (tickets/compras), Preinventario de control, Ajuste por departamento (folio AJU) y resultado para bono.',
    tags: ['inventario', 'merma', 'productos', 'ajuste'],
    documentoUrl: '/procesos/PA3B-007-Inventario.docx',
    documentoNombre: 'PA3B-007 Inventario.docx',
    moduloRelacionado: 'Productos',
    intro:
      'Documento Rev. C con capturas del POS. Regla de oro: no inicies el levantamiento con tickets o compras pendientes. Usa Productos → Preinventario (control) y Ajuste de inventario (aplica stock).',
    piezas: [
      {
        id: 'prep',
        numero: 1,
        titulo: 'Preparación',
        clave: 'Ordena y limpia el piso antes de tocar el POS.',
        responsable: 'Tienda',
        ref: 'PA3B-001 Orden/Limpieza',
        bullets: [
          'Producto en su lugar asignado.',
          'Desempolvar para contar y presentar bien.',
        ],
      },
      {
        id: 'preconteo',
        numero: 2,
        titulo: 'Pre-conteo (crítico)',
        clave: 'Tickets, Compras, gastos y recargas cuadrados en el POS.',
        responsable: 'Encargada · auditor',
        ref: 'Compras · Checar tickets · Corte Abarrotes',
        bullets: [
          'Coteja la foto del ticket (Checar tickets → Ver foto) vs lo capturado en Compras.',
          'Recargas: terminal vs caja/ventas del POS.',
          'Regla de oro: sin movimientos pendientes no hay inventario.',
        ],
      },
      {
        id: 'conteo',
        numero: 3,
        titulo: 'Conteo en el POS',
        clave: 'Preinventario (no mueve stock) · Ajuste por departamento (aplica folio AJU).',
        responsable: 'Equipo de inventario',
        ref: 'Productos → ⋮ → Preinventario / Ajuste',
        bullets: [
          'Teórico vs físico en pantalla; Aplicar ajuste genera folio.',
          'Compras: recepción/entrega directa sube stock; cambio 1 a 1 no dupliques.',
        ],
      },
      {
        id: 'cierre',
        numero: 4,
        titulo: 'Cierre y bono',
        clave: 'Visto bueno · Resultado de inventario (merma %) alimenta el bono.',
        responsable: 'Encargada + admin/auditor',
        ref: 'Reportes · Inicio (bonos)',
        bullets: [
          'Sobrantes: revisa altas/tickets del pre-conteo.',
          'Faltantes: documenta; conserva folio AJU-.',
        ],
      },
    ],
  },
];

/** @deprecated usar PROCESOS_SEMILLA / listarProcesos del store */
export const PROCESOS_CATALOGO = PROCESOS_SEMILLA;

export function listarProcesosSemilla() {
  return PROCESOS_SEMILLA.map((p) => ({
    ...p,
    piezas: (p.piezas || []).map((z) => ({ ...z, bullets: [...(z.bullets || [])] })),
    tags: [...(p.tags || [])],
  }));
}

export function obtenerProcesoSemilla(id) {
  return listarProcesosSemilla().find((p) => p.id === id) || null;
}

/** Compat: sin store aún */
export function listarProcesos() {
  return listarProcesosSemilla();
}

export function obtenerProceso(id) {
  return obtenerProcesoSemilla(id);
}
