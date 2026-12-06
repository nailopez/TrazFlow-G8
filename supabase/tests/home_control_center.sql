-- Inicio (Centro de control): series de órdenes en tránsito, exactitud de despacho y snapshots diarios.
-- Ejecutar con npm run test:sql sobre la base local migrada. Todo se revierte al final.
--
-- Cubre: cálculo de en tránsito por día (incluye exclusión de órdenes cerradas sin fecha de cierre
-- y estados legados received*), exactitud de 30 días, aislamiento por empresa, rechazo a depósito,
-- chofer y anon, upsert idempotente del snapshot, validación de valores y RLS de la tabla.
begin;

create or replace function pg_temp.assert_true(condition boolean, message text)
returns void language plpgsql as $$
begin
  if condition is not true then raise exception 'INICIO: %', message; end if;
end;
$$;

create or replace function pg_temp.as_user(p_user uuid)
returns void language sql as $$
  select set_config('request.jwt.claims',
    jsonb_build_object('role', 'authenticated', 'sub', p_user::text, 'aal', 'aal1')::text, true);
$$;

create or replace function pg_temp.assert_raises(p_sql text, p_state text, message text)
returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'INICIO: % (no falló)', message;
exception when others then
  if sqlstate <> p_state then
    raise exception 'INICIO: % (esperaba %, obtuvo %: %)', message, p_state, sqlstate, sqlerrm;
  end if;
end;
$$;

/* ---------- Fixtures ---------- */

insert into auth.users (id, email) values
  ('c0100000-0000-0000-0000-000000000001', 'inicio-manager-a@test.local'),
  ('c0100000-0000-0000-0000-000000000002', 'inicio-warehouse-a@test.local'),
  ('c0100000-0000-0000-0000-000000000003', 'inicio-driver-a@test.local'),
  ('c0100000-0000-0000-0000-000000000004', 'inicio-manager-b@test.local'),
  ('c0100000-0000-0000-0000-000000000005', 'inicio-manager-mfa@test.local');
-- Logística con TOTP verificado: con AAL1 se rechaza, con AAL2 pasa.
insert into auth.mfa_factors (id, user_id, factor_type, status, created_at, updated_at) values
  ('c0500000-0000-0000-0000-000000000001', 'c0100000-0000-0000-0000-000000000005', 'totp', 'verified', now(), now());
insert into companies (id, name) values
  ('c0200000-0000-0000-0000-000000000001', 'Inicio Company A'),
  ('c0200000-0000-0000-0000-000000000002', 'Inicio Company B');
insert into users (id, company_id, name, email, role) values
  ('c0100000-0000-0000-0000-000000000005', 'c0200000-0000-0000-0000-000000000001', 'Logística MFA', 'inicio-manager-mfa@test.local', 'logistics_manager'),
  ('c0100000-0000-0000-0000-000000000001', 'c0200000-0000-0000-0000-000000000001', 'Logística A', 'inicio-manager-a@test.local', 'logistics_manager'),
  ('c0100000-0000-0000-0000-000000000002', 'c0200000-0000-0000-0000-000000000001', 'Depósito A', 'inicio-warehouse-a@test.local', 'warehouse_operator'),
  ('c0100000-0000-0000-0000-000000000003', 'c0200000-0000-0000-0000-000000000001', 'Chofer A', 'inicio-driver-a@test.local', 'driver_operator'),
  ('c0100000-0000-0000-0000-000000000004', 'c0200000-0000-0000-0000-000000000002', 'Logística B', 'inicio-manager-b@test.local', 'logistics_manager');
insert into distributors (id, company_id, name) values
  ('c0300000-0000-0000-0000-000000000001', 'c0200000-0000-0000-0000-000000000001', 'Distribuidora A'),
  ('c0300000-0000-0000-0000-000000000002', 'c0200000-0000-0000-0000-000000000002', 'Distribuidora B');

-- Todas las fechas son relativas a now(): la misma hora del día cae en el día operativo -N.
insert into dispatch_orders (id, company_id, distributor_id, created_by, status, confirmed_at, delivered_at, received_at, estimated_dispatch_date) values
  -- 1: en tránsito desde hace 5 días.
  ('c0400000-0000-0000-0000-000000000001', 'c0200000-0000-0000-0000-000000000001', 'c0300000-0000-0000-0000-000000000001', 'c0100000-0000-0000-0000-000000000001',
    'confirmed', now() - interval '5 days', null, null, current_date),
  -- 2: confirmada hace 10 días, entregada sin diferencias hace 3.
  ('c0400000-0000-0000-0000-000000000002', 'c0200000-0000-0000-0000-000000000001', 'c0300000-0000-0000-0000-000000000001', 'c0100000-0000-0000-0000-000000000001',
    'delivered', now() - interval '10 days', now() - interval '3 days', null, current_date),
  -- 3: confirmada hace 8 días, entregada con diferencia hace 1.
  ('c0400000-0000-0000-0000-000000000003', 'c0200000-0000-0000-0000-000000000001', 'c0300000-0000-0000-0000-000000000001', 'c0100000-0000-0000-0000-000000000001',
    'delivered_with_discrepancy', now() - interval '8 days', now() - interval '1 day', null, current_date),
  -- 4: entregada pero sin fecha de entrega: nunca cuenta como en tránsito ni en la exactitud.
  ('c0400000-0000-0000-0000-000000000004', 'c0200000-0000-0000-0000-000000000001', 'c0300000-0000-0000-0000-000000000001', 'c0100000-0000-0000-0000-000000000001',
    'delivered', now() - interval '6 days', null, null, current_date),
  -- 5: estado legado received, cerrado por received_at hace 2 días.
  ('c0400000-0000-0000-0000-000000000005', 'c0200000-0000-0000-0000-000000000001', 'c0300000-0000-0000-0000-000000000001', 'c0100000-0000-0000-0000-000000000001',
    'received', now() - interval '7 days', null, now() - interval '2 days', current_date),
  -- 6: pendiente, sin confirmar.
  ('c0400000-0000-0000-0000-000000000006', 'c0200000-0000-0000-0000-000000000001', 'c0300000-0000-0000-0000-000000000001', 'c0100000-0000-0000-0000-000000000001',
    'draft', null, null, null, current_date),
  -- 7: entregada hace 40 días: fuera de la ventana de exactitud y de la serie.
  ('c0400000-0000-0000-0000-000000000007', 'c0200000-0000-0000-0000-000000000001', 'c0300000-0000-0000-0000-000000000001', 'c0100000-0000-0000-0000-000000000001',
    'delivered', now() - interval '45 days', now() - interval '40 days', null, current_date),
  -- 8: otra empresa, en tránsito.
  ('c0400000-0000-0000-0000-000000000008', 'c0200000-0000-0000-0000-000000000002', 'c0300000-0000-0000-0000-000000000002', 'c0100000-0000-0000-0000-000000000004',
    'confirmed', now() - interval '2 days', null, null, current_date);

/* ---------- En tránsito y exactitud (logística A) ---------- */

set local role authenticated;
select pg_temp.as_user('c0100000-0000-0000-0000-000000000001');

create temp table series_a on commit drop as select * from public.dashboard_in_transit_series(30);
select pg_temp.assert_true((select count(*) = 30 from series_a), 'la serie tiene un punto por día');
select pg_temp.assert_true(
  (select max(day) = (now() at time zone 'America/Argentina/Buenos_Aires')::date from series_a), 'la serie termina hoy (Argentina)');
select pg_temp.assert_true((select in_transit = 1 from series_a order by day desc limit 1), 'hoy solo la orden confirmada');
select pg_temp.assert_true(
  (select in_transit = 4 from series_a where day = (now() at time zone 'America/Argentina/Buenos_Aires')::date - 4),
  'hace 4 días: confirmada, entregada, entregada con diferencia y legado received');
select pg_temp.assert_true(
  (select in_transit = 3 from series_a where day = (now() at time zone 'America/Argentina/Buenos_Aires')::date - 6),
  'hace 6 días: excluye la entregada sin fecha y la confirmada después');
select pg_temp.assert_true(
  (select in_transit = 2 from series_a where day = (now() at time zone 'America/Argentina/Buenos_Aires')::date - 2),
  'hace 2 días: el legado received ya cerró ese día');
select pg_temp.assert_true(
  (select in_transit = 0 from series_a where day = (now() at time zone 'America/Argentina/Buenos_Aires')::date - 29),
  'hace 29 días no había nada en tránsito');
select pg_temp.assert_true((select count(*) = 1 from public.dashboard_in_transit_series(1)), 'p_days se respeta');
select pg_temp.assert_true((select count(*) = 90 from public.dashboard_in_transit_series(500)), 'p_days se limita a 90');
select pg_temp.assert_true((select count(*) = 1 from public.dashboard_in_transit_series(-3)), 'p_days negativo usa 1');

select pg_temp.assert_true(
  (select clean = 1 and total = 2 from public.dashboard_dispatch_accuracy(30)),
  'exactitud: 1 de 2 entregas de los últimos 30 días');

/* ---------- Aislamiento y permisos ---------- */

select pg_temp.as_user('c0100000-0000-0000-0000-000000000004');
select pg_temp.assert_true(
  (select in_transit = 1 from public.dashboard_in_transit_series(30) order by day desc limit 1), 'logística B solo ve su orden');
select pg_temp.assert_true(
  (select clean = 0 and total = 0 from public.dashboard_dispatch_accuracy(30)), 'logística B sin entregas');

select pg_temp.as_user('c0100000-0000-0000-0000-000000000002');
select pg_temp.assert_raises($q$select * from public.dashboard_in_transit_series(30)$q$, '42501', 'depósito no consulta la serie');
select pg_temp.assert_raises($q$select * from public.dashboard_dispatch_accuracy(30)$q$, '42501', 'depósito no consulta la exactitud');
select pg_temp.assert_raises($q$select public.record_dashboard_snapshot(1, 1)$q$, '42501', 'depósito no registra snapshots');

select pg_temp.as_user('c0100000-0000-0000-0000-000000000003');
select pg_temp.assert_raises($q$select * from public.dashboard_in_transit_series(30)$q$, '42501', 'chofer no consulta la serie');
select pg_temp.assert_raises($q$select public.record_dashboard_snapshot(1, 1)$q$, '42501', 'chofer no registra snapshots');

-- MFA pendiente (factor verificado, sesión AAL1): se rechaza todo.
select pg_temp.as_user('c0100000-0000-0000-0000-000000000005');
select pg_temp.assert_raises($q$select * from public.dashboard_in_transit_series(30)$q$, '42501', 'MFA pendiente no consulta la serie');
select pg_temp.assert_raises($q$select * from public.dashboard_dispatch_accuracy(30)$q$, '42501', 'MFA pendiente no consulta la exactitud');
select pg_temp.assert_raises($q$select public.record_dashboard_snapshot(1, 1)$q$, '42501', 'MFA pendiente no registra snapshots');
select pg_temp.assert_true((select count(*) = 0 from public.dashboard_daily_snapshots), 'MFA pendiente no lee snapshots');
-- Con AAL2, la misma persona sí consulta.
select set_config('request.jwt.claims',
  '{"role":"authenticated","sub":"c0100000-0000-0000-0000-000000000005","aal":"aal2"}', true);
select pg_temp.assert_true(
  (select in_transit = 1 from public.dashboard_in_transit_series(30) order by day desc limit 1), 'con AAL2 consulta la serie');

reset role;
set local role anon;
select pg_temp.assert_raises($q$select * from public.dashboard_in_transit_series(30)$q$, '42501', 'anon no ejecuta la serie');
select pg_temp.assert_raises($q$select * from public.dashboard_dispatch_accuracy(30)$q$, '42501', 'anon no ejecuta la exactitud');
select pg_temp.assert_raises($q$select public.record_dashboard_snapshot(1, 1)$q$, '42501', 'anon no registra snapshots');
select pg_temp.assert_raises($q$select * from public.dashboard_daily_snapshots$q$, '42501', 'anon no lee snapshots');
reset role;

/* ---------- Snapshots ---------- */

set local role authenticated;
select pg_temp.as_user('c0100000-0000-0000-0000-000000000001');
select public.record_dashboard_snapshot(5, 3);
select public.record_dashboard_snapshot(6, 2);
select pg_temp.assert_true(
  (select count(*) = 1 and min(critical_alerts) = 6 and min(stale_pallets) = 2
     and min(day) = (now() at time zone 'America/Argentina/Buenos_Aires')::date
   from public.dashboard_daily_snapshots),
  'una fila por día; la segunda llamada actualiza');
select pg_temp.assert_raises($q$select public.record_dashboard_snapshot(-1, 0)$q$, '22023', 'no acepta negativos');
select pg_temp.assert_raises($q$select public.record_dashboard_snapshot(null, 0)$q$, '22023', 'no acepta nulos');
select pg_temp.assert_raises(
  $q$insert into public.dashboard_daily_snapshots (company_id, day, critical_alerts, stale_pallets)
     values ('c0200000-0000-0000-0000-000000000001', current_date - 1, 99, 99)$q$,
  '42501', 'no se inserta directo en la tabla');
select pg_temp.assert_raises(
  $q$update public.dashboard_daily_snapshots set critical_alerts = 0$q$, '42501', 'no se actualiza directo en la tabla');

select pg_temp.as_user('c0100000-0000-0000-0000-000000000004');
select pg_temp.assert_true((select count(*) = 0 from public.dashboard_daily_snapshots), 'logística B no ve los snapshots de A');
select public.record_dashboard_snapshot(1, 1);
select pg_temp.assert_true((select count(*) = 1 from public.dashboard_daily_snapshots), 'logística B ve solo el suyo');

select pg_temp.as_user('c0100000-0000-0000-0000-000000000002');
select pg_temp.assert_true((select count(*) = 0 from public.dashboard_daily_snapshots), 'depósito no lee snapshots');

reset role;
select pg_temp.assert_true(
  (select count(*) = 2 from public.dashboard_daily_snapshots
   where company_id in ('c0200000-0000-0000-0000-000000000001', 'c0200000-0000-0000-0000-000000000002')),
  'quedan dos filas, una por empresa');

rollback;
