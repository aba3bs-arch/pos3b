/**
 * Foto de ticket desde el celular → bandeja en Compras (recepción).
 * Misma idea que Escáner caja: el teléfono solo captura y envía; la PC recibe.
 */
import { normalizarCodigoTienda } from '../constants/sucursales.js';
import { obtenerIdDispositivoLocal } from './dispositivoUsuario.js';
import { leerImagenProductoComoDataUrl } from './imagenProducto.js';

export const AVISO_FALTA_TICKET_FOTOS =
  'Ejecuta supabase/fix_compras_ticket_fotos.sql en Supabase para habilitar fotos de ticket en recepción.';

const LS_KEY = 'pos3b_compras_ticket_fotos';

function faltaTabla(error) {
  const msg = String(error?.message || '').toLowerCase();
  return (
    error?.code === '42P01'
    || msg.includes('compras_ticket_fotos')
    || (msg.includes('schema cache') && msg.includes('compras_ticket_fotos'))
  );
}

function approxBytesFromDataUrl(dataUrl) {
  const i = String(dataUrl || '').indexOf(',');
  const b64 = i >= 0 ? dataUrl.slice(i + 1) : dataUrl;
  return Math.ceil((b64.length * 3) / 4);
}

function leerLocal() {
  try {
    const j = JSON.parse(localStorage.getItem(LS_KEY) || '[]');
    return Array.isArray(j) ? j : [];
  } catch {
    return [];
  }
}

function guardarLocal(lista) {
  localStorage.setItem(LS_KEY, JSON.stringify(lista || []));
}

export function canalTicketRecepcion(sucursal, userId) {
  const suc = normalizarCodigoTienda(sucursal) || 'MAIN';
  const uid = String(userId || '').trim() || 'anon';
  return `pos-ticket-recepcion-${suc}-${uid}`;
}

/** Comprime la foto del ticket (mismo pipeline que gastos / productos). */
export async function comprimirFotoTicket(file) {
  return leerImagenProductoComoDataUrl(file, {
    maxSide: 1280,
    quality: 0.78,
    maxBytes: 900 * 1024,
  });
}

/**
 * Guarda la foto y avisa por Realtime a Compras en la misma sesión (PIN + tienda).
 */
export async function enviarFotoTicketRecepcion(supabase, {
  sucursal,
  userId,
  usuarioNombre,
  dataUrl,
  compraId = null,
  proveedorNombre = null,
} = {}) {
  const foto = String(dataUrl || '').trim();
  if (!foto.startsWith('data:image/')) {
    return { ok: false, error: 'Foto inválida.' };
  }
  const suc = normalizarCodigoTienda(sucursal) || sucursal || 'MAIN';
  const row = {
    sucursal_id: suc,
    usuario_id: userId ? String(userId) : null,
    usuario_nombre: usuarioNombre || null,
    compra_id: compraId || null,
    proveedor_nombre: proveedorNombre || null,
    contenido: foto,
    bytes_aprox: approxBytesFromDataUrl(foto),
    estado: 'pendiente',
  };

  let guardada = null;
  if (supabase) {
    const { data, error } = await supabase
      .from('compras_ticket_fotos')
      .insert([row])
      .select('id, sucursal_id, usuario_id, usuario_nombre, compra_id, proveedor_nombre, bytes_aprox, estado, created_at')
      .single();
    if (error && faltaTabla(error)) {
      return { ok: false, error: AVISO_FALTA_TICKET_FOTOS, aviso: AVISO_FALTA_TICKET_FOTOS };
    }
    if (error) return { ok: false, error: error.message || 'No se guardó la foto.' };
    guardada = data;
  } else {
    const local = {
      ...row,
      id: `local-${Date.now()}`,
      created_at: new Date().toISOString(),
      contenido: foto,
    };
    const lista = leerLocal();
    lista.unshift(local);
    guardarLocal(lista.slice(0, 40));
    guardada = local;
  }

  if (supabase && userId) {
    try {
      await avisarFotoTicketRemoto(supabase, {
        sucursal: suc,
        userId,
        fotoId: guardada.id,
        usuarioNombre,
      });
    } catch {
      /* la foto ya quedó guardada; el refresh manual en Compras la ve */
    }
  }

  return { ok: true, data: guardada };
}

async function avisarFotoTicketRemoto(supabase, { sucursal, userId, fotoId, usuarioNombre }) {
  const name = canalTicketRecepcion(sucursal, userId);
  const channel = supabase.channel(name);
  const status = await new Promise((resolve) => {
    channel.subscribe((s) => {
      if (s === 'SUBSCRIBED' || s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') resolve(s);
    });
  });
  if (status !== 'SUBSCRIBED') {
    try {
      await supabase.removeChannel(channel);
    } catch {
      /* ignore */
    }
    return;
  }
  await channel.send({
    type: 'broadcast',
    event: 'ticket_foto',
    payload: {
      id: fotoId,
      dispositivo_id: obtenerIdDispositivoLocal(),
      usuario: usuarioNombre || null,
      at: new Date().toISOString(),
    },
  });
  setTimeout(() => {
    try {
      supabase.removeChannel(channel);
    } catch {
      /* ignore */
    }
  }, 1500);
}

/** Escucha avisos de foto nueva (payload liviano; la imagen viene de la tabla). */
export function suscribirFotoTicketRecepcion(supabase, { sucursal, userId, onFoto }) {
  if (!supabase || !userId || typeof onFoto !== 'function') return () => {};
  const name = canalTicketRecepcion(sucursal, userId);
  const channel = supabase.channel(name, {
    config: { broadcast: { self: false } },
  });
  channel
    .on('broadcast', { event: 'ticket_foto' }, ({ payload }) => {
      if (payload?.dispositivo_id && payload.dispositivo_id === obtenerIdDispositivoLocal()) return;
      if (!payload?.id) return;
      onFoto(payload);
    })
    .subscribe();
  return () => {
    try {
      supabase.removeChannel(channel);
    } catch {
      /* ignore */
    }
  };
}

export async function listarFotosTicketPendientes(supabase, {
  sucursal,
  userId = null,
  limit = 20,
  incluirContenido = true,
} = {}) {
  const suc = normalizarCodigoTienda(sucursal) || sucursal;
  const cols = incluirContenido
    ? 'id, sucursal_id, usuario_id, usuario_nombre, compra_id, proveedor_nombre, contenido, bytes_aprox, estado, created_at'
    : 'id, sucursal_id, usuario_id, usuario_nombre, compra_id, proveedor_nombre, bytes_aprox, estado, created_at';

  if (!supabase) {
    let lista = leerLocal().filter((f) => f.estado === 'pendiente');
    if (suc) lista = lista.filter((f) => normalizarCodigoTienda(f.sucursal_id) === suc);
    if (userId) lista = lista.filter((f) => String(f.usuario_id || '') === String(userId));
    return { data: lista.slice(0, limit) };
  }

  let q = supabase
    .from('compras_ticket_fotos')
    .select(cols)
    .eq('estado', 'pendiente')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (suc) q = q.eq('sucursal_id', suc);
  if (userId) q = q.eq('usuario_id', String(userId));

  const { data, error } = await q;
  if (error && faltaTabla(error)) return { data: [], aviso: AVISO_FALTA_TICKET_FOTOS };
  if (error) return { data: [], error: error.message };
  return { data: data || [] };
}

export async function obtenerFotoTicket(supabase, id) {
  if (!id) return { data: null };
  if (!supabase) {
    const local = leerLocal().find((f) => String(f.id) === String(id));
    return { data: local || null };
  }
  const { data, error } = await supabase
    .from('compras_ticket_fotos')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error && faltaTabla(error)) return { data: null, aviso: AVISO_FALTA_TICKET_FOTOS };
  if (error) return { data: null, error: error.message };
  return { data };
}

/** Foto ya ligada a una compra (para Checar tickets). */
export async function obtenerFotoTicketPorCompra(supabase, compraId) {
  const cid = String(compraId || '').trim();
  if (!cid) return { data: null };
  const cols = 'id, sucursal_id, usuario_id, usuario_nombre, compra_id, proveedor_nombre, contenido, bytes_aprox, estado, created_at, usada_at';

  if (!supabase) {
    const local = leerLocal()
      .filter((f) => String(f.compra_id || '') === cid && f.estado !== 'descartada')
      .sort((a, b) => String(b.usada_at || b.created_at || '').localeCompare(String(a.usada_at || a.created_at || '')));
    return { data: local[0] || null };
  }

  const { data, error } = await supabase
    .from('compras_ticket_fotos')
    .select(cols)
    .eq('compra_id', cid)
    .neq('estado', 'descartada')
    .order('created_at', { ascending: false })
    .limit(1);
  if (error && faltaTabla(error)) return { data: null, aviso: AVISO_FALTA_TICKET_FOTOS };
  if (error) return { data: null, error: error.message };
  return { data: (data && data[0]) || null };
}

/**
 * IDs de compra que sí tienen foto (sin bajar el contenido).
 * Sirve para marcar «Con foto» en el tablero de Checar tickets.
 */
export async function comprasConFotoTicket(supabase, compraIds = []) {
  const ids = [...new Set((compraIds || []).map((id) => String(id || '').trim()).filter(Boolean))];
  if (!ids.length) return { ids: new Set() };

  if (!supabase) {
    const set = new Set(
      leerLocal()
        .filter((f) => f.estado !== 'descartada' && ids.includes(String(f.compra_id || '')))
        .map((f) => String(f.compra_id)),
    );
    return { ids: set };
  }

  const { data, error } = await supabase
    .from('compras_ticket_fotos')
    .select('compra_id')
    .in('compra_id', ids)
    .neq('estado', 'descartada');
  if (error && faltaTabla(error)) return { ids: new Set(), aviso: AVISO_FALTA_TICKET_FOTOS };
  if (error) return { ids: new Set(), error: error.message };
  return { ids: new Set((data || []).map((r) => String(r.compra_id)).filter(Boolean)) };
}

/** Extrae uuid de compra desde fila de consolidación / Checar tickets. */
export function compraIdDeFilaTicket(fila) {
  if (!fila) return '';
  if (fila.compra_id) return String(fila.compra_id).trim();
  const id = String(fila.id || '').trim();
  if (id.startsWith('compra:')) return id.slice(7).trim();
  return '';
}

export async function marcarFotoTicketUsada(supabase, id, { compraId = null, usadaPor = null } = {}) {
  if (!id) return { ok: false, error: 'Sin foto.' };
  const patch = {
    estado: 'usada',
    usada_at: new Date().toISOString(),
    usada_por: usadaPor || null,
    compra_id: compraId || null,
  };
  if (!supabase) {
    const lista = leerLocal().map((f) => (String(f.id) === String(id) ? { ...f, ...patch } : f));
    guardarLocal(lista);
    return { ok: true };
  }
  const { error } = await supabase
    .from('compras_ticket_fotos')
    .update(patch)
    .eq('id', id)
    .eq('estado', 'pendiente');
  if (error && faltaTabla(error)) return { ok: false, error: AVISO_FALTA_TICKET_FOTOS, aviso: AVISO_FALTA_TICKET_FOTOS };
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function descartarFotoTicket(supabase, id) {
  if (!id) return { ok: false, error: 'Sin foto.' };
  if (!supabase) {
    const lista = leerLocal().map((f) => (
      String(f.id) === String(id) ? { ...f, estado: 'descartada' } : f
    ));
    guardarLocal(lista);
    return { ok: true };
  }
  const { error } = await supabase
    .from('compras_ticket_fotos')
    .update({ estado: 'descartada' })
    .eq('id', id)
    .eq('estado', 'pendiente');
  if (error && faltaTabla(error)) return { ok: false, error: AVISO_FALTA_TICKET_FOTOS, aviso: AVISO_FALTA_TICKET_FOTOS };
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}
