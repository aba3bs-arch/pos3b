-- =============================================================================
-- POS 3B — fix_recoleccion_cuete.sql
-- Recolecciones de venta de cuetes (piso / Corte Abarrotes).
-- CÓMO USAR: Supabase → SQL Editor → pegar TODO → Run.
-- Seguro re-ejecutar.
-- =============================================================================

create table if not exists public.recolecciones_cuete (
  id uuid primary key default gen_random_uuid(),
  folio text,
  sucursal_id text not null,
  monto numeric(12, 2) not null default 0 check (monto > 0),
  pendiente_antes numeric(12, 2),
  pendiente_despues numeric(12, 2),
  recolector_nombre text,
  recolector_id text,
  recolector_rol text,
  gasto_id text,
  notas text,
  created_at timestamptz not null default now()
);

create unique index if not exists recolecciones_cuete_folio_uidx
  on public.recolecciones_cuete (folio)
  where folio is not null and folio <> '';

create index if not exists recolecciones_cuete_suc_created_idx
  on public.recolecciones_cuete (sucursal_id, created_at desc);

create index if not exists recolecciones_cuete_created_idx
  on public.recolecciones_cuete (created_at desc);

alter table public.recolecciones_cuete enable row level security;

do $$
declare
  r record;
begin
  for r in
    select policyname
    from pg_policies
    where schemaname = 'public' and tablename = 'recolecciones_cuete'
  loop
    execute format('drop policy if exists %I on public.recolecciones_cuete', r.policyname);
  end loop;
end $$;

create policy recolecciones_cuete_select_all
  on public.recolecciones_cuete for select
  using (true);

create policy recolecciones_cuete_insert_all
  on public.recolecciones_cuete for insert
  with check (true);

create policy recolecciones_cuete_update_all
  on public.recolecciones_cuete for update
  using (true)
  with check (true);

create policy recolecciones_cuete_delete_all
  on public.recolecciones_cuete for delete
  using (true);

grant select, insert, update, delete on public.recolecciones_cuete to anon, authenticated, public;
grant all on public.recolecciones_cuete to service_role;

select
  to_regclass('public.recolecciones_cuete') is not null as ok,
  (
    select count(*)::int
    from pg_policies
    where schemaname = 'public' and tablename = 'recolecciones_cuete'
  ) as politicas;
