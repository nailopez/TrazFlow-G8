-- Planificación de viajes: quitar el chofer de una orden, para "Deshacer" una asignación hecha por error.
--
-- Solo logística (con MFA), solo órdenes de su empresa que todavía no salieron del depósito (draft, validating,
-- has_discrepancy) y solo si la orden sigue asignada al chofer indicado: si alguien la cambió mientras tanto,
-- no se pisa ese cambio.
create function public.unassign_order_driver(p_order_id uuid, p_driver_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not (select public.mfa_assurance_satisfied()) then
    raise exception 'Se requiere completar la verificación MFA' using errcode = '42501';
  end if;
  if public.auth_role() is distinct from 'logistics_manager' then
    raise exception 'Acceso no autorizado' using errcode = '42501';
  end if;
  update public.dispatch_orders
    set driver_id = null
    where id = p_order_id
      and company_id = public.auth_company_id()
      and driver_id = p_driver_id
      and status in ('draft', 'validating', 'has_discrepancy');
  if not found then
    raise exception 'La orden ya no está asignada a ese chofer o ya salió del depósito' using errcode = 'P3903';
  end if;
end;
$$;

revoke all on function public.unassign_order_driver(uuid, uuid) from public, anon, service_role;
grant execute on function public.unassign_order_driver(uuid, uuid) to authenticated;
