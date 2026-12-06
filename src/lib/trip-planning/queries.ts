import { getCompanyDrivers } from "@/lib/operators/queries";
import { createClient } from "@/lib/supabase/server";
import type { PlanDriver, PlannableOrder, PlanVehicle } from "./week";

/** Órdenes que todavía no salieron del depósito: son las que compiten por el lugar en el vehículo. */
const PLANNABLE_STATUSES = ["draft", "validating", "has_discrepancy"];

export type DriverVehicle = PlanVehicle;

type OrderRow = {
  id: string;
  external_id: string | null;
  estimated_dispatch_date: string;
  driver_id: string | null;
  distributors: { name: string } | { name: string }[] | null;
  order_pallets: { expected: boolean }[] | null;
};

/**
 * Datos para planificar viajes hasta `until` (último día de la semana que se mira): choferes activos, sus vehículos
 * y las órdenes que no salieron con fecha prevista hasta ese día, con chofer o sin chofer, con sus pallets armados
 * (TRZ-71). Los cálculos por día están en week.ts.
 */
export async function getTripPlanningData(until: string): Promise<{ drivers: PlanDriver[]; vehicles: PlanVehicle[]; orders: PlannableOrder[] }> {
  const supabase = await createClient();
  const [drivers, vehiclesResult, ordersResult] = await Promise.all([
    getCompanyDrivers(),
    supabase.from("driver_vehicles").select("driver_id, name, capacity_pallets"),
    supabase.from("dispatch_orders")
      .select("id, external_id, estimated_dispatch_date, driver_id, distributors ( name ), order_pallets ( expected )")
      .lte("estimated_dispatch_date", until)
      .in("status", PLANNABLE_STATUSES),
  ]);
  if (vehiclesResult.error) throw new Error("No se pudieron consultar los vehículos.", { cause: vehiclesResult.error });
  if (ordersResult.error) throw new Error("No se pudieron consultar las órdenes pendientes de salir.", { cause: ordersResult.error });

  const vehicles: PlanVehicle[] = (vehiclesResult.data ?? []).map((row) => ({
    driverId: row.driver_id,
    name: row.name,
    capacityPallets: row.capacity_pallets,
  }));

  const orders = ((ordersResult.data ?? []) as OrderRow[]).map((row): PlannableOrder => {
    const distributor = (Array.isArray(row.distributors) ? row.distributors[0] : row.distributors)?.name ?? "Distribuidora";
    return {
      id: row.id,
      // Sin id del ERP, el mismo código corto que muestra la lista de órdenes.
      label: row.external_id ?? row.id.slice(0, 8).toUpperCase(),
      distributor,
      estimatedDate: row.estimated_dispatch_date,
      palletCount: (row.order_pallets ?? []).filter((pallet) => pallet.expected).length,
      driverId: row.driver_id,
    };
  });

  return { drivers: drivers.map((driver) => ({ id: driver.id, name: driver.name })), vehicles, orders };
}
