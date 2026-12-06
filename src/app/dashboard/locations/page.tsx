import { redirect } from "next/navigation";
import Link from "next/link";
import { Boxes, Warehouse } from "lucide-react";
import { requireUserProfile, hasRole } from "@/lib/auth/session";
import { settle } from "@/lib/dashboard/queries";
import { getCountingWarehouses } from "@/lib/inventory/queries";
import { getLocations, getLocationPallets } from "@/lib/locations/queries";
import { getWarehouses, getWarehouseLayouts } from "@/lib/warehouses/queries";
import { LocationsPanel } from "@/components/locations/locations-panel";
import { PageHeader } from "@/components/ui/design-system";

export const metadata = { title: "Ubicaciones | TrazFlow" };

type Params = { pallet?: string | string[]; deposito?: string | string[] };
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

export default async function LocationsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const profile = await requireUserProfile();
  if (!hasRole(profile, "warehouse_operator", "logistics_manager")) redirect("/dashboard");
  const params = await searchParams;
  const isLogistics = profile.role === "logistics_manager";
  const [locations, pallets, warehouses, layouts, counting] = await Promise.all([
    getLocations(), getLocationPallets(), getWarehouses(profile.companyId), getWarehouseLayouts(profile.companyId),
    // Opcional: si falla, la página carga igual y el botón dice "Contar inventario".
    settle("los conteos abiertos", () => getCountingWarehouses(profile.companyId)),
  ]);
  const locationIds = Object.fromEntries(pallets.map((p) => [p.id, p.currentLocationId ?? null]));
  const palletParam = first(params.pallet);
  return <div className="app-page">
    <PageHeader title="Ubicaciones" description="Dónde está cada pallet en el depósito y cuánto lugar queda."
      action={isLogistics ? <>
        <Link href="/dashboard/inventory" className="button-secondary"><Boxes aria-hidden="true" />Ver stock</Link>
        <Link href="/dashboard/warehouses" className="button-secondary"><Warehouse aria-hidden="true" />Administrar depósitos</Link>
      </> : undefined} />
    <LocationsPanel locations={locations} pallets={pallets} warehouses={warehouses} layouts={layouts} locationIds={locationIds}
      companyId={profile.companyId} countingWarehouses={counting.ok ? counting.data : []}
      initialWarehouse={first(params.deposito)} initialPalletId={pallets.some((p) => p.id === palletParam) ? palletParam : ""}
      canMove={profile.role === "warehouse_operator"} canGenerate={isLogistics} />
  </div>;
}
