"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Printer, Search } from "lucide-react";

import { ErpOriginCell } from "@/components/erp/erp-origin";
import { PalletRowActions } from "@/components/pallets/pallet-actions";
import { EmptyState, PalletStatusBadge, TableShell } from "@/components/ui/design-system";
import { FilterDisclosure } from "@/components/ui/filter-disclosure";
import { PALLET_STATUS_LABELS } from "@/lib/pallets/labels";
import {
  contentSummary, filterPallets, formatLastMovement, lastMovementAt, locationOptions, warehouseOptions,
} from "@/lib/pallets/list-view";
import type { ExistingProduct, PalletWithHistory, ProductBatch } from "@/lib/types";
import type { Warehouse } from "@/lib/warehouses/types";
import { withOrigin } from "@/lib/navigation/back-link";

/**
 * Listado de Pallets (rediseño): buscador y filtros (Depósito, Ubicación, Estado), selección para imprimir etiquetas
 * y una tabla con el resumen del contenido y el último movimiento. El estado se filtra desde "Filtros".
 */
export function PalletTrackingPanel({
  pallets,
  existingBatches,
  existingProducts,
  warehouses = [],
  initialStatus = "",
  erpManaged = false,
}: {
  pallets: PalletWithHistory[];
  existingBatches: ProductBatch[];
  existingProducts: ExistingProduct[];
  warehouses?: Warehouse[];
  initialStatus?: string;
  /**
   * Con ERP (TRZ-100): solo se edita la cantidad de los pallets armados en TrazFlow contra un lote del ERP. Los
   * heredados de saldos del ERP y los de lotes manuales no se editan.
   */
  erpManaged?: boolean;
}) {
  const [search, setSearch] = useState("");
  const [location, setLocation] = useState("");
  const [warehouse, setWarehouse] = useState("");
  const [status, setStatus] = useState(initialStatus);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const locations = useMemo(() => locationOptions(pallets), [pallets]);
  const warehouseChoices = useMemo(() => warehouseOptions(pallets, warehouses), [pallets, warehouses]);
  // La columna Origen solo aporta si hay ERP o algún pallet vino de él; sin ERP diría "TrazFlow" en todas las filas.
  const showOrigin = erpManaged || pallets.some((pallet) => pallet.origin?.sourceSystem === "erp");
  const visiblePallets = filterPallets(pallets, { search, location, status, warehouse });
  const hasFilters = Boolean(search || location || status || warehouse);
  const panelCount = (location ? 1 : 0) + (status ? 1 : 0) + (warehouse ? 1 : 0);

  function clearFilters() {
    setSearch("");
    setLocation("");
    setWarehouse("");
    setStatus("");
  }

  const clearButton = <button type="button" onClick={clearFilters} className="button-secondary">Limpiar filtros</button>;

  return (
    <section className="section-stack pallets-list" aria-label="Seguimiento de pallets">
      <div className="list-toolbar" role="search" aria-label="Filtros de pallets">
        <div className="list-toolbar-search">
          <Search aria-hidden="true" className="list-toolbar-search-icon" />
          <input value={search} onChange={(event) => setSearch(event.target.value)} type="search" aria-label="Buscar"
            placeholder="Código QR, producto, SKU, lote o id del ERP" className="list-toolbar-input" />
        </div>
        <FilterDisclosure activeCount={panelCount} defaultOpen={Boolean(initialStatus)}>
          {warehouseChoices.length > 1 ? <label className="form-label">Depósito
            <select value={warehouse} onChange={(event) => setWarehouse(event.target.value)} className="form-control mt-1.5">
              <option value="">Todos los depósitos</option>
              {warehouseChoices.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label> : null}
          <label className="form-label">Ubicación
            <select value={location} onChange={(event) => setLocation(event.target.value)} className="form-control mt-1.5">
              <option value="">Todas las ubicaciones</option>
              {locations.map((value) => <option key={value || "none"} value={value}>{value || "Sin ubicación registrada"}</option>)}
            </select>
          </label>
          <label className="form-label">Estado
            <select value={status} onChange={(event) => setStatus(event.target.value)} className="form-control mt-1.5">
              <option value="">Todos los estados</option>
              {Object.entries(PALLET_STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          {hasFilters ? <div className="list-toolbar-actions">{clearButton}</div> : null}
        </FilterDisclosure>
      </div>

      {visiblePallets.length === 0 ? <div className="surface"><EmptyState
        title={pallets.length === 0 ? "Todavía no hay pallets" : "Sin resultados para estos filtros"}
        description={pallets.length === 0 ? "Los pallets registrados para tu empresa aparecerán acá." : "Probá con otro código, producto, depósito o estado."}
        action={pallets.length > 0 && hasFilters ? clearButton : undefined}
      /></div> : <>
        <div className="pallets-list-bar">
          <p role="status" className="list-count">{visiblePallets.length} de {pallets.length} pallets</p>
          {selectedIds.length > 0 ? <Link href={withOrigin(`/dashboard/pallets/print?ids=${selectedIds.join(",")}`, "pallets")} className="button-primary button-sm">
            <Printer aria-hidden="true" />Imprimir selección ({selectedIds.length})
          </Link> : <span className="meta">Marcá pallets para imprimir sus etiquetas en A4.</span>}
        </div>
        <TableShell label="Pallets registrados" mobileLayout="rows">
          <table role="table" aria-label="Pallets registrados" className="data-table min-w-[960px]">
            <thead role="rowgroup"><tr role="row">
              <th role="columnheader" scope="col"><span className="sr-only">Seleccionar</span></th>
              <th role="columnheader" scope="col">Código</th>
              <th role="columnheader" scope="col">Producto</th>
              <th role="columnheader" scope="col">Lote</th>
              <th role="columnheader" scope="col">Ubicación</th>
              <th role="columnheader" scope="col">Estado</th>
              <th role="columnheader" scope="col">Último movimiento</th>
              {showOrigin ? <th role="columnheader" scope="col">Origen</th> : null}
              <th role="columnheader" scope="col" className="text-right"><span className="sr-only">Acciones</span></th>
            </tr></thead>
            <tbody role="rowgroup">
              {visiblePallets.map((pallet) => {
                const summary = contentSummary(pallet);
                const moved = formatLastMovement(lastMovementAt(pallet));
                return (
                  <tr role="row" key={pallet.id}>
                    <td role="cell" data-label="Seleccionar">
                      <label className="touch-selection">
                        <input type="checkbox" className="form-check" aria-label={`Seleccionar pallet ${pallet.qrCode}`}
                          checked={selectedIds.includes(pallet.id)}
                          onChange={(event) => setSelectedIds((current) => event.target.checked ? current.concat(pallet.id) : current.filter((id) => id !== pallet.id))} />
                        <span className="sr-only">Seleccionar para imprimir</span>
                      </label>
                    </td>
                    <td role="cell" data-label="Código" className="mobile-primary">
                      <Link href={withOrigin(`/dashboard/traceability?qr=${encodeURIComponent(pallet.qrCode)}`, "pallets")} className="code order-code-link"
                        title={`Ver ficha del pallet ${pallet.qrCode}`}>{pallet.qrCode}</Link>
                    </td>
                    <td role="cell" data-label="Producto" className="mobile-wide">
                      <span className="pallet-content" title={summary.mixed ? summary.all : undefined}>
                        <span className="body-strong">{summary.product}</span>
                        {summary.extra ? <span className={summary.mixed ? "pallet-content-more" : "pallet-content-sku code"}
                          aria-label={summary.mixed ? `y ${summary.extra.slice(1)} productos más: ${summary.all}` : undefined}>{summary.extra}</span> : null}
                      </span>
                    </td>
                    <td role="cell" data-label="Lote" className="code text-[var(--ink-2)]">{pallet.batchNumber}</td>
                    <td role="cell" data-label="Ubicación" className="mobile-priority code text-[var(--ink-3)]">{pallet.currentLocation ?? "—"}</td>
                    <td role="cell" data-label="Estado" className="mobile-priority"><PalletStatusBadge status={pallet.status} /></td>
                    <td role="cell" data-label="Último movimiento" className="whitespace-nowrap text-[var(--ink-3)]">
                      {moved ? <time dateTime={lastMovementAt(pallet) ?? undefined} title={moved.full}>{moved.text}</time> : "—"}
                    </td>
                    {showOrigin ? <td role="cell" data-label="Origen" className="mobile-wide"><ErpOriginCell origin={pallet.origin} /></td> : null}
                    <td role="cell" data-label="Acciones" className="mobile-actions text-right">
                      <div className="table-row-actions"><PalletRowActions pallet={pallet} existingBatches={existingBatches} existingProducts={existingProducts} erpManaged={erpManaged} origin="pallets" /></div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableShell>
      </>}
    </section>
  );
}
