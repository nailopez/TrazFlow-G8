import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { ErpSyncPanel } from "@/components/erp/erp-sync-panel";
import { NewPalletForm } from "@/components/pallets/new-pallet-form";
import { PalletsMoreActions } from "@/components/pallets/pallets-more-actions";
import { PalletTrackingPanel } from "@/components/traceability/pallet-tracking-panel";
import { PageHeader } from "@/components/ui/design-system";
import { hasRole, requireUserProfile } from "@/lib/auth/session";
import { getErpStockOverview } from "@/lib/erp-stock/queries";
import { isErpEnabled } from "@/lib/erp-sync/enabled";
import { getLatestErpSyncRun } from "@/lib/erp-sync/queries";
import { PALLET_STATUS_LABELS } from "@/lib/pallets/labels";
import { getCompanyLots, getCompanyPallets, getCompanyProducts } from "@/lib/pallets/queries";
import type { ProductBatch } from "@/lib/types";
import { getWarehouses } from "@/lib/warehouses/queries";

export const metadata: Metadata = { title: "Pallets | TrazFlow" };

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

export default async function PalletsPage({ searchParams }: { searchParams: Promise<{ status?: string | string[] }> }) {
  const profile = await requireUserProfile();
  if (!hasRole(profile, "logistics_manager")) redirect("/dashboard");
  // ?status= llega desde Trazabilidad sin código: abre el listado ya filtrado por ese estado.
  const requestedStatus = first((await searchParams).status);
  const initialStatus = Object.prototype.hasOwnProperty.call(PALLET_STATUS_LABELS, requestedStatus) ? requestedStatus : "";
  const erpEnabled = await isErpEnabled(profile.companyId);
  const [pallets, lots, products, lastRun, warehouses, erpLots] = await Promise.all([
    getCompanyPallets(profile.companyId),
    getCompanyLots(),
    getCompanyProducts(profile.companyId),
    erpEnabled ? getLatestErpSyncRun(profile.companyId) : null,
    getWarehouses(profile.companyId),
    erpEnabled ? getErpStockOverview() : undefined,
  ]);
  const existingBatches: ProductBatch[] = lots.map((lot) => ({ productSku: lot.productSku, batchNumber: lot.batchNumber }));

  // Rediseño: "Nuevo pallet" (o "Armar pallet" con ERP) es la acción principal; el resto va a "Más acciones". Con ERP
  // queda solo el renglón de sincronización: el saldo por lote y "Informar movimiento al ERP" se mudaron a Lotes.
  return <div className="app-page">
    <PageHeader title="Pallets"
      description={erpEnabled ? "Armá los pallets físicos contra los lotes del ERP y seguí su estado." : "Consultá, registrá y seguí el estado de los pallets físicos de la empresa."}
      action={<>
        <PalletsMoreActions pallets={pallets.map(({ id, qrCode, productName }) => ({ id, qrCode, productName }))} />
        <NewPalletForm existingBatches={existingBatches} existingProducts={products} erpLots={erpLots} warehouses={warehouses} />
      </>} />
    {erpEnabled ? <ErpSyncPanel lastRun={lastRun} warehouses={warehouses} variant="strip" /> : null}
    <PalletTrackingPanel pallets={pallets} existingBatches={existingBatches} existingProducts={products} warehouses={warehouses}
      initialStatus={initialStatus} erpManaged={erpEnabled} />
  </div>;
}
