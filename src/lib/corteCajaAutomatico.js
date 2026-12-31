/**
 * Al terminar el turno, guarda el corte de caja con los totales del sistema.
 * El efectivo contado queda igual al esperado hasta que alguien lo corrija.
 */

import { esSucursalNoVenta, esSucursalRuta } from '../constants/sucursales.js';

export const NOTA_CORTE_CAJA_AUTOMATICO =
  'Corte automático al finalizar el turno. Corrige el efectivo contado si el arqueo no cuadra.';

export const USUARIO_CORTE_CAJA_AUTOMATICO = 'Sistema · automático';

const enCurso = new Map();

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export function esCorteCajaAutomatico(corte) {
  const notas = String(corte?.notas || corte?.corte?.notas || '');
  const usuario = String(corte?.usuario || corte?.corte?.usuario || '');
  return notas.includes(NOTA_CORTE_CAJA_AUTOMATICO) || usuario === USUARIO_CORTE_CAJA_AUTOMATICO;
}

/** Automático y todavía sin una corrección de conteo. */
export function corteCajaAutomaticoSinCorregir(corte) {
  if (!esCorteCajaAutomatico(corte)) return false;
  const notas = String(corte?.notas || corte?.corte?.notas || '');
  return !/Corregido por /i.test(notas);
}

export function armarCorteCajaAutomatico({
  fecha,
  sucursal,
  turno,
  resumen,
  nombreTurno,
  corroboracion,
} = {}) {
  const esperado = round2(resumen?.efectivoEsperado);
  return {
    fecha,
    sucursal,
    usuario: USUARIO_CORTE_CAJA_AUTOMATICO,
    turno_id: turno?.id || null,
    turno_nombre: nombreTurno || turno?.nombre || null,
    hora: new Date().toISOString(),
    tickets: Number(resumen?.ticketsBruto ?? resumen?.tickets) || 0,
    cancelaciones: Number(resumen?.cancelaciones) || 0,
    totalVentas: round2(resumen?.total),
    totalBruto: round2(resumen?.totalBruto ?? resumen?.total),
    totalCancelaciones: round2(resumen?.totalCancelaciones),
    efectivoEsperado: esperado,
    efectivoContado: esperado,
    diferencia: 0,
    electronico: round2(resumen?.electronico),
    grupos: resumen?.grupos || {},
    detalleMetodos: resumen?.detalleMetodos || [],
    corroboracion: corroboracion || {},
    notas: NOTA_CORTE_CAJA_AUTOMATICO,
    automatico: true,
  };
}

function tiendaDeVenta(sucursal) {
  return Boolean(sucursal) && !esSucursalNoVenta(sucursal) && !esSucursalRuta(sucursal);
}

async function asegurarUnaVez(supabase, { sucursal, user, now }, deps) {
  if (!tiendaDeVenta(sucursal)) {
    return { ok: true, skipped: true, motivo: 'tienda' };
  }

  const leerTurnos = deps.leerTurnos || (await import('./turnos.js')).leerTurnos;
  const turnoEnEntrega = deps.turnoEnEntrega || (await import('./turnos.js')).turnoEnEntrega;
  const turnoActual = deps.turnoActual || (await import('./turnos.js')).turnoActual;
  const nombreTurnoLegible = deps.nombreTurnoLegible || (await import('./turnos.js')).nombreTurnoLegible;
  const fechaCorteTurnoAEntregar = deps.fechaCorteTurnoAEntregar
    || (await import('./corteCaja.js')).fechaCorteTurnoAEntregar;
  const corteYaRegistrado = deps.corteYaRegistrado || (await import('./corteCaja.js')).corteYaRegistrado;
  const guardarCorte = deps.guardarCorte || (await import('./corteCaja.js')).guardarCorte;
  const armarCorroboracion = deps.armarCorroboracion || (await import('./corteCaja.js')).armarCorroboracion;
  const cargarDiaCaja = deps.cargarDiaCaja || (await import('./movimientosCaja.js')).cargarDiaCaja;
  const resumirMovimientosCaja = deps.resumirMovimientosCaja
    || (await import('./movimientosCaja.js')).resumirMovimientosCaja;

  if (!deps.omitirSyncNube && supabase) {
    try {
      const sync = deps.sincronizarTurnosDesdeNube
        || (await import('./turnosSync.js')).sincronizarTurnosDesdeNube;
      await sync(supabase, sucursal);
    } catch {
      /* horarios en caché */
    }
  }

  const turnos = leerTurnos(sucursal) || [];
  const entrega = turnoEnEntrega(turnos, now, null, { user, sucursal });
  if (!entrega?.id) return { ok: true, skipped: true, motivo: 'sin_entrega' };

  const reloj = turnoActual(turnos, now);
  const fecha = fechaCorteTurnoAEntregar(entrega, reloj, now);
  const ya = await corteYaRegistrado(supabase, { sucursal, fecha, turnoId: entrega.id });
  if (ya?.error && !ya?.existe) {
    return { ok: false, error: ya.error, motivo: 'consulta' };
  }
  if (ya?.existe) {
    return { ok: true, skipped: true, motivo: 'ya_existe', fecha, turnoId: entrega.id };
  }

  const dia = await cargarDiaCaja(supabase, { sucursal, fecha, turno: entrega });
  if (dia?.error) {
    return { ok: false, error: String(dia.error), motivo: 'ventas' };
  }

  const resumen = resumirMovimientosCaja(dia?.ventas || [], dia?.cancelaciones || []);
  const grupos = resumen.grupos || {};
  const corroboracion = armarCorroboracion(grupos, {
    tarjeta: grupos.tarjeta,
    transferencia: grupos.transferencia,
    qr: grupos.qr,
  });
  const corte = armarCorteCajaAutomatico({
    fecha,
    sucursal,
    turno: entrega,
    resumen,
    nombreTurno: nombreTurnoLegible(entrega) || entrega.nombre || entrega.id,
    corroboracion,
  });

  const guardado = await guardarCorte(supabase, corte, null);
  if (!guardado?.ok) {
    // Otra caja pudo guardarlo al mismo tiempo.
    const otra = await corteYaRegistrado(supabase, { sucursal, fecha, turnoId: entrega.id });
    if (otra?.existe) {
      return { ok: true, skipped: true, motivo: 'ya_existe', fecha, turnoId: entrega.id };
    }
    return { ok: false, error: guardado?.error || 'No se pudo guardar el corte automático.' };
  }

  try {
    const { avisarCorteCajaGuardado } = await import('./candadoCorteCajaPendiente.js');
    avisarCorteCajaGuardado();
  } catch {
    /* ignore */
  }

  return {
    ok: true,
    guardado: true,
    fecha,
    turnoId: entrega.id,
    totalVentas: corte.totalVentas,
    id: guardado.id || null,
  };
}

/**
 * Si el turno a entregar ya terminó y no tiene corte, lo guarda con el Total sistema.
 * No pisa un corte ya guardado ni uno corregido.
 */
export async function asegurarCorteCajaAutomatico(supabase, {
  sucursal,
  user = null,
  now = new Date(),
} = {}, deps = {}) {
  const key = String(sucursal || '');
  if (enCurso.has(key)) return enCurso.get(key);
  const trabajo = asegurarUnaVez(supabase, { sucursal, user, now }, deps)
    .catch((err) => ({ ok: false, error: err?.message || String(err) }));
  enCurso.set(key, trabajo);
  try {
    return await trabajo;
  } finally {
    enCurso.delete(key);
  }
}
