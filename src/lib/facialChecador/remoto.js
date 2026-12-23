/**
 * Handshake Realtime para opción B (PIN en PC + face_ok desde celular).
 * Patrón alineado con escanerRemoto.js / comprasTicketFoto.js.
 * No abre canales ni toca Checador UI; solo naming + validación de payload.
 */

import { normalizarCodigoTienda } from '../../constants/sucursales.js';

export const EVENTO_FACE_OK = 'face_ok';
export const EVENTO_FACE_CHALLENGE = 'face_challenge';

/** Timeout sugerido en PC esperando face_ok (ms). */
export const TIMEOUT_FACE_OK_MS = 45_000;

export function canalFaceChecador(sucursal, userId) {
  const suc = normalizarCodigoTienda(sucursal) || 'MAIN';
  const uid = String(userId || '').trim() || 'anon';
  return `pos-face-checador-${suc}-${uid}`;
}

/**
 * Payload que el celular envía tras un match exitoso.
 * @param {{
 *   challengeId: string,
 *   dispositivoId: string,
 *   tipo: 'ENTRADA'|'SALIDA',
 *   score?: number,
 *   modelo?: string,
 *   usuarioNombre?: string,
 * }} args
 */
export function construirPayloadFaceOk({
  challengeId,
  dispositivoId,
  tipo,
  score,
  modelo,
  usuarioNombre,
} = {}) {
  return {
    ok: true,
    challenge_id: String(challengeId || '').trim(),
    dispositivo_id: String(dispositivoId || '').trim(),
    tipo: tipo === 'SALIDA' ? 'SALIDA' : 'ENTRADA',
    score: Number.isFinite(Number(score)) ? Number(score) : null,
    modelo: modelo ? String(modelo) : null,
    usuario: usuarioNombre || null,
    at: new Date().toISOString(),
  };
}

/**
 * Valida un face_ok recibido en la PC.
 * @param {object} payload
 * @param {{
 *   challengeIdEsperado: string,
 *   dispositivoLocalId?: string,
 *   dispositivosVinculados?: string[],
 *   ahora?: number,
 *   maxEdadMs?: number,
 * }} ctx
 */
export function validarPayloadFaceOk(payload, ctx = {}) {
  if (!payload || payload.ok !== true) {
    return { ok: false, error: 'payload_invalido' };
  }
  const challenge = String(payload.challenge_id || '').trim();
  const esperado = String(ctx.challengeIdEsperado || '').trim();
  if (!esperado || challenge !== esperado) {
    return { ok: false, error: 'challenge_mismatch' };
  }
  const device = String(payload.dispositivo_id || '').trim();
  if (!device) return { ok: false, error: 'sin_dispositivo' };

  // Ignorar eco del mismo equipo (la PC no debe aceptar su propio broadcast).
  if (ctx.dispositivoLocalId && device === ctx.dispositivoLocalId) {
    return { ok: false, error: 'eco_local' };
  }

  const vinculados = Array.isArray(ctx.dispositivosVinculados)
    ? ctx.dispositivosVinculados.map((d) => String(d || '').trim()).filter(Boolean)
    : null;
  if (vinculados && vinculados.length > 0 && !vinculados.includes(device)) {
    return { ok: false, error: 'dispositivo_no_vinculado' };
  }

  const maxEdad = Number.isFinite(ctx.maxEdadMs) ? ctx.maxEdadMs : TIMEOUT_FACE_OK_MS;
  const ahora = Number.isFinite(ctx.ahora) ? ctx.ahora : Date.now();
  const at = Date.parse(payload.at || '');
  if (Number.isFinite(at) && ahora - at > maxEdad) {
    return { ok: false, error: 'expirado' };
  }

  const tipo = payload.tipo === 'SALIDA' ? 'SALIDA' : payload.tipo === 'ENTRADA' ? 'ENTRADA' : null;
  if (!tipo) return { ok: false, error: 'tipo_invalido' };

  return {
    ok: true,
    challenge_id: challenge,
    dispositivo_id: device,
    tipo,
    score: Number.isFinite(Number(payload.score)) ? Number(payload.score) : null,
  };
}

/**
 * Stub de suscripción (inyectable) para pruebas sin Supabase real.
 * @param {{
 *   subscribe: (canal: string, event: string, handler: Function) => () => void,
 * }} bus
 * @param {{ sucursal: string, userId: string, onFaceOk: Function }} opts
 */
export function suscribirFaceOkStub(bus, { sucursal, userId, onFaceOk }) {
  if (!bus?.subscribe || typeof onFaceOk !== 'function') return () => {};
  const name = canalFaceChecador(sucursal, userId);
  return bus.subscribe(name, EVENTO_FACE_OK, (payload) => onFaceOk(payload));
}

/**
 * Stub de envío (inyectable).
 */
export async function enviarFaceOkStub(bus, { sucursal, userId, payload }) {
  if (!bus?.publish) return { ok: false, error: 'sin_bus' };
  const name = canalFaceChecador(sucursal, userId);
  await bus.publish(name, EVENTO_FACE_OK, payload);
  return { ok: true };
}
