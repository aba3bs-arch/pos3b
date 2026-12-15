/**
 * Foto del ticket físico de compra (data URL JPEG en compras.foto_ticket).
 * Se captura en recepción desde el celular de la tienda y se abre en Checar tickets.
 */

export const SQL_FOTO_TICKET = 'supabase/fix_compras_foto_ticket.sql';

export function esDataUrlImagenTicket(v) {
  const s = String(v || '').trim();
  return s.startsWith('data:image/') && s.includes(',');
}

export function faltaColumnaFotoTicket(error) {
  const msg = String(error?.message || error || '');
  return /foto_ticket|column|schema cache/i.test(msg);
}

export function mensajeFaltaColumnaFotoTicket() {
  return (
    `Falta la columna foto_ticket en compras.\n` +
    `En Supabase → SQL Editor ejecuta ${SQL_FOTO_TICKET}`
  );
}

/**
 * Guarda o limpia la foto del ticket en una compra.
 * @returns {{ ok: true } | { ok: false, error: string, faltaColumna?: boolean }}
 */
export async function guardarFotoTicketCompra(supabase, compraId, fotoDataUrl) {
  if (!supabase || !compraId) {
    return { ok: false, error: 'Sin compra para guardar la foto.' };
  }
  const foto = String(fotoDataUrl || '').trim();
  const payload = { foto_ticket: foto && esDataUrlImagenTicket(foto) ? foto : null };
  const { error } = await supabase
    .from('compras')
    .update(payload)
    .eq('id', String(compraId));
  if (!error) return { ok: true };
  if (faltaColumnaFotoTicket(error)) {
    return { ok: false, error: mensajeFaltaColumnaFotoTicket(), faltaColumna: true };
  }
  return { ok: false, error: error.message || 'No se pudo guardar la foto del ticket.' };
}

/**
 * Exige foto del ticket antes de recibir / cerrar.
 * @returns {boolean} true = hay foto y se puede continuar
 */
export function exigirFotoTicketParaRecibir(tieneFoto) {
  if (esDataUrlImagenTicket(tieneFoto)) return true;
  alert(
    'Falta la foto del ticket del proveedor.\n\n'
      + 'Tómala con el celular de la tienda (botón «Tomar / subir foto») '
      + 'antes de recibir la mercancía. Sin foto no se puede continuar.',
  );
  return false;
}
