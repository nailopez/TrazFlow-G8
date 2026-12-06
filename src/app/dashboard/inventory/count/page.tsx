import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { hasRole, requireUserProfile } from "@/lib/auth/session";
import { countBackLink } from "@/lib/inventory-count/view";
import { getLocations } from "@/lib/locations/queries";
import { readLocationPages } from "@/lib/locations/pagination";
import { createClient } from "@/lib/supabase/server";
import { InventoryCountPanel } from "@/components/inventory-count/inventory-count-panel";
import { PageHeader } from "@/components/ui/design-system";

export const metadata = { title: "Conteo de inventario | TrazFlow" };

type Params = { deposito?: string | string[]; posicion?: string | string[]; desde?: string | string[] };
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

export default async function InventoryCountPage({ searchParams }: { searchParams: Promise<Params> }) {
  const profile = await requireUserProfile();
  if (!hasRole(profile, "warehouse_operator", "logistics_manager")) redirect("/dashboard");
  const db = await createClient();
  const [locations, warehouses] = await Promise.all([
    getLocations(),
    readLocationPages<{ code: string; name: string; active: boolean }>((from, to) => db.from("warehouses").select("code, name, active").eq("company_id", profile.companyId).order("code").range(from, to), "No se pudieron consultar los depósitos."),
  ]);
  const params = await searchParams;
  const deposito = first(params.deposito);
  // ?posicion=CODIGO (desde el detalle de una casilla en Ubicaciones) preselecciona esa posición del depósito.
  const position = locations.find((location) => location.warehouse_code === deposito && location.code === first(params.posicion));
  // Stock es solo de logística: depósito no ve ese "Volver".
  const from = first(params.desde) === "stock" && profile.role !== "logistics_manager" ? "" : first(params.desde);
  const back = countBackLink(from, deposito);
  return <div className="app-page">
    <PageHeader title="Conteo de inventario" description="Compará los pallets registrados con los que encontrás en el depósito."
      action={back ? <Link href={back.href} className="button-secondary"><ArrowLeft aria-hidden="true" />{back.label}</Link> : undefined} />
    <InventoryCountPanel warehouses={warehouses} locations={locations} initialWarehouse={deposito} initialLocation={position?.id ?? ""} />
  </div>;
}
