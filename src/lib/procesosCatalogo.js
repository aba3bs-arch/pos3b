/**
 * Catálogo de procesos digitalizados (piezas cortas para el módulo Procesos).
 * El documento completo (.docx) es para imprimir / descargar.
 */

export const PROCESOS_CATALOGO = [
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
        clave: 'Misma forma de operar en todas las sucursales.',
        responsable: 'Personal directo e indirecto',
        ref: 'Procesos del POS',
        bullets: [
          'Normas y procedimientos iguales en cada tienda.',
          'Facilita capacitar personal y mantener continuidad.',
        ],
      },
      {
        id: 'limpieza',
        numero: 3,
        titulo: 'Limpieza',
        clave: 'Piso de venta y área de máquinas limpios cada turno.',
        responsable: 'Personal de tienda · ambos turnos (encargado de turno)',
        ref: 'Check List de operación',
        bullets: [
          'Hábitos de limpieza diarios = ambiente seguro y agradable.',
          'Al limpiar se detectan fallas en instalaciones o equipos.',
        ],
      },
      {
        id: 'orden',
        numero: 4,
        titulo: 'Orden',
        clave: 'Mercancía por caducidad · sistema PEPS (lo primero que entra, sale primero).',
        responsable: 'Personal de ambos turnos',
        ref: 'Mapa de legos',
        bullets: [
          'Acomodo en góndolas/estantes según fecha de caducidad.',
          'Lo recién dado de alta va atrás de lo que ya está en piso.',
        ],
      },
      {
        id: 'clasificacion',
        numero: 5,
        titulo: 'Clasificación',
        clave: 'Separar lo necesario de lo innecesario y quitar lo que no sirve.',
        responsable: 'Encargado de turno · personal directo e indirecto',
        ref: 'Bitácora de operación',
        bullets: [
          'Menos desorden = más espacio de trabajo.',
          'Encontrar rápido herramientas y materiales de piso.',
        ],
      },
      {
        id: 'abasto',
        numero: 6,
        titulo: 'Abasto',
        clave: 'Mercancía, máquinas, herramientas y limpieza siempre surtidos.',
        responsable: 'Personal de CEDIS',
        ref: 'Reporte de Abasto',
        bullets: [
          'Abasto constante para que las demás normas se puedan cumplir.',
          'Sin abasto no hay orden ni limpieza sostenibles.',
        ],
      },
      {
        id: 'mantenimiento',
        numero: 7,
        titulo: 'Mantenimiento',
        clave: 'Instalaciones y equipos revisados de forma periódica.',
        responsable: 'Equipo de Mantenimiento',
        ref: 'Folios o reportes de tienda',
        bullets: [
          'Ambiente eficiente, seguro y con buena apariencia para el cliente.',
          'Reportar fallas a tiempo (folios / reportes).',
        ],
      },
      {
        id: 'comunicacion',
        numero: 8,
        titulo: 'Comunicación',
        clave: 'Gerencia ↔ tienda por canales oficiales: folios, mensajes y llamadas.',
        responsable: 'Todo el personal (directo e indirecto)',
        ref: 'Portal de Folios · Mensajes POS',
        bullets: [
          'Comunicación estandarizada mejora la operación.',
          'Usar el canal correcto; no dejar acuerdos solo de palabra.',
        ],
      },
    ],
  },
];

export function listarProcesos() {
  return PROCESOS_CATALOGO.slice();
}

export function obtenerProceso(id) {
  return PROCESOS_CATALOGO.find((p) => p.id === id) || null;
}
