/**
 * Evaluación automática de préstamos personales.
 * Cruza retardos, faltas, faltantes, consumo y checklist / evaluación operativa.
 */
import { normalizarCodigoTienda } from '../constants/sucursales.js';
import { contarRetardosPeriodo } from './bonosRetardos.js';
import {
  evaluacionCompaneroChecklist,
  listarRespuestasSesion,
  listarSesionesChecklist,
} from './checklistOperativo.js';
import { listarDescansosAutorizados, setClavesDescansosAutorizados } from './descansosAutorizados.js';
import {
  MINIMO_VISTO_BUENO,
  calificarEvaluacionPrestamo,
} from './evaluacionPrestamo.js';
import { listarEvaluaciones } from './evaluacionOperativa.js';
import { gastosDeduccionPorEmpleado } from './nominaGastos.js';
import { mapaCuotasFaltantePorEmpleado } from './nominaInventario.js';
import { normalizarNombreEmpleado } from './nominaMatch.js';
import { leerPlanHorarioLocal, sincronizarPlanHorarioDesdeNube } from './planHorarioSync.js';
import { listarResultadosInventario } from './resultadoInventario.js';
import {
  cargarMarcajesResumen,
  resumirDiasEmpleado,
  sumarDiasYmd,
} from './resumenDiasAsistencia.js';
import { esEmpleadoIndirectoOMain } from './empleadosVisibles.js';
import { ymdLocal } from './semanaNomina.js';
import { leerTurnos } from './turnos.js';
import { sincronizarTurnosDesdeNube } from './turnosSync.js';

export const DIAS_VENTANA_EVAL_PRESTAMO = 28;
export const TOLERANCIA_RETARDO_MIN = 15;

/** Umbrales: 0 → excelente, hasta N → buena, más → deficiente. */
export const UMBRALES_EVAL_AUTO = {
  retardosBuenaMax: 2,
  faltasBuenaMax: 1,
  faltantesBuenaMax: 200,
  consumoBuenaMax: 500,
  operacionExcelenteMin: 90,
  operacionBuenaMin: 80,
};

/** Empleados indirectos / MAIN: faltas y retardos más estrictos. */
export const UMBRALES_EVAL_AUTO_INDIRECTO = {
  retardosBuenaMax: 1, // 0 excel · 1 buena · 2+ deficiente
  faltasBuenaMax: 0, // 0 excel · 1+ deficiente
};

export function umbralesEvalPrestamoParaEmpleado(empleado) {
  if (esEmpleadoIndirectoOMain(empleado)) {
    return { ...UMBRALES_EVAL_AUTO, ...UMBRALES_EVAL_AUTO_INDIRECTO };
  }
  return { ...UMBRALES_EVAL_AUTO };
}

/**
 * Sin evidencia de asistencia (0 checadas / 0 días trabajados) se califica en contra.
 * Indirectos usan umbrales más duros de faltas y retardos.
 */
export function opcionesAsistenciaPuntualidad({
  sinDatosAsistencia = false,
  faltas = 0,
  retardos = 0,
  umbrales = UMBRALES_EVAL_AUTO,
} = {}) {
  if (sinDatosAsistencia) {
    return { puntualidad: 'deficiente', asistencia: 'deficiente' };
  }
  return {
    puntualidad: opcionPorConteo(retardos, umbrales.retardosBuenaMax),
    asistencia: opcionPorConteo(faltas, umbrales.faltasBuenaMax),
  };
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export function opcionPorConteo(valor, buenaMax) {
  const n = Math.max(0, Number(valor) || 0);
  const max = Math.max(0, Number(buenaMax) || 0);
  if (n <= 0) return 'excelente';
  if (n <= max) return 'buena';
  return 'deficiente';
}

export function opcionPorMonto(monto, buenaMax) {
  const m = Math.max(0, Number(monto) || 0);
  const max = Math.max(0, Number(buenaMax) || 0);
  if (m <= 0.009) return 'excelente';
  if (m <= max) return 'buena';
  return 'deficiente';
}

export function opcionPorPctOperacion(pct, {
  excelenteMin = UMBRALES_EVAL_AUTO.operacionExcelenteMin,
  buenaMin = UMBRALES_EVAL_AUTO.operacionBuenaMin,
} = {}) {
  if (pct == null || !Number.isFinite(Number(pct))) return 'buena';
  const n = Number(pct);
  if (n + 0.001 >= excelenteMin) return 'excelente';
  if (n + 0.001 >= buenaMin) return 'buena';
  return 'por_mejorar';
}

function marcajesDelEmpleado(marcajes, empleado) {
  const id = empleado?.id != null ? String(empleado.id) : '';
  const nom = normalizarNombreEmpleado(empleado?.nombre);
  return (marcajes || []).filter((m) => {
    if (id && String(m.usuario_id || '') === id) return true;
    if (!m.usuario_id && nom && normalizarNombreEmpleado(m.nombre) === nom) return true;
    return false;
  });
}

function diasTrabajadosDesdeMarcajes(marcajes) {
  const porDia = new Map();
  for (const m of marcajes || []) {
    const ymd = String(m.created_at || '').slice(0, 10);
    if (!ymd) continue;
    const tipo = String(m.tipo || '').toUpperCase();
    if (!porDia.has(ymd)) porDia.set(ymd, { entrada: false, salida: false });
    const row = porDia.get(ymd);
    if (tipo === 'ENTRADA') row.entrada = true;
    if (tipo === 'SALIDA') row.salida = true;
  }
  // Turno noche: salida al día siguiente — resumirDiasEmpleado / cargarMarcajesResumen
  // ya amplían la ventana; aquí contamos días con al menos una ENTRADA.
  const out = [];
  for (const [ymd, row] of porDia) {
    if (row.entrada) out.push(ymd);
  }
  return out;
}

async function montoFaltanteEmpleado(supabase, { empleado, sucursal, desde, hasta, empleados }) {
  const uid = empleado?.id != null ? String(empleado.id) : '';
  let efectivo = 0;
  try {
    const desdeIso = `${desde}T00:00:00-07:00`;
    const hastaIso = `${hasta}T23:59:59-07:00`;
    let q = supabase
      .from('cortes_contabilidad_gastos')
      .select('id, monto, categoria, subcategoria, usuario_id, usuario_nombre, estado_aprobacion, created_at')
      .gte('created_at', desdeIso)
      .lte('created_at', hastaIso)
      .limit(2000);
    if (sucursal) q = q.eq('sucursal_id', normalizarCodigoTienda(sucursal));
    const { data } = await q;
    const nom = normalizarNombreEmpleado(empleado?.nombre);
    for (const g of data || []) {
      const est = g.estado_aprobacion;
      if (est && est !== 'aprobado') continue;
      const blob = `${g.categoria || ''} ${g.subcategoria || ''}`.toUpperCase();
      if (!blob.includes('FALTANTE')) continue;
      const mismoId = uid && String(g.usuario_id || '') === uid;
      const mismoNom = nom && normalizarNombreEmpleado(g.usuario_nombre) === nom;
      if (!mismoId && !mismoNom) continue;
      efectivo = round2(efectivo + Math.abs(Number(g.monto) || 0));
    }
  } catch {
    /* ignore */
  }

  let inventario = 0;
  try {
    const regs = await listarResultadosInventario(supabase, {
      desde,
      hasta,
      limit: 80,
    });
    const registros = (regs?.registros || []).filter(
      (r) => normalizarCodigoTienda(r.sucursal_id) === normalizarCodigoTienda(sucursal),
    );
    const mapa = mapaCuotasFaltantePorEmpleado({
      registros,
      empleados: empleados?.length ? empleados : [empleado],
      desde,
      hasta,
    });
    inventario = round2(Number(mapa[uid]?.cuota) || 0);
  } catch {
    /* ignore */
  }

  return {
    total: round2(efectivo + inventario),
    efectivo,
    inventario,
  };
}

async function montoConsumoEmpleado(supabase, { empleado, sucursal, desde, hasta, empleados }) {
  const lista = empleados?.length ? empleados : [empleado].filter(Boolean);
  const { map } = await gastosDeduccionPorEmpleado(supabase, {
    sucursal: normalizarCodigoTienda(sucursal),
    desde,
    hasta,
    empleados: lista,
    todasSucursales: false,
  });
  const uid = empleado?.id != null ? String(empleado.id) : '';
  const pack = map?.[uid];
  if (!pack) return { total: 0, detalle: [] };
  let consumo = 0;
  const detalle = [];
  for (const g of pack.detalle || []) {
    const blob = `${g.categoria || ''} ${g.subcategoria || ''}`.toUpperCase();
    if (blob.includes('FALTANTE')) continue;
    if (blob.includes('PRESTAMO') || blob.includes('PRÉSTAMO')) continue;
    consumo = round2(consumo + Math.abs(Number(g.monto) || 0));
    detalle.push(g);
  }
  return { total: consumo, detalle };
}

async function pctOperacionEmpleado(supabase, { empleado, sucursal, desde, hasta }) {
  const suc = normalizarCodigoTienda(sucursal);
  const uid = empleado?.id != null ? String(empleado.id) : '';
  const nom = normalizarNombreEmpleado(empleado?.nombre);

  // Preferir evaluación operativa FA3B-014 del encargado.
  try {
    const res = await listarEvaluaciones(supabase, { sucursalId: suc, limit: 40 });
    const filas = (res.data || []).filter((e) => {
      const f = String(e.fecha || '').slice(0, 10);
      if (!f || f < desde || f > hasta) return false;
      if (String(e.estado || '') !== 'cerrado') return false;
      if (uid && e.encargado_id != null && String(e.encargado_id) === uid) return true;
      return nom && normalizarNombreEmpleado(e.encargado_nombre) === nom;
    });
    if (filas.length) {
      const pcts = filas
        .map((e) => Number(e.puntuacion_pct))
        .filter((n) => Number.isFinite(n));
      if (pcts.length) {
        const pct = round2(pcts.reduce((a, b) => a + b, 0) / pcts.length);
        return { pct, fuente: 'evaluacion_operativa', sesiones: pcts.length };
      }
    }
  } catch {
    /* ignore */
  }

  // Fallback: promedio de evaluación del compañero en checklists cerrados de la tienda.
  try {
    const sesionesRes = await listarSesionesChecklist(supabase, {
      sucursalId: suc,
      desde,
      hasta,
      limit: 80,
    });
    const cerradas = (sesionesRes.data || []).filter((s) => String(s.estado) === 'cerrado');
    const pcts = [];
    for (const s of cerradas.slice(0, 20)) {
      const resp = await listarRespuestasSesion(supabase, s.id);
      const ev = evaluacionCompaneroChecklist(resp.data || {});
      if (Number.isFinite(Number(ev.pct))) pcts.push(Number(ev.pct));
    }
    if (pcts.length) {
      const pct = Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length);
      return { pct, fuente: 'checklist', sesiones: pcts.length };
    }
  } catch {
    /* ignore */
  }

  return { pct: null, fuente: 'sin_datos', sesiones: 0 };
}

async function enriquecerEmpleadoParaEvaluacion(supabase, empleado) {
  if (!supabase || !empleado?.id) return empleado || null;
  if (empleado.tipo_empleado != null && empleado.rol != null && empleado.sucursal_id != null) {
    return empleado;
  }
  try {
    const { data } = await supabase
      .from('usuarios')
      .select('id,nombre,rol,sucursal_id,tipo_empleado,turno_horario,turno_id')
      .eq('id', empleado.id)
      .maybeSingle();
    if (data) return { ...empleado, ...data };
  } catch {
    /* ignore */
  }
  return empleado;
}

/**
 * Calcula la evaluación automática de un empleado para un préstamo.
 * @returns {Promise<{ ok: boolean, evaluacion?: object, error?: string }>}
 */
export async function evaluarPrestamoEmpleadoAutomatico(supabase, {
  empleado: empleadoRaw,
  sucursal,
  dias = DIAS_VENTANA_EVAL_PRESTAMO,
  empleados = null,
  fecha = new Date(),
} = {}) {
  if (!empleadoRaw?.id && !empleadoRaw?.nombre) {
    return { ok: false, error: 'Empleado inválido para evaluar.' };
  }
  const empleado = await enriquecerEmpleadoParaEvaluacion(supabase, empleadoRaw);
  const hasta = ymdLocal(fecha);
  const desde = sumarDiasYmd(hasta, -(Math.max(7, Number(dias) || DIAS_VENTANA_EVAL_PRESTAMO) - 1));
  const suc = normalizarCodigoTienda(sucursal || empleado.sucursal_id || '');
  const umbrales = umbralesEvalPrestamoParaEmpleado(empleado);
  const esIndirecto = esEmpleadoIndirectoOMain(empleado);

  let turnos = [];
  let plan = null;
  let descansosAutSet = null;
  try {
    await Promise.all([
      sincronizarTurnosDesdeNube(supabase, suc).catch(() => null),
      sincronizarPlanHorarioDesdeNube(supabase).catch(() => null),
    ]);
    turnos = leerTurnos(suc) || [];
    plan = leerPlanHorarioLocal();
  } catch {
    /* cache local */
  }
  try {
    const aut = await listarDescansosAutorizados(supabase, {
      sucursalId: suc,
      desdeYmd: desde,
      hastaYmd: hasta,
      usuarioId: empleado.id,
    });
    descansosAutSet = setClavesDescansosAutorizados(aut.data || []);
  } catch {
    descansosAutSet = null;
  }

  const marcRes = supabase
    ? await cargarMarcajesResumen(supabase, {
      desdeIso: `${desde}T00:00:00-07:00`,
      hastaIso: `${hasta}T23:59:59-07:00`,
      sucursalId: suc || undefined,
    })
    : { data: [] };
  const marcajes = marcajesDelEmpleado(marcRes.data || [], empleado);
  const diasTrab = diasTrabajadosDesdeMarcajes(marcajes);
  const sinChecador = marcajes.length === 0;
  const resumen = sinChecador
    ? { dias: 0, faltas: 0, diasFaltaYmd: [], diasTrabajadosYmd: [] }
    : resumirDiasEmpleado({
      diasTrabajadosYmd: diasTrab,
      desdeYmd: desde,
      hastaYmd: hasta,
      ahora: fecha,
      user: empleado,
      plan,
      descansosAutSet,
    });
  // Sin checadas o 0 días con ENTRADA: no hay evidencia de asistencia → califica en contra.
  const sinDatosAsistencia = sinChecador || !(Number(resumen.dias) > 0) || diasTrab.length === 0;
  const retardosPack = sinChecador
    ? { retardos: 0, detalle: [] }
    : contarRetardosPeriodo({
      empleado,
      marcajes,
      desde,
      hasta,
      turnos,
      plan,
      toleranciaMin: TOLERANCIA_RETARDO_MIN,
      descansosAutSet,
      hoy: hasta,
    });

  const [faltantesPack, consumoPack, operacionPack] = await Promise.all([
    supabase
      ? montoFaltanteEmpleado(supabase, {
        empleado,
        sucursal: suc,
        desde,
        hasta,
        empleados: empleados || [empleado],
      })
      : { total: 0, efectivo: 0, inventario: 0 },
    supabase
      ? montoConsumoEmpleado(supabase, {
        empleado,
        sucursal: suc,
        desde,
        hasta,
        empleados: empleados || [empleado],
      })
      : { total: 0, detalle: [] },
    supabase
      ? pctOperacionEmpleado(supabase, { empleado, sucursal: suc, desde, hasta })
      : { pct: null, fuente: 'sin_datos', sesiones: 0 },
  ]);

  const asisPun = opcionesAsistenciaPuntualidad({
    sinDatosAsistencia,
    faltas: resumen.faltas,
    retardos: retardosPack.retardos,
    umbrales,
  });
  const factores = {
    puntualidad: asisPun.puntualidad,
    asistencia: asisPun.asistencia,
    faltantes: opcionPorMonto(faltantesPack.total, umbrales.faltantesBuenaMax),
    consumo: opcionPorMonto(consumoPack.total, umbrales.consumoBuenaMax),
    operacion: opcionPorPctOperacion(operacionPack.pct, {
      excelenteMin: umbrales.operacionExcelenteMin,
      buenaMin: umbrales.operacionBuenaMin,
    }),
  };
  const cal = calificarEvaluacionPrestamo(factores);
  const detalle = {
    ventana: { desde, hasta, dias: Math.max(7, Number(dias) || DIAS_VENTANA_EVAL_PRESTAMO) },
    retardos: retardosPack.retardos,
    faltas: resumen.faltas,
    diasTrabajados: resumen.dias,
    sinChecador,
    sinDatosAsistencia,
    tipoEmpleadoEval: esIndirecto ? 'indirecto' : 'tienda',
    faltantes: faltantesPack,
    consumo: { total: consumoPack.total },
    operacion: operacionPack,
    umbrales: { ...umbrales },
  };
  const evaluacion = {
    factores: cal.factores,
    porcentaje: cal.porcentaje,
    minimo: MINIMO_VISTO_BUENO,
    automatica: true,
    completo: cal.completo,
    aprobado: cal.aprobado,
    detalle,
    calculada_at: new Date().toISOString(),
  };
  return { ok: true, evaluacion, cal };
}
