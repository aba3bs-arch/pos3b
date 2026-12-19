-- Borrador de nómina compartido: los administradores lo ven en cuanto empieza el cálculo.
-- Ejecutar en Supabase → SQL Editor (seguro re-ejecutar).

create table if not exists public.nomina_borrador (
  id text primary key default 'actual',
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by text
);

alter table public.nomina_borrador enable row level security;

drop policy if exists nomina_borrador_anon_all on public.nomina_borrador;
create policy nomina_borrador_anon_all on public.nomina_borrador
  for all to anon, authenticated
  using (true)
  with check (true);

grant select, insert, update, delete on public.nomina_borrador to anon, authenticated;
