-- =============================================================================
-- POS 3B — bonos_bloqueos
-- Bloqueo manual del bono de un empleado de tienda (directo) por N días
-- (7 por defecto) a partir de desde_ymd. vuelve_ymd = desde_ymd + dias.
-- Una reactivación con fecha posterior a desde_ymd lo anula.
-- Uso: Supabase → SQL Editor → pegar y Run (idempotente).
-- =============================================================================

create table if not exists public.bonos_bloqueos (
  id uuid primary key default gen_random_uuid(),
  usuario_id text not null,
  nombre text,
  sucursal_id text not null,
  desde_ymd date not null,
  dias integer not null default 7 check (dias between 1 and 90),
  vuelve_ymd date not null,
  motivo text,
  autorizado_por text,
  autorizado_por_rol text,
  created_at timestamptz not null default now()
);

create index if not exists bonos_bloqueos_suc_idx
  on public.bonos_bloqueos (sucursal_id, vuelve_ymd desc);

create index if not exists bonos_bloqueos_usuario_idx
  on public.bonos_bloqueos (usuario_id, vuelve_ymd desc);

comment on table public.bonos_bloqueos is
  'Bloqueo manual de bono por empleado de tienda: sin bono de desde_ymd a vuelve_ymd - 1.';

alter table public.bonos_bloqueos enable row level security;

do $$
declare
  r record;
begin
  for r in
    select policyname
    from pg_policies
    where schemaname = 'public' and tablename = 'bonos_bloqueos'
  loop
    execute format('drop policy if exists %I on public.bonos_bloqueos', r.policyname);
  end loop;
end $$;

create policy bonos_bloqueos_select_all
  on public.bonos_bloqueos for select
  to anon, authenticated, public
  using (true);

create policy bonos_bloqueos_insert_all
  on public.bonos_bloqueos for insert
  to anon, authenticated, public
  with check (true);

create policy bonos_bloqueos_update_all
  on public.bonos_bloqueos for update
  to anon, authenticated, public
  using (true)
  with check (true);

create policy bonos_bloqueos_delete_all
  on public.bonos_bloqueos for delete
  to anon, authenticated, public
  using (true);

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.bonos_bloqueos to anon, authenticated, public;
grant all on public.bonos_bloqueos to service_role;

notify pgrst, 'reload schema';

select true as ok, to_regclass('public.bonos_bloqueos') is not null as tabla_ok;
