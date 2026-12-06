-- Inicio (Centro de control): historial diario de cifras que no se pueden reconstruir hacia atrás.
-- Las alertas críticas dependen de saldos que solo guardan el valor actual (stock de
-- distribuidoras, contenidos de pallets), y la mercadería inmovilizada depende del estado de
-- cada pallet en cada día. Se guarda una fila por empresa y día, al abrir Inicio.
-- La serie arranca vacía; los días en que nadie de logística entra quedan sin dato.

create table public.dashboard_daily_snapshots (
  company_id uuid not null references public.companies(id) on delete cascade,
  day date not null,
  critical_alerts integer not null check (critical_alerts >= 0),
  stale_pallets integer not null check (stale_pallets >= 0),
  taken_at timestamptz not null default now(),
  primary key (company_id, day)
);

alter table public.dashboard_daily_snapshots enable row level security;
revoke all on public.dashboard_daily_snapshots from public, anon, authenticated, service_role;
grant select on public.dashboard_daily_snapshots to authenticated;

-- Lectura: solo logística de la misma empresa. Las escrituras pasan únicamente por la RPC.
create policy dashboard_daily_snapshots_read on public.dashboard_daily_snapshots for select to authenticated
  using (company_id = (select public.auth_company_id()) and (select public.auth_role()) = 'logistics_manager');
create policy dashboard_daily_snapshots_mfa on public.dashboard_daily_snapshots as restrictive for all to authenticated
  using ((select public.mfa_assurance_satisfied())) with check ((select public.mfa_assurance_satisfied()));

-- Guarda (o actualiza) las cifras del día operativo actual de la empresa del usuario.
-- La empresa y el día salen de la sesión y del reloj del servidor, nunca del cliente.
create function public.record_dashboard_snapshot(p_critical_alerts integer, p_stale_pallets integer)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_company uuid;
begin
  if auth.uid() is null or not (select public.mfa_assurance_satisfied()) then
    raise exception 'Sin autorización MFA' using errcode = '42501';
  end if;
  v_company := public.auth_company_id();
  if v_company is null or public.auth_role() is distinct from 'logistics_manager' then
    raise exception 'Solo logística puede registrar el centro de control.' using errcode = '42501';
  end if;
  if p_critical_alerts is null or p_stale_pallets is null or p_critical_alerts < 0 or p_stale_pallets < 0 then
    raise exception 'Valores inválidos' using errcode = '22023';
  end if;

  insert into public.dashboard_daily_snapshots (company_id, day, critical_alerts, stale_pallets, taken_at)
  values (v_company, (now() at time zone 'America/Argentina/Buenos_Aires')::date, p_critical_alerts, p_stale_pallets, now())
  on conflict (company_id, day) do update
    set critical_alerts = excluded.critical_alerts,
        stale_pallets = excluded.stale_pallets,
        taken_at = excluded.taken_at;
end;
$$;

revoke all on function public.record_dashboard_snapshot(integer, integer) from public, anon, service_role;
grant execute on function public.record_dashboard_snapshot(integer, integer) to authenticated;
