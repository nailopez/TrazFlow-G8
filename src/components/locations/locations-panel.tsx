"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { ClipboardCheck, PackageSearch, Plus, ScanLine, Search, X } from "lucide-react";
import { QrScanner } from "@/components/pallet-validation/qr-scanner";
import { EmptyState } from "@/components/ui/design-system";
import { Modal } from "@/components/ui/modal";
import { occupancyCounts } from "@/lib/locations/capacity";
import { findScannedLocation } from "@/lib/locations/rules";
import { MAX_PALLET_HINTS, matchesPosition, palletHints, placesSummary, shelfAisles, warehousePositions, type PalletHint } from "@/lib/locations/shelves";
import { PALLET_STATUS_LABELS } from "@/lib/pallets/labels";
import { resolvePalletScan } from "@/lib/scans/pallet-code-actions";
import type { WarehouseLocation } from "@/lib/locations/types";
import { DEFAULT_LAYOUT, type WarehouseLayout } from "@/lib/warehouses/layout";
import type { Pallet } from "@/lib/types";
import { warehouseLabel, type Warehouse } from "@/lib/warehouses/types";
import { AddLocationsDialog } from "./add-locations-dialog";
import { CapacityEditor } from "./capacity-editor";
import { PalletMoveForm } from "./pallet-move-form";
import { NoPositionSelected, PositionDetail, ShelfBoard, ShelfLegend } from "./shelf-board";
import { withOrigin } from "@/lib/navigation/back-link";

/** Debajo de este ancho el detalle de la posición se abre en un diálogo en vez de al costado. */
const NARROW = 900;

/** Refleja el depósito elegido en la URL, para que sobreviva a una recarga. */
function setUrlParam(name: string, value: string) {
  const params = new URLSearchParams(window.location.search);
  if (value) params.set(name, value);
  else params.delete(name);
  const query = params.toString();
  window.history.replaceState(null, "", query ? `?${query}` : window.location.pathname);
}

/** Depósito con el que arranca: el de ?deposito=, el del pallet de ?pallet=, o el primero activo con posiciones. */
function startWarehouse(warehouses: Warehouse[], locations: WarehouseLocation[], initialWarehouse: string, palletWarehouse: string | null | undefined) {
  if (warehouses.some((w) => w.code === initialWarehouse)) return initialWarehouse;
  if (palletWarehouse && warehouses.some((w) => w.code === palletWarehouse)) return palletWarehouse;
  const withPositions = new Set(locations.map((l) => l.warehouse_code));
  return (warehouses.find((w) => w.active && withPositions.has(w.code)) ?? warehouses.find((w) => w.active) ?? warehouses[0])?.code ?? "";
}

export function LocationsPanel({ locations, pallets, warehouses = [], layouts = {}, locationIds, companyId, canMove, canGenerate = false, initialPalletId = "", initialWarehouse = "", countingWarehouses = [] }: {
  locations: WarehouseLocation[]; pallets: Pallet[]; warehouses?: Warehouse[]; layouts?: Record<string, WarehouseLayout>; locationIds: Record<string, string | null>; companyId: string; canMove: boolean; canGenerate?: boolean; initialPalletId?: string;
  /** Depósito con el que arranca (viene de Stock: "Ver mapa de ubicaciones"). */
  initialWarehouse?: string;
  /** Depósitos con un conteo de inventario abierto: el botón dice "Retomar conteo". */
  countingWarehouses?: string[];
}) {
  const initialPallet = pallets.find((p) => p.id === initialPalletId);
  // Se muestran los depósitos activos y los inactivos que todavía tienen posiciones.
  const visibleWarehouses = useMemo(() => {
    const withPositions = new Set(locations.map((l) => l.warehouse_code));
    return warehouses.filter((w) => w.active || withPositions.has(w.code));
  }, [warehouses, locations]);
  const [warehouseCode, setWarehouseCode] = useState(() => startWarehouse(visibleWarehouses, locations, initialWarehouse, initialPallet?.warehouseCode));
  const [selectedId, setSelectedId] = useState<string | null>(initialPallet ? locationIds[initialPallet.id] ?? null : null);
  // ?pallet= (desde Trazabilidad): logística llega con el pallet buscado; depósito, con el diálogo de mover abierto.
  const [search, setSearch] = useState(initialPallet && !canMove ? initialPallet.qrCode : "");
  const [onlyFree, setOnlyFree] = useState(false);
  const [move, setMove] = useState<{ palletId: string; locationId: string } | null>(initialPallet && canMove ? { palletId: initialPallet.id, locationId: "" } : null);
  const [adding, setAdding] = useState(false);
  const [editingCapacity, setEditingCapacity] = useState<WarehouseLocation | null>(null);
  const [narrow, setNarrow] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [resolving, startResolving] = useTransition();
  const boardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = boardRef.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const update = () => setNarrow(node.clientWidth < NARROW);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const counts = useMemo(() => occupancyCounts(pallets), [pallets]);
  const warehouse = visibleWarehouses.find((w) => w.code === warehouseCode);
  const layout = layouts[warehouseCode] ?? DEFAULT_LAYOUT;
  const positions = useMemo(() => warehousePositions(locations, pallets, warehouseCode), [locations, pallets, warehouseCode]);
  const visible = useMemo(() => positions.filter((p) => matchesPosition(p, search, onlyFree)), [positions, search, onlyFree]);
  const aisles = useMemo(() => shelfAisles(visible, positions, layout.length), [visible, positions, layout.length]);
  const summary = placesSummary(positions);
  const selected = positions.find((p) => p.location.id === selectedId) ?? null;
  const counting = countingWarehouses.includes(warehouseCode);
  const filtering = Boolean(search.trim()) || onlyFree;
  const name = warehouse ? warehouseLabel(warehouse) : warehouseCode;
  const hints = useMemo(() => palletHints(pallets, locations, search, warehouseCode), [pallets, locations, search, warehouseCode]);

  /** `keepSearch`: el link "está en Depósito X" cambia de depósito sin perder lo que se buscó. */
  function changeWarehouse(code: string, keepSearch = false) {
    setWarehouseCode(code);
    setSelectedId(null);
    if (!keepSearch) setSearch("");
    setOnlyFree(false);
    setScanError(null);
    setUrlParam("deposito", code);
  }

  /** Escanear hace la misma búsqueda: un pallet queda en la barra; la etiqueta de una posición abre su casilla. */
  function onScan(value: string) {
    setScanning(false);
    setScanError(null);
    const code = value.trim();
    const pallet = pallets.find((p) => p.qrCode === code);
    if (pallet) { setSearch(pallet.qrCode); return; }
    const location = findScannedLocation(locations, value);
    if (location && visibleWarehouses.some((w) => w.code === location.warehouse_code)) {
      changeWarehouse(location.warehouse_code);
      setSelectedId(location.id);
      return;
    }
    startResolving(async () => {
      try {
        const identity = await resolvePalletScan(value);
        const found = identity ? pallets.find((p) => p.id === identity.id) : undefined;
        if (found) setSearch(found.qrCode);
        else setScanError("No encontramos un pallet ni una posición con ese código.");
      } catch {
        setScanError("No se pudo consultar el código. Intentá nuevamente.");
      }
    });
  }

  function warehouseLink(code: string | null) {
    const target = visibleWarehouses.find((w) => w.code === code);
    if (!target) return <b>{code}</b>;
    if (target.code === warehouseCode) return <b>{target.name || target.code}</b>;
    return <button type="button" className="ubi-hint-link" onClick={() => changeWarehouse(target.code, true)}>{target.name || target.code}</button>;
  }

  function hintText(hint: PalletHint) {
    const code = <Link className="code ubi-hint-code" href={withOrigin(`/dashboard/traceability?qr=${encodeURIComponent(hint.pallet.qrCode)}`, warehouseCode ? `ubicaciones:${warehouseCode}` : "ubicaciones")} aria-label={`Ver trazabilidad del pallet ${hint.pallet.qrCode}`}>{hint.pallet.qrCode}</Link>;
    if (hint.kind === "other") return <>{code} está en {warehouseLink(hint.warehouseCode)}</>;
    if (hint.kind === "unplaced") return <>{code} está en {warehouseLink(hint.warehouseCode)}, sin posición</>;
    if (hint.kind === "no_warehouse") return <>{code} no tiene depósito asignado</>;
    return <>{code} ya no está en depósito ({PALLET_STATUS_LABELS[hint.pallet.status].toLocaleLowerCase("es-AR")})</>;
  }

  const detail = selected ? <PositionDetail position={selected} warehouseName={name} layout={layout} canMove={canMove} canEditCapacity={canGenerate} canSeeStock={canGenerate}
    onPlace={() => setMove({ palletId: "", locationId: selected.location.id })} onEditCapacity={() => setEditingCapacity(selected.location)} /> : null;

  if (!visibleWarehouses.length) {
    return <EmptyState title="Todavía no hay depósitos" description={canGenerate ? "Cargá un depósito en Administrar depósitos para empezar a registrar sus posiciones." : "Pedile a logística que cargue un depósito para empezar a registrar posiciones."} />;
  }

  return <div className="ubi-board" ref={boardRef}>
    <div className="ubi-actionbar">
      {visibleWarehouses.length > 1 && (visibleWarehouses.length <= 4
        ? <div className="seg" role="group" aria-label="Depósito">
          {visibleWarehouses.map((w) => <button key={w.code} type="button" className="seg-item" aria-pressed={w.code === warehouseCode} onClick={() => changeWarehouse(w.code)}>
            {w.name || w.code}{countingWarehouses.includes(w.code) ? <><span className="stock-count-dot-inline" aria-hidden="true" /><span className="sr-only"> (conteo en curso)</span></> : null}
          </button>)}
        </div>
        : <label className="ubi-select"><span className="label">Depósito</span>
          <select className="form-control" value={warehouseCode} onChange={(e) => changeWarehouse(e.target.value)}>
            {visibleWarehouses.map((w) => <option key={w.code} value={w.code}>{warehouseLabel(w)}{w.active ? "" : " (inactivo)"}</option>)}
          </select>
        </label>)}
      <span className="ubi-spacer" />
      <Link href={`/dashboard/inventory/count?deposito=${encodeURIComponent(warehouseCode)}&desde=ubicaciones`} className="button-secondary">
        <ClipboardCheck aria-hidden="true" />{counting ? "Retomar conteo" : "Contar inventario"}{counting ? <span className="stock-count-dot-inline" aria-hidden="true" /> : null}
      </Link>
      {canMove ? <button type="button" className="button-secondary" onClick={() => setMove({ palletId: "", locationId: "" })}>
        <PackageSearch aria-hidden="true" />Ubicar o mover pallet
      </button> : null}
      <button type="button" className="button-primary" onClick={() => setAdding(true)}><Plus aria-hidden="true" />Agregar posiciones</button>
    </div>

    {warehouse && !warehouse.active ? <p className="ubi-inactive">Este depósito está inactivo: se ven sus posiciones, pero no se pueden agregar nuevas.</p> : null}

    <div className="ubi-summary">
      <p>{summary.capacity > 0 ? `${summary.used} de ${summary.capacity} lugares usados · ` : ""}{summary.positions} {summary.positions === 1 ? "posición" : "posiciones"} · {summary.pallets} {summary.pallets === 1 ? "pallet" : "pallets"}</p>
      <div className="ubi-summary-tools">
        <div className="ubi-search">
          <Search aria-hidden="true" />
          <input type="search" value={search} onChange={(e) => { setSearch(e.target.value); setScanError(null); }} placeholder="Posición, pallet o producto" aria-label="Buscar posición o pallet" />
          {search ? <button type="button" onClick={() => setSearch("")} aria-label="Limpiar búsqueda"><X aria-hidden="true" /></button> : null}
        </div>
        <button type="button" className="button-secondary button-icon ubi-scan" disabled={resolving} aria-busy={resolving} onClick={() => { setScanError(null); setScanning(true); }}
          aria-label="Escanear QR de un pallet o una posición" title="Escanear QR"><ScanLine aria-hidden="true" /></button>
        <button type="button" className="ubi-toggle" role="switch" aria-checked={onlyFree} onClick={() => setOnlyFree((value) => !value)}>
          <span className="ubi-toggle-track" aria-hidden="true"><i /></span>Solo con lugar libre
        </button>
      </div>
    </div>
    {hints.length > 0 || scanError ? <ul className="ubi-hints" aria-label="Pallets fuera de estas estanterías">
      {scanError ? <li className="is-error" role="alert">{scanError}</li> : null}
      {hints.slice(0, MAX_PALLET_HINTS).map((hint) => <li key={hint.pallet.id}>{hintText(hint)}</li>)}
      {hints.length > MAX_PALLET_HINTS ? <li className="meta">y {hints.length - MAX_PALLET_HINTS} más: escribí el código completo.</li> : null}
    </ul> : null}
    <p role="status" className="sr-only">{filtering ? `${visible.length} ${visible.length === 1 ? "posición coincide" : "posiciones coinciden"}` : ""}</p>

    <div className="ubi-layout">
      <section className="panel ubi-card" aria-labelledby="ubi-card-title">
        <div className="panel-head">
          <h2 id="ubi-card-title" className="panel-title">{name}</h2>
          <p className="meta">{layout.length >= 3
            ? `Cada ${layout[0].label.toLocaleLowerCase("es-AR")} muestra sus estanterías de frente: una columna por ${layout[1].label.toLocaleLowerCase("es-AR")}, los niveles de arriba hacia abajo.`
            : "Tocá una casilla para ver qué tiene."}</p>
        </div>
        <div className="ubi-card-body">
          {aisles.length === 0
            ? <EmptyState title={positions.length === 0 ? "Este depósito no tiene posiciones" : "No hay coincidencias"}
              description={positions.length === 0 ? "Agregá la primera con «Agregar posiciones»." : hints.length ? "Lo que buscás no está en las estanterías de este depósito: mirá el aviso de arriba." : "Probá con otro código de posición o pallet, o quitá el filtro de lugar libre."}
              action={filtering ? <button type="button" className="button-secondary button-sm" onClick={() => { setSearch(""); setOnlyFree(false); }}>Limpiar filtros</button> : undefined} />
            : <ShelfBoard aisles={aisles} layout={layout} selectedId={selectedId} onSelect={setSelectedId} />}
          {positions.length > 0 ? <ShelfLegend /> : null}
        </div>
        <div className="panel-foot meta">{summary.positions} {summary.positions === 1 ? "posición" : "posiciones"}{summary.capacity > 0 ? ` · capacidad total ${summary.capacity} pallets` : ""} · la capacidad es orientativa</div>
      </section>
      {!narrow ? <aside className="ubi-side" aria-label="Detalle de la posición">{detail ?? <NoPositionSelected />}</aside> : null}
    </div>

    <Modal open={narrow && Boolean(selected)} onClose={() => setSelectedId(null)} title="Detalle de la posición">{detail}</Modal>
    <Modal open={Boolean(move)} onClose={() => setMove(null)} title="Ubicar o mover pallet" description="Escaneá el pallet y la posición donde lo dejaste, y confirmá.">
      {move ? <PalletMoveForm locations={locations} pallets={pallets} warehouses={warehouses} layouts={layouts} locationIds={locationIds} counts={counts}
        companyId={companyId} canMove={canMove} initialPalletId={move.palletId} initialLocationId={move.locationId} /> : null}
    </Modal>
    <AddLocationsDialog open={adding} onClose={() => setAdding(false)} warehouses={warehouses} layouts={layouts} warehouseCode={warehouseCode} canGenerate={canGenerate} />
    {scanning && <QrScanner palletFormats title="Escanear QR" description="Apuntá la cámara a la etiqueta de un pallet o de una posición." disabled={resolving} onCancel={() => setScanning(false)} onScan={onScan} />}
    {editingCapacity && <CapacityEditor location={editingCapacity} count={counts.get(editingCapacity.id) ?? 0} onClose={() => setEditingCapacity(null)} />}
  </div>;
}
