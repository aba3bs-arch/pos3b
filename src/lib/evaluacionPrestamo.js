/** Mínimo para dar visto bueno y pasar el préstamo a ABB o FJBB. */
export const MINIMO_VISTO_BUENO = 80;

/** Cada factor vale igual. Excelente 100, Buena 80, Deficiente o Por mejorar 40. */
export const PUNTAJE_EVALUACION = {
  excelente: 100,
  buena: 80,
  deficiente: 40,
  por_mejorar: 40,
};

const OPCION_EXCELENTE = { id: 'excelente', label: 'Excelente' };
const OPCION_BUENA = { id: 'buena', label: 'Buena' };
const OPCION_DEFICIENTE = { id: 'deficiente', label: 'Deficiente' };
const OPCION_POR_MEJORAR = { id: 'por_mejorar', label: 'Por mejorar' };

/** Factores automáticos (retardos, faltas, faltantes, consumo, checklist). */
export const FACTORES_EVALUACION_PRESTAMO = [
  {
    id: 'puntualidad',
    label: 'Puntualidad (retardos)',
    opciones: [OPCION_EXCELENTE, OPCION_BUENA, OPCION_DEFICIENTE],
  },
  {
    id: 'asistencia',
    label: 'Asistencia (faltas)',
    opciones: [OPCION_EXCELENTE, OPCION_BUENA, OPCION_DEFICIENTE],
  },
  {
    id: 'faltantes',
    label: 'Faltantes',
    opciones: [OPCION_EXCELENTE, OPCION_BUENA, OPCION_DEFICIENTE],
  },
  {
    id: 'consumo',
    label: 'Consumo',
    opciones: [OPCION_EXCELENTE, OPCION_BUENA, OPCION_DEFICIENTE],
  },
  {
    id: 'operacion',
    label: 'Evaluación operativa (checklist)',
    opciones: [OPCION_EXCELENTE, OPCION_BUENA, OPCION_POR_MEJORAR],
  },
];

/** Factores manuales previos (solo para leer evaluaciones ya guardadas). */
export const FACTORES_EVALUACION_PRESTAMO_LEGACY = [
  {
    id: 'puntualidad',
    label: 'Puntualidad y asistencia',
    opciones: [OPCION_EXCELENTE, OPCION_BUENA, OPCION_DEFICIENTE],
  },
  {
    id: 'atencion',
    label: 'Atención al cliente',
    opciones: [OPCION_EXCELENTE, OPCION_BUENA, OPCION_POR_MEJORAR],
  },
  {
    id: 'operacion',
    label: 'Operación',
    opciones: [OPCION_EXCELENTE, OPCION_BUENA, OPCION_POR_MEJORAR],
  },
  {
    id: 'valores',
    label: 'Valores',
    opciones: [OPCION_EXCELENTE, OPCION_BUENA, OPCION_DEFICIENTE],
  },
  {
    id: 'inventarios',
    label: 'Inventarios',
    opciones: [OPCION_EXCELENTE, OPCION_BUENA, OPCION_DEFICIENTE],
  },
];

function catalogoFactoresPara(factoresObj) {
  if (!factoresObj || typeof factoresObj !== 'object') return FACTORES_EVALUACION_PRESTAMO;
  const keys = Object.keys(factoresObj).filter((k) => factoresObj[k]);
  const tieneNuevos = FACTORES_EVALUACION_PRESTAMO.every((f) => keys.includes(f.id) || f.id in factoresObj);
  if (tieneNuevos && ('asistencia' in factoresObj || 'faltantes' in factoresObj || 'consumo' in factoresObj)) {
    return FACTORES_EVALUACION_PRESTAMO;
  }
  const tieneLegacy = FACTORES_EVALUACION_PRESTAMO_LEGACY.every((f) => f.id in factoresObj);
  if (tieneLegacy) return FACTORES_EVALUACION_PRESTAMO_LEGACY;
  return FACTORES_EVALUACION_PRESTAMO;
}

export function etiquetaOpcionEvaluacion(opcionId) {
  const id = String(opcionId || '');
  for (const factor of [...FACTORES_EVALUACION_PRESTAMO, ...FACTORES_EVALUACION_PRESTAMO_LEGACY]) {
    const hit = factor.opciones.find((o) => o.id === id);
    if (hit) return hit.label;
  }
  return '';
}

/**
 * Promedio de los factores del catálogo indicado.
 * @returns {{ factores: object, porcentaje: number, completo: boolean, aprobado: boolean }}
 */
export function calificarEvaluacionPrestamo(respuestas = {}, catalogo = FACTORES_EVALUACION_PRESTAMO) {
  const factoresDef = Array.isArray(catalogo) && catalogo.length
    ? catalogo
    : FACTORES_EVALUACION_PRESTAMO;
  const factores = {};
  let suma = 0;
  let completo = true;
  for (const factor of factoresDef) {
    const opcion = String(respuestas?.[factor.id] || '');
    const puntos = PUNTAJE_EVALUACION[opcion];
    const valida = factor.opciones.some((o) => o.id === opcion) && Number.isFinite(puntos);
    if (!valida) completo = false;
    else suma += puntos;
    factores[factor.id] = valida ? opcion : '';
  }
  const porcentaje = completo
    ? Math.round((suma / factoresDef.length) * 10) / 10
    : 0;
  return {
    factores,
    porcentaje,
    completo,
    aprobado: completo && porcentaje + 0.001 >= MINIMO_VISTO_BUENO,
  };
}

export function leerEvaluacionPrestamo(raw) {
  if (!raw) return null;
  let data = raw;
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!data || typeof data !== 'object') return null;
  const factores = data.factores && typeof data.factores === 'object' ? data.factores : null;
  if (!factores) return null;
  const catalogo = catalogoFactoresPara(factores);
  const cal = calificarEvaluacionPrestamo(factores, catalogo);
  return {
    ...cal,
    porcentaje: Number.isFinite(Number(data.porcentaje)) ? Number(data.porcentaje) : cal.porcentaje,
    automatica: data.automatica === true,
    detalle: data.detalle && typeof data.detalle === 'object' ? data.detalle : null,
    minimo: Number.isFinite(Number(data.minimo)) ? Number(data.minimo) : MINIMO_VISTO_BUENO,
    override_bajo_minimo: data.override_bajo_minimo === true,
    override_por: data.override_por || null,
    catalogo,
  };
}

/** Con las 5 calificaciones: visto bueno si llega al mínimo; si no, desaprobar. */
export function accionTrasEvaluacion(cal) {
  if (!cal?.completo) return 'esperar';
  return cal.aprobado ? 'visto' : 'desaprobar';
}

export function textoEvaluacionPrestamo(evaluacion) {
  const ev = leerEvaluacionPrestamo(evaluacion) || evaluacion;
  if (!ev?.factores) return '';
  const catalogo = ev.catalogo || catalogoFactoresPara(ev.factores);
  const lineas = catalogo.map((f) => {
    const etiqueta = etiquetaOpcionEvaluacion(ev.factores[f.id]);
    return etiqueta ? `${f.label}: ${etiqueta}` : null;
  }).filter(Boolean);
  const pct = Number(ev.porcentaje);
  const cabeza = Number.isFinite(pct)
    ? `Evaluación ${pct}%${ev.automatica ? ' (automática)' : ''}`
    : 'Evaluación';
  return [cabeza, ...lineas].join('\n');
}
