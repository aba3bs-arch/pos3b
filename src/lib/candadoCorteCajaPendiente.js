/**
 * Candado de mostrador: si el turno a entregar todavía no tiene corte de caja,
 * el cajero (y quien cubre turno) debe guardarlo antes de seguir en el POS.
 * Admin, gerente y supervisor no quedan bloqueados.
 */

import { esSucursalNoVenta, esSucursalRuta } from '../constants/sucursales.js';
import { esUsuarioCubreTurno } from './cubreTurno.js';
import { rolSistemaEfectivo } from './roles.js';

export const EVENTO_CORTE_CAJA_GUARDADO = 'pos3b-corte-caja-guardado';

export function avisarCorteCajaGuardado() {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(EVENTO_CORTE_CAJA_GUARDADO));
  } catch {
    /* ignore */
  }
}

/** Cajero de mostrador o cobertura CT. El resto puede operar sin este candado. */
export function rolDebeGuardarCorteCaja(user) {
  if (!user || user.esCtMovil) return false;
  if (esUsuarioCubreTurno(user)) return true;
  return rolSistemaEfectivo(user?.rol ?? user?.role) === 'Cajero';
}

export function debeAplicarCandadoCorteCaja({ user, sucursal } = {}) {
  if (!rolDebeGuardarCorteCaja(user)) return false;
  if (!sucursal || esSucursalNoVenta(sucursal) || esSucursalRuta(sucursal)) return false;
  return true;
}

/**
 * Si la consulta falló, no se bloquea la tienda: un corte ya guardado
 * no debe quedar invisible por un error de red.
 */
export function evaluarConsultaCorteCaja(consulta = {}) {
  if (consulta?.existe) return { pendiente: false, indeterminado: false };
  if (consulta?.error) return { pendiente: false, indeterminado: true };
  return { pendiente: true, indeterminado: false };
}

export function mensajeCandadoCorteCaja({ nombreTurno, fecha } = {}) {
  const turno = String(nombreTurno || 'turno anterior').trim() || 'turno anterior';
  const dia = String(fecha || '').trim();
  return dia
    ? `Falta guardar el corte de caja de ${turno} (${dia}).`
    : `Falta guardar el corte de caja de ${turno}.`;
}

/**
 * ¿El turno a entregar de esta tienda sigue sin corte de caja?
 * `deps` permite inyectar turnos y la consulta en pruebas.
 */
export async function consultarCandadoCorteCaja(supabase, {
  user,
  sucursal,
  now = new Date(),
} = {}, deps = {}) {
  if (!debeAplicarCandadoCorteCaja({ user, sucursal })) {
    return { aplica: false, pendiente: false };
  }

  const leerTurnos = deps.leerTurnos
    || (await import('./turnos.js')).leerTurnos;
  const turnoEnEntrega = deps.turnoEnEntrega
    || (await import('./turnos.js')).turnoEnEntrega;
  const turnoActual = deps.turnoActual
    || (await import('./turnos.js')).turnoActual;
  const nombreTurnoLegible = deps.nombreTurnoLegible
    || (await import('./turnos.js')).nombreTurnoLegible;
  const fechaCorteTurnoAEntregar = deps.fechaCorteTurnoAEntregar
    || (await import('./corteCaja.js')).fechaCorteTurnoAEntregar;
  const corteYaRegistrado = deps.corteYaRegistrado
    || (await import('./corteCaja.js')).corteYaRegistrado;

  if (!deps.omitirSyncNube && supabase) {
    try {
      const sync = deps.sincronizarTurnosDesdeNube
        || (await import('./turnosSync.js')).sincronizarTurnosDesdeNube;
      await sync(supabase, sucursal);
    } catch {
      /* horarios en caché local */
    }
  }

  const turnos = leerTurnos(sucursal) || [];
  const entrega = turnoEnEntrega(turnos, now, null, { user, sucursal });
  if (!entrega?.id) {
    return { aplica: true, pendiente: false };
  }

  const reloj = turnoActual(turnos, now);
  const fecha = fechaCorteTurnoAEntregar(entrega, reloj, now);
  const nombreTurno = nombreTurnoLegible(entrega) || entrega.nombre || entrega.id;

  let consulta;
  try {
    consulta = await corteYaRegistrado(supabase, {
      sucursal,
      fecha,
      turnoId: entrega.id,
    });
  } catch (err) {
    consulta = { existe: false, error: err?.message || String(err) };
  }

  const evalConsulta = evaluarConsultaCorteCaja(consulta);
  return {
    aplica: true,
    pendiente: evalConsulta.pendiente,
    indeterminado: evalConsulta.indeterminado,
    error: consulta?.error || '',
    turno: entrega,
    fecha,
    nombreTurno,
    mensaje: mensajeCandadoCorteCaja({ nombreTurno, fecha }),
  };
}
