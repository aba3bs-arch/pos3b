-- =============================================================================
-- Alta RH ABA3B (solo expediente, SIN usuario POS)
-- Lizbeth Gómez Guerra · 3B2 · nacimiento 05/05/1995 · antigüedad 15/05/2021
-- PIN de referencia (para cuando la vinculen a Usuarios): 05051995
-- Ejecutar en Supabase → SQL Editor
-- =============================================================================

do $$
declare
  v_id uuid;
  v_folio text;
  v_nombre text := 'Lizbeth';
  v_apellidos text := 'Gómez Guerra';
  v_completo text := 'Lizbeth Gómez Guerra';
  v_suc text := '3B2';
begin
  -- Evitar duplicado activo en la misma tienda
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
    )
  limit 1;

  if v_id is not null then
    raise notice 'Ya existe expediente activo en 3B2 (id %). No se insertó otro.', v_id;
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
    'Encargado de tienda',
    'Cajero',
    date '1995-05-05',
    date '2021-05-15',
    true,
    '{}'::jsonb,
    jsonb_build_object(
      'pin_pendiente_pos', '05051995',
      'nota', 'Alta solo RH; PIN pendiente de vincular a Usuarios cuando se requiera acceso POS'
    ),
    'SQL alta_rh_lizbeth_gomez_guerra_3b2',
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
    'Empleado de tienda · 3B2 Pueblo Nuevo · ingreso 2021-05-15 (solo RH)',
    jsonb_build_object(
      'tipo', 'tienda',
      'sucursal_id', '3B2',
      'fecha_nacimiento', '1995-05-05',
      'fecha_alta', '2021-05-15',
      'pin_pendiente_pos', '05051995',
      'solo_rh', true
    ),
    'SQL alta_rh_lizbeth_gomez_guerra_3b2'
  );

  raise notice 'Alta RH OK: % · folio % · 3B2', v_completo, v_folio;
end $$;

-- Verificación
select id, folio, nombre_completo, sucursal_id, fecha_nacimiento, fecha_alta, estado, extras
from public.rh_empleados
where sucursal_id = '3B2'
  and nombre_completo ilike '%Lizbeth%G_mez%Guerra%'
order by created_at desc
limit 5;
