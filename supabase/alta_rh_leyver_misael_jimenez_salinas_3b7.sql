-- =============================================================================
-- Alta RH ABA3B (solo expediente, SIN usuario POS)
-- Leyver Misael Jiménez Salinas · 3B7 Del Valle · nacimiento 28/04/2010 · antigüedad 01/08/2026
-- PIN de referencia (para cuando lo vinculen a Usuarios): 28042010
-- Ejecutar en Supabase → SQL Editor
-- =============================================================================

do $$
declare
  v_id uuid;
  v_folio text;
  v_nombre text := 'Leyver Misael';
  v_apellidos text := 'Jiménez Salinas';
  v_completo text := 'Leyver Misael Jiménez Salinas';
  v_suc text := '3B7';
begin
  -- Si quedó mal en 3B2 por el script anterior, mover a 3B7
  update public.rh_empleados
  set
    sucursal_id = v_suc,
    updated_at = now()
  where estado = 'activo'
    and sucursal_id = '3B2'
    and (
      lower(trim(coalesce(nombre_completo, ''))) = lower(v_completo)
      or (
        lower(trim(coalesce(nombre, ''))) = lower(v_nombre)
        and lower(trim(coalesce(apellidos, ''))) = lower(v_apellidos)
      )
      or lower(trim(coalesce(nombre_completo, ''))) like '%leyver%misael%jim_nez%salinas%'
    );

  -- Evitar duplicado activo en 3B7
  select id into v_id
  from public.rh_empleados
  where estado = 'activo'
    and sucursal_id = v_suc
    and (
      lower(trim(coalesce(nombre_completo, ''))) = lower(v_completo)
      or (
        lower(trim(coalesce(nombre, ''))) = lower(v_nombre)
        and lower(trim(coalesce(apellidos, ''))) = lower(v_apellidos)
      )
      or lower(trim(coalesce(nombre_completo, ''))) like '%leyver%misael%jim_nez%salinas%'
    )
  limit 1;

  if v_id is not null then
    raise notice 'Expediente OK en 3B7 (id %). No se insertó otro.', v_id;
    return;
  end if;

  insert into public.rh_empleados (
    nombre,
    apellidos,
    nombre_completo,
    tipo_empleado,
    estado,
    sucursal_id,
    puesto,
    rol_sistema,
    fecha_nacimiento,
    fecha_alta,
    recontratable,
    documentos,
    extras,
    created_by,
    updated_at
  ) values (
    v_nombre,
    v_apellidos,
    v_completo,
    'tienda',
    'activo',
    v_suc,
    'Cajero',
    'Cajero',
    date '2010-04-28',
    date '2026-08-01',
    true,
    '{}'::jsonb,
    jsonb_build_object(
      'pin_pendiente_pos', '28042010',
      'nota', 'Alta solo RH; PIN pendiente de vincular a Usuarios cuando se requiera acceso POS'
    ),
    'SQL alta_rh_leyver_misael_jimenez_salinas_3b7',
    now()
  )
  returning id into v_id;

  v_folio := 'RH-' || upper(substr(replace(v_id::text, '-', ''), 1, 8));
  update public.rh_empleados set folio = v_folio where id = v_id;

  insert into public.rh_movimientos (
    empleado_id, tipo, titulo, detalle, payload, actor_nombre
  ) values (
    v_id,
    'alta',
    'Alta de empleado',
    'Empleado de tienda · 3B7 Del Valle · ingreso 2026-08-01 (solo RH)',
    jsonb_build_object(
      'tipo', 'tienda',
      'sucursal_id', '3B7',
      'fecha_nacimiento', '2010-04-28',
      'fecha_alta', '2026-08-01',
      'pin_pendiente_pos', '28042010',
      'solo_rh', true
    ),
    'SQL alta_rh_leyver_misael_jimenez_salinas_3b7'
  );

  raise notice 'Alta RH OK: % · folio % · 3B7', v_completo, v_folio;
end $$;

-- Verificación
select id, folio, nombre_completo, sucursal_id, fecha_nacimiento, fecha_alta, estado, extras
from public.rh_empleados
where nombre_completo ilike '%Leyver%Misael%Jim_nez%Salinas%'
order by created_at desc
limit 5;
