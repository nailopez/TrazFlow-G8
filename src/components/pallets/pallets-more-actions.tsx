"use client";

import { useState } from "react";
import { MoreHorizontal } from "lucide-react";

import { ExternalPalletCodeDialog } from "@/components/pallets/external-pallet-code-form";
import { ReturnPalletDialog } from "@/components/pallets/return-pallet-form";
import { RowActionsMenu } from "@/components/ui/row-actions-menu";
import type { Pallet } from "@/lib/types";
import { withOrigin } from "@/lib/navigation/back-link";

/**
 * "Más acciones" de la cabecera de Pallets (rediseño): las acciones que no son el alta quedan en un menú al lado de
 * "Nuevo pallet". Cada diálogo se monta al elegirlo, así arranca vacío.
 */
export function PalletsMoreActions({ pallets }: { pallets: Pick<Pallet, "id" | "qrCode" | "productName">[] }) {
  const [dialog, setDialog] = useState<"code" | "return" | null>(null);
  const close = () => setDialog(null);

  return <>
    <RowActionsMenu label="Más acciones" triggerText="Más acciones" triggerClassName="button-secondary pallets-more"
      triggerIcon={<MoreHorizontal aria-hidden="true" />} actions={[
      { label: "Código físico del cliente", onSelect: () => setDialog("code") },
      { label: "Reingresar pallet", onSelect: () => setDialog("return") },
      { label: "Armar pallet mixto", href: withOrigin("/dashboard/pallets/armar", "pallets") },
    ]} />
    {dialog === "code" ? <ExternalPalletCodeDialog pallets={pallets} onClose={close} /> : null}
    {dialog === "return" ? <ReturnPalletDialog onClose={close} /> : null}
  </>;
}
