/**
 * Historial del checador: un bloque por empleado y turno (entrada + salida).
 * El turno del bloque es el de la entrada, para que la salida de madrugada
 * del nocturno no se pinte como diurno.
 */
import { emparejarJornadas, ymdLocalDesdeIso } from './resumenDiasAsistencia.js';

export const HORAS_MARGEN_HISTORIAL = 18;

export function claveEmpleadoMarcaje(marcaje) {
  if (marcaje?.usuario_id) return `id:${marcaje.usuario_id}`;
  const nombre = String(marcaje?.nombre || '')
    .trim()
    .toLowerCase();
  return `nom:${nombre || 'sin-nombre'}`;
}

function tiempoIso(iso) {
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? 0 : t;
}

function bloqueDesdePar(nombre, par) {
  return {
    id: `par-${par.entrada?.id || par.entrada?.created_at}-${par.salida?.id || par.salida?.created_at}`,
    nombre,
    entrada: par.entrada,
    salida: par.salida,
    dia: par.dia,
    estado: 'cumplido',
    ancla: par.entrada?.created_at || par.salida?.created_at || '',
  };
}

function bloqueSuelto(nombre, marcaje, estado) {
  return {
    id: `${estado}-${marcaje?.id || marcaje?.created_at}`,
    nombre,
    entrada: estado === 'sin_salida' ? marcaje : null,
    salida: estado === 'sin_entrada' ? marcaje : null,
    dia: ymdLocalDesdeIso(marcaje?.created_at),
    estado,
    ancla: marcaje?.created_at || '',
  };
}

export function bloqueTocaPeriodo(bloque, desde, hasta) {
  if (!desde || !hasta) return true;
  const d = desde instanceof Date ? desde.getTime() : new Date(desde).getTime();
  const h = hasta instanceof Date ? hasta.getTime() : new Date(hasta).getTime();
  if (Number.isNaN(d) || Number.isNaN(h)) return true;
  return [bloque?.entrada?.created_at, bloque?.salida?.created_at]
    .filter(Boolean)
    .some((iso) => {
      const t = tiempoIso(iso);
      return t >= d && t <= h;
    });
}

/**
 * @returns {Array<{
 *   key: string,
 *   nombre: string,
 *   bloques: object[],
 *   cumplidos: number,
 *   incompletos: number,
 * }>}
 */
export function agruparHistorialPorEmpleadoYTurno(marcajes = [], { desde = null, hasta = null } = {}) {
  const porEmp = new Map();
  for (const m of marcajes || []) {
    if (!m?.created_at) continue;
    const key = claveEmpleadoMarcaje(m);
    if (!porEmp.has(key)) {
      porEmp.set(key, { key, nombre: m.nombre || '—', marcajes: [] });
    }
    const grupo = porEmp.get(key);
    if (!grupo.nombre || grupo.nombre === '—') grupo.nombre = m.nombre || grupo.nombre;
    grupo.marcajes.push(m);
  }

  const grupos = [];
  for (const emp of porEmp.values()) {
    const j = emparejarJornadas(emp.marcajes);
    const bloques = [
      ...j.pares.map((par) => bloqueDesdePar(emp.nombre, par)),
      ...j.entradasSinSalida.map((m) => bloqueSuelto(emp.nombre, m, 'sin_salida')),
      ...j.salidasSinEntrada.map((m) => bloqueSuelto(emp.nombre, m, 'sin_entrada')),
    ]
      .filter((b) => bloqueTocaPeriodo(b, desde, hasta))
      .sort((a, b) => tiempoIso(b.ancla) - tiempoIso(a.ancla));
    if (!bloques.length) continue;
    grupos.push({
      key: emp.key,
      nombre: emp.nombre,
      bloques,
      cumplidos: bloques.filter((b) => b.estado === 'cumplido').length,
      incompletos: bloques.filter((b) => b.estado !== 'cumplido').length,
      ultimo: bloques[0]?.ancla || '',
    });
  }

  grupos.sort((a, b) => {
    const dt = tiempoIso(b.ultimo) - tiempoIso(a.ultimo);
    if (dt) return dt;
    return String(a.nombre).localeCompare(String(b.nombre), 'es');
  });
  return grupos;
}

export function etiquetaEstadoBloque(estado) {
  if (estado === 'cumplido') return 'Cumplido';
  if (estado === 'sin_salida') return 'Falta salida';
  if (estado === 'sin_entrada') return 'Falta entrada';
  return 'Incompleto';
}

export function duracionBloqueHoras(bloque) {
  if (!bloque?.entrada?.created_at || !bloque?.salida?.created_at) return '';
  const ms = tiempoIso(bloque.salida.created_at) - tiempoIso(bloque.entrada.created_at);
  if (ms <= 0) return '';
  const totalMin = Math.round(ms / 60000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}
