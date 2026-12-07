import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { redirect } from "next/navigation";

import { PalletLabelSheet } from "@/components/pallets/pallet-label-sheet";
import { EmptyState, PageHeader } from "@/components/ui/design-system";
import { hasRole, requireUserProfile } from "@/lib/auth/session";
import { parsePalletSelection } from "@/lib/pallet-labels/selection";
import { getCompanyPalletsByIds } from "@/lib/pallets/queries";
import { backFromOrigin, firstParam } from "@/lib/navigation/back-link";

export const metadata: Metadata = { title: "Imprimir etiquetas | TrazFlow" };

export default async function PrintPalletLabelsPage({ searchParams }: { searchParams: Promise<{ ids?: string | string[]; desde?: string | string[] }> }) {
  const profile = await requireUserProfile();
  if (!hasRole(profile, "logistics_manager")) redirect("/dashboard");
  const { ids: rawIds, desde } = await searchParams;
  // Se imprime desde Pallets, Stock, la ficha del pallet o una orden: "Volver" lleva a ese lugar (?desde=).
  const back = backFromOrigin(firstParam(desde), profile.role) ?? { href: "/dashboard/pallets", label: "Volver a Pallets" };
  const ids = parsePalletSelection(rawIds);
  const pallets = ids.length ? await getCompanyPalletsByIds(profile.companyId, ids) : [];
  return <div className="print-root app-page">
    <div className="no-print"><PageHeader title="Imprimir etiquetas" description="El QR y el código legible usan exactamente el identificador persistido del pallet." action={<Link href={back.href} className="button-secondary"><ArrowLeft aria-hidden="true" />{back.label}</Link>} /></div>
    {pallets.length === 0 ? <div className="no-print surface"><EmptyState title="No hay etiquetas válidas" description="Seleccioná pallets de tu empresa desde el listado." /></div> : <PalletLabelSheet pallets={pallets} />}
  </div>;
}
