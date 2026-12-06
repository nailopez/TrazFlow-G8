import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { StockBoard } from "@/components/inventory/stock-board";
import { PageHeader } from "@/components/ui/design-system";
import { hasRole, requireUserProfile } from "@/lib/auth/session";
import { getWarehouseOccupancy, settle } from "@/lib/dashboard/queries";
import { isErpEnabled } from "@/lib/erp-sync/enabled";
import { getCountingWarehouses } from "@/lib/inventory/queries";
import { isInStock, NO_WAREHOUSE, warehouseStock } from "@/lib/inventory/stock";
import { getCompanyLots, getCompanyPallets, getCompanyProducts } from "@/lib/pallets/queries";
import { getWarehouses } from "@/lib/warehouses/queries";

export const metadata: Metadata = {
  title: "Stock | TrazFlow",
};

type Params = { search?: string | string[]; deposito?: string | string[] };
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

export default async function InventoryPage({ searchParams }: { searchParams: Promise<Params> }) {
  const profile = await requireUserProfile();

  if (!hasRole(profile, "logistics_manager")) {
    redirect("/dashboard");
  }

  const [pallets, lots, existingProducts, erpManaged, warehouses, occupancy, counting] = await Promise.all([
    getCompanyPallets(profile.companyId),
    getCompanyLots(),
    getCompanyProducts(profile.companyId),
    isErpEnabled(profile.companyId),
    getWarehouses(profile.companyId),
    // La ocupación y el punto de conteo son extras: si fallan, las tarjetas se muestran igual.
    settle("ocupación de depósitos", () => getWarehouseOccupancy(profile.companyId)),
    settle("conteos abiertos", () => getCountingWarehouses(profile.companyId)),
  ]);
  // Menú "⋯" de cada pallet: mismas acciones y reglas que en Pallets.
  const actions = {
    existingBatches: lots.map((lot) => ({ productSku: lot.productSku, batchNumber: lot.batchNumber })),
    existingProducts,
    erpManaged,
  };
  const stock = pallets.filter(isInStock);
  const cards = warehouseStock(warehouses, stock, occupancy.ok ? occupancy.data : [], counting.ok ? counting.data : []);

  const params = await searchParams;
  const deposito = first(params.deposito);

  return (
    <div className="app-page">
      <PageHeader title="Stock" description="Lo que hay hoy en cada depósito: tocá uno para ver sus pallets, buscarlos y filtrarlos."
        action={<>
          <Link href="/dashboard/locations" className="button-secondary">Ver ubicaciones</Link>
          <Link href="/dashboard/inventory/import" className="button-secondary">Importar desde Excel</Link>
        </>} />
      <StockBoard warehouses={cards} pallets={stock} actions={actions} initialSearch={first(params.search)}
        initialWarehouse={deposito === "sin-deposito" ? NO_WAREHOUSE : deposito || null} />
    </div>
  );
}
