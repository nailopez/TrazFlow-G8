import { suggestTrip, type TripOrderInput } from "./suggest";

/** Planificación de viajes por día y por semana: cálculos puros a partir de las órdenes que no salieron. */

export const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const WEEKDAY_SHORT = ["DOM", "LUN", "MAR", "MIÉ", "JUE", "VIE", "SÁB"];
const WEEKDAY_LONG = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const DAY = 86_400_000;

/** Orden pendiente de salir: con chofer (driverId) o sin chofer (null). */
export type PlannableOrder = TripOrderInput & { distributor: string; driverId: string | null };
export type PlanDriver = { id: string; name: string };
export type PlanVehicle = { driverId: string; name: string; capacityPallets: number };

export type OverflowOrder = PlannableOrder & { reason: "deferred" | "oversized" };

export type DriverDayPlan = {
  driverId: string;
  driverName: string;
  vehicle: PlanVehicle | null;
  /** Órdenes con fecha prevista ese día que entran (o todas, si no hay vehículo). */
  onDay: PlannableOrder[];
  /** Órdenes atrasadas (fecha prevista anterior) que entran (o todas, si no hay vehículo). */
  late: PlannableOrder[];
  /** Órdenes que no entran en el vehículo: con las anteriores, o solas. */
  overflow: OverflowOrder[];
  loadedPallets: number;
  /** Lugar libre en el vehículo; 0 sin vehículo. */
  freePallets: number;
  /** Órdenes sin chofer que entran en el lugar libre, las más antiguas primero. */
  suggested: PlannableOrder[];
};

export type DayPlan = {
  date: string;
  /** Choferes con órdenes ese día. */
  drivers: DriverDayPlan[];
  /** Todos los choferes activos, con su lugar libre ese día (para reasignar). */
  capacity: { driverId: string; driverName: string; vehicle: PlanVehicle | null; freePallets: number }[];
  unassigned: PlannableOrder[];
};

export type WeekDaySummary = { date: string; drivers: number; overflow: boolean };

function dayNumber(date: string) { return Date.parse(`${date}T00:00:00Z`) / DAY; }
function dateOf(day: number) { return new Date(day * DAY).toISOString().slice(0, 10); }

export function addDays(date: string, amount: number): string {
  return dateOf(dayNumber(date) + amount);
}

/** Lunes de la semana de `date`. */
export function weekStart(date: string): string {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  return addDays(date, -((weekday + 6) % 7));
}

export function weekDates(date: string): string[] {
  const start = weekStart(date);
  return Array.from({ length: 7 }, (_, index) => addDays(start, index));
}

export function isValidDate(value: string | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const day = dayNumber(value);
  return Number.isFinite(day) && dateOf(day) === value;
}

/** "Semana del 7 al 13 de diciembre" o "Semana del 28 de diciembre al 3 de enero". */
export function weekLabel(date: string): string {
  const [start, end] = [weekStart(date), addDays(weekStart(date), 6)];
  const from = { day: Number(start.slice(8, 10)), month: Number(start.slice(5, 7)) - 1 };
  const to = { day: Number(end.slice(8, 10)), month: Number(end.slice(5, 7)) - 1 };
  if (from.month === to.month) return `Semana del ${from.day} al ${to.day} de ${MONTHS[from.month]}`;
  return `Semana del ${from.day} de ${MONTHS[from.month]} al ${to.day} de ${MONTHS[to.month]}`;
}

export function weekdayShort(date: string): string { return WEEKDAY_SHORT[new Date(`${date}T00:00:00Z`).getUTCDay()]; }

/** "lunes 7 de diciembre". */
export function fullDayLabel(date: string): string {
  const weekday = WEEKDAY_LONG[new Date(`${date}T00:00:00Z`).getUTCDay()];
  return `${weekday} ${Number(date.slice(8, 10))} de ${MONTHS[Number(date.slice(5, 7)) - 1]}`;
}

/** "7/12". */
export function shortDay(date: string): string { return `${Number(date.slice(8, 10))}/${Number(date.slice(5, 7))}`; }

export function palletsLabel(count: number): string {
  if (count === 0) return "sin pallets armados";
  return count === 1 ? "1 pallet" : `${count} pallets`;
}

function byDateThenLabel(left: PlannableOrder, right: PlannableOrder) {
  return left.estimatedDate.localeCompare(right.estimatedDate) || left.label.localeCompare(right.label, "es");
}

/**
 * Viaje de cada chofer para `date`: sus órdenes con esa fecha prevista o atrasadas, cargadas con la misma regla de
 * suggestTrip (las más antiguas primero). Las órdenes sin chofer de hasta ese día se sugieren a los choferes con
 * lugar libre.
 */
export function buildDayPlan(drivers: PlanDriver[], vehicles: PlanVehicle[], orders: PlannableOrder[], date: string): DayPlan {
  const due = orders.filter((order) => order.estimatedDate <= date);
  const unassigned = due.filter((order) => !order.driverId).sort(byDateThenLabel);
  const vehicleByDriver = new Map(vehicles.map((vehicle) => [vehicle.driverId, vehicle]));

  const all = drivers.map((driver): DriverDayPlan => {
    const vehicle = vehicleByDriver.get(driver.id) ?? null;
    const own = due.filter((order) => order.driverId === driver.id).sort(byDateThenLabel);
    const base = { driverId: driver.id, driverName: driver.name, vehicle };
    if (!vehicle) {
      return {
        ...base, onDay: own.filter((order) => order.estimatedDate === date), late: own.filter((order) => order.estimatedDate < date),
        overflow: [], loadedPallets: own.reduce((total, order) => total + order.palletCount, 0), freePallets: 0, suggested: [],
      };
    }
    const trip = suggestTrip(vehicle.capacityPallets, own);
    const loaded = trip.loaded as PlannableOrder[];
    const freePallets = Math.max(0, vehicle.capacityPallets - trip.loadedPallets);
    return {
      ...base,
      onDay: loaded.filter((order) => order.estimatedDate === date),
      late: loaded.filter((order) => order.estimatedDate < date),
      overflow: (trip.deferred as PlannableOrder[]).map((order): OverflowOrder => ({ ...order, reason: "deferred" }))
        .concat((trip.oversized as PlannableOrder[]).map((order): OverflowOrder => ({ ...order, reason: "oversized" })))
        .sort(byDateThenLabel),
      loadedPallets: trip.loadedPallets,
      freePallets,
      suggested: unassigned.filter((order) => order.palletCount <= freePallets),
    };
  });

  return {
    date,
    drivers: all.filter((plan) => plan.onDay.length + plan.late.length + plan.overflow.length > 0),
    capacity: all.map(({ driverId, driverName, vehicle, freePallets }) => ({ driverId, driverName, vehicle, freePallets })),
    unassigned,
  };
}

/** Resumen de cada día de la semana: cuántos choferes tienen viaje y si a alguno no le entra todo. */
export function weekSummary(drivers: PlanDriver[], vehicles: PlanVehicle[], orders: PlannableOrder[], date: string): WeekDaySummary[] {
  return weekDates(date).map((day) => {
    const plan = buildDayPlan(drivers, vehicles, orders, day);
    return { date: day, drivers: plan.drivers.length, overflow: plan.drivers.some((driver) => driver.overflow.length > 0) };
  });
}

/** Para buscar sin importar mayúsculas ni acentos. */
function normalize(text: string) {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

/** Choferes cuyo nombre contiene la búsqueda; con búsqueda vacía, todos. */
export function filterDriversByName<T extends { driverName: string }>(drivers: T[], query: string): T[] {
  const needle = normalize(query);
  return needle ? drivers.filter((driver) => normalize(driver.driverName).includes(needle)) : drivers;
}
