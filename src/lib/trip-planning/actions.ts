"use server";
import { revalidatePath } from "next/cache";
import { hasRole, requireUserProfile } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export type VehicleActionState = { error: string | null; success: string | null };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_CAPACITY = 99;

/** TRZ-71: alta o cambio del vehículo de un chofer (uno por chofer). */
export async function saveDriverVehicle(_previous: VehicleActionState, form: FormData): Promise<VehicleActionState> {
  const profile = await requireUserProfile();
  if (!hasRole(profile, "logistics_manager")) return { error: "Solo logística puede cargar vehículos.", success: null };

  const driverId = String(form.get("driverId") ?? "");
  const name = String(form.get("name") ?? "").trim();
  const capacity = Number(form.get("capacityPallets"));
  if (!UUID.test(driverId)) return { error: "Elegí un chofer.", success: null };
  if (!name || name.length > 60) return { error: "Completá el nombre o la patente (hasta 60 caracteres).", success: null };
  if (!Number.isInteger(capacity) || capacity <= 0 || capacity > MAX_CAPACITY) {
    return { error: `La capacidad tiene que ser un número entero de pallets entre 1 y ${MAX_CAPACITY}.`, success: null };
  }

  const db = await createClient();
  const { error } = await db.from("driver_vehicles").upsert(
    { company_id: profile.companyId, driver_id: driverId, name, capacity_pallets: capacity },
    { onConflict: "driver_id" },
  );
  if (error) {
    return { error: error.code === "23514" ? "El vehículo tiene que ser de un chofer activo de la empresa." : "No se pudo guardar el vehículo.", success: null };
  }
  revalidatePath("/dashboard/trip-planning");
  return { error: null, success: "Vehículo guardado." };
}

export type TripAssignResult = { error: string | null };

function tripAssignError(code: string | undefined): string {
  if (code === "P3901") return "La orden ya no está disponible: puede que haya salido del depósito.";
  if (code === "P3902") return "Ese chofer ya no está activo.";
  if (code === "P3903") return "No se pudo deshacer: la orden cambió de chofer o ya salió del depósito.";
  if (code === "42501") return "No tenés permiso para cambiar el chofer de esta orden.";
  return "No se pudo cambiar el chofer de la orden. Intentá de nuevo.";
}

/** Asigna (o reasigna) el chofer de una orden desde Planificación de viajes. Usa la misma RPC que el detalle. */
export async function assignTripOrder(orderId: string, driverId: string): Promise<TripAssignResult> {
  const profile = await requireUserProfile();
  if (!hasRole(profile, "logistics_manager")) return { error: tripAssignError("42501") };
  if (!UUID.test(orderId) || !UUID.test(driverId)) return { error: tripAssignError(undefined) };
  const db = await createClient();
  const { error } = await db.rpc("assign_order_driver", { p_order_id: orderId, p_driver_id: driverId });
  if (error) {
    console.error("Error asignando chofer desde viajes", { code: error.code });
    return { error: tripAssignError(error.code) };
  }
  revalidatePath("/dashboard/trip-planning");
  revalidatePath(`/dashboard/orders/${orderId}`);
  return { error: null };
}

/** Deshace una asignación: deja la orden sin chofer, solo si sigue asignada a `driverId`. */
export async function unassignTripOrder(orderId: string, driverId: string): Promise<TripAssignResult> {
  const profile = await requireUserProfile();
  if (!hasRole(profile, "logistics_manager")) return { error: tripAssignError("42501") };
  if (!UUID.test(orderId) || !UUID.test(driverId)) return { error: tripAssignError(undefined) };
  const db = await createClient();
  const { error } = await db.rpc("unassign_order_driver", { p_order_id: orderId, p_driver_id: driverId });
  if (error) {
    console.error("Error quitando chofer desde viajes", { code: error.code });
    return { error: tripAssignError(error.code) };
  }
  revalidatePath("/dashboard/trip-planning");
  revalidatePath(`/dashboard/orders/${orderId}`);
  return { error: null };
}
