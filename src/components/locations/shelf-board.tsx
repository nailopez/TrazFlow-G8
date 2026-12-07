"use client";
import Link from "next/link";
import { Boxes, ClipboardCheck, MapPin, PackagePlus, Pencil, TriangleAlert, X } from "lucide-react";
import type { ShelfAisle, ShelfPosition } from "@/lib/locations/shelves";
import { placesLabel } from "@/lib/locations/shelves";
import { formatLocationCoordinates } from "@/lib/locations/format";
import type { WarehouseLayout } from "@/lib/warehouses/layout";
import { LocationQr } from "./location-qr";
import { withOrigin } from "@/lib/navigation/back-link";

const LEGEND = [
  ["empty", "Libre"], ["available", "Con lugar"], ["almost", "Casi completa"], ["full", "Completa"], ["over", "Excedida"], ["nocap", "Sin capacidad"],
] as const;

const show = (value: string | null) => value ?? "—";
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

function occupancyText(position: ShelfPosition) {
  const capacity = position.location.capacity;
  return capacity === null ? "Sin capacidad" : `${position.count} / ${capacity}`;
}

/** Etiqueta corta de la casilla: la última coordenada cargada, con su nombre ("Nivel 2", "Posición 1"). */
function boxTag(position: ShelfPosition, layout: WarehouseLayout) {
  const values = [position.location.aisle, position.location.rack, position.location.level, position.location.position];
  for (let index = Math.min(layout.length, 4) - 1; index >= 0; index--) {
    if (values[index] != null && values[index] !== "") return `${layout[index].label} ${values[index]}`;
  }
  return position.location.code;
}

function PositionBox({ position, layout, selected, onSelect }: {
  position: ShelfPosition; layout: WarehouseLayout; selected: boolean; onSelect: (id: string) => void;
}) {
  const { count, pallets, state } = position;
  const aria = `Posición ${position.location.code}. ${position.location.capacity === null ? "Sin capacidad cargada" : `${count} de ${position.location.capacity} pallets`}. ${count === 0 ? "Libre" : `${plural(count, "pallet", "pallets")}: ${pallets.map((p) => p.qrCode).join(", ")}`}`;
  return <button type="button" className={`ubi-pos is-${state}`} aria-pressed={selected} aria-label={aria} onClick={() => onSelect(position.location.id)}>
    <span className="ubi-pos-top">
      <span className="ubi-pos-tag">{boxTag(position, layout)}</span>
      <span className={`ubi-pos-occ${position.location.capacity === null ? " is-nocap" : ""}`}>{occupancyText(position)}</span>
    </span>
    <span className="ubi-pos-body">
      {count === 0 ? <span className="ubi-free">Libre</span> : <>
        {pallets.slice(0, 2).map((pallet) => <span className="code ubi-pallet" key={pallet.id}>{pallet.qrCode}</span>)}
        {count > 2 ? <span className="ubi-more">+{count - 2} más</span> : null}
      </>}
    </span>
    {state === "over" ? <span className="ubi-over"><TriangleAlert aria-hidden="true" />Excedida</span> : null}
  </button>;
}

/** Los pasillos con sus estanterías de frente: una columna por estantería y los niveles de arriba hacia abajo. */
export function ShelfBoard({ aisles, layout, selectedId, onSelect }: {
  aisles: ShelfAisle[]; layout: WarehouseLayout; selectedId: string | null; onSelect: (id: string) => void;
}) {
  return <>
    {aisles.map((aisle) => {
      const ratio = aisle.totals.capacity > 0 ? Math.min(1, aisle.totals.used / aisle.totals.capacity) : 0;
      const title = aisle.value === null ? "Posiciones" : `${layout[0]?.label ?? "Pasillo"} ${aisle.value}`;
      return <section className="ubi-aisle" key={aisle.value ?? ""} aria-label={title}>
        <div className="ubi-aisle-head">
          <h3 className="ubi-aisle-label">{title}</h3>
          <span className="ubi-aisle-bar" aria-hidden="true"><i style={{ width: `${ratio * 100}%` }} /></span>
          <span className="ubi-aisle-count">{placesLabel(aisle.totals)}</span>
        </div>
        {aisle.columns ? <div className="ubi-shelves">
          {aisle.columns.map((column) => <div className="ubi-shelf" key={column.value ?? ""}>
            <div className="ubi-stack">
              {column.levels.map((level) => <div className="ubi-level" key={level.value ?? ""}>
                {level.positions.map((position) => <PositionBox key={position.location.id} position={position} layout={layout} selected={selectedId === position.location.id} onSelect={onSelect} />)}
              </div>)}
            </div>
            <span className="ubi-shelf-name">{layout[1]?.label ?? "Estantería"} {show(column.value)}</span>
          </div>)}
        </div> : <div className="ubi-flat">
          {aisle.flat.map((position) => <PositionBox key={position.location.id} position={position} layout={layout} selected={selectedId === position.location.id} onSelect={onSelect} />)}
        </div>}
      </section>;
    })}
  </>;
}

export function ShelfLegend() {
  return <ul className="ubi-legend" aria-label="Leyenda de ocupación">
    {LEGEND.map(([state, label]) => <li className="ubi-legend-item" key={state}><i className={`ubi-swatch is-${state}`} aria-hidden="true" />{label}</li>)}
  </ul>;
}

/** Detalle de una posición: ocupación, pallets, etiqueta QR y acciones según el rol. */
export function PositionDetail({ position, warehouseName, layout, canMove, canEditCapacity, canSeeStock, onPlace, onEditCapacity, onClose }: {
  position: ShelfPosition; warehouseName: string; layout: WarehouseLayout; canMove: boolean; canEditCapacity: boolean; canSeeStock: boolean;
  onPlace: () => void; onEditCapacity: () => void; onClose?: () => void;
}) {
  const { location, count, pallets, state, label, percent } = position;
  const coordinates = formatLocationCoordinates(location, layout);
  return <div className="ubi-detail">
    <div className="ubi-detail-head">
      <div className="min-w-0">
        <p className="code ubi-detail-code">{location.code}</p>
        <p className="ubi-detail-meta">{warehouseName}{coordinates ? ` · ${coordinates}` : ""}</p>
      </div>
      {onClose ? <button type="button" className="button-ghost button-icon" onClick={onClose} aria-label="Cerrar detalle de la posición"><X aria-hidden="true" /></button> : null}
    </div>

    <div className="ubi-occ-block">
      <span className="label">Ocupación</span>
      <p className="ubi-occ-value">{location.capacity === null ? `${plural(count, "pallet", "pallets")} · capacidad sin definir` : `${count} de ${plural(location.capacity, "pallet", "pallets")}`}{percent !== null ? <span className="ubi-occ-state"> · {Number(percent.toFixed(1))}% · {label}</span> : null}</p>
      {percent !== null ? <span className="ubi-occ-track" role="progressbar" aria-label={`Ocupación de ${location.code}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(percent, 100)} aria-valuetext={`${Number(percent.toFixed(1))}%`}><i className={`is-${state}`} style={{ width: `${Math.min(percent, 100)}%` }} /></span> : null}
      <p className="meta">La capacidad es orientativa y no bloquea los movimientos.</p>
    </div>

    <div className="ubi-pallets-block">
      <span className="label">Pallets en esta posición</span>
      {count === 0 ? <>
        <p className="ubi-empty-pos">Esta posición está libre.</p>
        {!canMove ? <p className="meta">Solo el rol Depósito puede ubicar pallets.</p> : null}
      </> : <ul className="ubi-pallet-list">
        {pallets.map((pallet) => <li className="ubi-pallet-row" key={pallet.id}>
          <span className="ubi-pallet-main">
            <span className="code ubi-pallet-code">{pallet.qrCode}</span>
            <span className="ubi-pallet-product">{pallet.productName}{pallet.batchNumber ? ` · Lote ${pallet.batchNumber}` : ""}</span>
          </span>
          <Link className="table-action" href={withOrigin(`/dashboard/traceability?qr=${encodeURIComponent(pallet.qrCode)}`, `ubicaciones:${location.warehouse_code}`)} aria-label={`Ver trazabilidad del pallet ${pallet.qrCode}`}>Ficha</Link>
        </li>)}
      </ul>}
    </div>

    <div className="ubi-detail-actions">
      {canMove ? <button type="button" className="button-primary button-sm" onClick={onPlace}><PackagePlus aria-hidden="true" />Ubicar un pallet acá</button> : null}
      <LocationQr location={location} layout={layout} />
      <Link className="button-secondary button-sm" href={`/dashboard/inventory/count?deposito=${encodeURIComponent(location.warehouse_code)}&posicion=${encodeURIComponent(location.code)}&desde=ubicaciones`}><ClipboardCheck aria-hidden="true" />Contar inventario de esta posición</Link>
      {canEditCapacity ? <button type="button" className="button-secondary button-sm" onClick={onEditCapacity}><Pencil aria-hidden="true" />Editar capacidad</button> : null}
      {canSeeStock ? <Link className="button-ghost button-sm" href={`/dashboard/inventory?deposito=${encodeURIComponent(location.warehouse_code)}`}><Boxes aria-hidden="true" />Ver stock del depósito</Link> : null}
    </div>
  </div>;
}

export function NoPositionSelected() {
  return <div className="ubi-detail-empty">
    <MapPin aria-hidden="true" />
    <p className="body-strong">Elegí una posición</p>
    <p className="meta">Tocá una casilla para ver qué tiene.</p>
  </div>;
}
