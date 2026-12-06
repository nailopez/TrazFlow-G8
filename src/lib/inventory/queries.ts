import { readLocationPages } from "@/lib/locations/pagination";
import { createClient } from "@/lib/supabase/server";

/** Depósitos con un conteo de inventario abierto (sin cerrar): la tarjeta muestra el punto y el modal "Retomar conteo". */
export async function getCountingWarehouses(companyId: string): Promise<string[]> {
  const db = await createClient();
  const rows = await readLocationPages<{ warehouse_code: string }>((from, to) => db.from("inventory_count_sessions")
    .select("warehouse_code").eq("company_id", companyId).is("closed_at", null).order("id").range(from, to),
  "No se pudieron consultar los conteos abiertos.");
  return Array.from(new Set(rows.map((row) => row.warehouse_code)));
}
