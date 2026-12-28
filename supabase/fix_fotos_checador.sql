-- =============================================================================
-- POS 3B — fotos_checador
-- 2 fotos de rostro que el aspirante se toma en el portal de contratación.
-- Al darlo de alta (RH ABA3B → acceso POS) se copian a usuarios.fotos_checador
-- y el Reloj checador las muestra al marcar entrada / salida.
-- Uso: Supabase → SQL Editor → pegar y Run (idempotente).
-- =============================================================================

alter table public.pos_contratacion_solicitudes
  add column if not exists fotos_checador jsonb not null default '[]'::jsonb;

alter table public.usuarios
  add column if not exists fotos_checador jsonb not null default '[]'::jsonb;

comment on column public.pos_contratacion_solicitudes.fotos_checador is
  'Fotos de rostro del aspirante para el checador: arreglo de 2 data URL JPEG.';
comment on column public.usuarios.fotos_checador is
  'Fotos de rostro del empleado (desde Contratación) para verificar en el Reloj checador.';

notify pgrst, 'reload schema';
