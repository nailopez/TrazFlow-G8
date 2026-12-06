-- Inicio (Centro de control): series que se reconstruyen con fechas que ya se guardan.
-- Solo lectura. SECURITY INVOKER: la RLS de dispatch_orders sigue aplicando, y además se
-- exige rol logística y MFA, como en erp_integration_summary.
--
-- Órdenes en tránsito un día D (día operativo de Argentina): confirmadas antes del cierre
-- de D que todavía no se cerraron a esa hora.
--   * status = 'confirmed' → sigue en tránsito.
--   * delivered / delivered_with_discrepancy → se cierran en delivered_at.
--   * received / received_with_discrepancy (estados legados, migrados en el flujo del
--     chofer) → se cierran en received_at si no hay delivered_at.
--   * Cualquier orden cerrada sin fecha de cierre se excluye: no se puede ubicar en el
--     tiempo y, si se contara, quedaría "en tránsito" para siempre.
-- El enum order_status no tiene estados de anulación ni devolución.

create function public.dashboard_in_transit_series(p_days integer default 30)
returns table (day date, in_transit bigint)
language plpgsql stable security invoker set search_path = '' as $$
declare
  v_company uuid := public.auth_company_id();
  v_days integer := least(greatest(coalesce(p_days, 30), 1), 90);
  v_today date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
begin
  if current_setting('role', true) = 'authenticated'
     and not (select public.mfa_assurance_satisfied()) then
    raise exception 'Se requiere completar la verificación MFA' using errcode = '42501';
  end if;
  if auth.uid() is null or v_company is null or public.auth_role() is distinct from 'logistics_manager' then
    raise exception 'Solo logística puede consultar el centro de control.' using errcode = '42501';
  end if;

  return query
  with days as (
    select d::date as day,
      -- Cierre del día en Argentina; para hoy, el momento actual.
      least(((d::date + 1)::timestamp at time zone 'America/Argentina/Buenos_Aires'), now()) as cutoff
    from generate_series(v_today - (v_days - 1), v_today, interval '1 day') d
  ), orders as (
    select o.confirmed_at,
      o.status,
      case
        when o.status in ('delivered', 'delivered_with_discrepancy') then o.delivered_at
        when o.status in ('received', 'received_with_discrepancy') then coalesce(o.delivered_at, o.received_at)
      end as closed_at
    from public.dispatch_orders o
    where o.company_id = v_company
      and o.confirmed_at is not null
      and o.status in ('confirmed', 'delivered', 'delivered_with_discrepancy', 'received', 'received_with_discrepancy')
  )
  select days.day,
    count(orders.confirmed_at) filter (
      where orders.status = 'confirmed' or (orders.closed_at is not null and orders.closed_at >= days.cutoff)
    )
  from days
  left join orders on orders.confirmed_at < days.cutoff
  group by days.day
  order by days.day;
end;
$$;

-- Exactitud de despacho: de las órdenes entregadas en los últimos p_days días, cuántas
-- llegaron sin diferencias (delivered) sobre el total (delivered + delivered_with_discrepancy).
create function public.dashboard_dispatch_accuracy(p_days integer default 30)
returns table (clean bigint, total bigint)
language plpgsql stable security invoker set search_path = '' as $$
declare
  v_company uuid := public.auth_company_id();
  v_days integer := least(greatest(coalesce(p_days, 30), 1), 90);
begin
  if current_setting('role', true) = 'authenticated'
     and not (select public.mfa_assurance_satisfied()) then
    raise exception 'Se requiere completar la verificación MFA' using errcode = '42501';
  end if;
  if auth.uid() is null or v_company is null or public.auth_role() is distinct from 'logistics_manager' then
    raise exception 'Solo logística puede consultar el centro de control.' using errcode = '42501';
  end if;

  return query
  select count(*) filter (where o.status = 'delivered'), count(*)
  from public.dispatch_orders o
  where o.company_id = v_company
    and o.status in ('delivered', 'delivered_with_discrepancy')
    and o.delivered_at is not null
    and o.delivered_at >= now() - make_interval(days => v_days);
end;
$$;

revoke all on function public.dashboard_in_transit_series(integer) from public, anon;
revoke all on function public.dashboard_dispatch_accuracy(integer) from public, anon;
grant execute on function public.dashboard_in_transit_series(integer) to authenticated;
grant execute on function public.dashboard_dispatch_accuracy(integer) to authenticated;
