-- =============================================================================
-- POS 3B — Fotos de ticket para recepción de mercancía (celular → Compras)
-- Ejecutar en Supabase → SQL Editor (seguro re-ejecutar)
-- =============================================================================

create table if not exists public.compras_ticket_fotos (
  id uuid primary key default gen_random_uuid(),
  sucursal_id text not null default 'MAIN',
  usuario_id text,
  usuario_nombre text,
  compra_id uuid,
  proveedor_nombre text,
  contenido text not null,
  bytes_aprox integer default 0,
  estado text not null default 'pendiente',
  created_at timestamptz default now(),
  usada_at timestamptz,
  usada_por text
);

-- estados: pendiente | usada | descartada

create index if not exists idx_compras_ticket_fotos_suc_estado
  on public.compras_ticket_fotos (sucursal_id, estado, created_at desc);

create index if not exists idx_compras_ticket_fotos_usuario
  on public.compras_ticket_fotos (usuario_id, created_at desc);

create index if not exists idx_compras_ticket_fotos_compra
  on public.compras_ticket_fotos (compra_id, created_at desc)
  where compra_id is not null;

alter table public.compras_ticket_fotos enable row level security;

drop policy if exists "compras_ticket_fotos_anon_rw" on public.compras_ticket_fotos;
create policy "compras_ticket_fotos_anon_rw" on public.compras_ticket_fotos for all using (true) with check (true);

drop policy if exists "compras_ticket_fotos_auth_rw" on public.compras_ticket_fotos;
create policy "compras_ticket_fotos_auth_rw" on public.compras_ticket_fotos for all using (true) with check (true);
