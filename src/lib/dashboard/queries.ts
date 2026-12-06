import "server-only";

import { createClient } from "@/lib/supabase/server";
import { readLocationPages } from "@/lib/locations/pagination";
import { getWarehouses } from "@/lib/warehouses/queries";
import type { OrderStatus } from "@/lib/types";
import { distributorCoverage, warehouseOccupancy, type DistributorCoverage, type WarehouseOccupancy } from "./home";

/**
 * Lecturas que suma el Centro de control. Todas pasan por la RLS de la sesión. Si una falla, el panel
 * que la usa muestra que no está disponible y el resto de Inicio carga igual.
 */
export type Loaded<T> = { ok: true; data: T } | { ok: false };

export async function settle<T>(label: string, read: () => Promise<T>): Promise<Loaded<T>> {
  try {
    return { ok: true, data: await read() };
  } catch (error) {
    console.error(`[inicio] No se pudo leer ${label}.`, error);
    return { ok: false };
  }
}

type Db = Awaited<ReturnType<typeof createClient>>;
type Related<T> = T | T[] | null;
const one = <T,>(value: Related<T>): T | null => Array.isArray(value) ? value[0] ?? null : value;

export type OpenOrder = {
  id: string;
  status: OrderStatus;
  estimatedDispatchDate: string | null;
  sourceSystem: string | null;
  externalId: string | null;
  distributorName: string | null;
};

/** Órdenes sin entregar: las pendientes de despacho (para el calendario) y las en tránsito (para el KPI). */
export async function getOpenOrders(companyId: string): Promise<OpenOrder[]> {
  const db = await createClient();
  type Row = { id: string; status: OrderStatus; estimated_dispatch_date: string | null; source_system: string | null;
    external_id: string | null; distributors: Related<{ name: string }> };
  const rows = await readLocationPages<Row>((from, to) => db.from("dispatch_orders")
    .select("id, status, estimated_dispatch_date, source_system, external_id, distributors ( name )")
    .eq("company_id", companyId).in("status", ["draft", "validating", "has_discrepancy", "confirmed"])
    .order("id").range(from, to), "No se pudieron leer las órdenes abiertas.");
  return rows.map((row) => ({
    id: row.id, status: row.status, estimatedDispatchDate: row.estimated_dispatch_date,
    sourceSystem: row.source_system, externalId: row.external_id, distributorName: one(row.distributors)?.name ?? null,
  }));
}

/** Pallets ubicados sobre capacidad, por depósito activo. Solo lee las columnas que el cálculo necesita. */
export async function getWarehouseOccupancy(companyId: string): Promise<WarehouseOccupancy[]> {
  const db = await createClient();
  const [warehouses, locations, pallets] = await Promise.all([
    getWarehouses(companyId),
    readLocationPages<{ id: string; warehouse_code: string; capacity: number | null }>((from, to) => db.from("warehouse_locations")
      .select("id, warehouse_code, capacity").eq("company_id", companyId).order("id").range(from, to),
    "No se pudieron leer las ubicaciones."),
    readLocationPages<{ current_location_id: string | null; status: string }>((from, to) => db.from("pallets")
      .select("current_location_id, status").eq("company_id", companyId).in("status", ["in_warehouse", "assigned"])
      .not("current_location_id", "is", null).order("id").range(from, to),
    "No se pudieron leer los pallets ubicados."),
  ]);
  return warehouseOccupancy(warehouses, locations, pallets);
}

/** Cobertura de todas las distribuidoras (no solo las que están en alerta). */
export async function getDistributorCoverage(companyId: string): Promise<DistributorCoverage[]> {
  const db = await createClient();
  type Row = { current_stock: number; daily_consumption: number; distributors: Related<{ name: string }>; products: Related<{ name: string }> };
  const rows = await readLocationPages<Row>((from, to) => db.from("distributor_product_stocks")
    .select("current_stock, daily_consumption, distributors ( name ), products ( name )")
    .eq("company_id", companyId).order("id").range(from, to), "No se pudo leer la cobertura de stock.");
  return distributorCoverage(rows.map((row) => ({
    distributor: one(row.distributors)?.name ?? "Distribuidora sin nombre",
    product: one(row.products)?.name ?? "Producto sin nombre",
    currentStock: Number(row.current_stock), dailyConsumption: Number(row.daily_consumption),
  })));
}

/** Órdenes en tránsito por día (RPC dashboard_in_transit_series). */
export async function getInTransitSeries(days = 30): Promise<{ day: string; value: number }[]> {
  const db = await createClient();
  const { data, error } = await db.rpc("dashboard_in_transit_series", { p_days: days });
  if (error) throw new Error(`No se pudo leer la serie de órdenes en tránsito (${error.code}).`, { cause: error });
  return ((data ?? []) as { day: string; in_transit: number }[]).map((row) => ({ day: row.day, value: Number(row.in_transit) }));
}

/** Entregas de los últimos días sin discrepancia sobre el total (RPC dashboard_dispatch_accuracy). */
export async function getDispatchAccuracy(days = 30): Promise<{ clean: number; total: number }> {
  const db = await createClient();
  const { data, error } = await db.rpc("dashboard_dispatch_accuracy", { p_days: days });
  if (error) throw new Error(`No se pudo leer la exactitud de despacho (${error.code}).`, { cause: error });
  const row = (Array.isArray(data) ? data[0] : data) as { clean: number; total: number } | null;
  return { clean: Number(row?.clean ?? 0), total: Number(row?.total ?? 0) };
}

export type DailySnapshot = { day: string; criticalAlerts: number; stalePallets: number };

/** Snapshots guardados desde `from` (aaaa-mm-dd) inclusive. */
export async function getDailySnapshots(companyId: string, from: string): Promise<DailySnapshot[]> {
  const db = await createClient();
  const { data, error } = await db.from("dashboard_daily_snapshots")
    .select("day, critical_alerts, stale_pallets").eq("company_id", companyId).gte("day", from).order("day");
  if (error) throw new Error(`No se pudo leer el historial del centro de control (${error.code}).`, { cause: error });
  return ((data ?? []) as { day: string; critical_alerts: number; stale_pallets: number }[])
    .map((row) => ({ day: row.day, criticalAlerts: row.critical_alerts, stalePallets: row.stale_pallets }));
}

/**
 * Guarda las cifras del día. Nunca lanza: si falla (por ejemplo, la migración todavía no está aplicada),
 * Inicio ya se mostró y solo se registra el error.
 */
export async function recordDailySnapshot(db: Db, values: { criticalAlerts: number; stalePallets: number }): Promise<void> {
  try {
    const { error } = await db.rpc("record_dashboard_snapshot", {
      p_critical_alerts: values.criticalAlerts, p_stale_pallets: values.stalePallets,
    });
    if (error) console.error(`[inicio] No se pudo guardar el snapshot del día (${error.code}).`, error);
  } catch (error) {
    console.error("[inicio] No se pudo guardar el snapshot del día.", error);
  }
}
