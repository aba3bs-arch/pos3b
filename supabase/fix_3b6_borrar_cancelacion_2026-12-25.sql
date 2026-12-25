-- Ejecutar en Supabase → SQL Editor
-- 3B6 Solidaridad · turno diurno 25-dic-2026 (07:00–19:00 Nogales)
-- Borra las cancelaciones erróneas de ese turno y deja 10 chifladores en piso de 3B6.
-- Solo toca la tienda 3B6. No modifica ventas ni cortes ya registrados.

-- ─────────────────────────────────────────────────────────────
-- PASO 1 (solo lectura): revisa qué se va a borrar.
-- ─────────────────────────────────────────────────────────────
select
  c.id,
  c.venta_id,
  c.sucursal_id,
  c.usuario,
  c.total,
  c.motivo,
  c.created_at at time zone 'America/Hermosillo' as hora_nogales,
  a ->> 'id'     as producto_id,
  a ->> 'nombre' as producto,
  a ->> 'qty'    as qty,
  a ->> 'precio' as precio
from public.cancelaciones c
cross join lateral jsonb_array_elements(coalesce(c.articulos, '[]'::jsonb)) a
where upper(trim(c.sucursal_id)) in ('3B6', 'SOLIDARIDAD')
  and c.created_at >= timestamptz '2026-12-25 07:00:00-07'
  and c.created_at <  timestamptz '2026-12-25 19:00:00-07'
order by c.created_at;

-- ─────────────────────────────────────────────────────────────
-- PASO 2: borrar cancelaciones + dejar 10 chifladores en 3B6.
-- Aborta sin cambios si no hay cancelaciones o si el chiflador es ambiguo.
-- ─────────────────────────────────────────────────────────────
begin;

create temp table _cancel_3b6 on commit drop as
select c.*
from public.cancelaciones c
where upper(trim(c.sucursal_id)) in ('3B6', 'SOLIDARIDAD')
  and c.created_at >= timestamptz '2026-12-25 07:00:00-07'
  and c.created_at <  timestamptz '2026-12-25 19:00:00-07';

create temp table _chifl_3b6 on commit drop as
select distinct a ->> 'id' as producto_id, max(a ->> 'nombre') as nombre
from _cancel_3b6 c
cross join lateral jsonb_array_elements(coalesce(c.articulos, '[]'::jsonb)) a
where (a ->> 'nombre') ilike '%chifl%'
group by a ->> 'id';

do $$
declare
  n_cancel int;
  n_chifl int;
begin
  select count(*) into n_cancel from _cancel_3b6;
  select count(*) into n_chifl from _chifl_3b6;
  if n_cancel = 0 then
    raise exception 'No hay cancelaciones de 3B6 en el turno diurno del 25-dic. Nada que borrar.';
  end if;
  if n_chifl <> 1 then
    raise exception 'Se esperaba 1 producto chiflador en las cancelaciones y hay %. Revisa el PASO 1.', n_chifl;
  end if;
end $$;

delete from public.cancelaciones
where id in (select id from _cancel_3b6);

with ajuste as (
  select
    p.producto_id,
    p.nombre,
    public.aplicar_set_stock_ubicacion(p.producto_id, '3B6', 'piso', 10) as r
  from _chifl_3b6 p
)
insert into public.movimientos_inventario (
  tipo, modo, producto_id, producto_nombre, cantidad,
  stock_antes, stock_despues, ubicacion, motivo, usuario, sucursal_id, meta
)
select
  case when (r ->> 'antes')::int > 10 then 'retiro' else 'entrada' end,
  'manual',
  producto_id,
  nombre,
  abs((r ->> 'antes')::int - 10),
  (r ->> 'antes')::int,
  10,
  'piso',
  'Ajuste admin: se borró cancelación errónea del 25-dic (turno diurno); inventario fijado en 10.',
  'Administrador principal',
  '3B6',
  jsonb_build_object(
    'subtipo', 'correccion_cancelacion',
    'cancelaciones_borradas', (select jsonb_agg(id) from _cancel_3b6)
  )
from ajuste
returning producto_id, producto_nombre, stock_antes, stock_despues;

commit;

-- Después: en la caja de 3B6 pulsa «Limpiar caché» (la copia local de la
-- cancelación vive en el navegador y reaparecería si la nube queda vacía).
