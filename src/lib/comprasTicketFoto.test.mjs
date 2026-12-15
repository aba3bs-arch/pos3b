import assert from 'node:assert/strict';

/** Copia local de la regla (el módulo completo tira de supabase vía roles). */
function compraIdDeFilaTicket(fila) {
  if (!fila) return '';
  if (fila.compra_id) return String(fila.compra_id).trim();
  const id = String(fila.id || '').trim();
  if (id.startsWith('compra:')) return id.slice(7).trim();
  return '';
}

assert.equal(compraIdDeFilaTicket({ compra_id: 'abc-1' }), 'abc-1');
assert.equal(compraIdDeFilaTicket({ id: 'compra:uuid-9' }), 'uuid-9');
assert.equal(compraIdDeFilaTicket({ id: 'gasto:1' }), '');
assert.equal(compraIdDeFilaTicket(null), '');
console.log('comprasTicketFoto.test.mjs ok');
