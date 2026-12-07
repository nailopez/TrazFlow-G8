/**
 * Cálculos puros del Centro de control (Inicio de logística). No consultan la base: reciben lo que ya
 * leyeron las consultas y arman series, variaciones, eventos del calendario, ocupación y cobertura.
 * Ninguna cifra se completa con valores supuestos: un día sin dato queda en null.
 */

import { withOrigin } from "@/lib/navigation/back-link";

const DAY = 86_400_000;
const DATE_PARTS = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Argentina/Buenos_Aires", year: "numeric", month: "2-digit", day: "2-digit",
});

/** Día operativo de Argentina en formato aaaa-mm-dd. */
export function argentinaDay(date: Date): string {
  const parts = DATE_PARTS.formatToParts(date);
  const part = (name: string) => parts.find((item) => item.type === name)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

/** Suma días a una fecha aaaa-mm-dd (aritmética en UTC, sin saltos horarios). */
export function addDays(day: string, amount: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + amount * DAY).toISOString().slice(0, 10);
}

export type SeriesPoint = { day: string; value: number | null };

/** Serie de `days` días que termina en `today`; los días sin dato quedan en null. */
export function fillSeries(rows: { day: string; value: number }[], today: string, days = 30): SeriesPoint[] {
  const byDay = new Map(rows.map((row) => [row.day, row.value]));
  return Array.from({ length: days }, (_, index) => {
    const day = addDays(today, index - (days - 1));
    return { day, value: byDay.get(day) ?? null };
  });
}

/** Reemplaza (o agrega) el valor de hoy: la cifra de la pantalla manda sobre el snapshot guardado. */
export function withToday(series: SeriesPoint[], today: string, value: number | null): SeriesPoint[] {
  return series.map((point) => point.day === today ? { day: today, value } : point);
}

/** Cantidad de días con dato. El minigráfico necesita al menos dos para dibujar una línea. */
export function pointsWithData(series: SeriesPoint[]): number {
  return series.filter((point) => point.value !== null).length;
}

export type WeeklyDelta = { change: number; text: string };

/** Variación contra el mismo día de la semana pasada. Sin los dos datos, no hay variación. */
export function weeklyDelta(series: SeriesPoint[]): WeeklyDelta | null {
  if (series.length < 8) return null;
  const current = series[series.length - 1].value;
  const previous = series[series.length - 8].value;
  if (current === null || previous === null) return null;
  const change = current - previous;
  if (change === 0) return { change, text: "sin cambios en 7 días" };
  return { change, text: `${change > 0 ? "+" : "−"}${Math.abs(change)} en 7 días` };
}

/* ---------- Calendario ---------- */

export type AgendaKind = "dispatch" | "expiry" | "forecast";
export type AgendaEvent = {
  id: string;
  kind: AgendaKind;
  date: string;
  title: string;
  detail: string;
  overdue?: boolean;
  href?: string;
  rangeStart?: string | null;
  rangeEnd?: string | null;
};
export type AgendaCell = { day: number; date: string; outside: boolean };

/** Celdas del mes (semanas de lunes a domingo), con los días de los meses vecinos marcados. */
export function monthCells(year: number, month: number): AgendaCell[] {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const lead = (first.getUTCDay() + 6) % 7;
  const total = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells: AgendaCell[] = [];
  const at = (offset: number) => {
    const date = new Date(Date.UTC(year, month - 1, 1 + offset));
    return { day: date.getUTCDate(), date: date.toISOString().slice(0, 10) };
  };
  for (let index = 0; index < lead; index += 1) cells.push({ ...at(index - lead), outside: true });
  for (let index = 0; index < total; index += 1) cells.push({ ...at(index), outside: false });
  while (cells.length % 7 !== 0) cells.push({ ...at(cells.length - lead), outside: true });
  return cells;
}

const KIND_ORDER: Record<AgendaKind, number> = { dispatch: 0, expiry: 1, forecast: 2 };

export function sortAgenda(events: AgendaEvent[]): AgendaEvent[] {
  return [...events].sort((left, right) =>
    left.date.localeCompare(right.date) || KIND_ORDER[left.kind] - KIND_ORDER[right.kind] || left.title.localeCompare(right.title, "es"));
}

/** Vencimientos agrupados por día, lote y producto: un pallet con varios ítems del mismo lote es un solo evento. */
export function expiryEvents(alerts: {
  expirationDate: string; batchNumber: string; productName: string; productSku: string; source: string;
}[], from: string, to: string): AgendaEvent[] {
  const groups = new Map<string, { alert: (typeof alerts)[number]; count: number }>();
  for (const alert of alerts) {
    if (alert.expirationDate < from || alert.expirationDate > to) continue;
    const key = `${alert.expirationDate}|${alert.batchNumber}|${alert.productSku}`;
    const group = groups.get(key);
    if (group) group.count += 1;
    else groups.set(key, { alert, count: 1 });
  }
  return Array.from(groups, ([key, { alert, count }]) => ({
    id: `expiry-${key}`,
    kind: "expiry" as const,
    date: alert.expirationDate,
    title: alert.productName,
    detail: `Lote ${alert.batchNumber} · ${count} ${count === 1 ? "registro" : "registros"} con stock`,
    href: withOrigin(`/dashboard/traceability?view=lotes&lote=${encodeURIComponent(alert.batchNumber)}`, "inicio"),
  }));
}

/* ---------- Ocupación por depósito ---------- */

export type WarehouseOccupancy = {
  code: string;
  name: string;
  /** Pallets ubicados en el depósito (en depósito o asociados a una orden). */
  pallets: number;
  /** Pallets en ubicaciones con capacidad definida. */
  measuredPallets: number;
  /** Suma de capacidades; null si ninguna ubicación tiene capacidad. */
  capacity: number | null;
  percent: number | null;
};

export function warehouseOccupancy(
  warehouses: { code: string; name: string; active: boolean }[],
  locations: { id: string; warehouse_code: string; capacity: number | null }[],
  pallets: { current_location_id: string | null; status: string }[],
): WarehouseOccupancy[] {
  const perLocation = new Map<string, number>();
  for (const pallet of pallets) {
    if (!pallet.current_location_id || (pallet.status !== "in_warehouse" && pallet.status !== "assigned")) continue;
    perLocation.set(pallet.current_location_id, (perLocation.get(pallet.current_location_id) ?? 0) + 1);
  }
  return warehouses.filter((warehouse) => warehouse.active).map((warehouse) => {
    let palletCount = 0;
    let measured = 0;
    let capacity: number | null = null;
    for (const location of locations) {
      if (location.warehouse_code !== warehouse.code) continue;
      const count = perLocation.get(location.id) ?? 0;
      palletCount += count;
      if (location.capacity !== null) {
        capacity = (capacity ?? 0) + location.capacity;
        measured += count;
      }
    }
    return {
      code: warehouse.code, name: warehouse.name, pallets: palletCount, measuredPallets: measured, capacity,
      percent: capacity ? Math.round(measured / capacity * 100) : null,
    };
  });
}

/* ---------- Cobertura por distribuidora ---------- */

export type DistributorCoverage = { distributor: string; product: string; days: number };

/** Por distribuidora, el producto con menos días de cobertura. Sin consumo diario no hay cálculo posible. */
export function distributorCoverage(rows: {
  distributor: string; product: string; currentStock: number; dailyConsumption: number;
}[]): DistributorCoverage[] {
  const worst = new Map<string, DistributorCoverage>();
  for (const row of rows) {
    if (!(row.dailyConsumption > 0)) continue;
    const days = Math.max(0, row.currentStock / row.dailyConsumption);
    const current = worst.get(row.distributor);
    if (!current || days < current.days) worst.set(row.distributor, { distributor: row.distributor, product: row.product, days });
  }
  return Array.from(worst.values()).sort((left, right) => left.days - right.days || left.distributor.localeCompare(right.distributor, "es"));
}
