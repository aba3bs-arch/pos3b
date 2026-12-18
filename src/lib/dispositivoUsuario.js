import { normalizarRol } from './roles.js';
import { esUsuarioCubreTurno } from './cubreTurno.js';
import { sucursalFijaPorEntorno, tiendaBloqueadaEnEsteEquipo } from '../constants/sucursales.js';

const LS_DISPOSITIVO = 'pos3b_dispositivo_id';

/** Máximo absoluto de equipos anclados (cajero, o 2.º con autorización admin). */
export const MAX_DISPOSITIVOS_POR_USUARIO = 2;

export const AVISO_FALTA_DISPOSITIVO =
  'Falta la columna dispositivo_id en usuarios. Ejecuta supabase/fix_usuarios_dispositivo.sql';

export function obtenerIdDispositivoLocal() {
  try {
    let id = localStorage.getItem(LS_DISPOSITIVO);
    if (!id) {
      id =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `dev-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
      localStorage.setItem(LS_DISPOSITIVO, id);
    }
    return id;
  } catch {
    return `dev-fallback-${Date.now()}`;
  }
}

/**
 * Roles que quedan ligados al equipo de tienda fijada.
 * Administrador (y Supervisor/Gerente) NO se anclan.
 */
export function rolExigeDispositivoUnico(rol) {
  const r = normalizarRol(rol);
  return r === 'Cajero' || r === 'Repartidor' || r === 'Técnico' || r === 'Auditor';
}

/** Repartidor / Técnico / Auditor: 1 equipo; el 2.º solo con PIN de administrador. */
export function rolRequiereAdminParaDispositivoExtra(rol) {
  const r = normalizarRol(rol);
  return r === 'Repartidor' || r === 'Técnico' || r === 'Auditor';
}

/**
 * Cupo de dispositivos por rol.
 * @param {string} rol
 * @param {{ autorizacionAdminExtra?: boolean }} [opts]
 */
export function maxDispositivosPermitidos(rol, opts = {}) {
  const r = normalizarRol(rol);
  if (r === 'Cajero') return MAX_DISPOSITIVOS_POR_USUARIO;
  if (rolRequiereAdminParaDispositivoExtra(r)) {
    return opts.autorizacionAdminExtra ? MAX_DISPOSITIVOS_POR_USUARIO : 1;
  }
  return 1;
}

export function esTerminalTiendaFijada() {
  return Boolean(sucursalFijaPorEntorno() || tiendaBloqueadaEnEsteEquipo());
}

function faltaColumnaDispositivo(error) {
  const msg = String(error?.message || error || '').toLowerCase();
  return (
    (msg.includes('dispositivo_id') || msg.includes('dispositivo_id_2')) &&
    (msg.includes('does not exist') || msg.includes('column'))
  );
}

export function dispositivosVinculadosUsuario(user) {
  const d1 = String(user?.dispositivo_id || '').trim();
  const d2 = String(user?.dispositivo_id_2 || '').trim();
  return [d1, d2].filter(Boolean);
}

/**
 * @returns {{
 *   ok: boolean,
 *   error?: string,
 *   vincular?: boolean,
 *   deviceId?: string,
 *   aviso?: string,
 *   sinAnclaje?: boolean,
 *   requiereAutorizacionAdminDispositivo?: boolean,
 * }}
 */
export function evaluarVinculoDispositivo(user, opts = {}) {
  if (!user || esUsuarioCubreTurno(user) || user.es_recolector_rt || !rolExigeDispositivoUnico(user.rol)) {
    return { ok: true, sinAnclaje: true };
  }

  const deviceId = obtenerIdDispositivoLocal();
  const terminalFijada = opts.terminalFijada ?? esTerminalTiendaFijada();
  const slots = dispositivosVinculadosUsuario(user);
  const autorizacionAdminExtra = Boolean(opts.autorizacionAdminDispositivo);
  const max = maxDispositivosPermitidos(user.rol, { autorizacionAdminExtra });
  // El móvil de la sucursal cuenta como el 2.º equipo del cajero (foto del ticket),
  // aunque en ese teléfono todavía no se haya pulsado «Fijar tienda».
  const movilCajero = normalizarRol(user.rol) === 'Cajero' && Boolean(opts.esMovil);
  const puedeAnclar = terminalFijada || movilCajero;

  if (slots.includes(deviceId)) return { ok: true, deviceId };

  if (slots.length === 0) {
    if (!puedeAnclar) return { ok: true, deviceId };
    return { ok: true, vincular: true, deviceId };
  }

  if (puedeAnclar && slots.length < max) {
    return { ok: true, vincular: true, deviceId };
  }

  // Ya tiene 1 equipo y el rol exige admin para el 2.º
  if (
    puedeAnclar &&
    rolRequiereAdminParaDispositivoExtra(user.rol) &&
    slots.length === 1 &&
    !autorizacionAdminExtra
  ) {
    return {
      ok: false,
      requiereAutorizacionAdminDispositivo: true,
      error:
        'Este PIN ya está vinculado a un dispositivo. Para anclar otro equipo se requiere autorización del administrador.',
      deviceId,
    };
  }

  if (puedeAnclar && slots.length >= max) {
    const esCajero = normalizarRol(user.rol) === 'Cajero';
    return {
      ok: false,
      error: esCajero
        ? 'Este PIN ya está vinculado a 2 dispositivos (máximo por cajero). Pide al administrador que libere el equipo en Usuarios si cambió de celular.'
        : 'Este PIN ya tiene el máximo de dispositivos anclados. Pide al administrador que libere el equipo en Usuarios si cambió de celular.',
      deviceId,
    };
  }

  return {
    ok: false,
    error:
      'Este PIN ya está vinculado a otra computadora o dispositivo. Solo puede usarse en las terminales de tienda donde se fijó. Pide al administrador que libere el equipo en Usuarios si cambió de PC.',
    deviceId,
  };
}

/** Ancla el dispositivo en el primer slot libre (dispositivo_id o dispositivo_id_2). */
export async function vincularDispositivoUsuario(supabase, userId, deviceId, userRow = null, opts = {}) {
  if (!supabase || !userId || !deviceId) return { ok: false, error: 'Datos incompletos.' };

  let row = userRow;
  if (!row) {
    const { data, error } = await supabase
      .from('usuarios')
      .select('dispositivo_id, dispositivo_id_2, rol')
      .eq('id', userId)
      .maybeSingle();
    if (error) {
      if (faltaColumnaDispositivo(error)) return { ok: false, error: AVISO_FALTA_DISPOSITIVO };
      return { ok: false, error: error.message };
    }
    row = data;
  }

  const d1 = String(row?.dispositivo_id || '').trim();
  const d2 = String(row?.dispositivo_id_2 || '').trim();
  if (d1 === deviceId || d2 === deviceId) return { ok: true, slot: d1 === deviceId ? 1 : 2 };

  const max =
    opts.maxDispositivos ??
    maxDispositivosPermitidos(row?.rol || opts.rol, {
      autorizacionAdminExtra: Boolean(opts.autorizacionAdminDispositivo),
    });

  const ahora = new Date().toISOString();
  let patch;
  let slot;
  if (!d1) {
    patch = { dispositivo_id: deviceId, dispositivo_vinculado_at: ahora };
    slot = 1;
  } else if (!d2 && max >= 2) {
    patch = { dispositivo_id_2: deviceId, dispositivo_vinculado_at: ahora };
    slot = 2;
  } else if (d1 && max < 2) {
    return {
      ok: false,
      error:
        'Este PIN solo puede tener 1 dispositivo. Pide autorización de administrador para anclar otro, o libera el equipo en Usuarios.',
    };
  } else {
    return {
      ok: false,
      error: 'Este PIN ya tiene 2 dispositivos anclados. Libera un equipo en Usuarios para registrar otro.',
    };
  }

  const { error } = await supabase.from('usuarios').update(patch).eq('id', userId);
  if (!error) {
    try {
      const { auditarDispositivo } = await import('./auditoriaUso.js');
      void auditarDispositivo(supabase, {
        user: { id: userId, ...(userRow || row || {}), rol: row?.rol || userRow?.rol },
        accion: `vincular_slot_${slot}`,
        extra: {
          slot,
          dispositivo_id: deviceId,
          autorizacion_admin: Boolean(opts.autorizacionAdminDispositivo),
        },
      });
    } catch { /* ignore */ }
    return { ok: true, slot, ...patch };
  }
  if (faltaColumnaDispositivo(error)) {
    if (slot === 2) {
      return {
        ok: false,
        error: 'Falta la columna dispositivo_id_2. Ejecuta supabase/fix_usuarios_dispositivo.sql en Supabase.',
      };
    }
    return { ok: false, error: AVISO_FALTA_DISPOSITIVO };
  }
  return { ok: false, error: error.message };
}

export async function liberarDispositivoUsuario(supabase, userId) {
  if (!supabase || !userId) return { ok: false, error: 'Sin usuario.' };
  const { error } = await supabase
    .from('usuarios')
    .update({ dispositivo_id: null, dispositivo_id_2: null, dispositivo_vinculado_at: null })
    .eq('id', userId);
  if (!error) {
    try {
      const { auditarDispositivo } = await import('./auditoriaUso.js');
      void auditarDispositivo(supabase, {
        user: { id: userId },
        accion: 'liberar_equipos',
        extra: { usuario_liberado_id: userId },
      });
    } catch { /* ignore */ }
    return { ok: true };
  }
  if (faltaColumnaDispositivo(error)) {
    const { error: e2 } = await supabase
      .from('usuarios')
      .update({ dispositivo_id: null, dispositivo_vinculado_at: null })
      .eq('id', userId);
    if (!e2) {
      try {
        const { auditarDispositivo } = await import('./auditoriaUso.js');
        void auditarDispositivo(supabase, {
          user: { id: userId },
          accion: 'liberar_equipos',
          extra: { usuario_liberado_id: userId, parcial: true },
        });
      } catch { /* ignore */ }
      return { ok: true };
    }
    if (faltaColumnaDispositivo(e2)) return { ok: false, error: AVISO_FALTA_DISPOSITIVO };
    return { ok: false, error: e2.message };
  }
  return { ok: false, error: error.message };
}

export function etiquetaDispositivoUsuario(user) {
  const n = dispositivosVinculadosUsuario(user).length;
  if (n === 0) return 'Sin vincular';
  if (n === 1) return '1 equipo vinculado';
  return `${n} equipos vinculados`;
}
