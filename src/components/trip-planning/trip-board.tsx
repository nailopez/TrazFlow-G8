"use client";

import Link from "next/link";
import { useState, useTransition, type ReactNode } from "react";
import { ArrowRightLeft, Search, UserPlus } from "lucide-react";

import { InlineAlert } from "@/components/ui/design-system";
import { useFeedback } from "@/components/ui/feedback";
import { RowActionsMenu, type RowAction } from "@/components/ui/row-actions-menu";
import { assignTripOrder, unassignTripOrder } from "@/lib/trip-planning/actions";
import { filterDriversByName, palletsLabel, shortDay, type DayPlan, type DriverDayPlan, type PlannableOrder } from "@/lib/trip-planning/week";
import { VehicleButton } from "./vehicle-dialog";

/** Hasta esta capacidad se dibuja un lugar por pallet; con más, una barra. */
const SEATS_MAX = 20;
const SUGGESTIONS_VISIBLE = 3;

/**
 * Tarjetas de viaje de cada chofer para un día: lo que lleva, lo atrasado, lo que no entra (con "Reasignar chofer")
 * y las órdenes sin chofer que entran en el lugar libre (con "Asignar a …"). Asignar y reasignar se guardan y se
 * pueden deshacer desde el aviso.
 */
export function TripBoard({ plan }: { plan: DayPlan }) {
  const notify = useFeedback();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const needle = query.trim();
  const visible = filterDriversByName(plan.drivers, query);

  function run(change: () => Promise<{ error: string | null }>, message: string, undo: () => Promise<{ error: string | null }>) {
    setError(null);
    startTransition(async () => {
      const result = await change();
      if (result.error) { setError(result.error); return; }
      notify(message, {
        label: "Deshacer",
        onClick: () => startTransition(async () => {
          const reverted = await undo();
          if (reverted.error) setError(reverted.error);
          else notify("Cambio deshecho.");
        }),
      });
    });
  }

  function assign(driver: DriverDayPlan, order: PlannableOrder) {
    run(() => assignTripOrder(order.id, driver.driverId), `Orden ${order.label} asignada a ${driver.driverName}.`,
      () => unassignTripOrder(order.id, driver.driverId));
  }

  function reassign(source: DriverDayPlan, target: { driverId: string; driverName: string }, order: PlannableOrder) {
    run(() => assignTripOrder(order.id, target.driverId), `Orden ${order.label} reasignada a ${target.driverName}.`,
      () => assignTripOrder(order.id, source.driverId));
  }

  function reassignActions(source: DriverDayPlan, order: PlannableOrder): RowAction[] {
    const options = plan.capacity.filter((driver) => driver.driverId !== source.driverId).map((driver) => {
      const fits = Boolean(driver.vehicle && driver.freePallets >= order.palletCount);
      return { driver, fits, rank: fits ? 0 : driver.vehicle ? 1 : 2 };
    }).sort((left, right) => left.rank - right.rank);
    return options.map(({ driver, fits }) => ({
      label: driver.vehicle ? `${driver.driverName} · ${driver.freePallets} libres` : driver.driverName,
      disabledReason: pending ? "esperá a que termine el cambio anterior" : fits ? undefined : driver.vehicle ? "no entra" : "sin vehículo cargado",
      onSelect: () => reassign(source, driver, order),
    }));
  }

  return (
    <>
      {error ? <InlineAlert variant="danger">{error}</InlineAlert> : null}
      {plan.drivers.length > 1 ? (
        <div className="trip-search">
          <div className="list-toolbar trip-search-box">
            <div className="list-toolbar-search">
              <Search aria-hidden="true" className="list-toolbar-search-icon" />
              <input type="search" value={query} onChange={(event) => setQuery(event.target.value)}
                placeholder="Buscá un chofer por nombre" aria-label="Buscar chofer" className="list-toolbar-input" />
            </div>
          </div>
          <p className="trip-search-count" role="status">
            {needle ? `${visible.length} de ${plan.drivers.length} choferes` : `${plan.drivers.length} choferes con viaje`}
          </p>
        </div>
      ) : null}
      {needle && visible.length === 0 ? (
        <p className="trip-search-empty">Ningún chofer con viaje este día coincide con “{needle}”.</p>
      ) : null}
      <div className="trip-cards-grid" aria-busy={pending}>
        {visible.map((driver) => {
          const vehicle = driver.vehicle;
          const showAll = expanded.includes(driver.driverId);
          const suggestions = showAll ? driver.suggested : driver.suggested.slice(0, SUGGESTIONS_VISIBLE);
          const capacityLabel = vehicle ? `${driver.loadedPallets} de ${vehicle.capacityPallets} pallets cargados` : "";
          return (
            <article key={driver.driverId} className="trip-card" aria-labelledby={`trip-${driver.driverId}`}>
              <header className="trip-card-head">
                <div className="min-w-0">
                  <h3 id={`trip-${driver.driverId}`} className="trip-card-name">{driver.driverName}</h3>
                  {vehicle ? <VehicleButton driver={{ id: driver.driverId, name: driver.driverName }} vehicle={vehicle} variant="card" /> : null}
                </div>
              </header>

              {vehicle ? (
                <>
                  {vehicle.capacityPallets > SEATS_MAX ? (
                    <div className="trip-capacity-bar" role="img" aria-label={capacityLabel}>
                      <i style={{ width: `${Math.min(100, (driver.loadedPallets / vehicle.capacityPallets) * 100)}%` }} />
                    </div>
                  ) : (
                    <div className="trip-seats" role="img" aria-label={capacityLabel}>
                      {Array.from({ length: vehicle.capacityPallets }, (_, index) => <i key={index} data-filled={index < driver.loadedPallets} />)}
                    </div>
                  )}
                  <div className="trip-load">
                    <span><b>{driver.loadedPallets} / {vehicle.capacityPallets}</b> pallets cargados</span>
                    <span>{driver.freePallets} libres</span>
                  </div>
                </>
              ) : (
                <div className="trip-no-vehicle">
                  <p>Cargá el vehículo para saber si entra todo: hoy lleva {palletsLabel(driver.loadedPallets)}.</p>
                  <VehicleButton driver={{ id: driver.driverId, name: driver.driverName }} vehicle={null} variant="primary" />
                </div>
              )}

              {driver.onDay.length ? (
                <ul className="trip-order-list" aria-label={`Órdenes del día de ${driver.driverName}`}>
                  {driver.onDay.map((order) => <TripRow key={order.id} order={order} />)}
                </ul>
              ) : null}

              {driver.late.length ? (
                <TripSection title="Atrasadas" tone="late" description="Se agregan automáticamente al viaje y ya cuentan en los pallets cargados.">
                  <ul className="trip-order-list" aria-label={`Órdenes atrasadas de ${driver.driverName}`}>
                    {driver.late.map((order) => <TripRow key={order.id} order={order} secondary={`prevista ${shortDay(order.estimatedDate)}`} late />)}
                  </ul>
                </TripSection>
              ) : null}

              {driver.overflow.length ? (
                <TripSection title="Espacio insuficiente" tone="overflow">
                  <ul className="trip-order-list" aria-label={`Órdenes que no entran en el vehículo de ${driver.driverName}`}>
                    {driver.overflow.map((order) => (
                      <TripRow key={order.id} order={order}
                        secondary={order.reason === "oversized" ? "Sola supera el vehículo: dividila o usá otro" : "No entra con las anteriores"}
                        action={<RowActionsMenu label={`Reasignar chofer de la orden ${order.label}`} triggerText="Reasignar chofer"
                          triggerIcon={<ArrowRightLeft aria-hidden="true" />} actions={reassignActions(driver, order)} />} />
                    ))}
                  </ul>
                </TripSection>
              ) : null}

              {vehicle ? (
                <TripSection title="Sugerido" tone="suggested">
                  {driver.suggested.length === 0 ? (
                    <p className="trip-suggest-empty">No hay órdenes sin chofer que entren en este viaje.</p>
                  ) : (
                    <ul className="trip-order-list" aria-label={`Órdenes sin chofer que entran en el viaje de ${driver.driverName}`}>
                      {suggestions.map((order) => (
                        <TripRow key={order.id} order={order} suggested
                          secondary={order.estimatedDate < plan.date ? `prevista ${shortDay(order.estimatedDate)}` : undefined}
                          action={<button type="button" className="button-secondary button-sm" disabled={pending}
                            aria-label={`Asignar la orden ${order.label} a ${driver.driverName}`} onClick={() => assign(driver, order)}>
                            <UserPlus aria-hidden="true" />Asignar a {driver.driverName}
                          </button>} />
                      ))}
                    </ul>
                  )}
                  {driver.suggested.length > SUGGESTIONS_VISIBLE && !showAll ? (
                    <button type="button" className="trip-more" onClick={() => setExpanded((current) => current.concat(driver.driverId))}>
                      Ver {driver.suggested.length - SUGGESTIONS_VISIBLE} más
                    </button>
                  ) : null}
                </TripSection>
              ) : null}
            </article>
          );
        })}
      </div>
    </>
  );
}

function TripSection({ title, tone, description, children }: {
  title: string;
  tone: "late" | "overflow" | "suggested";
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="trip-section" aria-label={title}>
      <h4 className={`trip-section-title is-${tone}`}>{title}</h4>
      {description ? <p className="trip-section-description">{description}</p> : null}
      {children}
    </section>
  );
}

function TripRow({ order, secondary, late = false, suggested = false, action }: {
  order: PlannableOrder;
  secondary?: string;
  late?: boolean;
  suggested?: boolean;
  action?: ReactNode;
}) {
  return (
    <li className="trip-row">
      <Link href={`/dashboard/orders/${order.id}`} className="trip-row-main" aria-label={`Abrir la orden ${order.label} de ${order.distributor}, ${palletsLabel(order.palletCount)}`}>
        <span className="code trip-row-code">{order.label}</span>
        <span className="trip-row-name">
          <span className="trip-row-distributor">{order.distributor}</span>
          {secondary ? <span className={`trip-row-sub${late ? " is-late" : ""}`}>{secondary}</span> : null}
        </span>
        <span className={`trip-row-pallets${suggested ? " is-suggested" : ""}`}>
          {order.palletCount === 0 ? <span>sin pallets</span> : <><b>{order.palletCount}</b> <span>{order.palletCount === 1 ? "pallet" : "pallets"}</span></>}
        </span>
      </Link>
      {action ? <div className="trip-row-action">{action}</div> : null}
    </li>
  );
}
