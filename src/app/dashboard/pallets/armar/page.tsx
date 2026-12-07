import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { redirect } from "next/navigation";
import { hasRole, requireUserProfile } from "@/lib/auth/session";
import { getCompanyLots } from "@/lib/pallets/queries";
import { getWarehouses } from "@/lib/warehouses/queries";
import { getErpStockOverview } from "@/lib/erp-stock/queries";
import { isErpEnabled } from "@/lib/erp-sync/enabled";
import { backFromOrigin, firstParam } from "@/lib/navigation/back-link";
import { MixedPalletForm } from "@/components/pallets/mixed-pallet-form";
import { PageHeader } from "@/components/ui/design-system";

export default async function BuildPalletPage({ searchParams }: { searchParams: Promise<{ desde?: string | string[] }> }) {
  const profile = await requireUserProfile();
  if (!hasRole(profile, "logistics_manager", "warehouse_operator")) redirect("/dashboard");
  // Logística llega desde "Más acciones" de Pallets y vuelve ahí. Depósito la tiene en su menú: sin "Volver".
  const back = backFromOrigin(firstParam((await searchParams).desde), profile.role)
    ?? (profile.role === "logistics_manager" ? { href: "/dashboard/pallets", label: "Volver a Pallets" } : null);
  const erp = await isErpEnabled(profile.companyId);
  const [lots, warehouses, erpLots] = await Promise.all([
    getCompanyLots(), getWarehouses(profile.companyId), erp ? getErpStockOverview() : undefined,
  ]);
  return <div className="app-page"><PageHeader title="Armar pallet" description="Uno o varios productos y lotes, identificados con un solo QR."
    action={back ? <Link href={back.href} className="button-secondary"><ArrowLeft aria-hidden="true" />{back.label}</Link> : undefined} />
    <MixedPalletForm lots={lots} warehouses={warehouses} erpLots={erpLots} />
  </div>;
}
