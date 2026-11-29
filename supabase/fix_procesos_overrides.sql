-- Overrides del módulo Procesos (cabecera / piezas / ocultos).
-- Semilla del código + este payload. Solo admin escribe desde la app.

create table if not exists public.procesos_overrides (
  id text primary key default 'global',
  payload jsonb not null default '{}'::jsonb,
  actualizado_por text,
  actualizado_en timestamptz default now()
);

insert into public.procesos_overrides (id, payload)
values ('global', '{"ocultos":[],"procesos":{}}'::jsonb)
on conflict (id) do nothing;

alter table public.procesos_overrides enable row level security;

drop policy if exists procesos_overrides_select on public.procesos_overrides;
create policy procesos_overrides_select on public.procesos_overrides
  for select using (true);

drop policy if exists procesos_overrides_upsert on public.procesos_overrides;
create policy procesos_overrides_upsert on public.procesos_overrides
  for all using (true) with check (true);

comment on table public.procesos_overrides is
  'Ediciones del módulo Procesos (POS). payload: { ocultos: string[], procesos: { [id]: meta+piezas } }';
