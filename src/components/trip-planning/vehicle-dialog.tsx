"use client";

import { useActionState, useEffect, useId, useState } from "react";
import { Truck } from "lucide-react";

import { InlineAlert } from "@/components/ui/design-system";
import { useFeedback } from "@/components/ui/feedback";
import { Modal } from "@/components/ui/modal";
import { saveDriverVehicle, type VehicleActionState } from "@/lib/trip-planning/actions";
import type { PlanVehicle } from "@/lib/trip-planning/week";

const initial: VehicleActionState = { error: null, success: null };

/**
 * Botón que abre el diálogo para cargar o editar el vehículo de un chofer (TRZ-71). Guardar uno nuevo reemplaza el
 * anterior: hay un vehículo por chofer.
 */
export function VehicleButton({ driver, vehicle, variant }: {
  driver: { id: string; name: string };
  vehicle: PlanVehicle | null;
  /** "card": el nombre del vehículo como link en la tarjeta; "primary"/"secondary": botón con texto. */
  variant: "card" | "primary" | "secondary";
}) {
  const [open, setOpen] = useState(false);
  const label = vehicle ? `Editar vehículo de ${driver.name}` : `Cargar vehículo de ${driver.name}`;
  return (
    <>
      {variant === "card" && vehicle ? (
        <button type="button" className="trip-vehicle-btn" aria-label={`${label}: ${vehicle.name}, ${vehicle.capacityPallets} pallets`} onClick={() => setOpen(true)}>
          <Truck aria-hidden="true" />
          <span className="truncate">{vehicle.name} · {vehicle.capacityPallets} pallets</span>
        </button>
      ) : (
        <button type="button" className={`${variant === "primary" ? "button-primary" : "button-secondary"} button-sm`} aria-label={label} onClick={() => setOpen(true)}>
          {vehicle ? "Editar" : "Cargar vehículo"}
        </button>
      )}
      {open ? <VehicleDialog driver={driver} vehicle={vehicle} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function VehicleDialog({ driver, vehicle, onClose }: {
  driver: { id: string; name: string };
  vehicle: PlanVehicle | null;
  onClose: () => void;
}) {
  const [state, action, pending] = useActionState(saveDriverVehicle, initial);
  const notify = useFeedback();
  const formId = useId();

  useEffect(() => {
    if (!state.success) return;
    notify(`Vehículo de ${driver.name} guardado.`);
    onClose();
  }, [state, driver.name, notify, onClose]);

  return (
    <Modal open onClose={onClose} busy={pending} title={vehicle ? "Editar vehículo" : "Cargar vehículo"}
      description={`Chofer: ${driver.name}. Un vehículo por chofer: si guardás uno nuevo, reemplaza al anterior.`}
      actions={<>
        <button type="button" className="button-secondary" disabled={pending} onClick={onClose}>Cancelar</button>
        <button type="submit" form={formId} className="button-primary" disabled={pending} aria-busy={pending}>{pending ? "Guardando…" : "Guardar vehículo"}</button>
      </>}>
      <form id={formId} action={action} className="grid gap-4 sm:grid-cols-2">
        <input type="hidden" name="driverId" value={driver.id} />
        <label className="form-label">Nombre o patente
          <input name="name" required maxLength={60} defaultValue={vehicle?.name ?? ""} placeholder="Camión AB 123 CD" className="form-control mt-1.5" />
        </label>
        <label className="form-label">Capacidad (pallets)
          <input name="capacityPallets" type="number" inputMode="numeric" required min={1} max={99} step={1}
            defaultValue={vehicle?.capacityPallets ?? ""} placeholder="12" className="form-control mt-1.5" />
        </label>
        {state.error ? <div className="sm:col-span-2"><InlineAlert variant="danger">{state.error}</InlineAlert></div> : null}
      </form>
    </Modal>
  );
}
