-- Ejecutar en Supabase → SQL Editor
-- 3B6 Solidaridad · venta errónea de chifladores (turno nocturno 24-dic) y sus
-- cancelaciones (turno diurno 25-dic).
--
-- Qué hace:
--   1. Quita SOLO las líneas de chifladores del/los ticket(s) que se cancelaron
--      (si el ticket queda vacío, se borra). El resto del ticket no se toca.
--   2. Borra las cancelaciones de esos chifladores en 3B6.
--   3. Deja 10 chifladores en piso de 3B6 (con registro en la bitácora).
-- Solo toca la tienda 3B6. No modifica cortes ya registrados: el corte nocturno
-- se corrige después con «Corregir corte actual».
--
-- Ventana: 24-dic 19:00 → 25-dic 19:00 (hora Nogales, UTC-7).

-- ─────────────────────────────────────────────────────────────
-- PASO 1 (solo lectura): revisa qué se va a tocar.
-- ─────────────────────────────────────────────────────────────
with cancel_chifl as (
  select c.*
  from public.cancelaciones c
  where upper(trim(c.sucursal_id)) in ('3B6', 'SOLIDARIDAD')
    and c.created_at >= timestamptz '2026-12-24 19:00:00-07'
    and c.created_at <  timestamptz '2026-12-25 19:00:00-07'
    and exists (
      select 1 from jsonb_array_elements(coalesce(c.articulos, '[]'::jsonb)) a
      where (a ->> 'nombre') ilike '%chifl%'
    )
)
select 'cancelacion' as tipo, c.id, c.venta_id, c.metodo_pago, c.total,
       c.created_at at time zone 'America/Hermosillo' as hora_nogales, c.articulos
from cancel_chifl c
union all
select 'venta', v.id, v.id, v.metodo_pago, v.total,
       v.created_at at time zone 'America/Hermosillo', v.articulos
from public.ventas v
where v.id in (select venta_id from cancel_chifl)
order by hora_nogales;

-- ─────────────────────────────────────────────────────────────
-- PASO 2: corregir. Aborta sin cambios si algo no cuadra.
-- ─────────────────────────────────────────────────────────────
begin;

create temp table _cancel on commit drop as
select c.*
from public.cancelaciones c
where upper(trim(c.sucursal_id)) in ('3B6', 'SOLIDARIDAD')
  and c.created_at >= timestamptz '2026-12-24 19:00:00-07'
  and c.created_at <  timestamptz '2026-12-25 19:00:00-07'
  and exists (
    select 1 from jsonb_array_elements(coalesce(c.articulos, '[]'::jsonb)) a
    where (a ->> 'nombre') ilike '%chifl%'
  );

create temp table _ventas on commit drop as
select v.id, v.total, v.articulos
from public.ventas v
where v.id in (select venta_id from _cancel where venta_id is not null)
  and upper(trim(v.sucursal_id)) in ('3B6', 'SOLIDARIDAD');

create temp table _lineas on commit drop as
select
  v.id as venta_id,
  a ->> 'id' as producto_id,
  a ->> 'nombre' as nombre,
  coalesce(nullif(a ->> 'precio', '')::numeric, 0)
    * coalesce(nullif(a ->> 'qty', '')::numeric, nullif(a ->> 'cantidad', '')::numeric, 1) as importe
from _ventas v
cross join lateral jsonb_array_elements(coalesce(v.articulos, '[]'::jsonb)) a
where (a ->> 'nombre') ilike '%chifl%';

do $$
declare
  n_cancel int;
  n_ventas int;
  n_prod int;
begin
  select count(*) into n_cancel from _cancel;
  select count(*) into n_ventas from _ventas;
  select count(distinct producto_id) into n_prod from _lineas;
  if n_cancel = 0 then
    raise exception 'No hay cancelaciones de chifladores en 3B6 en la ventana. Nada que corregir.';
  end if;
  if n_ventas = 0 then
    raise exception 'No se encontró el ticket de la venta de chifladores (venta_id vacío). Revisa el PASO 1.';
  end if;
  if n_prod <> 1 then
    raise exception 'Se esperaba 1 producto chiflador en los tickets y hay %. Revisa el PASO 1.', n_prod;
  end if;
end $$;

delete from public.cancelaciones
where id in (select id from _cancel);

update public.ventas v
set
  articulos = coalesce((
    select jsonb_agg(a order by ord)
    from jsonb_array_elements(coalesce(v.articulos, '[]'::jsonb)) with ordinality t(a, ord)
    where not ((a ->> 'nombre') ilike '%chifl%')
  ), '[]'::jsonb),
  total = greatest(0, round(
    coalesce(v.total, 0) - (select coalesce(sum(l.importe), 0) from _lineas l where l.venta_id = v.id),
    2
  ))
where v.id in (select id from _ventas);

delete from public.ventas
where id in (select id from _ventas)
  and jsonb_array_length(coalesce(articulos, '[]'::jsonb)) = 0;

with prod as (
  select producto_id, max(nombre) as nombre
  from _lineas
  group by producto_id
),
ajuste as (
  select p.producto_id, p.nombre,
         public.aplicar_set_stock_ubicacion(p.producto_id, '3B6', 'piso', 10) as r
  from prod p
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
  'Ajuste admin: se quitó venta errónea de chifladores (24-dic) y sus cancelaciones; inventario fijado en 10.',
  'Administrador principal',
  '3B6',
  jsonb_build_object(
    'subtipo', 'correccion_venta_erronea',
    'ventas_corregidas', (select jsonb_agg(id) from _ventas),
    'cancelaciones_borradas', (select jsonb_agg(id) from _cancel)
  )
from ajuste
returning producto_id, producto_nombre, stock_antes, stock_despues;

commit;

-- ─────────────────────────────────────────────────────────────
-- PASO 3 (solo lectura): cómo quedan los dos turnos de 3B6.
-- Turno diurno debe dar 173.00 neto.
-- ─────────────────────────────────────────────────────────────
with turnos(turno, ini, fin) as (
  values
    ('nocturno 24-dic', timestamptz '2026-12-24 19:00:00-07', timestamptz '2026-12-25 07:00:00-07'),
    ('diurno 25-dic',   timestamptz '2026-12-25 07:00:00-07', timestamptz '2026-12-25 19:00:00-07')
)
select
  t.turno,
  (select count(*) from public.ventas v
    where upper(trim(v.sucursal_id)) in ('3B6', 'SOLIDARIDAD')
      and v.created_at >= t.ini and v.created_at < t.fin) as tickets,
  (select coalesce(sum(v.total), 0) from public.ventas v
    where upper(trim(v.sucursal_id)) in ('3B6', 'SOLIDARIDAD')
      and v.created_at >= t.ini and v.created_at < t.fin) as ventas,
  (select coalesce(sum(c.total), 0) from public.cancelaciones c
    where upper(trim(c.sucursal_id)) in ('3B6', 'SOLIDARIDAD')
      and c.created_at >= t.ini and c.created_at < t.fin) as cancelaciones
from turnos t;

-- Después: en la caja de 3B6 pulsa «Limpiar caché» (la copia local de la
-- cancelación vive en el navegador y reaparecería si la nube queda vacía).
