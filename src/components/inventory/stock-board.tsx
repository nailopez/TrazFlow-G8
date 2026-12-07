"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ClipboardCheck, FileSpreadsheet, MapPin, Search } from "lucide-react";

import { PalletRowActions } from "@/components/pallets/pallet-actions";
import { EmptyState, PalletStatusBadge } from "@/components/ui/design-system";
import { FilterDisclosure } from "@/components/ui/filter-disclosure";
import { Modal } from "@/components/ui/modal";
import { PALLET_STATUS_LABELS } from "@/lib/pallets/labels";
import type { PalletWithHistory, ExistingProduct, ProductBatch } from "@/lib/types";
import {
  EMPTY_FILTERS, filterOptions, matchesFilters, matchesSearch, NO_POSITION, NO_WAREHOUSE, palletPosition,
  palletsOfWarehouse, STOCK_STATUSES, stockTotals, type StockFilters, type WarehouseStock,
} from "@/lib/inventory/stock";
import { WarehouseScene } from "./warehouse-scene";
import { withOrigin, type Origin } from "@/lib/navigation/back-link";

/** Lo que necesita el menú "⋯" de cada pallet para editar (mismas reglas que en Pallets). */
export type PalletActionsContext = {
  existingBatches: ProductBatch[];
  existingProducts: ExistingProduct[];
  erpManaged: boolean;
};

const formatQuantity = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 });

/** Refleja la búsqueda y el depósito abierto en la URL, para que sobrevivan a una recarga. */
function setUrlParam(name: string, value: string) {
  const params = new URLSearchParams(window.location.search);
  if (value) params.set(name, value);
  else params.delete(name);
  const query = params.toString();
  window.history.replaceState(null, "", query ? `?${query}` : window.location.pathname);
}

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`;
}

function occupancyTone(percent: number) {
  return percent >= 100 ? "is-critical" : percent >= 80 ? "is-caution" : "is-ok";
}

function OccupancyBar({ percent, wide = false }: { percent: number | null; wide?: boolean }) {
  if (percent === null) return <p className="stock-occ-empty">Sin capacidad cargada en sus ubicaciones</p>;
  return (
    <span className={`stock-occ${wide ? " is-wide" : ""}`} role="img" aria-label={`Ocupación: ${percent}%`}>
      <span className="stock-occ-track"><i className={occupancyTone(percent)} style={{ width: `${Math.min(100, percent)}%` }} /></span>
      <span className="stock-occ-pct">{percent}%</span>
    </span>
  );
}

/**
 * Stock por depósito: una tarjeta por depósito que abre su detalle en un modal, y un buscador general que busca en
 * todos los depósitos (lo usa "Ver detalle" de las alertas de stock).
 */
export function StockBoard({ warehouses, pallets, actions, initialSearch, initialWarehouse }: {
  warehouses: WarehouseStock[];
  /** Solo los pallets en stock (en depósito o asociados a una orden). */
  pallets: PalletWithHistory[];
  actions: PalletActionsContext;
  initialSearch: string;
  initialWarehouse: string | null;
}) {
  const [search, setSearch] = useState(initialSearch);
  const [openCode, setOpenCode] = useState<string | null>(
    initialWarehouse !== null && warehouses.some((warehouse) => warehouse.code === initialWarehouse) ? initialWarehouse : null);
  const knownCodes = useMemo(() => warehouses.map((warehouse) => warehouse.code).filter(Boolean), [warehouses]);
  const nameByCode = useMemo(() => new Map(warehouses.map((warehouse) => [warehouse.code, warehouse.name])), [warehouses]);
  const open = warehouses.find((warehouse) => warehouse.code === openCode) ?? null;
  const results = search.trim() ? pallets.filter((pallet) => matchesSearch(pallet, search)) : [];

  function changeSearch(value: string) {
    setSearch(value);
    setUrlParam("search", value.trim());
  }

  function openWarehouse(code: string | null) {
    setOpenCode(code);
    setUrlParam("deposito", code === null ? "" : code || "sin-deposito");
  }

  const warehouseName = (pallet: PalletWithHistory) =>
    (pallet.warehouseCode && knownCodes.includes(pallet.warehouseCode) ? nameByCode.get(pallet.warehouseCode) : null) ?? "Sin depósito asignado";

  return (
    <div className="stock-board">
      <div className="list-toolbar stock-global-search">
        <div className="list-toolbar-search">
          <Search aria-hidden="true" className="list-toolbar-search-icon" />
          <input type="search" value={search} onChange={(event) => changeSearch(event.target.value)}
            placeholder="Buscá en todos los depósitos por código de pallet, producto, SKU o lote"
            aria-label="Buscar en todos los depósitos" className="list-toolbar-input" />
        </div>
      </div>

      {search.trim() ? (
        <section className="panel" aria-labelledby="stock-results-title">
          <div className="panel-head">
            <h2 id="stock-results-title" className="panel-title">Resultados en todos los depósitos</h2>
            <p className="meta" role="status">{plural(results.length, "pallet coincide", "pallets coinciden")}</p>
          </div>
          {results.length === 0 ? (
            <EmptyState title="Sin resultados" description="No hay pallets en stock que coincidan con la búsqueda. Probá con otro código, producto, SKU o lote."
              action={<button type="button" className="button-secondary" onClick={() => changeSearch("")}>Limpiar búsqueda</button>} />
          ) : (
            <ul className="stock-pallet-list" aria-label="Pallets que coinciden con la búsqueda">
              {results.map((pallet) => <StockPalletRow key={pallet.id} pallet={pallet} actions={actions} warehouse={warehouseName(pallet)} />)}
            </ul>
          )}
        </section>
      ) : warehouses.length === 0 ? (
        <div className="panel">
          <EmptyState title="Todavía no hay depósitos" description="Creá un depósito para empezar a registrar stock."
            action={<Link href="/dashboard/warehouses" className="button-secondary">Administrar depósitos</Link>} />
        </div>
      ) : (
        <div className="stock-grid">
          {warehouses.map((warehouse, index) => (
            <button key={warehouse.code || NO_WAREHOUSE} type="button" className="wh-card" onClick={() => openWarehouse(warehouse.code)}
              aria-label={`${warehouse.name}: ${plural(warehouse.pallets, "pallet", "pallets")}, ${plural(warehouse.lots, "lote", "lotes")}${warehouse.percent === null ? "" : `, ocupación ${warehouse.percent}%`}${warehouse.counting ? ", conteo en curso" : ""}`}>
              <WarehouseScene variant={index} />
              {warehouse.counting ? <span className="stock-count-dot" aria-hidden="true" title="Conteo en curso" /> : null}
              <span className="wh-card-body">
                <span className="wh-name">{warehouse.name}{warehouse.active ? "" : <span className="wh-inactive"> · inactivo</span>}</span>
                <span className="wh-stats">
                  <span className="wh-stat"><b>{warehouse.pallets}</b><span>{warehouse.pallets === 1 ? "pallet" : "pallets"}</span></span>
                  <span className="wh-stat"><b>{warehouse.lots}</b><span>{warehouse.lots === 1 ? "lote" : "lotes"}</span></span>
                  {warehouse.code ? <span className="wh-stat"><b>{warehouse.usedPositions}</b><span>{warehouse.usedPositions === 1 ? "posición usada" : "posiciones usadas"}</span></span> : null}
                </span>
                {warehouse.code ? <OccupancyBar percent={warehouse.percent} /> : <span className="stock-occ-empty">Pallets en stock sin depósito asignado</span>}
              </span>
            </button>
          ))}
        </div>
      )}

      {open ? (
        <WarehouseModal warehouse={open} pallets={palletsOfWarehouse(pallets, open.code, knownCodes)} actions={actions} onClose={() => openWarehouse(null)} />
      ) : null}
    </div>
  );
}

function WarehouseModal({ warehouse, pallets, actions, onClose }: {
  warehouse: WarehouseStock;
  pallets: PalletWithHistory[];
  actions: PalletActionsContext;
  onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<StockFilters>(EMPTY_FILTERS);
  const options = useMemo(() => filterOptions(pallets), [pallets]);
  const activeFilters = Object.values(filters).filter(Boolean).length;
  const visible = pallets.filter((pallet) => matchesSearch(pallet, search) && matchesFilters(pallet, filters));
  const { totals, undefinedCount } = stockTotals(visible);
  const filtered = Boolean(search.trim()) || activeFilters > 0;
  const setFilter = (name: keyof StockFilters) => (event: { target: { value: string } }) =>
    setFilters((current) => ({ ...current, [name]: event.target.value }));
  const code = encodeURIComponent(warehouse.code);

  return (
    <Modal open wide onClose={onClose} title={warehouse.name}
      description={`${plural(warehouse.pallets, "pallet", "pallets")} · ${plural(warehouse.lots, "lote", "lotes")}${warehouse.code ? ` · ${plural(warehouse.usedPositions, "posición usada", "posiciones usadas")}` : ""}${warehouse.active ? "" : " · depósito inactivo"}`}>
      <div className="stock-modal">
        {warehouse.code ? <OccupancyBar percent={warehouse.percent} wide /> : null}

        <div className="stock-modal-actions">
          {warehouse.code ? <>
            <Link href={`/dashboard/locations?deposito=${encodeURIComponent(code)}`} className="button-secondary button-sm"><MapPin aria-hidden="true" />Ver mapa de ubicaciones</Link>
            <Link href={`/dashboard/inventory/count?deposito=${encodeURIComponent(code)}&desde=stock`} className="button-secondary button-sm">
              <ClipboardCheck aria-hidden="true" />{warehouse.counting ? "Retomar conteo" : "Contar inventario"}
              {warehouse.counting ? <span className="stock-count-dot-inline" aria-hidden="true" /> : null}
            </Link>
          </> : null}
          <Link href="/dashboard/inventory/import" className="button-secondary button-sm"><FileSpreadsheet aria-hidden="true" />Importar desde Excel</Link>
        </div>

        <div className="list-toolbar stock-modal-toolbar">
          <div className="list-toolbar-search">
            <Search aria-hidden="true" className="list-toolbar-search-icon" />
            <input type="search" value={search} onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscá por código de pallet, producto, SKU o lote" aria-label="Buscar en este depósito" className="list-toolbar-input" />
          </div>
          <FilterDisclosure activeCount={activeFilters}>
            <label className="form-label">Estado
              <select value={filters.status} onChange={setFilter("status")} className="form-control mt-1.5">
                <option value="">Todos</option>
                {STOCK_STATUSES.map((status) => <option key={status} value={status}>{PALLET_STATUS_LABELS[status]}</option>)}
              </select>
            </label>
            <label className="form-label">Producto
              <select value={filters.product} onChange={setFilter("product")} className="form-control mt-1.5">
                <option value="">Todos</option>
                {options.products.map((value) => <option key={value} value={value}>{value}</option>)}
              </select>
            </label>
            <label className="form-label">Lote
              <select value={filters.lot} onChange={setFilter("lot")} className="form-control mt-1.5">
                <option value="">Todos</option>
                {options.lots.map((value) => <option key={value} value={value}>{value}</option>)}
              </select>
            </label>
            <label className="form-label">Posición
              <select value={filters.position} onChange={setFilter("position")} className="form-control mt-1.5">
                <option value="">Todas</option>
                {options.positions.map((value) => <option key={value} value={value}>{value}</option>)}
              </select>
            </label>
            {activeFilters > 0 ? (
              <div className="list-toolbar-actions">
                <button type="button" className="button-ghost button-sm" onClick={() => setFilters(EMPTY_FILTERS)}>Limpiar filtros</button>
              </div>
            ) : null}
          </FilterDisclosure>
        </div>

        {visible.length > 0 ? (
          <p className="stock-modal-totals">
            <span className="body-strong">Total{filtered ? " (según búsqueda y filtros)" : ""}:</span>{" "}
            {totals.length ? totals.map(({ unit, total }) => `${formatQuantity.format(total)} ${unit}`).join(" · ") : "stock aún no cuantificado"}
            {undefinedCount > 0 ? <span className="stock-modal-undefined"> · {plural(undefinedCount, "pallet sin cantidad", "pallets sin cantidad")}</span> : null}
          </p>
        ) : null}

        {visible.length === 0 ? (
          <p className="stock-modal-empty">
            {pallets.length === 0 ? "No hay pallets en stock en este depósito." : "No hay pallets que coincidan con la búsqueda o los filtros."}
          </p>
        ) : (
          <ul className="stock-pallet-list" aria-label={`Pallets de ${warehouse.name}`}>
            {visible.map((pallet) => <StockPalletRow key={pallet.id} pallet={pallet} actions={actions} />)}
          </ul>
        )}

        <div className="stock-modal-foot">
          <span role="status">{filtered ? `${visible.length} de ${plural(pallets.length, "pallet", "pallets")}` : plural(visible.length, "pallet", "pallets")}</span>
          {actions.erpManaged ? <span className="meta">Los saldos del ERP se actualizan en cada sincronización.</span> : null}
        </div>
      </div>
    </Modal>
  );
}

/** "Volver a Stock" desde la ficha o la impresión reabre el detalle del depósito del pallet. */
function stockOrigin(pallet: PalletWithHistory): Origin {
  return pallet.warehouseCode ? `stock:${pallet.warehouseCode}` : "stock";
}

function StockPalletRow({ pallet, actions, warehouse }: { pallet: PalletWithHistory; actions: PalletActionsContext; warehouse?: string }) {
  const extra = (pallet.contents?.length ?? 0) - 1;
  const position = palletPosition(pallet) ?? NO_POSITION;
  const quantity = extra > 0 ? null : pallet.quantity === null ? "sin cantidad" : `${formatQuantity.format(pallet.quantity)} ${pallet.unitOfMeasure}`;
  return (
    <li className="stock-pallet-row">
      <Link href={withOrigin(`/dashboard/traceability?qr=${encodeURIComponent(pallet.qrCode)}`, stockOrigin(pallet))} className="stock-pallet-main"
        aria-label={`Ver trazabilidad del pallet ${pallet.qrCode}: ${pallet.productName}${extra > 0 ? ` y ${plural(extra, "producto más", "productos más")}` : ""}`}>
        <span className="code stock-pallet-code">{pallet.qrCode}</span>
        <span className="stock-pallet-product">
          <strong>{pallet.productName}</strong>
          {extra > 0 ? <span className="stock-pallet-extra">+{plural(extra, "producto", "productos")}</span> : null}
        </span>
        <span className="stock-pallet-meta">
          {warehouse ? <span>{warehouse} ·</span> : null}
          <span className="code">{position}</span>
          <span>· Lote {pallet.batchNumber}</span>
          {quantity ? <span>· {quantity}</span> : null}
        </span>
      </Link>
      <span className="stock-pallet-side">
        <PalletStatusBadge status={pallet.status} />
        <PalletRowActions pallet={pallet} existingBatches={actions.existingBatches} existingProducts={actions.existingProducts} erpManaged={actions.erpManaged} origin={stockOrigin(pallet)} />
      </span>
    </li>
  );
}
