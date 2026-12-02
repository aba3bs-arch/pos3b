-- Evaluación automática al solicitar un préstamo a empleado (visto bueno).
-- Factores: puntualidad (retardos), asistencia (faltas), faltantes, consumo,
-- evaluación operativa (checklist). Mínimo 80% para dar visto bueno.
-- La solicitud queda abierta para rechazar o autorizar. Ejecutar en Supabase → SQL Editor.

alter table public.prestamos
  add column if not exists evaluacion_visto_bueno jsonb;

comment on column public.prestamos.evaluacion_visto_bueno is
  'Evaluación automática al solicitar (5 factores y porcentaje). Mínimo 80% para visto bueno; la solicitud queda abierta para rechazar o autorizar.';
