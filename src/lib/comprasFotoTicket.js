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
 * Confirma si se puede cerrar la recepción sin foto.
 * @returns {boolean} true = continuar
 */
export function confirmarContinuarSinFotoTicket(tieneFoto) {
  if (esDataUrlImagenTicket(tieneFoto)) return true;
  return confirm(
    'No hay foto del ticket del proveedor.\n\n'
      + 'Lo ideal es tomarla con el celular de la tienda antes de cerrar.\n'
      + 'Si continúas sin foto, podrás adjuntarla después en Checar tickets.\n\n'
      + '¿Recibir sin foto?',
  );
}
