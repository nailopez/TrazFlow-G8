import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { hasRole, requireUserProfile } from "@/lib/auth/session";
import { getTripPlanningData } from "@/lib/trip-planning/queries";
import {
  addDays, buildDayPlan, fullDayLabel, isValidDate, weekDates, weekdayShort, weekLabel, weekSummary,
} from "@/lib/trip-planning/week";
import { EmptyState, PageHeader } from "@/components/ui/design-system";
import { TripBoard } from "@/components/trip-planning/trip-board";
import { VehicleButton } from "@/components/trip-planning/vehicle-dialog";

export const metadata: Metadata = {
  title: "Planificación de viajes | TrazFlow",
};

function todayInArgentina(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
}

const href = (date: string) => `/dashboard/trip-planning?date=${date}`;

export default async function TripPlanningPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const profile = await requireUserProfile();
  if (!hasRole(profile, "logistics_manager")) redirect("/dashboard");

  // El día elegido va en la URL (?date=aaaa-mm-dd): sobrevive a una recarga y se puede compartir.
  const today = todayInArgentina();
  const params = await searchParams;
  const date = isValidDate(params.date) ? params.date : today;
  const days = weekDates(date);
  const { drivers, vehicles, orders } = await getTripPlanningData(days[6]);
  const plan = buildDayPlan(drivers, vehicles, orders, date);
  const summary = weekSummary(drivers, vehicles, orders, date);
  // Cambiar de semana conserva el día de la semana elegido.
  const previousWeek = addDays(date, -7);
  const nextWeek = addDays(date, 7);
  const vehicleByDriver = new Map(vehicles.map((vehicle) => [vehicle.driverId, vehicle]));
  const withVehicle = drivers.filter((driver) => vehicleByDriver.has(driver.id)).length;

  // Las flechas van a los costados de los días en pantallas anchas y junto al título en las angostas (solo se ve un par).
  const previous = (className: string) =>
    <Link href={href(previousWeek)} className={`week-arrow ${className}`} aria-label="Semana anterior"><ChevronLeft aria-hidden="true" /></Link>;
  const next = (className: string) =>
    <Link href={href(nextWeek)} className={`week-arrow ${className}`} aria-label="Semana siguiente"><ChevronRight aria-hidden="true" /></Link>;

  return (
    <div className="app-page trips-page">
      <PageHeader title="Planificación de viajes"
        description="Qué órdenes salen con cada chofer y cuáles podrían sumarse al viaje. Incluye las atrasadas que todavía no salieron; se cargan primero las más antiguas." />

      <section className="week-picker" aria-labelledby="week-title">
        <div className="week-picker-head">
          <h2 id="week-title" className="week-title">{weekLabel(date)}</h2>
          <div className="week-picker-actions">
            {previous("is-compact")}
            {next("is-compact")}
            {date !== today ? <Link href={href(today)} className="button-secondary button-sm">Hoy</Link> : null}
          </div>
        </div>
        <nav className="week-strip" aria-label="Elegir día de la semana">
          {previous("is-wide")}
          <div className="week-days">
            {summary.map((day) => {
              const text = day.drivers === 0 ? "Sin viajes" : `${day.drivers} ${day.drivers === 1 ? "chofer" : "choferes"}`;
              return (
                <Link key={day.date} href={href(day.date)} className="week-day"
                  data-today={day.date === today} data-past={day.date < today} data-empty={day.drivers === 0}
                  aria-current={day.date === date ? "date" : undefined}
                  aria-label={`${fullDayLabel(day.date)}: ${text}${day.overflow ? ", hay órdenes que no entran" : ""}${day.date === today ? " (hoy)" : ""}`}>
                  <span className="week-day-name">{weekdayShort(day.date)}</span>
                  <span className="week-day-number">{Number(day.date.slice(8, 10))}</span>
                  <span className="week-day-summary">{text}{day.overflow ? <i aria-hidden="true" /> : null}</span>
                </Link>
              );
            })}
          </div>
          {next("is-wide")}
        </nav>
        {plan.unassigned.length ? (
          <p className="week-note">
            {plan.unassigned.length === 1 ? "1 orden sin chofer" : `${plan.unassigned.length} órdenes sin chofer`} con fecha prevista hasta el {fullDayLabel(date)}.
            {" "}Las que entran en un viaje aparecen como sugeridas.
          </p>
        ) : null}
      </section>

      <section className="section-stack" aria-label={`Viajes del ${fullDayLabel(date)}`}>
        {plan.drivers.length === 0 ? (
          <div className="panel">
            <EmptyState title={`Sin viajes para el ${fullDayLabel(date)}`}
              description="Las órdenes aparecen acá cuando tienen chofer asignado y fecha prevista hasta ese día." />
          </div>
        ) : <TripBoard plan={plan} />}
      </section>

      <details className="panel trip-vehicles">
        <summary className="trip-vehicles-summary">
          <span className="panel-title">Vehículos</span>
          <span className="meta">{withVehicle} de {drivers.length} choferes con vehículo</span>
        </summary>
        {drivers.length === 0 ? (
          <p className="trip-vehicles-empty">La empresa todavía no tiene choferes activos.</p>
        ) : (
          <ul className="trip-vehicles-list">
            {drivers.map((driver) => {
              const vehicle = vehicleByDriver.get(driver.id) ?? null;
              return (
                <li key={driver.id} className="trip-vehicles-row">
                  <span className="min-w-0">
                    <span className="body-strong block">{driver.name}</span>
                    <span className="meta">{vehicle ? `${vehicle.name} · ${vehicle.capacityPallets} pallets` : "Sin vehículo"}</span>
                  </span>
                  <VehicleButton driver={driver} vehicle={vehicle} variant="secondary" />
                </li>
              );
            })}
          </ul>
        )}
      </details>
    </div>
  );
}
