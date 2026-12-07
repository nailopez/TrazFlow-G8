"use client";
import Link from "next/link";
import { useCallback, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ScanLine } from "lucide-react";
import { resolvePalletScan } from "@/lib/scans/pallet-code-actions";
import { QrScanner } from "@/components/pallet-validation/qr-scanner";
import { PalletScanDetails } from "@/components/pallets/pallet-scan-details";
import { InlineAlert } from "@/components/ui/design-system";
import { assignLocation } from "@/lib/locations/actions";
import { canLocatePallet, findScannedLocation } from "@/lib/locations/rules";
import { formatLocationCoordinates } from "@/lib/locations/format";
import { DEFAULT_LAYOUT, type WarehouseLayout } from "@/lib/warehouses/layout";
import type { LocationActionState, WarehouseLocation } from "@/lib/locations/types";
import type { Pallet } from "@/lib/types";
import type { Warehouse } from "@/lib/warehouses/types";
import { useLocationFeedback } from "./use-location-feedback";
import { SearchableSelect } from "./searchable-select";
import { occupancy } from "@/lib/locations/capacity";
import { suggestLocation } from "@/lib/locations/suggest";
import { withOrigin } from "@/lib/navigation/back-link";

const initial: LocationActionState = { error: null, success: null };
function Result({ state }: { state: LocationActionState }) {
  return <>{state.error && <InlineAlert variant="danger">{state.error}</InlineAlert>}{state.success && <InlineAlert variant="success">{state.success}</InlineAlert>}</>;
}

/**
 * Registrar dónde quedó un pallet (solo depósito) o consultar dónde está (logística). Es el mismo formulario que
 * estaba fijo en la página; ahora vive en el diálogo "Ubicar o mover pallet". `initialLocationId` llega desde
 * "Ubicar un pallet acá" en el detalle de una posición.
 */
export function PalletMoveForm({ locations, pallets, warehouses = [], layouts = {}, locationIds, counts, companyId, canMove, initialPalletId = "", initialLocationId = "" }: {
  locations: WarehouseLocation[]; pallets: Pallet[]; warehouses?: Warehouse[]; layouts?: Record<string, WarehouseLayout>;
  locationIds: Record<string, string | null>; counts: ReadonlyMap<string, number>; companyId: string; canMove: boolean;
  initialPalletId?: string; initialLocationId?: string;
}) {
  const router = useRouter();
  const moved = useLocationFeedback();
  const [moving, startMove] = useTransition();
  const [resolving, startResolving] = useTransition();
  const [palletId, setPalletId] = useState(initialPalletId);
  const [locationId, setLocationId] = useState(initialLocationId);
  const [scan, setScan] = useState<"pallet" | "location" | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanVersion, setScanVersion] = useState(0);
  const pallet = pallets.find((p) => p.id === palletId);
  // TRZ-101: un pallet solo se ubica en su depósito (mover entre depósitos es una transferencia, fuera de alcance).
  const destinations = pallet?.warehouseCode ? locations.filter((l) => l.warehouse_code === pallet.warehouseCode) : locations;
  const destination = destinations.find((l) => l.id === locationId);
  const locationDescription = (location: WarehouseLocation) => formatLocationCoordinates(location, layouts[location.warehouse_code] ?? DEFAULT_LAYOUT);
  const sameLocation = Boolean(pallet && destination && locationIds[palletId] === locationId);
  const suggestion = canMove ? suggestLocation(pallet ? { ...pallet, currentLocationId: locationIds[pallet.id] ?? null } : undefined, companyId, warehouses, locations, counts) : { kind: "ineligible" as const };
  const destinationCount = destination ? counts.get(destination.id) ?? 0 : 0;
  const destinationOccupancy = destination ? occupancy(destinationCount, destination.capacity) : null;
  const clearMoveError = moved.clearError;

  const choosePallet = useCallback((id: string) => {
    // El destino elegido desde una posición se conserva si el pallet nuevo es de ese mismo depósito.
    const preset = initialLocationId && locationId === initialLocationId
      ? locations.find((l) => l.id === initialLocationId)?.warehouse_code === pallets.find((p) => p.id === id)?.warehouseCode
      : false;
    if (id !== palletId && !preset) setLocationId("");
    setPalletId(id);
  }, [palletId, locationId, initialLocationId, locations, pallets]);

  function submitMove(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (moving || resolving || !pallet || !destination || sameLocation || !canLocatePallet(pallet.status)) return;
    const data = new FormData(event.currentTarget);
    moved.clear();
    setScanError(null);
    startMove(async () => {
      try {
        moved.show(await assignLocation(initial, data));
      } catch {
        moved.show({ error: "No se pudo confirmar el resultado del movimiento. Actualizá los datos antes de volver a intentar.", success: null });
      }
    });
  }
  const onScan = useCallback((value: string) => {
    setScan(null); setScanError(null); clearMoveError();
    if (scan === "pallet") {
      setScanVersion((version) => version + 1);
      const found = pallets.find((p) => p.qrCode === value && value === value.trim());
      if (found) { choosePallet(found.id); return; }
      startResolving(async () => {
        try {
          const identity = await resolvePalletScan(value);
          if (identity && pallets.some((p) => p.id === identity.id)) {
            choosePallet(identity.id);
          } else {
            choosePallet("");
            setScanError("El pallet no existe o no está disponible para ubicar.");
          }
        } catch {
          choosePallet("");
          setScanError("No se pudo consultar el código. Intentá nuevamente.");
        }
      });
    } else {
      const found = findScannedLocation(locations, value);
      if (!found) { setScanError("La ubicación no existe o no pertenece a tu empresa."); return; }
      const scannedPalletWarehouse = pallets.find((p) => p.id === palletId)?.warehouseCode;
      if (scannedPalletWarehouse && found.warehouse_code !== scannedPalletWarehouse) {
        setScanError(`La ubicación ${found.code} es del depósito ${found.warehouse_code} y el pallet está en ${scannedPalletWarehouse}.`);
        return;
      }
      setLocationId(found.id);
    }
  }, [scan, pallets, locations, palletId, clearMoveError, choosePallet, setScan]);

  const busy = moving || resolving;
  return <>
    <form onSubmit={submitMove} aria-busy={busy} className="move-form">
      <div className="move-field">
        <SearchableSelect label="Pallet" placeholder="Seleccionar pallet" name="palletId" value={palletId} required disabled={busy} options={pallets.map((p) => ({ value: p.id, label: `${p.qrCode} · ${p.productName}`, search: p.productSku }))} onChange={(value) => { choosePallet(value); clearMoveError(); setScanError(null); }} />
        <button type="button" className="button-secondary" disabled={busy} onClick={() => { setScanError(null); clearMoveError(); setScan("pallet"); }}><ScanLine aria-hidden="true" />Escanear pallet</button>
      </div>
      {pallet && <div className="move-current"><p>Ubicación actual: <strong>{pallet.currentLocation ?? "Sin asignar"}</strong></p><Link className="table-action" href={withOrigin(`/dashboard/traceability?qr=${encodeURIComponent(pallet.qrCode)}`, pallet.warehouseCode ? `ubicaciones:${pallet.warehouseCode}` : "ubicaciones")}>Ver ficha e historial</Link></div>}
      {pallet && <PalletScanDetails key={`${pallet.id}:${pallet.currentLocation}:${moved.state.success}:${scanVersion}`} qrCode={pallet.qrCode} />}
      {canMove && <>
        {suggestion.kind === "suggested" && <div className="move-suggestion"><strong>Ubicación sugerida</strong><p>{suggestion.location.warehouse_code} / {suggestion.location.code} · {locationDescription(suggestion.location)}</p><p>{suggestion.count}{suggestion.known ? ` / ${suggestion.location.capacity} pallets · ${Number(occupancy(suggestion.count, suggestion.location.capacity).percent?.toFixed(1))}% · ${occupancy(suggestion.count, suggestion.location.capacity).label}` : " pallets · Capacidad sin definir"}</p><p className="meta">{suggestion.known ? "Tiene el menor porcentaje de ocupación entre las ubicaciones disponibles." : "Tiene la menor cantidad de pallets entre las ubicaciones sin capacidad definida. El espacio disponible no está verificado: comprobalo físicamente."}</p><button type="button" className="button-secondary button-sm" disabled={busy} onClick={() => { setLocationId(suggestion.location.id); clearMoveError(); setScanError(null); }}>Aceptar sugerencia</button></div>}
        {suggestion.kind === "no_locations" && <InlineAlert>El depósito no tiene ubicaciones. Podés consultar el catálogo o seleccionar manualmente cuando exista una ubicación.</InlineAlert>}
        {suggestion.kind === "full" && <InlineAlert>No hay sugerencias disponibles: las ubicaciones con capacidad definida están completas. Podés elegir una manualmente.</InlineAlert>}
        <div className="move-field">
          <SearchableSelect label="Ubicación de destino" placeholder="Seleccionar ubicación" name="locationId" value={destination?.id ?? ""} required disabled={busy} options={destinations.map((l) => ({ value: l.id, label: `${l.warehouse_code} / ${l.code} · ${locationDescription(l)}` }))} onChange={(value) => { setLocationId(value); clearMoveError(); setScanError(null); }} />
          <button type="button" className="button-secondary" disabled={busy} onClick={() => { setScanError(null); clearMoveError(); setScan("location"); }}><ScanLine aria-hidden="true" />Escanear ubicación</button>
        </div>
        {destination && destinationOccupancy?.percent === null && <InlineAlert>La capacidad no está definida; no se puede verificar el espacio disponible. Comprobalo físicamente.</InlineAlert>}
        {destination && destinationOccupancy?.percent !== null && destinationOccupancy && destinationOccupancy.percent >= 100 && <InlineAlert>La ubicación está {destinationOccupancy.percent > 100 ? "con capacidad excedida" : "completa"}: {destinationCount} / {destination.capacity} pallets ({Number(destinationOccupancy.percent.toFixed(1))}%). La capacidad es orientativa.</InlineAlert>}
        <input type="hidden" name="expectedLocationId" value={palletId ? locationIds[palletId] ?? "" : ""} />
        {pallet && !canLocatePallet(pallet.status) && <InlineAlert variant="danger">El pallet ya no está en depósito.</InlineAlert>}
        {sameLocation && <InlineAlert>El pallet ya se encuentra en esta ubicación.</InlineAlert>}
        {pallet && destination && !sameLocation && <p className="move-confirm">Confirmar movimiento de {pallet.qrCode}: {pallet.currentLocation ?? "Sin ubicación"} → {destination.warehouse_code} / {destination.code}</p>}
        <div className="move-actions"><button className="button-primary" disabled={busy || !pallet || !destination || !canLocatePallet(pallet.status) || sameLocation}>{moving ? "Registrando…" : "Confirmar ubicación"}</button><button type="button" className="button-secondary" disabled={busy} onClick={() => { moved.clearError(); setScanError(null); router.refresh(); }}>Actualizar datos</button></div>
        <Result state={moved.state} />
      </>}
      {scanError && <InlineAlert variant="danger">{scanError}</InlineAlert>}
    </form>
    {scan && <QrScanner palletFormats={scan === "pallet"} title={scan === "location" ? "Escanear ubicación" : "Escanear pallet"} description="Apuntá la cámara al código QR de la etiqueta." disabled={busy} onCancel={() => setScan(null)} onScan={onScan} />}
  </>;
}
