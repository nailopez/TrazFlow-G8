import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { ErpStockEntryButton } from "@/components/erp/erp-stock-entry-form";
import { ErpStockTable } from "@/components/erp/erp-stock-table";
import { NewLotForm } from "@/components/pallets/new-lot-form";
import { LotTrackingPanel } from "@/components/traceability/lot-tracking-panel";
import { PageHeader } from "@/components/ui/design-system";
import { hasRole, requireUserProfile } from "@/lib/auth/session";
import { getErpStockOverview } from "@/lib/erp-stock/queries";
import { isErpEnabled } from "@/lib/erp-sync/enabled";
import { getExpirationThresholds } from "@/lib/expiration/queries";
import { getCompanyLots, getCompanyPallets, getCompanyProducts } from "@/lib/pallets/queries";

export const metadata: Metadata = { title: "Lotes | TrazFlow" };

export default async function LotsPage() {
  const profile = await requireUserProfile();
  if (!hasRole(profile, "logistics_manager")) redirect("/dashboard");
  const erpEnabled = await isErpEnabled(profile.companyId);
  const [lots, pallets, products, thresholds, erpLots] = await Promise.all([
    getCompanyLots(), getCompanyPallets(profile.companyId), getCompanyProducts(profile.companyId), getExpirationThresholds(),
    erpEnabled ? getErpStockOverview() : undefined,
  ]);

  // Con ERP, productos y lotes se dan de alta en el ERP: esta pantalla queda de consulta, con el saldo que informa el
  // ERP y "Informar movimiento al ERP" (se mudaron desde Pallets en el rediseño).
  return <div className="app-page"><PageHeader title="Lotes"
    description={erpEnabled ? "Consultá y seguí los lotes importados del ERP, con su saldo. Se sincronizan desde Pallets u Órdenes." : "Consultá, registrá y realizá el seguimiento de tus lotes."}
    action={erpEnabled ? (erpLots ? <ErpStockEntryButton rows={erpLots} /> : undefined) : <NewLotForm existingProducts={products} />} />
    <LotTrackingPanel lots={lots} pallets={pallets} thresholds={thresholds} />
    {erpEnabled && erpLots ? <ErpStockTable rows={erpLots} expiringDays={thresholds.criticalDays} /> : null}
  </div>;
}
