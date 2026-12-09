-- Créditos por pagar (todas las tiendas, incluida FUSION).
-- Si en Table Editor no ves las tablas, ejecuta primero fix_tabla_creditos.sql.
-- Este archivo crea lo que falte y activa el cobro. La última consulta lista
-- transito_efectivo, ruta_cxc_movimientos y ruta_cxc_pagos_solicitudes.
-- Seguro para volver a ejecutar. No borra ni reconstruye movimientos históricos.
-- Incluye ruta_cxc_resolver_repartidor: misma regla que el POS (id / nombre /
-- UUID de usuario → camión → Panel RT) para que «Aprobar cobro» no falle con
-- «No hay recolector válido» cuando el vendedor está enlazado solo por camión.

create table if not exists public.ruta_cxc_movimientos (
  id uuid primary key default gen_random_uuid(),
  cliente_tipo text not null,
  cliente_id text not null,
  cliente_nombre text,
  tipo text not null,
  monto numeric(12,2) not null check (monto > 0),
  saldo_despues numeric(12,2) not null default 0,
  venta_id text,
  carga_id text,
  metodo_pago text,
  notas text,
  usuario_nombre text,
  created_at timestamptz default now()
);

alter table public.ruta_cxc_movimientos add column if not exists carga_id text;
alter table public.ruta_cxc_movimientos add column if not exists estatus text default 'pendiente';
alter table public.ruta_cxc_movimientos add column if not exists pagado_por text;
alter table public.ruta_cxc_movimientos add column if not exists pagado_at timestamptz;
alter table public.ruta_cxc_movimientos add column if not exists gasto_id uuid;
alter table public.ruta_cxc_movimientos add column if not exists folio_venta text;
alter table public.ruta_cxc_movimientos add column if not exists cargo_id uuid;

create index if not exists idx_ruta_cxc_cliente
  on public.ruta_cxc_movimientos (cliente_tipo, cliente_id, created_at desc);
create index if not exists idx_ruta_cxc_fecha
  on public.ruta_cxc_movimientos (created_at desc);
create index if not exists idx_ruta_cxc_venta
  on public.ruta_cxc_movimientos (venta_id)
  where venta_id is not null;
create index if not exists idx_ruta_cxc_estatus
  on public.ruta_cxc_movimientos (estatus, created_at desc);
create index if not exists idx_ruta_cxc_folio
  on public.ruta_cxc_movimientos (folio_venta);
create index if not exists idx_ruta_cxc_cargo on public.ruta_cxc_movimientos(cargo_id);

alter table public.ruta_cxc_movimientos enable row level security;
drop policy if exists "ruta_cxc_movimientos_anon" on public.ruta_cxc_movimientos;
create policy "ruta_cxc_movimientos_anon" on public.ruta_cxc_movimientos
  for all to anon, authenticated using (true) with check (true);
grant select, insert, update, delete on public.ruta_cxc_movimientos to anon, authenticated;

create table if not exists public.ruta_cxc_pagos_solicitudes (
  id uuid primary key,
  entrada jsonb not null,
  resultado jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.ruta_cxc_pagos_solicitudes enable row level security;
-- Mantiene el modelo de acceso existente de ruta_cxc_movimientos.
drop policy if exists ruta_cxc_pagos_acceso on public.ruta_cxc_pagos_solicitudes;
create policy ruta_cxc_pagos_acceso on public.ruta_cxc_pagos_solicitudes
  for all to anon, authenticated using (true) with check (true);
grant select, insert on public.ruta_cxc_pagos_solicitudes to anon, authenticated;

-- El cobro escribe en estas tablas. %ROWTYPE de transito_efectivo falla si la tabla no existe.
create table if not exists public.repartidores (
  id varchar(50) primary key,
  nombre varchar(100) not null,
  pin varchar(4),
  activo boolean default true
);

create table if not exists public.transito_efectivo (
  id uuid primary key default gen_random_uuid(),
  fecha_hora timestamptz default now(),
  sucursal_origen varchar(50) not null,
  repartidor_id varchar(50),
  cajero_nombre varchar(100) not null,
  monto numeric(10,2) not null check (monto > 0),
  num_traspaso varchar(50),
  foto_url text,
  estatus varchar(30) default 'En Tránsito',
  tipo_movimiento varchar(50),
  descripcion_gasto varchar(200),
  fecha_liquidacion timestamptz,
  usuario_liquida varchar(100)
);

alter table public.transito_efectivo add column if not exists fecha_hora timestamptz default now();
alter table public.transito_efectivo add column if not exists sucursal_origen varchar(50);
alter table public.transito_efectivo add column if not exists repartidor_id varchar(50);
alter table public.transito_efectivo add column if not exists cajero_nombre varchar(100);
alter table public.transito_efectivo add column if not exists monto numeric(10,2);
alter table public.transito_efectivo add column if not exists num_traspaso varchar(50);
alter table public.transito_efectivo add column if not exists tipo_movimiento varchar(50);
alter table public.transito_efectivo add column if not exists descripcion_gasto varchar(200);
alter table public.transito_efectivo add column if not exists fecha_liquidacion timestamptz;
alter table public.transito_efectivo add column if not exists usuario_liquida varchar(100);
alter table public.transito_efectivo add column if not exists foto_url text;
alter table public.transito_efectivo add column if not exists evidencia_url text;
alter table public.transito_efectivo add column if not exists estatus varchar(30) default 'En Tránsito';

create table if not exists public.cortes_contabilidad_gastos (
  id uuid primary key default gen_random_uuid(),
  sucursal_id text not null default 'MAIN',
  modulo text not null check (modulo in ('virtual', 'abarrotes', 'garage')),
  categoria text not null default 'GENERAL',
  subcategoria text default '',
  comentario text,
  monto numeric(12,2) not null default 0,
  usuario_id text,
  usuario_nombre text,
  cerrado boolean not null default false,
  created_at timestamptz default now()
);

create table if not exists public.ruta_cargas (
  id uuid primary key default gen_random_uuid(),
  folio text not null,
  vendedor_id text,
  vendedor_nombre text,
  fecha date not null default current_date,
  estado text not null default 'armada',
  notas text,
  created_at timestamptz default now(),
  liquidada_at timestamptz
);

create table if not exists public.ruta_ventas (
  id uuid primary key default gen_random_uuid(),
  carga_id uuid references public.ruta_cargas(id),
  folio text,
  cliente_tipo text,
  cliente_id text,
  cliente_nombre text,
  metodo_pago text,
  total numeric(12,2) not null default 0,
  articulos jsonb not null default '[]',
  vendedor_nombre text,
  estado_credito text,
  transito_id text,
  created_at timestamptz default now()
);

alter table public.ruta_ventas add column if not exists estado_credito text;
alter table public.ruta_ventas add column if not exists transito_id text;
alter table public.ruta_ventas add column if not exists compra_id uuid;

alter table public.repartidores enable row level security;
alter table public.transito_efectivo enable row level security;
alter table public.cortes_contabilidad_gastos enable row level security;
alter table public.ruta_cargas enable row level security;
alter table public.ruta_ventas enable row level security;

drop policy if exists cxc_pagos_repartidores on public.repartidores;
create policy cxc_pagos_repartidores on public.repartidores
  for all to anon, authenticated using (true) with check (true);
drop policy if exists cxc_pagos_transito on public.transito_efectivo;
create policy cxc_pagos_transito on public.transito_efectivo
  for all to anon, authenticated using (true) with check (true);
drop policy if exists cxc_pagos_gastos on public.cortes_contabilidad_gastos;
create policy cxc_pagos_gastos on public.cortes_contabilidad_gastos
  for all to anon, authenticated using (true) with check (true);
drop policy if exists cxc_pagos_cargas on public.ruta_cargas;
create policy cxc_pagos_cargas on public.ruta_cargas
  for all to anon, authenticated using (true) with check (true);
drop policy if exists cxc_pagos_ventas on public.ruta_ventas;
create policy cxc_pagos_ventas on public.ruta_ventas
  for all to anon, authenticated using (true) with check (true);

grant select, insert, update, delete on public.repartidores to anon, authenticated;
grant select, insert, update, delete on public.transito_efectivo to anon, authenticated;
grant select, insert, update on public.cortes_contabilidad_gastos to anon, authenticated;
grant select, insert, update on public.ruta_cargas to anon, authenticated;
grant select, insert, update on public.ruta_ventas to anon, authenticated;

create or replace function public.ruta_cxc_codigo(p text) returns text
language sql immutable strict set search_path = public as $$
  with codigo as (select regexp_replace(translate(upper(trim(p)), 'ÁÉÍÓÚÜÑ', 'AEIOUUN'), '\s+', '_', 'g') c)
  select coalesce(
    ('{"CENTRAL":"MAIN","CENTRAL_ADMIN":"MAIN","ADMINISTRACION":"MAIN",
       "CEDIS_CENTRAL":"CEDIS","ALMACEN_CENTRAL":"CEDIS","ALMACEN":"CEDIS",
       "DEL_VALLE":"3B7","DELVALLE":"3B7","PUEBLO_NUEVO":"3B2","PUEBLONUEVO":"3B2",
       "PETROLEOS":"3B3","LOMAS_DOS":"3B5","LOMASDOS":"3B5","SOLIDARIDAD":"3B6",
       "BUENOS_AIRES":"3B9","BUENOSAIRES":"3B9","EL_MEZQUITE":"3B10","ELMEZQUITE":"3B10","MEZQUITE":"3B10",
       "FUSION":"FUSION","ABARROTES_FUSION":"FUSION"}'::jsonb)->>c,
    substring(c from '^(3B[0-9]+)'), c) from codigo;
$$;

-- Misma normalización de nombre que usa el POS (rutaTransito.resolverRepartidorId).
create or replace function public.ruta_cxc_norm_persona(p text) returns text
language sql immutable set search_path = public as $$
  select nullif(
    lower(regexp_replace(translate(upper(trim(coalesce(p, ''))), 'ÁÉÍÓÚÜÑ', 'AEIOUUN'), '\s+', ' ', 'g')),
    ''
  );
$$;

-- Camiones: el cobro atómico resuelve usuario POS → repartidor Panel RT.
create table if not exists public.ruta_camiones (
  id uuid primary key default gen_random_uuid(),
  codigo text not null,
  placa text,
  alias text,
  usuario_id text,
  repartidor_id text,
  activo boolean not null default true,
  notas text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
alter table public.ruta_camiones enable row level security;
drop policy if exists cxc_pagos_camiones on public.ruta_camiones;
create policy cxc_pagos_camiones on public.ruta_camiones
  for all to anon, authenticated using (true) with check (true);
grant select on public.ruta_camiones to anon, authenticated;

-- Resuelve repartidores.id igual que el JS del aviso/aprobación (id, nombre, UUID→camión).
create or replace function public.ruta_cxc_resolver_repartidor(
  p_vendedor_id text,
  p_vendedor_nombre text
) returns text
language plpgsql stable security invoker set search_path = public as $$
declare
  prefer text := regexp_replace(trim(coalesce(p_vendedor_id, '')), '^rt:', '', 'i');
  nom_norm text := public.ruta_cxc_norm_persona(p_vendedor_nombre);
  hit text;
  slug text;
  base text;
begin
  if prefer <> '' then
    select r.id into hit from public.repartidores r
      where r.id = prefer and r.activo is distinct from false limit 1;
    if hit is not null then return hit; end if;
    base := case when prefer ~* '^rep_' then substr(prefer, 5) else prefer end;
    slug := 'rep_' || left(regexp_replace(regexp_replace(lower(base), '[^a-z0-9]+', '_', 'g'), '^_|_$', '', 'g'), 40);
    if slug <> 'rep_' and slug is distinct from prefer then
      select r.id into hit from public.repartidores r
        where r.id = slug and r.activo is distinct from false limit 1;
      if hit is not null then return hit; end if;
    end if;
  end if;

  if nom_norm is not null then
    select r.id into hit from public.repartidores r
      where r.activo is distinct from false
        and (
          public.ruta_cxc_norm_persona(r.nombre) = nom_norm
          or public.ruta_cxc_norm_persona(r.nombre) like nom_norm || ' %'
          or nom_norm like public.ruta_cxc_norm_persona(r.nombre) || ' %'
        )
      order by
        (public.ruta_cxc_norm_persona(r.nombre) = nom_norm) desc,
        length(public.ruta_cxc_norm_persona(r.nombre)),
        r.id
      limit 1;
    if hit is not null then return hit; end if;
    slug := 'rep_' || left(regexp_replace(regexp_replace(nom_norm, '[^a-z0-9]+', '_', 'g'), '^_|_$', '', 'g'), 40);
    if slug <> 'rep_' then
      select r.id into hit from public.repartidores r
        where r.id = slug and r.activo is distinct from false limit 1;
      if hit is not null then return hit; end if;
    end if;
  end if;

  -- Usuario POS (uuid) → camión activo → recolector Panel RT.
  if prefer ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select r.id into hit
      from public.ruta_camiones c
      join public.repartidores r on r.id = c.repartidor_id
      where c.usuario_id = prefer
        and c.activo is distinct from false
        and r.activo is distinct from false
      order by c.codigo nulls last, c.id
      limit 1;
    if hit is not null then return hit; end if;
  end if;

  return null;
end;
$$;
revoke all on function public.ruta_cxc_resolver_repartidor(text, text) from public;
grant execute on function public.ruta_cxc_resolver_repartidor(text, text) to anon, authenticated;

-- Impide cargos nuevos duplicados sin borrar ni alterar duplicados históricos.
create or replace function public.evitar_cargo_ruta_duplicado() returns trigger
language plpgsql security invoker set search_path = public as $$
declare referencia text;
begin
  if NEW.tipo <> 'cargo' then return NEW; end if;
  referencia := case when NEW.venta_id is not null then 'venta:'||NEW.venta_id
    when NEW.carga_id like 'rec:%' then NEW.carga_id else null end;
  if referencia is null then return NEW; end if;
  perform pg_advisory_xact_lock(hashtextextended('cargo-ruta:'||referencia,0));
  if exists(select 1 from public.ruta_cxc_movimientos c where c.tipo='cargo'
    and (case when NEW.venta_id is not null then c.venta_id=NEW.venta_id else c.carga_id=NEW.carga_id end)) then
    raise exception 'Ya existe el cargo CxC de esta venta o ficha' using errcode='23505';
  end if;
  return NEW;
end;
$$;
drop trigger if exists evitar_cargo_ruta_duplicado on public.ruta_cxc_movimientos;
create trigger evitar_cargo_ruta_duplicado before insert on public.ruta_cxc_movimientos
  for each row execute function public.evitar_cargo_ruta_duplicado();

create or replace function public.pagar_creditos_ruta_atomico(
  p_solicitud uuid, p_ids uuid[], p_monto numeric, p_sucursal text, p_cajero text
) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  entrada jsonb;
  previo public.ruta_cxc_pagos_solicitudes%rowtype;
  cargo public.ruta_cxc_movimientos%rowtype;
  ficha public.transito_efectivo%rowtype;
  total numeric := 0;
  objetivo numeric;
  restante numeric;
  aplica numeric;
  parcial boolean;
  alguno_parcial boolean := false;
  suc text;
  suc_cargo text;
  folio text;
  etiqueta text;
  rec_id uuid;
  rep_id text;
  vendedor text;
  vendedor_nom text;
  gasto_id_nuevo uuid;
  transito_id_nuevo uuid;
  resultado jsonb;
  pagados jsonb := '[]'::jsonb;
  ahora timestamptz := now();
begin
  if p_solicitud is null or coalesce(cardinality(p_ids),0)=0 or nullif(trim(p_cajero),'') is null
     or nullif(trim(p_sucursal),'') is null then
    raise exception 'Solicitud de pago incompleta';
  end if;
  if cardinality(p_ids) <> (select count(distinct x) from unnest(p_ids) x) then
    raise exception 'Hay créditos repetidos';
  end if;
  suc := public.ruta_cxc_codigo(p_sucursal);
  entrada := jsonb_build_object('ids', (select jsonb_agg(x order by x) from unnest(p_ids) x),
    'monto',p_monto,'sucursal',suc,'cajero',p_cajero);
  -- Serializa reintentos de una misma solicitud, incluso si llegan al mismo tiempo.
  perform pg_advisory_xact_lock(hashtextextended(p_solicitud::text,0));
  select * into previo from public.ruta_cxc_pagos_solicitudes where id=p_solicitud;
  if found then
    if previo.entrada <> entrada then raise exception 'Solicitud reutilizada con datos diferentes'; end if;
    return previo.resultado;
  end if;
  -- Bloqueo en orden fijo: dos sesiones no pueden pagar el mismo saldo.
  perform id from public.ruta_cxc_movimientos where id=any(p_ids) order by id for update;
  if (select count(*) from public.ruta_cxc_movimientos where id=any(p_ids)) <> cardinality(p_ids) then
    raise exception 'Algún crédito ya no existe o no es accesible';
  end if;
  for cargo in select * from public.ruta_cxc_movimientos where id=any(p_ids) loop
    if cargo.tipo <> 'cargo' or cargo.pagado_at is not null
       or lower(coalesce(nullif(cargo.estatus,''),'pendiente')) not in ('pendiente','null') then
      raise exception 'Un crédito ya fue pagado o cambió. Actualiza la consulta';
    end if;
    suc_cargo := case when cargo.cliente_tipo='sucursal' then public.ruta_cxc_codigo(cargo.cliente_id) else suc end;
    if suc_cargo <> suc then raise exception 'Los créditos no pertenecen a la sucursal seleccionada'; end if;
    if (cargo.venta_id is not null or cargo.carga_id like 'rec:%') and
      (select count(*) from public.ruta_cxc_movimientos c where c.tipo='cargo'
       and coalesce(c.estatus,'pendiente')<>'anulado' and
       (case when cargo.venta_id is not null then c.venta_id=cargo.venta_id else c.carga_id=cargo.carga_id end))>1 then
      raise exception 'Hay cargos duplicados para este folio; requiere conciliación antes de cobrar';
    end if;
    total := total + cargo.monto;
  end loop;
  objetivo := round(coalesce(p_monto,total),2);
  if objetivo <= 0 or objetivo > total or objetivo::text='NaN' then raise exception 'Monto fuera del saldo disponible'; end if;
  restante := objetivo;
  for cargo in select * from public.ruta_cxc_movimientos where id=any(p_ids) order by created_at,id loop
    exit when restante <= 0;
    aplica := least(restante,cargo.monto);
    parcial := aplica < cargo.monto;
    alguno_parcial := alguno_parcial or parcial;
    folio := coalesce(cargo.folio_venta,cargo.venta_id,cargo.id::text);
    rec_id := null;
    if cargo.carga_id like 'rec:%' then
      rec_id := substring(cargo.carga_id from 5)::uuid;
    elsif cargo.notas ~ 'transito:[0-9a-fA-F-]{36}' then
      rec_id := substring(cargo.notas from 'transito:([0-9a-fA-F-]{36})')::uuid;
    end if;
    rep_id := null;
    if rec_id is not null then
      select * into ficha from public.transito_efectivo where id=rec_id for update;
      if not found or ficha.estatus <> 'Por Cobrar' or ficha.tipo_movimiento <> 'Entrega Crédito'
        or public.ruta_cxc_codigo(ficha.sucursal_origen) <> suc or ficha.monto <> cargo.monto then
        raise exception 'La ficha de Recolecciones cambió o su saldo no coincide; requiere conciliación';
      end if;
      rep_id := ficha.repartidor_id;
    else
      -- Misma resolución que el aviso/aprobación del POS (id, nombre, UUID→camión).
      -- Nunca usa el nombre del cajero que solicita el cobro.
      vendedor := null;
      vendedor_nom := null;
      select c.vendedor_id, c.vendedor_nombre into vendedor, vendedor_nom
        from public.ruta_cargas c where c.id::text = cargo.carga_id;
      if nullif(trim(coalesce(vendedor_nom, '')), '') is null and cargo.venta_id is not null then
        select v.vendedor_nombre into vendedor_nom
          from public.ruta_ventas v where v.id::text = cargo.venta_id;
      end if;
      rep_id := public.ruta_cxc_resolver_repartidor(
        vendedor,
        coalesce(nullif(trim(coalesce(vendedor_nom, '')), ''), cargo.usuario_nombre)
      );
      if rep_id is null then
        rep_id := public.ruta_cxc_resolver_repartidor(cargo.usuario_nombre, cargo.usuario_nombre);
      end if;
      if rep_id is null then
        raise exception 'No hay recolector válido para el vendedor del crédito %; revisa Panel RT y la carga', folio;
      end if;
    end if;
    etiqueta := case when rec_id is not null then 'CREDITO COBRADO' else 'credito liquidado' end
      || case when parcial then ' parcial' else '' end;
    insert into public.cortes_contabilidad_gastos
      (sucursal_id,modulo,categoria,subcategoria,comentario,monto,usuario_nombre,cerrado)
    values(suc,'abarrotes',case when rec_id is not null then 'CREDITO' else 'CREDITO RUTA' end,
      case when rec_id is not null then 'COBRADO' else 'LIQUIDADO' end,
      etiqueta||' · '||folio||' · '||p_cajero,aplica,p_cajero,false) returning id into gasto_id_nuevo;
    if rec_id is not null and not parcial then
      update public.transito_efectivo set estatus='En Tránsito',tipo_movimiento='Cobro Crédito',
        cajero_nombre=p_cajero,descripcion_gasto='Crédito cobrado',usuario_liquida='No Leído',fecha_hora=ahora
        where id=rec_id returning id into transito_id_nuevo;
      if not found then raise exception 'No se pudo actualizar la ficha'; end if;
    else
      insert into public.transito_efectivo
        (sucursal_origen,repartidor_id,cajero_nombre,monto,num_traspaso,foto_url,estatus,tipo_movimiento,descripcion_gasto,fecha_hora,usuario_liquida)
      values(suc,rep_id,p_cajero,aplica,'CXC-'||gen_random_uuid()::text,
        etiqueta||' · '||folio,'En Tránsito','Venta Ruta','Crédito ruta cobrado',ahora,'No Leído')
      returning id into transito_id_nuevo;
      if rec_id is not null then
        update public.transito_efectivo set monto=cargo.monto-aplica where id=rec_id;
        if not found then raise exception 'No se pudo actualizar el remanente de la ficha'; end if;
      end if;
    end if;
    if parcial then
      update public.ruta_cxc_movimientos set monto=cargo.monto-aplica,
        notas=coalesce(cargo.notas,'')||' · abono parcial '||aplica::text where id=cargo.id;
    else
      update public.ruta_cxc_movimientos set estatus='pagado',pagado_por=p_cajero,pagado_at=ahora,gasto_id=gasto_id_nuevo where id=cargo.id;
    end if;
    if not found then raise exception 'No se pudo actualizar el cargo'; end if;
    insert into public.ruta_cxc_movimientos
      (cliente_tipo,cliente_id,cliente_nombre,tipo,monto,saldo_despues,venta_id,carga_id,folio_venta,
       metodo_pago,estatus,notas,usuario_nombre,pagado_por,pagado_at,gasto_id,cargo_id)
    values(cargo.cliente_tipo,cargo.cliente_id,cargo.cliente_nombre,'abono',aplica,
      coalesce((select sum(monto) from public.ruta_cxc_movimientos
        where cliente_tipo=cargo.cliente_tipo and
        (case when cliente_tipo='sucursal' then public.ruta_cxc_codigo(cliente_id) else cliente_id end)=
        (case when cargo.cliente_tipo='sucursal' then public.ruta_cxc_codigo(cargo.cliente_id) else cargo.cliente_id end)
        and tipo='cargo' and pagado_at is null and lower(coalesce(nullif(estatus,''),'pendiente')) in ('pendiente','null')),0),
      cargo.venta_id,cargo.carga_id,cargo.folio_venta,'efectivo','pagado',
      'Pago cajero · '||etiqueta||' · '||folio,p_cajero,p_cajero,ahora,gasto_id_nuevo,cargo.id);
    if not parcial and cargo.venta_id is not null and rec_id is null then
      update public.ruta_ventas set estado_credito='pagado',transito_id=transito_id_nuevo::text where id::text=cargo.venta_id;
      if not found then raise exception 'No se encontró la venta vinculada al crédito'; end if;
    end if;
    pagados := pagados || jsonb_build_array(jsonb_build_object('cargoId',cargo.id,'gastoId',gasto_id_nuevo,
      'transitoId',transito_id_nuevo,'monto',aplica,'parcial',parcial,'desdeRecoleccion',rec_id is not null));
    restante := restante-aplica;
  end loop;
  resultado := jsonb_build_object('ok',true,'pagados',pagados,'cajero',p_cajero,'montoPagado',objetivo,
    'parcial',alguno_parcial or objetivo<total);
  insert into public.ruta_cxc_pagos_solicitudes(id,entrada,resultado) values(p_solicitud,entrada,resultado);
  return resultado;
end;
$$;

-- Misma tienda en todas: Fusión/FUSIÓN/Del Valle/… pasan al código canónico (FUSION, 3B7, …).
update public.ruta_cxc_movimientos
set cliente_id = public.ruta_cxc_codigo(cliente_id)
where cliente_tipo = 'sucursal'
  and nullif(trim(cliente_id), '') is not null
  and public.ruta_cxc_codigo(cliente_id) in (
    'FUSION','MAIN','CEDIS','3B2','3B3','3B5','3B6','3B7','3B9','3B10'
  )
  and cliente_id is distinct from public.ruta_cxc_codigo(cliente_id);

do $$
begin
  if to_regclass('public.transito_efectivo') is not null then
    update public.transito_efectivo
    set sucursal_origen = public.ruta_cxc_codigo(sucursal_origen)
    where nullif(trim(sucursal_origen), '') is not null
      and public.ruta_cxc_codigo(sucursal_origen) in (
        'FUSION','MAIN','CEDIS','3B2','3B3','3B5','3B6','3B7','3B9','3B10'
      )
      and sucursal_origen is distinct from public.ruta_cxc_codigo(sucursal_origen);
  end if;
end $$;
revoke all on function public.pagar_creditos_ruta_atomico(uuid,uuid[],numeric,text,text) from public;
grant execute on function public.pagar_creditos_ruta_atomico(uuid,uuid[],numeric,text,text) to anon, authenticated;
do $$
begin
  perform pg_notify('pgrst', 'reload schema');
exception when others then
  raise notice 'reload schema: %', sqlerrm;
end $$;

-- Resultado visible abajo en el SQL Editor (no uses Table Editor para esto).
-- Deben salir 4 tablas + la función de cobro. Si falta alguna, vuelve a Run.
select 'tabla'::text as tipo, c.relname as nombre
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind = 'r'
  and c.relname in (
    'transito_efectivo',
    'ruta_cxc_movimientos',
    'ruta_cxc_pagos_solicitudes',
    'ruta_camiones'
  )
union all
select 'funcion', p.proname
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'pagar_creditos_ruta_atomico',
    'ruta_cxc_resolver_repartidor'
  )
order by 1, 2;
