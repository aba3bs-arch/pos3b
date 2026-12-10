-- Reparación 2026-12-10:
-- 1) PAG-20261209-89HR ($7558) se cargó por error en MAIN; pertenecía a 3B2
--    (caja chica anterior de Corte Abarrotes 3B2 = -7558).
-- 2) PAG-20261107-7GYX ($3300) abierto en CEDIS: no se realizan pagarés en CEDIS/MAIN.

-- Reasignar MAIN → 3B2
update public.pagares
set
  sucursal_id = '3B2',
  texto = replace(coalesce(texto, ''), 'sucursal MAIN', 'sucursal 3B2'),
  notas = trim(both E'\n' from concat_ws(E'\n',
    nullif(btrim(coalesce(notas, '')), ''),
    'Corregido 2026-12-10: sucursal_id MAIN→3B2 (cargado por error en MAIN; caja chica 3B2 = -7558).'
  ))
where folio = 'PAG-20261209-89HR'
  and upper(coalesce(sucursal_id, '')) = 'MAIN'
  and lower(coalesce(estado, '')) = 'abierto';

-- Cancelar pagaré abierto en CEDIS
update public.pagares
set
  estado = 'cancelado',
  saldo = 0,
  rc_monto = 0,
  notas = trim(both E'\n' from concat_ws(E'\n',
    nullif(btrim(coalesce(notas, '')), ''),
    'Cancelado/rechazado por sistema · no se realizan pagarés en CEDIS/MAIN.'
  ))
where folio = 'PAG-20261107-7GYX'
  and upper(coalesce(sucursal_id, '')) = 'CEDIS'
  and lower(coalesce(estado, '')) = 'abierto';

-- Verificación:
-- select folio, sucursal_id, monto, saldo, estado
-- from public.pagares
-- where folio in ('PAG-20261209-89HR', 'PAG-20261107-7GYX');
