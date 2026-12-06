-- Planificación de viajes: unassign_order_driver (Deshacer una asignación de chofer).
-- Ejecutar con npm run test:sql sobre la base local migrada. Todo se revierte al final.
--
-- Cubre: logística quita el chofer de una orden que no salió; no pisa un cambio de otro (chofer distinto);
-- no toca órdenes despachadas ni de otra empresa; rechaza depósito, chofer, anon y MFA pendiente (AAL1 con
-- factor verificado), y acepta AAL2.
begin;

create or replace function pg_temp.assert_true(condition boolean, message text)
returns void language plpgsql as $$
begin
  if condition is not true then raise exception 'VIAJES: %', message; end if;
end;
$$;

create or replace function pg_temp.as_user(p_user uuid, p_aal text default 'aal1')
returns void language sql as $$
  select set_config('request.jwt.claims',
    jsonb_build_object('role', 'authenticated', 'sub', p_user::text, 'aal', p_aal)::text, true);
$$;

create or replace function pg_temp.assert_raises(p_sql text, p_state text, message text)
returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'VIAJES: % (no falló)', message;
exception when others then
  if sqlstate <> p_state then
    raise exception 'VIAJES: % (esperaba %, obtuvo %: %)', message, p_state, sqlstate, sqlerrm;
  end if;
end;
$$;

/* ---------- Fixtures ---------- */

insert into auth.users (id, email) values
  ('c7100000-0000-0000-0000-000000000001', 'viajes-manager-a@test.local'),
  ('c7100000-0000-0000-0000-000000000002', 'viajes-warehouse-a@test.local'),
  ('c7100000-0000-0000-0000-000000000003', 'viajes-driver-a@test.local'),
  ('c7100000-0000-0000-0000-000000000004', 'viajes-driver-a2@test.local'),
  ('c7100000-0000-0000-0000-000000000005', 'viajes-manager-b@test.local'),
  ('c7100000-0000-0000-0000-000000000006', 'viajes-manager-mfa@test.local'),
  ('c7100000-0000-0000-0000-000000000007', 'viajes-driver-b@test.local');
insert into auth.mfa_factors (id, user_id, factor_type, status, created_at, updated_at) values
  ('c7500000-0000-0000-0000-000000000001', 'c7100000-0000-0000-0000-000000000006', 'totp', 'verified', now(), now());
insert into companies (id, name) values
  ('c7200000-0000-0000-0000-000000000001', 'Viajes Company A'),
  ('c7200000-0000-0000-0000-000000000002', 'Viajes Company B');
insert into users (id, company_id, name, email, role) values
  ('c7100000-0000-0000-0000-000000000001', 'c7200000-0000-0000-0000-000000000001', 'Logística A', 'viajes-manager-a@test.local', 'logistics_manager'),
  ('c7100000-0000-0000-0000-000000000002', 'c7200000-0000-0000-0000-000000000001', 'Depósito A', 'viajes-warehouse-a@test.local', 'warehouse_operator'),
  ('c7100000-0000-0000-0000-000000000003', 'c7200000-0000-0000-0000-000000000001', 'Chofer A', 'viajes-driver-a@test.local', 'driver_operator'),
  ('c7100000-0000-0000-0000-000000000004', 'c7200000-0000-0000-0000-000000000001', 'Chofer A2', 'viajes-driver-a2@test.local', 'driver_operator'),
  ('c7100000-0000-0000-0000-000000000005', 'c7200000-0000-0000-0000-000000000002', 'Logística B', 'viajes-manager-b@test.local', 'logistics_manager'),
  ('c7100000-0000-0000-0000-000000000006', 'c7200000-0000-0000-0000-000000000001', 'Logística MFA', 'viajes-manager-mfa@test.local', 'logistics_manager'),
  ('c7100000-0000-0000-0000-000000000007', 'c7200000-0000-0000-0000-000000000002', 'Chofer B', 'viajes-driver-b@test.local', 'driver_operator');
insert into distributors (id, company_id, name) values
  ('c7300000-0000-0000-0000-000000000001', 'c7200000-0000-0000-0000-000000000001', 'Distribuidora A'),
  ('c7300000-0000-0000-0000-000000000002', 'c7200000-0000-0000-0000-000000000002', 'Distribuidora B');
insert into dispatch_orders (id, company_id, distributor_id, created_by, status, driver_id, confirmed_at, estimated_dispatch_date) values
  -- 1, 2 y 5: pendientes de salir con Chofer A. 3: ya despachada. 4: de otra empresa.
  ('c7400000-0000-0000-0000-000000000001', 'c7200000-0000-0000-0000-000000000001', 'c7300000-0000-0000-0000-000000000001', 'c7100000-0000-0000-0000-000000000001', 'draft', 'c7100000-0000-0000-0000-000000000003', null, current_date),
  ('c7400000-0000-0000-0000-000000000002', 'c7200000-0000-0000-0000-000000000001', 'c7300000-0000-0000-0000-000000000001', 'c7100000-0000-0000-0000-000000000001', 'has_discrepancy', 'c7100000-0000-0000-0000-000000000003', null, current_date),
  ('c7400000-0000-0000-0000-000000000003', 'c7200000-0000-0000-0000-000000000001', 'c7300000-0000-0000-0000-000000000001', 'c7100000-0000-0000-0000-000000000001', 'confirmed', 'c7100000-0000-0000-0000-000000000003', now(), current_date),
  ('c7400000-0000-0000-0000-000000000004', 'c7200000-0000-0000-0000-000000000002', 'c7300000-0000-0000-0000-000000000002', 'c7100000-0000-0000-0000-000000000005', 'draft', 'c7100000-0000-0000-0000-000000000007', null, current_date),
  ('c7400000-0000-0000-0000-000000000005', 'c7200000-0000-0000-0000-000000000001', 'c7300000-0000-0000-0000-000000000001', 'c7100000-0000-0000-0000-000000000001', 'validating', 'c7100000-0000-0000-0000-000000000003', null, current_date);

/* ---------- Roles sin permiso ---------- */

set local role authenticated;
select pg_temp.as_user('c7100000-0000-0000-0000-000000000002');
select pg_temp.assert_raises($q$select public.unassign_order_driver('c7400000-0000-0000-0000-000000000001', 'c7100000-0000-0000-0000-000000000003')$q$, '42501', 'depósito no quita choferes');
select pg_temp.as_user('c7100000-0000-0000-0000-000000000003');
select pg_temp.assert_raises($q$select public.unassign_order_driver('c7400000-0000-0000-0000-000000000001', 'c7100000-0000-0000-0000-000000000003')$q$, '42501', 'el chofer no se quita órdenes');
select pg_temp.as_user('c7100000-0000-0000-0000-000000000006');
select pg_temp.assert_raises($q$select public.unassign_order_driver('c7400000-0000-0000-0000-000000000001', 'c7100000-0000-0000-0000-000000000003')$q$, '42501', 'MFA pendiente no quita choferes');
reset role;
set local role anon;
select pg_temp.assert_raises($q$select public.unassign_order_driver('c7400000-0000-0000-0000-000000000001', 'c7100000-0000-0000-0000-000000000003')$q$, '42501', 'anon no ejecuta la función');
reset role;
select pg_temp.assert_true(
  (select driver_id from dispatch_orders where id = 'c7400000-0000-0000-0000-000000000001') = 'c7100000-0000-0000-0000-000000000003',
  'los rechazos no cambian la orden');

/* ---------- Logística ---------- */

set local role authenticated;
select pg_temp.as_user('c7100000-0000-0000-0000-000000000001');
select public.unassign_order_driver('c7400000-0000-0000-0000-000000000001', 'c7100000-0000-0000-0000-000000000003');
select public.unassign_order_driver('c7400000-0000-0000-0000-000000000002', 'c7100000-0000-0000-0000-000000000003');
select pg_temp.assert_raises($q$select public.unassign_order_driver('c7400000-0000-0000-0000-000000000001', 'c7100000-0000-0000-0000-000000000003')$q$, 'P3903', 'una orden ya sin chofer no se vuelve a desasignar');
select pg_temp.assert_raises($q$select public.unassign_order_driver('c7400000-0000-0000-0000-000000000005', 'c7100000-0000-0000-0000-000000000004')$q$, 'P3903', 'no pisa la orden si tiene otro chofer');
select pg_temp.assert_raises($q$select public.unassign_order_driver('c7400000-0000-0000-0000-000000000003', 'c7100000-0000-0000-0000-000000000003')$q$, 'P3903', 'no quita el chofer de una orden despachada');
select pg_temp.assert_raises($q$select public.unassign_order_driver('c7400000-0000-0000-0000-000000000004', 'c7100000-0000-0000-0000-000000000007')$q$, 'P3903', 'no toca órdenes de otra empresa');

-- Con MFA completo (AAL2) sí puede.
select pg_temp.as_user('c7100000-0000-0000-0000-000000000006', 'aal2');
select public.unassign_order_driver('c7400000-0000-0000-0000-000000000005', 'c7100000-0000-0000-0000-000000000003');
reset role;

select pg_temp.assert_true(
  (select count(*) from dispatch_orders where id in ('c7400000-0000-0000-0000-000000000001', 'c7400000-0000-0000-0000-000000000002', 'c7400000-0000-0000-0000-000000000005') and driver_id is null) = 3,
  'las órdenes pendientes quedan sin chofer');
select pg_temp.assert_true(
  (select driver_id from dispatch_orders where id = 'c7400000-0000-0000-0000-000000000003') = 'c7100000-0000-0000-0000-000000000003',
  'la orden despachada conserva su chofer');
select pg_temp.assert_true(
  (select driver_id from dispatch_orders where id = 'c7400000-0000-0000-0000-000000000004') = 'c7100000-0000-0000-0000-000000000007',
  'la orden de otra empresa conserva su chofer');

rollback;
