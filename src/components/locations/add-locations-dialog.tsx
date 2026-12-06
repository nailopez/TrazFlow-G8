"use client";
import { useState, useTransition, type FormEvent } from "react";
import { InlineAlert } from "@/components/ui/design-system";
import { Modal } from "@/components/ui/modal";
import { createLocation } from "@/lib/locations/actions";
import { LOCATION_COORDINATES } from "@/lib/locations/coordinates";
import { DEFAULT_LAYOUT, type WarehouseLayout } from "@/lib/warehouses/layout";
import type { LocationActionState } from "@/lib/locations/types";
import { activeWarehouses, warehouseLabel, type Warehouse } from "@/lib/warehouses/types";
import { LocationGenerator } from "./location-generator";
import { SearchableSelect } from "./searchable-select";
import { useLocationFeedback } from "./use-location-feedback";

const initial: LocationActionState = { error: null, success: null };

/**
 * Pestaña "Una posición": el alta de a una que antes era "Crear ubicación". La usan los dos roles; la capacidad
 * solo la ve logística (el servidor la rechaza para depósito).
 */
export function SingleLocationForm({ warehouses, layouts, initialWarehouse = "", canSetCapacity }: {
  warehouses: Warehouse[]; layouts: Record<string, WarehouseLayout>; initialWarehouse?: string; canSetCapacity: boolean;
}) {
  const created = useLocationFeedback();
  const [creating, startCreate] = useTransition();
  const active = activeWarehouses(warehouses);
  const [creationWarehouse, setCreationWarehouse] = useState(active.some((w) => w.code === initialWarehouse) ? initialWarehouse : "");
  const selectedWarehouse = creationWarehouse || (active.length === 1 ? active[0].code : "");
  const selectedLayout = selectedWarehouse ? layouts[selectedWarehouse] ?? DEFAULT_LAYOUT : null;

  function submitCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (creating) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    created.clear();
    startCreate(async () => {
      try {
        const result = await createLocation(initial, data);
        created.show(result);
        if (result.success && form.isConnected) form.reset();
      } catch {
        created.show({ error: "No se pudo confirmar la creación. Actualizá el catálogo antes de volver a intentar.", success: null });
      }
    });
  }
  return <div className="space-y-4">
    <p className="meta">{active.length === 1 ? `Depósito ${warehouseLabel(active[0])} · ` : ""}Los códigos y coordenadas permanecen estables.</p>
    <form onSubmit={submitCreate} onChange={created.clearError} aria-busy={creating} className="add-location-grid">
      <label className="form-label">Código único<input name="code" disabled={creating} required maxLength={40} pattern="[A-Za-z0-9][A-Za-z0-9_-]{0,39}" className="form-control mt-2" /></label>
      {active.length > 1 ? <SearchableSelect label="Depósito" placeholder="Seleccioná el depósito" name="warehouseCode" value={selectedWarehouse} required disabled={creating} options={active.map((warehouse) => ({ value: warehouse.code, label: warehouseLabel(warehouse) }))} onChange={(value) => { setCreationWarehouse(value); created.clearError(); }} /> : <input type="hidden" name="warehouseCode" value={selectedWarehouse} />}
      {selectedLayout?.map((level, index) => <label key={`${selectedWarehouse}-${index}`} className="form-label">{level.label}<input name={LOCATION_COORDINATES[index]} disabled={creating} required maxLength={40} className="form-control mt-2" /></label>)}
      {canSetCapacity && <label className="form-label">Capacidad máxima (pallets, opcional)<input name="capacity" type="number" min="1" max="2147483647" step="1" disabled={creating} className="form-control mt-2" /></label>}
      <button disabled={creating || !selectedLayout} className="button-primary add-location-submit">{creating ? "Creando…" : "Crear ubicación"}</button>
      <div className="add-location-result"><Result state={created.state} /></div>
    </form>
  </div>;
}

function Result({ state }: { state: LocationActionState }) {
  return <>{state.error && <InlineAlert variant="danger">{state.error}</InlineAlert>}{state.success && <InlineAlert variant="success">{state.success}</InlineAlert>}</>;
}

/** "Agregar posiciones": una por vez (los dos roles) o varias por rango (solo logística). */
export function AddLocationsDialog({ open, onClose, warehouses, layouts, warehouseCode, canGenerate }: {
  open: boolean; onClose: () => void; warehouses: Warehouse[]; layouts: Record<string, WarehouseLayout>; warehouseCode: string; canGenerate: boolean;
}) {
  const [tab, setTab] = useState<"one" | "range">("one");
  return <Modal open={open} onClose={onClose} title="Agregar posiciones" description="Sumá posiciones al depósito. Después imprimí su QR desde el detalle de cada casilla.">
    {canGenerate && <div className="seg add-location-tabs" role="group" aria-label="Cómo agregar">
      <button type="button" className="seg-item" aria-pressed={tab === "one"} onClick={() => setTab("one")}>Una posición</button>
      <button type="button" className="seg-item" aria-pressed={tab === "range"} onClick={() => setTab("range")}>Varias por rango</button>
    </div>}
    {tab === "range" && canGenerate
      ? <LocationGenerator warehouses={warehouses} layouts={layouts} initialWarehouse={warehouseCode} />
      : <SingleLocationForm warehouses={warehouses} layouts={layouts} initialWarehouse={warehouseCode} canSetCapacity={canGenerate} />}
  </Modal>;
}
