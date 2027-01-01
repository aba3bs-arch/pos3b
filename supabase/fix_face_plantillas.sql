-- =============================================================================
-- POS 3B — Plantillas faciales para checador (entrada/salida)
-- Ejecutar en Supabase → SQL Editor (seguro re-ejecutar)
-- =============================================================================

create table if not exists public.face_plantillas (
  usuario_id uuid primary key references public.usuarios(id) on delete cascade,
  modelo text not null,
  dim int not null,
  embedding float8[] not null,
  embeddings_extra jsonb,
  preview_data_url text,
  consentimiento_at timestamptz not null,
  enrolled_by uuid,
  dispositivo_id text,
  enrolled_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_face_plantillas_enrolled_at
  on public.face_plantillas (enrolled_at desc);

alter table public.face_plantillas enable row level security;

drop policy if exists "face_plantillas_anon_rw" on public.face_plantillas;
create policy "face_plantillas_anon_rw" on public.face_plantillas for all using (true) with check (true);

drop policy if exists "face_plantillas_auth_rw" on public.face_plantillas;
create policy "face_plantillas_auth_rw" on public.face_plantillas for all using (true) with check (true);
