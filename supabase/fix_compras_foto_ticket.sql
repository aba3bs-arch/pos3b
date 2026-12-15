-- =============================================================================
-- POS 3B — Foto del ticket físico de compra (Compras → Checar tickets)
-- Ejecutar en Supabase → SQL Editor (seguro re-ejecutar)
-- =============================================================================

alter table public.compras
  add column if not exists foto_ticket text;

comment on column public.compras.foto_ticket is
  'Foto del ticket / nota de remisión del proveedor (data URL JPEG). Se captura en recepción desde el celular de la tienda y se abre en Checar tickets.';
