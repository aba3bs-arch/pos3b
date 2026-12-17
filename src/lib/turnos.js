import { normalizarRol } from './roles.js';
import { tieneAutorizacionFueraHorario } from './autorizacionTurnoFueraHorario.js';
import { esUsuarioCubreTurno } from './cubreTurno.js';
import { esPersonalCentralAdmin } from './usuariosAuth.js';
import { extensionSesionActiva, tieneExtensionSesionTurno } from './extensionSesionTurno.js';
import { detectarMobile } from './notificacionesDispositivo.js';
import { LS_SUCURSAL, normalizarCodigoTienda } from '../constants/sucursales.js';

export const LS_TURNOS = 'pos3b_turnos_caja';
export const LS_TIPO_HORARIO = 'pos3b_tipo_horario';
export const LS_PATRONES_ROTACION_3 = 'pos3b_patrones_rotacion_3';
export const LS_TOLERANCIA_TURNOS = 'pos3b_tolerancia_turnos';
export const EVENTO_TURNOS = 'pos3b-turnos-actualizados';

/** Prefijo de cache local por tienda: pos3b_turnos_caja__FUSION */
export const LS_TURNOS_SUCURSAL_PREFIX = `${LS_TURNOS}__`;

/**
 * Sucursal cuyos turnos usa esta caja (activa en localStorage, o la indicada).
 * MAIN/CEDIS caen a GLOBAL como fallback de plantilla.
 */
export function sucursalTurnosActiva(override = null) {
  const raw = override != null && String(override).trim() !== '' ? override : null;
  let suc = normalizarCodigoTienda(raw);
  if (!suc) {
    try {
      suc = normalizarCodigoTienda(localStorage.getItem(LS_SUCURSAL));
    } catch {
      suc = '';
    }
  }
  if (!suc || suc === 'MAIN' || suc === 'CEDIS') return 'GLOBAL';
  return suc;
}

function claveLsTurnos(base, sucursal = null) {
  return `${base}__${sucursalTurnosActiva(sucursal)}`;
}

function leerJsonLs(clave, legacyClave = null) {
  try {
    const raw = localStorage.getItem(clave);
    if (raw) return JSON.parse(raw);
  } catch {
    /* ignore */
  }
  if (legacyClave) {
    try {
      const raw = localStorage.getItem(legacyClave);
      if (raw) return JSON.parse(raw);
    } catch {
      /* ignore */
    }
  }
  return null;
}

function escribirJsonLs(clave, valor, legacyClave = null, sucursal = null) {
  const json = JSON.stringify(valor);
  localStorage.setItem(clave, json);
  // Espejo legacy cuando es la tienda activa (compat con código viejo / otras pestañas).
  if (legacyClave && sucursalTurnosActiva(sucursal) === sucursalTurnosActiva()) {
    localStorage.setItem(legacyClave, json);
  }
}

export const TOLERANCIA_TURNOS_DEFAULT = {
  minutos_antes: 30,
  minutos_despues_fin: 30,
};

/** Tolerancia para marcar entrada/salida cubriendo otro turno (checador). */
export const TOLERANCIA_CHECADOR_OTRO_TURNO = {
  minutos_antes: 20,
  minutos_despues_fin: 20,
};

export const TIPOS_HORARIO = {
  '12x12': {
    id: '12x12',
    label: '12×12',
    descripcion: '2 turnos de 12 horas (diurno y nocturno) cubriendo las 24 h.',
    duracion: 12,
    inicioDefault: '07:00',
  },
  '8x24': {
    id: '8x24',
    label: '8×24',
    descripcion: '3 turnos de 8 horas (mañana, tarde y noche) cubriendo las 24 h.',
    duracion: 8,
    inicioDefault: '06:00',
  },
  personalizado: {
    id: 'personalizado',
    label: 'Personalizado',
    descripcion:
      'Define turnos libremente y asigna a cada empleado qué turno trabaja cada día (ej. 2 empleados 5 días L–V y uno rotativo 4 días).',
    duracion: null,
    inicioDefault: '07:00',
  },
};

export const TIPOS_HORARIO_LIST = [TIPOS_HORARIO['12x12'], TIPOS_HORARIO['8x24'], TIPOS_HORARIO.personalizado];

export const DIAS_SEMANA = [
  { id: 1, corto: 'Lun', largo: 'Lunes' },
  { id: 2, corto: 'Mar', largo: 'Martes' },
  { id: 3, corto: 'Mié', largo: 'Miércoles' },
  { id: 4, corto: 'Jue', largo: 'Jueves' },
  { id: 5, corto: 'Vie', largo: 'Viernes' },
  { id: 6, corto: 'Sáb', largo: 'Sábado' },
  { id: 0, corto: 'Dom', largo: 'Domingo' },
];

export const TURNOS_POR_DEFECTO = [
  { id: 'manana', nombre: 'Mañana', hora_inicio: '06:00', hora_fin: '14:00' },
  { id: 'tarde', nombre: 'Tarde', hora_inicio: '14:00', hora_fin: '22:00' },
  { id: 'noche', nombre: 'Noche', hora_inicio: '22:00', hora_fin: '06:00' },
];

/** Empleado autorizado en diurno y nocturno (gerente de piso, etc.). */
export const TURNO_AMBOS_ID = 'ambos';

export function esTurnoAmbos(turnoId) {
  return String(turnoId || '') === TURNO_AMBOS_ID;
}

function emitTurnos() {
  try {
    window.dispatchEvent(new CustomEvent(EVENTO_TURNOS));
  } catch {
    /* ignore */
  }
}

export function normalizarHora(h) {
  const m = String(h || '').match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const hh = Math.min(23, Math.max(0, parseInt(m[1], 10)));
  const mm = Math.min(59, Math.max(0, parseInt(m[2], 10)));
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function sumarHoras(hora, horasASumar) {
  const n = normalizarHora(hora);
  if (!n) return '08:00';
  const [hh, mm] = n.split(':').map(Number);
  let total = hh * 60 + mm + horasASumar * 60;
  total = ((total % (24 * 60)) + 24 * 60) % (24 * 60);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export function plantillaTurnos12x12(inicioDiurno = '07:00') {
  const ini = normalizarHora(inicioDiurno) || '07:00';
  const finDiurno = sumarHoras(ini, 12);
  return [
    { id: 'diurno', nombre: 'Turno diurno', hora_inicio: ini, hora_fin: finDiurno },
    { id: 'nocturno', nombre: 'Turno nocturno', hora_inicio: finDiurno, hora_fin: ini },
  ];
}

/** Minuto del día del punto medio del turno (0–1439). */
export function puntoMedioTurnoMinutos(turno) {
  const ini = minutosDesdeMedianoche(turno?.hora_inicio);
  const dur = duracionTurnoMinutos(turno);
  return Math.floor((ini + dur / 2) % (24 * 60));
}

/** ¿El punto medio cae en horario diurno aproximado (06:00–18:00)? */
export function puntoMedioEsDiurno(turno) {
  const mid = puntoMedioTurnoMinutos(turno);
  return mid >= 6 * 60 && mid < 18 * 60;
}

/**
 * Detecta si «Turno diurno» tiene horario de noche y «Turno nocturno» de día
 * (p. ej. diurno 20:00–08:00 y nocturno 08:00–20:00).
 */
export function turnosDiurnoNocturnoInvertidos(lista) {
  const list = Array.isArray(lista) ? lista : [];
  const diurno = list.find((t) => String(t?.id || '').toLowerCase() === 'diurno');
  const nocturno = list.find((t) => String(t?.id || '').toLowerCase() === 'nocturno');
  if (!diurno || !nocturno) return false;
  return !puntoMedioEsDiurno(diurno) && puntoMedioEsDiurno(nocturno);
}

/**
 * Intercambia horas (y nombres estándar) de diurno/nocturno si están invertidos.
 * Conserva ids; no toca otros turnos.
 */
export function corregirTurnosDiurnoNocturno(lista) {
  const list = (Array.isArray(lista) ? lista : []).map((t) => ({ ...t }));
  if (!turnosDiurnoNocturnoInvertidos(list)) return { ok: false, corregido: false, turnos: list };
  const iD = list.findIndex((t) => String(t?.id || '').toLowerCase() === 'diurno');
  const iN = list.findIndex((t) => String(t?.id || '').toLowerCase() === 'nocturno');
  if (iD < 0 || iN < 0) return { ok: false, corregido: false, turnos: list };
  const hIniD = list[iD].hora_inicio;
  const hFinD = list[iD].hora_fin;
  list[iD] = {
    ...list[iD],
    nombre: 'Turno diurno',
    hora_inicio: list[iN].hora_inicio,
    hora_fin: list[iN].hora_fin,
  };
  list[iN] = {
    ...list[iN],
    nombre: 'Turno nocturno',
    hora_inicio: hIniD,
    hora_fin: hFinD,
  };
  return { ok: true, corregido: true, turnos: list };
}

/**
 * Si la «entrada diurno» de la plantilla es de tarde/noche (≥ 16:00),
 * se interpreta como inicio del nocturno y se invierte a diurno = esa hora − 12 h.
 */
export function normalizarInicioPlantilla12x12(inicio) {
  const ini = normalizarHora(inicio) || TIPOS_HORARIO['12x12'].inicioDefault;
  const min = minutosDesdeMedianoche(ini);
  if (min < 16 * 60) return ini;
  return sumarHoras(ini, -12);
}

export function plantillaTurnos8x24(inicioPrimer = '06:00') {
  const ini = normalizarHora(inicioPrimer) || '06:00';
  const fin1 = sumarHoras(ini, 8);
  const fin2 = sumarHoras(fin1, 8);
  return [
    { id: 'manana', nombre: 'Mañana (8 h)', hora_inicio: ini, hora_fin: fin1 },
    { id: 'tarde', nombre: 'Tarde (8 h)', hora_inicio: fin1, hora_fin: fin2 },
    { id: 'noche', nombre: 'Noche (8 h)', hora_inicio: fin2, hora_fin: ini },
  ];
}

export function leerConfigHorario(sucursal = null) {
  const parsed = leerJsonLs(claveLsTurnos(LS_TIPO_HORARIO, sucursal), LS_TIPO_HORARIO);
  try {
    if (!parsed) return { tipo: '12x12', inicio: TIPOS_HORARIO['12x12'].inicioDefault, subtipo: null };
    const tipo = TIPOS_HORARIO[parsed.tipo] ? parsed.tipo : '12x12';
    const meta = TIPOS_HORARIO[tipo];
    return {
      tipo,
      subtipo: parsed.subtipo || null,
      inicio: normalizarHora(parsed.inicio) || meta.inicioDefault,
    };
  } catch {
    return { tipo: '12x12', inicio: TIPOS_HORARIO['12x12'].inicioDefault, subtipo: null };
  }
}

export function guardarConfigHorario(cfg, sucursal = null, opts = {}) {
  const tipo = TIPOS_HORARIO[cfg?.tipo] ? cfg.tipo : '8x24';
  const meta = TIPOS_HORARIO[tipo];
  const prev = leerConfigHorario(sucursal);
  const next = {
    tipo,
    subtipo: cfg?.subtipo !== undefined ? cfg.subtipo : prev.subtipo || null,
    inicio: normalizarHora(cfg?.inicio) || meta.inicioDefault,
  };
  if (tipo !== 'personalizado') next.subtipo = null;
  escribirJsonLs(claveLsTurnos(LS_TIPO_HORARIO, sucursal), next, LS_TIPO_HORARIO, sucursal);
  if (!opts.silent) emitTurnos();
  return next;
}

export function esRotacion3Activa(cfg = null) {
  const c = cfg || leerConfigHorario();
  return c.tipo === 'personalizado' && c.subtipo === 'rotacion_3';
}

/** Valores por defecto — Turno 2: miércoles a domingo (5 días) nocturno. */
export const PATRONES_ROTACION_3_DEFAULT = [
  {
    id: 'empleado_1',
    nombre: 'Turno 1',
    subtitulo: 'Lun–Vie · diurno (5 días)',
    dias: { 1: 'diurno', 2: 'diurno', 3: 'diurno', 4: 'diurno', 5: 'diurno' },
  },
  {
    id: 'empleado_2',
    nombre: 'Turno 2',
    subtitulo: 'Mié–Dom · nocturno (5 días)',
    dias: { 3: 'nocturno', 4: 'nocturno', 5: 'nocturno', 6: 'nocturno', 0: 'nocturno' },
  },
  {
    id: 'empleado_3',
    nombre: 'Turno 3',
    subtitulo: 'Sáb–Dom diurno · Lun–Mar nocturno (4 días)',
    dias: { 6: 'diurno', 0: 'diurno', 1: 'nocturno', 2: 'nocturno' },
  },
];

/** @deprecated use leerPatronesRotacion3() */
export const PATRONES_ROTACION_3 = PATRONES_ROTACION_3_DEFAULT;

function normalizarDiasPatron(dias) {
  const out = {};
  for (const [k, v] of Object.entries(dias || {})) {
    if (v === 'diurno' || v === 'nocturno') out[String(k)] = v;
  }
  return out;
}

function normalizarPatron(p) {
  const dias = normalizarDiasPatron(p?.dias);
  return {
    id: String(p?.id || ''),
    nombre: String(p?.nombre || p?.id || 'Turno'),
    dias,
    subtitulo: p?.subtitulo || resumenDiasPatron(dias),
  };
}

export function resumenDiasPatron(dias) {
  const map = normalizarDiasPatron(dias);
  const diurno = DIAS_SEMANA.filter((d) => map[String(d.id)] === 'diurno').map((d) => d.corto);
  const nocturno = DIAS_SEMANA.filter((d) => map[String(d.id)] === 'nocturno').map((d) => d.corto);
  const partes = [];
  if (diurno.length) partes.push(`${diurno.join(', ')} diurno`);
  if (nocturno.length) partes.push(`${nocturno.join(', ')} nocturno`);
  const labor = diurno.length + nocturno.length;
  if (labor < 7) partes.push(`${7 - labor} días descanso`);
  return partes.join(' · ') || 'Sin días asignados';
}

export function leerPatronesRotacion3(sucursal = null) {
  try {
    const list = leerJsonLs(claveLsTurnos(LS_PATRONES_ROTACION_3, sucursal), LS_PATRONES_ROTACION_3);
    if (!Array.isArray(list) || !list.length) return PATRONES_ROTACION_3_DEFAULT.map((p) => normalizarPatron(p));
    return list.map((p) => normalizarPatron(p));
  } catch {
    return PATRONES_ROTACION_3_DEFAULT.map((p) => normalizarPatron(p));
  }
}

export function guardarPatronesRotacion3(lista, sucursal = null, opts = {}) {
  const next = (lista || []).map((p) => normalizarPatron(p)).filter((p) => p.id);
  if (next.length < 3) return { ok: false, error: 'Deben existir 3 patrones de rotación.' };
  escribirJsonLs(claveLsTurnos(LS_PATRONES_ROTACION_3, sucursal), next, LS_PATRONES_ROTACION_3, sucursal);
  if (!opts.silent) emitTurnos();
  return { ok: true, patrones: next };
}

export function restaurarPatronesRotacion3Default(sucursal = null) {
  return guardarPatronesRotacion3(PATRONES_ROTACION_3_DEFAULT, sucursal);
}

export function actualizarDiaPatronRotacion(patronId, diaId, valor, sucursal = null) {
  const list = leerPatronesRotacion3(sucursal);
  const idx = list.findIndex((p) => p.id === patronId);
  if (idx < 0) return { ok: false, error: 'Patrón no encontrado.' };
  const dias = { ...list[idx].dias };
  const v = valor === 'diurno' || valor === 'nocturno' ? valor : null;
  if (v) dias[String(diaId)] = v;
  else delete dias[String(diaId)];
  list[idx] = { ...list[idx], dias, subtitulo: resumenDiasPatron(dias) };
  return guardarPatronesRotacion3(list, sucursal);
}

export function patronRotacionPorId(patronId) {
  return leerPatronesRotacion3().find((p) => p.id === patronId) || null;
}

export function horarioDesdePatronRotacion(patronId) {
  const p = patronRotacionPorId(patronId);
  if (!p) return null;
  const dias = {};
  for (const [k, v] of Object.entries(p.dias)) {
    dias[String(k)] = String(v);
  }
  return { tipo: 'personalizado', subtipo: 'rotacion_3', patron: patronId, dias };
}

export function patronRotacionUsuario(user) {
  return parseTurnoHorario(user?.turno_horario)?.patron || null;
}

export function etiquetaCeldaRotacion(turnoId) {
  if (turnoId === 'diurno') return 'D';
  if (turnoId === 'nocturno') return 'N';
  return '—';
}

export function grillaSemanaPatron(diasMap) {
  return DIAS_SEMANA.map((d) => ({
    dia: d,
    turnoId: diasMap?.[String(d.id)] || diasMap?.[d.id] || null,
  }));
}

export function aplicarRotacion3Empleados(inicioDiurno = '07:00', sucursal = null) {
  const ini = normalizarInicioPlantilla12x12(inicioDiurno);
  const lista = plantillaTurnos12x12(ini).map((t) => ({
    ...t,
    nombre: t.id === 'diurno' ? 'Turno diurno' : 'Turno nocturno',
  }));
  guardarConfigHorario({ tipo: 'personalizado', subtipo: 'rotacion_3', inicio: ini }, sucursal, { silent: true });
  guardarPatronesRotacion3(PATRONES_ROTACION_3_DEFAULT, sucursal, { silent: true });
  const r = guardarTurnos(lista, sucursal);
  return { ...r, config: leerConfigHorario(sucursal), patrones: leerPatronesRotacion3(sucursal) };
}

/** Actualiza en Supabase a quienes tengan asignado ese patrón. */
export async function sincronizarUsuariosConPatron(supabase, patronId) {
  if (!supabase || !patronId) return { ok: false, count: 0 };
  const horario = horarioDesdePatronRotacion(patronId);
  if (!horario) return { ok: false, count: 0 };
  const { data, error } = await supabase.from('usuarios').select('id,turno_horario');
  if (error) return { ok: false, error: error.message, count: 0 };
  const ids = (data || []).filter((u) => parseTurnoHorario(u.turno_horario)?.patron === patronId).map((u) => u.id);
  for (const id of ids) {
    await supabase.from('usuarios').update({ turno_horario: horario, turno_id: null }).eq('id', id);
  }
  return { ok: true, count: ids.length };
}

export async function sincronizarTodosPatronesRotacion(supabase) {
  if (!supabase) return { ok: false };
  let total = 0;
  for (const p of leerPatronesRotacion3()) {
    const r = await sincronizarUsuariosConPatron(supabase, p.id);
    if (r.ok) total += r.count || 0;
  }
  return { ok: true, count: total };
}

export function esHorarioPersonalizado(cfg = null) {
  const c = cfg || leerConfigHorario();
  return c.tipo === 'personalizado';
}

export function turnosParaTipo(tipo, inicio) {
  if (tipo === '12x12') return plantillaTurnos12x12(normalizarInicioPlantilla12x12(inicio));
  if (tipo === '8x24') return plantillaTurnos8x24(inicio);
  return leerTurnos();
}

export function aplicarPlantillaHorario(tipo, inicio, sucursal = null) {
  if (tipo === 'personalizado') {
    guardarConfigHorario({ tipo: 'personalizado', inicio }, sucursal);
    return { ok: true, config: leerConfigHorario(sucursal), turnos: leerTurnos(sucursal) };
  }
  const inicioNorm = tipo === '12x12' ? normalizarInicioPlantilla12x12(inicio) : inicio;
  const lista = turnosParaTipo(tipo, inicioNorm);
  // turnosParaTipo for personalizado calls leerTurnos() - for 12x12/8x24 returns plantilla
  const listaFinal =
    tipo === '12x12'
      ? plantillaTurnos12x12(inicioNorm)
      : tipo === '8x24'
        ? plantillaTurnos8x24(inicioNorm)
        : lista;
  guardarConfigHorario({ tipo, inicio: inicioNorm }, sucursal, { silent: true });
  const r = guardarTurnos(listaFinal, sucursal);
  return { ...r, config: leerConfigHorario(sucursal), inicioAjustado: inicioNorm !== normalizarHora(inicio) };
}

export function leerTurnos(sucursal = null) {
  try {
    // No usar el LS global como fallback al pedir otra tienda: mezclaba horarios
    // (p. ej. 3B7 20:00–08:00 con el espejo de otra caja 19:00–07:00) y desfasa
    // Venta total en Abarrotes vs Corte de caja.
    const sucPedida = sucursalTurnosActiva(sucursal);
    const legacy =
      sucursal == null || sucPedida === sucursalTurnosActiva()
        ? LS_TURNOS
        : null;
    const list = leerJsonLs(claveLsTurnos(LS_TURNOS, sucursal), legacy);
    if (!Array.isArray(list) || !list.length) {
      const cfg = leerConfigHorario(sucursal);
      if (cfg.tipo === '12x12') return plantillaTurnos12x12(normalizarInicioPlantilla12x12(cfg.inicio));
      if (cfg.tipo === '8x24') return plantillaTurnos8x24(cfg.inicio);
      return [...TURNOS_POR_DEFECTO];
    }
    const mapped = list.map((t) => ({
      id: String(t.id || '').trim() || 'turno',
      nombre: String(t.nombre || t.id || 'Turno').trim(),
      hora_inicio: normalizarHora(t.hora_inicio) || '08:00',
      hora_fin: normalizarHora(t.hora_fin) || '16:00',
    }));
    if (!turnosDiurnoNocturnoInvertidos(mapped)) return mapped;
    const fixed = corregirTurnosDiurnoNocturno(mapped);
    if (fixed.corregido) {
      try {
        escribirJsonLs(claveLsTurnos(LS_TURNOS, sucursal), fixed.turnos, LS_TURNOS, sucursal);
        emitTurnos();
      } catch {
        /* ignore */
      }
      return fixed.turnos;
    }
    return mapped;
  } catch {
    return [...TURNOS_POR_DEFECTO];
  }
}

export function guardarTurnos(lista, sucursal = null, opts = {}) {
  const next = (lista || [])
    .map((t) => ({
      id: String(t.id || '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '_')
        .replace(/[^a-z0-9_]/g, ''),
      nombre: String(t.nombre || '').trim(),
      hora_inicio: normalizarHora(t.hora_inicio),
      hora_fin: normalizarHora(t.hora_fin),
    }))
    .filter((t) => t.id && t.nombre);
  if (!next.length) return { ok: false, error: 'Debe haber al menos un turno.' };
  escribirJsonLs(claveLsTurnos(LS_TURNOS, sucursal), next, LS_TURNOS, sucursal);
  if (!opts.silent) emitTurnos();
  return { ok: true, turnos: next };
}

function minutosDesdeMedianoche(hora) {
  const n = normalizarHora(hora);
  if (!n) return 0;
  const [hh, mm] = n.split(':').map(Number);
  return hh * 60 + mm;
}

/** Duración del turno en minutos (soporta cruce de medianoche). */
export function duracionTurnoMinutos(turno) {
  const ini = minutosDesdeMedianoche(turno?.hora_inicio);
  const fin = minutosDesdeMedianoche(turno?.hora_fin);
  if (ini === fin) return 24 * 60;
  if (fin > ini) return fin - ini;
  return 24 * 60 - ini + fin;
}

export function etiquetaDuracionTurno(turno) {
  const min = duracionTurnoMinutos(turno);
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (m === 0) return `${h} h`;
  return `${h} h ${m} min`;
}

export function etiquetaEntradaSalida(turno) {
  if (!turno) return '—';
  return `Entrada ${turno.hora_inicio} · Salida ${turno.hora_fin}`;
}

function clampMinutosTolerancia(val, fallback) {
  const n = parseInt(val, 10);
  if (Number.isNaN(n)) return fallback;
  return Math.min(180, Math.max(0, n));
}

/** Normaliza tolerancia (siempre números; evita "45" + minutos por concatenación). */
export function normalizarToleranciaTurnos(cfg, fallback = TOLERANCIA_TURNOS_DEFAULT) {
  const base = fallback && typeof fallback === 'object' ? fallback : TOLERANCIA_TURNOS_DEFAULT;
  return {
    minutos_antes: clampMinutosTolerancia(cfg?.minutos_antes, base.minutos_antes),
    minutos_despues_fin: clampMinutosTolerancia(cfg?.minutos_despues_fin, base.minutos_despues_fin),
  };
}

export function leerToleranciaTurnos(sucursal = null) {
  try {
    const t = leerJsonLs(claveLsTurnos(LS_TOLERANCIA_TURNOS, sucursal), LS_TOLERANCIA_TURNOS);
    if (!t) return { ...TOLERANCIA_TURNOS_DEFAULT };
    return normalizarToleranciaTurnos(t);
  } catch {
    return { ...TOLERANCIA_TURNOS_DEFAULT };
  }
}

export function guardarToleranciaTurnos(cfg, sucursal = null, opts = {}) {
  const next = normalizarToleranciaTurnos(cfg);
  escribirJsonLs(claveLsTurnos(LS_TOLERANCIA_TURNOS, sucursal), next, LS_TOLERANCIA_TURNOS, sucursal);
  // Marca local para que el sync nube no pise un cambio recién guardado con un remoto viejo.
  try {
    const metaClave = `${claveLsTurnos(LS_TOLERANCIA_TURNOS, sucursal)}__meta`;
    localStorage.setItem(metaClave, JSON.stringify({ updated_at: new Date().toISOString() }));
  } catch {
    /* ignore */
  }
  if (!opts.silent) emitTurnos();
  return next;
}

/** updated_at local de la última edición de tolerancia (ISO) o null. */
export function leerToleranciaTurnosUpdatedAt(sucursal = null) {
  try {
    const metaClave = `${claveLsTurnos(LS_TOLERANCIA_TURNOS, sucursal)}__meta`;
    const raw = localStorage.getItem(metaClave);
    if (!raw) return null;
    const j = JSON.parse(raw);
    return j?.updated_at || null;
  } catch {
    return null;
  }
}

export function marcarToleranciaTurnosUpdatedAt(sucursal = null, iso = null) {
  try {
    const metaClave = `${claveLsTurnos(LS_TOLERANCIA_TURNOS, sucursal)}__meta`;
    localStorage.setItem(
      metaClave,
      JSON.stringify({ updated_at: iso || new Date().toISOString() }),
    );
  } catch {
    /* ignore */
  }
}

/** Paquete completo de horarios de una tienda (para sync nube / UI). */
export function leerPaqueteTurnos(sucursal = null) {
  const suc = sucursalTurnosActiva(sucursal);
  return {
    sucursal_id: suc,
    turnos: leerTurnos(suc),
    config: leerConfigHorario(suc),
    tolerancia: leerToleranciaTurnos(suc),
    patrones: leerPatronesRotacion3(suc),
    updated_at: leerToleranciaTurnosUpdatedAt(suc),
  };
}

/** Aplica un paquete al cache local de una tienda (sin tocar otras). */
export function aplicarPaqueteTurnosLocal(sucursal, paquete, opts = {}) {
  const suc = sucursalTurnosActiva(sucursal);
  const silent = { silent: true };
  if (paquete?.config) guardarConfigHorario(paquete.config, suc, silent);
  if (Array.isArray(paquete?.turnos) && paquete.turnos.length) {
    const r = guardarTurnos(paquete.turnos, suc, silent);
    if (!r.ok) return r;
  }
  if (paquete?.tolerancia) {
    guardarToleranciaTurnos(paquete.tolerancia, suc, silent);
    if (paquete.updated_at) marcarToleranciaTurnosUpdatedAt(suc, paquete.updated_at);
  }
  if (Array.isArray(paquete?.patrones) && paquete.patrones.length >= 3) {
    guardarPatronesRotacion3(paquete.patrones, suc, silent);
  }
  if (!opts.silent) emitTurnos();
  return { ok: true, sucursal_id: suc, paquete: leerPaqueteTurnos(suc) };
}

export function plantillaPaquete12x12(inicioDiurno = '07:00', opts = {}) {
  const ini = normalizarInicioPlantilla12x12(inicioDiurno);
  // Conserva tolerancia custom si se pasa; si no, no incluye el campo para no pisarla al aplicar.
  const out = {
    config: { tipo: '12x12', subtipo: null, inicio: ini },
    turnos: plantillaTurnos12x12(ini),
    patrones: PATRONES_ROTACION_3_DEFAULT.map((p) => normalizarPatron(p)),
  };
  if (opts.tolerancia) out.tolerancia = normalizarToleranciaTurnos(opts.tolerancia);
  else if (opts.incluirToleranciaDefault) out.tolerancia = { ...TOLERANCIA_TURNOS_DEFAULT };
  return out;
}

/** Turno con ventana ampliada para login (entrada anticipada y gracia al cierre). */
export function turnoConTolerancia(turno, tolerancia = null) {
  if (!turno) return null;
  const tol = normalizarToleranciaTurnos(tolerancia || leerToleranciaTurnos());
  const ini = minutosDesdeMedianoche(turno.hora_inicio);
  const fin = minutosDesdeMedianoche(turno.hora_fin);
  const DAY = 24 * 60;
  const newIni = ((ini - tol.minutos_antes) % DAY + DAY) % DAY;
  const newFin = ((fin + tol.minutos_despues_fin) % DAY + DAY) % DAY;
  return {
    ...turno,
    hora_inicio: `${String(Math.floor(newIni / 60)).padStart(2, '0')}:${String(newIni % 60).padStart(2, '0')}`,
    hora_fin: `${String(Math.floor(newFin / 60)).padStart(2, '0')}:${String(newFin % 60).padStart(2, '0')}`,
  };
}

/** ¿Puede el empleado entrar ahora según su turno asignado (con tolerancia)? */
export function horaEnVentanaLogin(turno, date = new Date(), tolerancia = null) {
  const t = turnoConTolerancia(turno, tolerancia);
  if (!t) return false;
  // Fin inclusive: «30 min después de 19:00» incluye 19:30 (no solo hasta 19:29).
  return horaEnTurno(t, date, { finInclusive: true });
}

export function etiquetaVentanaLogin(turno, tolerancia = null) {
  const t = turnoConTolerancia(turno, tolerancia);
  if (!t) return '—';
  return `${t.hora_inicio}–${t.hora_fin}`;
}

/** ¿La hora (Nogales, Sonora) cae en este turno? (soporta turno nocturno que cruza medianoche) */
export function horaEnTurno(turno, date = new Date(), opts = {}) {
  const finInclusive = opts.finInclusive === true;
  let now;
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Hermosillo',
      hour: 'numeric',
      minute: 'numeric',
      hourCycle: 'h23',
    }).formatToParts(date);
    const hour = Number(parts.find((p) => p.type === 'hour')?.value || 0);
    const minute = Number(parts.find((p) => p.type === 'minute')?.value || 0);
    now = hour * 60 + minute;
  } catch {
    now = date.getHours() * 60 + date.getMinutes();
  }
  const ini = minutosDesdeMedianoche(turno.hora_inicio);
  const fin = minutosDesdeMedianoche(turno.hora_fin);
  if (ini === fin) return true;
  const enFin = finInclusive ? now <= fin : now < fin;
  if (ini < fin) return now >= ini && enFin;
  return now >= ini || enFin;
}

export function turnoActual(turnos = null, date = new Date()) {
  const list = turnos || leerTurnos();
  return list.find((t) => horaEnTurno(t, date)) || list[0] || null;
}

/**
 * ¿El turno ya terminó según el horario de la tienda (reloj Nogales)?
 * Turnos 24 h (inicio === fin) no “terminan” a media jornada: no bloquean por hora.
 */
export function turnoYaTermino(turno, date = new Date()) {
  if (!turno?.hora_inicio || !turno?.hora_fin) return false;
  const ini = minutosDesdeMedianoche(turno.hora_inicio);
  const fin = minutosDesdeMedianoche(turno.hora_fin);
  if (ini === fin) return false;
  return !horaEnTurno(turno, date);
}

/**
 * Corte de caja / cierre Abarrotes: solo tras fin de turno (horario de tienda).
 * Admin, Gerente, Supervisor y autorización fuera de horario pueden adelantar.
 */
export function puedeGuardarCorteTrasFinTurno(user, turno, date = new Date(), opts = {}) {
  if (!turno) return { ok: false, error: 'No hay turno configurado.' };
  const rol = normalizarRol(user?.rol);
  if (['Administrador', 'Gerente', 'Supervisor'].includes(rol)) {
    return { ok: true, bypass: true };
  }
  const sucursal = opts.sucursal;
  if (sucursal && tieneAutorizacionFueraHorario(user, sucursal, date)) {
    return { ok: true, autorizacionAdmin: true };
  }
  if (sucursal && tieneExtensionSesionTurno(user, sucursal, date)) {
    const ext = extensionSesionActiva(user, sucursal, date);
    const asignadoExt = ext?.turnoId || turnoIdParaUsuario(user, date);
    if (asignadoExt && String(asignadoExt) === String(turno.id) && turnoYaTermino(turno, date)) {
      return { ok: true, extensionSesion: true };
    }
  }
  if (!turnoYaTermino(turno, date)) {
    return {
      ok: false,
      error:
        `El turno ${nombreTurnoLegible(turno)} termina a las ${turno.hora_fin}. `
        + 'El corte solo se puede guardar cuando finalice el turno (horario de la tienda).',
    };
  }
  return { ok: true };
}

/**
 * Paleta visual para historial de marcajes (entrada/salida) por turno.
 * Facilita distinguir diurno / tarde / nocturno de un vistazo.
 */
export const COLORES_TURNO_HISTORIAL = {
  diurno: {
    clave: 'diurno',
    etiqueta: 'Diurno',
    fondo: 'color-mix(in srgb, #f9a825 14%, var(--surface, #fff))',
    borde: '#f9a825',
    texto: '#e65100',
    badgeFondo: '#fff3e0',
    badgeTexto: '#e65100',
  },
  manana: {
    clave: 'manana',
    etiqueta: 'Mañana',
    fondo: 'color-mix(in srgb, #29b6f6 12%, var(--surface, #fff))',
    borde: '#0288d1',
    texto: '#01579b',
    badgeFondo: '#e1f5fe',
    badgeTexto: '#0277bd',
  },
  tarde: {
    clave: 'tarde',
    etiqueta: 'Tarde',
    fondo: 'color-mix(in srgb, #26a69a 12%, var(--surface, #fff))',
    borde: '#00897b',
    texto: '#00695c',
    badgeFondo: '#e0f2f1',
    badgeTexto: '#00695c',
  },
  nocturno: {
    clave: 'nocturno',
    etiqueta: 'Nocturno',
    fondo: 'color-mix(in srgb, #5c6bc0 14%, var(--surface, #fff))',
    borde: '#3949ab',
    texto: '#283593',
    badgeFondo: '#e8eaf6',
    badgeTexto: '#303f9f',
  },
  noche: {
    clave: 'noche',
    etiqueta: 'Noche',
    fondo: 'color-mix(in srgb, #7e57c2 14%, var(--surface, #fff))',
    borde: '#5e35b1',
    texto: '#4527a0',
    badgeFondo: '#ede7f6',
    badgeTexto: '#4527a0',
  },
  otro: {
    clave: 'otro',
    etiqueta: 'Turno',
    fondo: 'color-mix(in srgb, #90a4ae 10%, var(--surface, #fff))',
    borde: '#78909c',
    texto: '#455a64',
    badgeFondo: '#eceff1',
    badgeTexto: '#455a64',
  },
};

function claveTurnoHistorial(turno) {
  const id = String(turno?.id || '').toLowerCase();
  const nom = String(turno?.nombre || '').toLowerCase();
  if (id === 'diurno' || nom.includes('diurno')) return 'diurno';
  if (id === 'nocturno' || nom.includes('nocturn')) return 'nocturno';
  if (id === 'manana' || id === 'mañana' || nom.includes('mañana') || nom.includes('manana')) return 'manana';
  if (id === 'tarde' || nom.includes('tarde')) return 'tarde';
  if (id === 'noche' || nom.includes('noche')) return 'noche';
  if (turno && puntoMedioEsDiurno(turno)) return 'diurno';
  if (turno) return 'nocturno';
  return 'otro';
}

/**
 * Clasifica un marcaje (por fecha/hora) en el turno vigente de la sucursal
 * y devuelve colores + etiqueta para pintar el historial.
 */
export function estiloTurnoMarcaje(fechaIsoODate, sucursal = null) {
  const when = fechaIsoODate instanceof Date ? fechaIsoODate : new Date(fechaIsoODate);
  if (!when || Number.isNaN(when.getTime())) {
    return { turno: null, ...COLORES_TURNO_HISTORIAL.otro, etiqueta: '—' };
  }
  const list = leerTurnos(sucursal);
  const turno = turnoActual(list, when);
  return estiloPorTurno(turno);
}

/** Colores/etiqueta a partir del objeto turno (sin fecha). */
export function estiloPorTurno(turno) {
  const clave = claveTurnoHistorial(turno);
  const base = COLORES_TURNO_HISTORIAL[clave] || COLORES_TURNO_HISTORIAL.otro;
  return {
    turno: turno || null,
    ...base,
    etiqueta: turno?.nombre || base.etiqueta,
  };
}

/** Estilos de badge Entrada (verde) vs Salida (dorado). */
export function estiloTipoMarcaje(tipo) {
  const t = String(tipo || '').toUpperCase();
  if (t === 'ENTRADA') {
    return {
      fondo: 'color-mix(in srgb, #2e7d32 16%, var(--surface, #fff))',
      texto: '#1b5e20',
      borde: '#2e7d32',
      label: 'Entrada',
    };
  }
  return {
    fondo: 'color-mix(in srgb, var(--brand-gold, #e19929) 18%, var(--surface, #fff))',
    texto: 'var(--brand-gold-dark, #c47f15)',
    borde: 'var(--brand-gold, #e19929)',
    label: t === 'SALIDA' ? 'Salida' : (tipo || '—'),
  };
}

function minutosAhoraNogales(date = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Hermosillo',
      hour: 'numeric',
      minute: 'numeric',
      hourCycle: 'h23',
    }).formatToParts(date);
    const hour = Number(parts.find((p) => p.type === 'hour')?.value || 0);
    const minute = Number(parts.find((p) => p.type === 'minute')?.value || 0);
    return hour * 60 + minute;
  } catch {
    return date.getHours() * 60 + date.getMinutes();
  }
}

/**
 * Turno que ya terminó oficialmente y queda pendiente de entrega/corte.
 * No depende del reloj de gracia: permanece disponible durante todo el turno
 * siguiente (hasta que se registre el corte). Con extensión de sesión activa,
 * prioriza el turno asignado del saliente.
 */
export function turnoAnteriorTerminado(turnos = null, date = new Date()) {
  const list = turnos || leerTurnos();
  if (!list.length) return null;
  const actual = turnoActual(list, date);
  const now = minutosAhoraNogales(date);
  const DAY = 24 * 60;
  let best = null;
  let bestDist = Infinity;
  for (const t of list) {
    if (actual && String(t.id) === String(actual.id)) continue;
    if (horaEnTurno(t, date)) continue;
    const fin = minutosDesdeMedianoche(t.hora_fin);
    const dist = (now - fin + DAY) % DAY;
    if (dist < bestDist) {
      bestDist = dist;
      best = t;
    }
  }
  return best;
}

export function turnoEnEntrega(turnos = null, date = new Date(), _tolerancia = null, opts = {}) {
  const list = turnos || leerTurnos();

  const user = opts.user;
  const sucursal = opts.sucursal;
  if (user && sucursal && tieneExtensionSesionTurno(user, sucursal, date)) {
    const ext = extensionSesionActiva(user, sucursal, date);
    const asignadoId = ext?.turnoId || turnoIdParaUsuario(user, date);
    if (asignadoId && !esTurnoAmbos(asignadoId)) {
      const t = list.find((x) => String(x.id) === String(asignadoId));
      if (t && !horaEnTurno(t, date)) return t;
    }
  }

  return turnoAnteriorTerminado(list, date);
}

/** Turnos que se pueden cortar ahora: el pendiente de entrega y el en curso. */
export function turnosDisponiblesParaCorte(turnos = null, date = new Date(), tolerancia = null, opts = {}) {
  const list = turnos || leerTurnos();
  const actual = turnoActual(list, date);
  const entrega = turnoEnEntrega(list, date, tolerancia, opts);
  const out = [];
  if (entrega) out.push({ turno: entrega, motivo: 'entrega' });
  if (actual && (!entrega || String(actual.id) !== String(entrega.id))) {
    out.push({ turno: actual, motivo: 'actual' });
  }
  return out;
}

/**
 * Turno sugerido al abrir Corte de caja:
 * - Dueño del saliente (o admin) → pendiente de entrega (ya se puede guardar).
 * - Si el saliente **ya tiene** corte de caja (`opts.entregaYaCortada`): el en curso
 *   (el saliente sigue en el dropdown como «se entrega» / consulta para corregir).
 * - Si no, el en curso (consulta; el cajero solo guarda cuando ese turno termine).
 */
export function sugerirTurnoParaCorte(turnos = null, date = new Date(), opts = {}) {
  const list = turnos || leerTurnos();
  if (!list.length) return { turno: null, motivo: null };
  const actual = turnoActual(list, date);
  const entrega = turnoEnEntrega(list, date, opts.tolerancia ?? null, opts);
  const user = opts.user;
  const asignado = user ? turnoIdParaUsuario(user, date) : null;
  const rol = normalizarRol(user?.rol);
  const esSupervisor = ['Administrador', 'Gerente', 'Supervisor'].includes(rol);

  // Saliente ya cortado en caja → no pegar el dropdown en «se entrega» todo el día.
  if (opts.entregaYaCortada && actual) {
    return { turno: actual, motivo: 'actual' };
  }

  // Dueño del turno saliente (o ambos) → su corte pendiente de guardar.
  if (
    entrega
    && asignado
    && (esTurnoAmbos(asignado) || String(asignado) === String(entrega.id))
  ) {
    return { turno: entrega, motivo: 'entrega' };
  }

  if (entrega && esSupervisor) {
    return { turno: entrega, motivo: 'entrega' };
  }

  // Turno en curso = consulta; guardar solo al finalizar (puedeGuardarCorteTrasFinTurno).
  if (actual) return { turno: actual, motivo: 'actual' };

  if (entrega) return { turno: entrega, motivo: 'entrega' };

  return { turno: list[0] || null, motivo: 'consulta' };
}

/** Nombre corto para UI (sin “12 h”, etc.). */
export function nombreTurnoLegible(turnoOrNombre, id) {
  const nombre = typeof turnoOrNombre === 'string' ? turnoOrNombre : turnoOrNombre?.nombre;
  const turnoId = id ?? (typeof turnoOrNombre === 'object' ? turnoOrNombre?.id : null);
  let n = String(nombre || '').trim().replace(/\s*\(\d+\s*h\)/gi, '').trim();
  if (!n || /^diurno$/i.test(n)) return 'Turno diurno';
  if (/^nocturno$/i.test(n)) return 'Turno nocturno';
  if (turnoId === 'diurno') return 'Turno diurno';
  if (turnoId === 'nocturno') return 'Turno nocturno';
  return n || '—';
}

export function etiquetaTurno(id, turnos = null) {
  if (esTurnoAmbos(id)) return 'Ambos turnos (diurno y nocturno)';
  const t = (turnos || leerTurnos()).find((x) => x.id === id);
  return t ? `${nombreTurnoLegible(t)} (entrada ${t.hora_inicio}, salida ${t.hora_fin})` : id || '—';
}

export function parseTurnoHorario(raw) {
  if (raw == null || raw === '') return null;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/** Días efectivos del empleado (patrón en vivo o manual). */
export function diasHorarioUsuario(user) {
  const horario = parseTurnoHorario(user?.turno_horario);
  if (horario?.patron) {
    const p = patronRotacionPorId(horario.patron);
    if (p?.dias) {
      const dias = {};
      for (const [k, v] of Object.entries(p.dias)) dias[String(k)] = v;
      return dias;
    }
  }
  return horario?.dias && typeof horario.dias === 'object' ? { ...horario.dias } : {};
}

/** Turno asignado al empleado para un día concreto (personalizado) o fijo (12×12 / 8×24). */
export function turnoIdParaUsuario(user, date = new Date()) {
  const horario = parseTurnoHorario(user?.turno_horario);
  let dias = null;
  if (horario?.patron) {
    dias = patronRotacionPorId(horario.patron)?.dias;
  } else if (horario?.dias && typeof horario.dias === 'object') {
    dias = horario.dias;
  }
  if (dias) {
    const d = date.getDay();
    const id = dias[String(d)] ?? dias[d];
    return id ? String(id) : null;
  }
  const fijo = user?.turno_id;
  if (fijo && esTurnoAmbos(fijo)) return TURNO_AMBOS_ID;
  return fijo ? String(fijo) : null;
}

export function construirTurnoHorarioDesdeDias(diasMap, extra = {}) {
  const dias = {};
  for (const [k, v] of Object.entries(diasMap || {})) {
    if (v) dias[String(k)] = String(v);
  }
  return { tipo: 'personalizado', ...extra, dias };
}

export function resumenHorarioUsuario(user, turnos = null) {
  const horario = parseTurnoHorario(user?.turno_horario);
  if (horario?.patron) {
    const p = patronRotacionPorId(horario.patron);
    if (p) return `${p.nombre}: ${p.subtitulo}`;
  }
  const list = turnos || leerTurnos();
  const dias = diasHorarioUsuario(user);
  const keys = Object.keys(dias).filter((k) => dias[k]);
  if (!keys.length) {
    if (esTurnoAmbos(user?.turno_id)) return etiquetaTurno(TURNO_AMBOS_ID);
    return user?.turno_id ? etiquetaTurno(user.turno_id, list) : 'Sin turno';
  }
  const porTurno = {};
  for (const k of keys) {
    const tid = dias[k];
    porTurno[tid] = (porTurno[tid] || 0) + 1;
  }
  return Object.entries(porTurno)
    .map(([tid, n]) => `${n} días · ${list.find((t) => t.id === tid)?.nombre || tid}`)
    .join(' · ');
}

export function contarDiasLaboralesUsuario(user) {
  const dias = diasHorarioUsuario(user);
  return Object.values(dias).filter(Boolean).length;
}

export function ventaPerteneceTurno(venta, turno, dateFallback = null) {
  if (!turno) return false;
  if (venta?.turno_id && String(venta.turno_id) === String(turno.id)) return true;

  const nomV = String(venta?.turno_nombre || '').toLowerCase();
  const nomT = String(turno.nombre || '').toLowerCase();
  const idT = String(turno.id || '').toLowerCase();
  if (nomV) {
    if ((nomV.includes('nocturn') || nomV.includes('noche')) && (nomT.includes('nocturn') || nomT.includes('noche') || idT.includes('nocturn') || idT === 'noche')) {
      return true;
    }
    if ((nomV.includes('diurn') || nomV.includes('mañana') || nomV.includes('manana')) && (nomT.includes('diurn') || idT.includes('diurn') || idT === 'manana' || idT === 'mañana')) {
      return true;
    }
  }

  const when = venta?.created_at ? new Date(venta.created_at) : dateFallback;
  if (when && !Number.isNaN(when.getTime()) && horaEnTurno(turno, when)) return true;
  return false;
}

export function filtrarVentasPorTurno(ventas, turno) {
  if (!turno) return ventas || [];
  return (ventas || []).filter((v) => ventaPerteneceTurno(v, turno));
}

export function rolSujetoTurno(rol) {
  const r = normalizarRol(rol);
  return r === 'Cajero' || r === 'Repartidor';
}

/**
 * ¿Puede el empleado iniciar sesión ahora?
 * Cajero/repartidor: ventana de su turno + tolerancia.
 *
 * En móvil de sucursal (opts por defecto): diurno y nocturno pueden entrar
 * con su PIN fuera de ventana para inventario y otras operaciones.
 * La venta debe llamar con `{ exigirVentanaTurno: true }`.
 *
 * @param {object} user
 * @param {Date} [date]
 * @param {array|null} [turnos]
 * @param {string|null} [sucursal]
 * @param {{ exigirVentanaTurno?: boolean, forzarMovil?: boolean }} [opts]
 */
export function usuarioAutorizadoLogin(user, date = new Date(), turnos = null, sucursal = null, opts = {}) {
  if (esUsuarioCubreTurno(user)) return { ok: true, cubreTurno: true };
  if (user?.es_recolector_rt) return { ok: true, recolectorRt: true };
  const rol = normalizarRol(user?.rol);
  if (!rolSujetoTurno(rol)) return { ok: true };

  if (sucursal && tieneAutorizacionFueraHorario(user, sucursal, date)) {
    return { ok: true, autorizacionAdmin: true };
  }

  if (sucursal && tieneExtensionSesionTurno(user, sucursal, date)) {
    return { ok: true, extensionSesion: true };
  }

  const list = turnos || leerTurnos(sucursal);
  if (!list.length) {
    return { ok: false, error: 'No hay turno configurado. Pide al gerente que configure turnos en Configuración → Turnos de caja.' };
  }

  const asignado = turnoIdParaUsuario(user, date);
  if (!asignado) {
    const personalizado = parseTurnoHorario(user?.turno_horario);
    if (personalizado?.patron || personalizado?.dias) {
      const dia = DIAS_SEMANA.find((d) => d.id === date.getDay());
      return {
        ok: false,
        error: `Hoy (${dia?.largo || 'este día'}) es tu día de descanso. No puedes entrar al sistema.`,
      };
    }
    return {
      ok: false,
      error: 'No tienes turno asignado (Diurno o Nocturno). Pide al administrador que te asigne uno en Usuarios.',
    };
  }

  if (esTurnoAmbos(asignado)) return { ok: true };

  const turnoAsignado = list.find((t) => String(t.id) === String(asignado));
  if (!turnoAsignado) {
    return {
      ok: false,
      error: `Turno "${asignado}" no está en la configuración. Pide al administrador revisar Usuarios y Configuración → Turnos.`,
    };
  }

  const tol = leerToleranciaTurnos(sucursal);
  if (horaEnVentanaLogin(turnoAsignado, date, tol)) {
    return { ok: true };
  }

  // Móvil de sucursal: ambos turnos pueden entrar con su PIN (inventario / ops).
  // Escritorio y ventas siguen exigiendo ventana (`exigirVentanaTurno: true`).
  if (opts.exigirVentanaTurno !== true) {
    const esMovil = opts.forzarMovil === true
      || (opts.forzarMovil !== false && detectarMobile());
    if (esMovil) {
      return { ok: true, accesoMovilOps: true, turnoId: asignado };
    }
  }

  const ventana = etiquetaVentanaLogin(turnoAsignado, tol);
  return {
    ok: false,
    error: `Fuera de horario. Tu turno es ${nombreTurnoLegible(turnoAsignado)} (${turnoAsignado.hora_inicio}–${turnoAsignado.hora_fin}). Puedes entrar entre ${ventana} (${tol.minutos_antes} min antes, ${tol.minutos_despues_fin} min después del cierre).`,
  };
}

/**
 * Checador: cajero/repartidor puede marcar en su turno (con tolerancia habitual) o cubrir
 * otro turno con ±20 min antes del inicio / después del cierre.
 */
export function usuarioAutorizadoChecador(user, date = new Date(), turnos = null, sucursal = null) {
  // Personal de Central (MAIN): siempre puede marcar entrada/salida en el reloj.
  if (esPersonalCentralAdmin(user)) return { ok: true, personalCentral: true };

  const rol = normalizarRol(user?.rol);
  if (!rolSujetoTurno(rol)) return { ok: true };

  if (sucursal && tieneAutorizacionFueraHorario(user, sucursal, date)) {
    return { ok: true, autorizacionAdmin: true };
  }

  const list = turnos || leerTurnos(sucursal);
  if (!list.length) {
    return {
      ok: false,
      error: 'No hay turno configurado. Pide al gerente que configure turnos en Configuración → Turnos de caja.',
    };
  }

  const asignado = turnoIdParaUsuario(user, date);
  if (asignado && esTurnoAmbos(asignado)) return { ok: true };

  const tolLogin = leerToleranciaTurnos(sucursal);
  if (asignado) {
    const turnoAsignado = list.find((t) => String(t.id) === String(asignado));
    if (turnoAsignado && horaEnVentanaLogin(turnoAsignado, date, tolLogin)) {
      return { ok: true };
    }
  }

  const tolCruz = TOLERANCIA_CHECADOR_OTRO_TURNO;
  for (const turno of list) {
    if (asignado && String(turno.id) === String(asignado)) continue;
    if (horaEnVentanaLogin(turno, date, tolCruz)) {
      return {
        ok: true,
        coberturaTurno: true,
        turnoCubierto: turno.id,
        mensaje: `Marcaje en turno ${nombreTurnoLegible(turno)} (cobertura, ±${tolCruz.minutos_antes} min).`,
      };
    }
  }

  if (!asignado) {
    const personalizado = parseTurnoHorario(user?.turno_horario);
    if (personalizado?.patron || personalizado?.dias) {
      const dia = DIAS_SEMANA.find((d) => d.id === date.getDay());
      return {
        ok: false,
        error: `Hoy (${dia?.largo || 'este día'}) es tu día de descanso. Solo puedes marcar si estás cubriendo otro turno (±${tolCruz.minutos_antes} min antes o después).`,
      };
    }
    return {
      ok: false,
      error: 'No tienes turno asignado (Diurno o Nocturno). Pide al administrador que te asigne uno en Usuarios.',
    };
  }

  const turnoAsignado = list.find((t) => String(t.id) === String(asignado));
  if (!turnoAsignado) {
    return {
      ok: false,
      error: `Turno "${asignado}" no está en la configuración. Pide al administrador revisar Usuarios y Configuración → Turnos.`,
    };
  }

  const tol = leerToleranciaTurnos();
  const ventana = etiquetaVentanaLogin(turnoAsignado, tol);
  return {
    ok: false,
    error: `Fuera de horario. Tu turno es ${nombreTurnoLegible(turnoAsignado)} (${turnoAsignado.hora_inicio}–${turnoAsignado.hora_fin}, ventana ${ventana}). En el checador puedes marcar cubriendo otro turno con ±${tolCruz.minutos_antes} min, o pide autorización al administrador.`,
  };
}

/**
 * Cajero corta su turno en curso o el pendiente de entrega (abierto hasta el corte).
 * El cajero del turno entrante también puede cortar el saliente (relevo tarde).
 * Gerente/Admin/Supervisor pueden cortar cualquiera.
 */
export function usuarioAutorizadoCorte(user, turno, date = new Date(), opts = {}) {
  if (!turno) return { ok: false, error: 'No hay turno configurado para esta hora.' };
  const rol = normalizarRol(user?.rol);
  if (['Administrador', 'Gerente', 'Supervisor'].includes(rol)) return { ok: true };

  const list = opts.turnos || leerTurnos();
  const sucursal = opts.sucursal;
  const disponibles = turnosDisponiblesParaCorte(list, date, null, { user, sucursal });
  const enLista = disponibles.some((d) => String(d.turno.id) === String(turno.id));
  const entrega = disponibles.find((d) => d.motivo === 'entrega')?.turno;
  const actual = disponibles.find((d) => d.motivo === 'actual')?.turno || turnoActual(list, date);
  const enEntrega = Boolean(entrega && String(entrega.id) === String(turno.id));

  if (!enLista) {
    return {
      ok: false,
      error:
        `Ese turno no está disponible para cortar ahora.` +
        (entrega
          ? ` Puedes cortar el pendiente de entrega (${nombreTurnoLegible(entrega)}) o el turno en curso.`
          : ' Elige el turno en curso o pide a un gerente/admin.'),
    };
  }

  // PIN temporal de cubre turno: cierra el corte de caja del turno que cubre,
  // igual que el cajero de ese turno, para poder hacer el corte de abarrotes.
  if (esUsuarioCubreTurno(user)) {
    const asignadoCt = turnoIdParaUsuario(user, date);
    const cubreEste = !asignadoCt
      || esTurnoAmbos(asignadoCt)
      || String(asignadoCt) === String(turno.id)
      || !list.some((t) => String(t.id) === String(asignadoCt));
    const relevoCt = Boolean(
      enEntrega && actual && asignadoCt && String(asignadoCt) === String(actual.id),
    );
    if (cubreEste || relevoCt) {
      return { ok: true, cubreTurno: true, enEntrega: enEntrega || relevoCt };
    }
    return {
      ok: false,
      error: `Estás cortando ${nombreTurnoLegible(turno)}. La cobertura es de ${etiquetaTurno(asignadoCt, list)}.`,
    };
  }

  if (sucursal && tieneAutorizacionFueraHorario(user, sucursal, date)) {
    return { ok: true, autorizacionAdmin: true, enEntrega };
  }

  if (sucursal && tieneExtensionSesionTurno(user, sucursal, date)) {
    const ext = extensionSesionActiva(user, sucursal, date);
    const asignadoExt = ext?.turnoId || turnoIdParaUsuario(user, date);
    if (asignadoExt && String(asignadoExt) === String(turno.id)) {
      return { ok: true, extensionSesion: true, enEntrega: true };
    }
  }

  const asignado = turnoIdParaUsuario(user, date);
  if (!asignado) {
    const personalizado = parseTurnoHorario(user?.turno_horario);
    if (personalizado?.patron || personalizado?.dias) {
      const dia = DIAS_SEMANA.find((d) => d.id === date.getDay());
      const patron = personalizado.patron ? patronRotacionPorId(personalizado.patron)?.nombre : null;
      return {
        ok: false,
        error: patron
          ? `Hoy (${dia?.largo || 'este día'}) es descanso en ${patron}. No puedes hacer corte.`
          : `Hoy (${dia?.largo || 'este día'}) no tienes turno asignado. Revisa Configuración → Turnos.`,
      };
    }
    return {
      ok: false,
      error: 'Tu usuario no tiene turno asignado. Configúralo en Usuarios o Configuración → Turnos.',
    };
  }
  if (esTurnoAmbos(asignado)) return { ok: true, enEntrega };

  // Dueño del turno a cortar.
  if (String(asignado) === String(turno.id)) {
    return { ok: true, enEntrega };
  }

  // Relevo: cajero del turno en curso puede cortar el turno pendiente de entrega.
  if (enEntrega && actual && String(asignado) === String(actual.id)) {
    return { ok: true, enEntrega: true, corteRelevo: true };
  }

  return {
    ok: false,
    error: `Estás cortando ${nombreTurnoLegible(turno)}. Hoy te corresponde ${etiquetaTurno(asignado, list)}. ` +
      (enEntrega
        ? 'Si el relevo llegó, usa el usuario del turno entrante; si no, pide a un gerente/admin.'
        : 'Un gerente o administrador puede hacer el corte.'),
  };
}

export function nuevoIdTurno(nombre) {
  const base = String(nombre || 'turno')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  return base || `turno_${Date.now()}`;
}
