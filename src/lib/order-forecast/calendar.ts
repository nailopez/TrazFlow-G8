import type { CustomerForecast, FrequentProduct } from "./forecast";

/** Cálculos puros del calendario de Próximos pedidos: mes de la URL, textos y filtrado por mes. */

export const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

export type CalendarMonth = { year: number; month: number };

const number = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 });

/** Mes de `?mes=aaaa-mm`; si falta o no es válido, el mes del día operativo `today` (aaaa-mm-dd). */
export function parseMonth(value: string | string[] | undefined, today: string): CalendarMonth {
  const raw = Array.isArray(value) ? value[0] : value;
  const match = raw?.match(/^(\d{4})-(\d{2})$/);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    if (year >= 2000 && year <= 2100 && month >= 1 && month <= 12) return { year, month };
  }
  return { year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) };
}

export function shiftMonth({ year, month }: CalendarMonth, delta: number): CalendarMonth {
  const index = year * 12 + (month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

/** Valor para `?mes=`: "2026-12". */
export function monthParam({ year, month }: CalendarMonth): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

/** Clientes con fecha estimada dentro del mes. Los que no tienen fecha o la tienen en otro mes no se muestran. */
export function forecastsInMonth(forecasts: CustomerForecast[], month: CalendarMonth): CustomerForecast[] {
  const prefix = `${monthParam(month)}-`;
  return forecasts.filter((forecast) => forecast.estimatedDate?.startsWith(prefix));
}

/**
 * Clientes atrasados cuya fecha estimada cayó antes del mes: no aparecen en el calendario del mes actual. Devuelve
 * cuántos son y el mes más reciente en el que hay alguno, para llevar ahí con un link. Null si no hay ninguno.
 */
export function overdueBeforeMonth(forecasts: CustomerForecast[], month: CalendarMonth): { count: number; latest: CalendarMonth } | null {
  const start = `${monthParam(month)}-01`;
  let count = 0;
  let latest = "";
  for (const forecast of forecasts) {
    if (forecast.overdueDays <= 0 || !forecast.estimatedDate || forecast.estimatedDate >= start) continue;
    count += 1;
    if (forecast.estimatedDate > latest) latest = forecast.estimatedDate;
  }
  return count ? { count, latest: { year: Number(latest.slice(0, 4)), month: Number(latest.slice(5, 7)) } } : null;
}

export function overdueBeforeLabel(count: number): string {
  return count === 1 ? "1 cliente con fecha superada en meses anteriores" : `${count} clientes con fecha superada en meses anteriores`;
}

export function monthCountLabel(count: number, month: CalendarMonth): string {
  return `${count} ${count === 1 ? "pedido estimado" : "pedidos estimados"} en ${MONTHS[month.month - 1]}`;
}

/** "15 de diciembre". */
export function dayLabel(date: string): string {
  const [, month, day] = date.split("-").map(Number);
  return `${day} de ${MONTHS[month - 1]}`;
}

/** "15/12/2026". */
export function shortDate(date: string): string {
  const [year, month, day] = date.split("-");
  return `${day}/${month}/${year}`;
}

/** "14/12 al 16/12"; sin rango, la fecha estimada. */
export function rangeLabel(forecast: CustomerForecast): string {
  if (!forecast.rangeStart || !forecast.rangeEnd) return forecast.estimatedDate ? shortDate(forecast.estimatedDate) : "—";
  const short = (date: string) => `${Number(date.slice(8, 10))}/${Number(date.slice(5, 7))}`;
  return `${short(forecast.rangeStart)} al ${short(forecast.rangeEnd)}`;
}

export function cycleLabel(forecast: CustomerForecast): string {
  if (forecast.averageIntervalDays === null) return "—";
  if (forecast.averageIntervalDays === 0) return "Despachos en el mismo día";
  return `Cada ${number.format(forecast.averageIntervalDays)} días`;
}

export function basisLabel(forecast: CustomerForecast): string {
  return `${forecast.dispatchCount} ${forecast.dispatchCount === 1 ? "despacho confirmado" : "despachos confirmados"}`;
}

export function overdueLabel(days: number, short = false): string {
  if (short) return `Atrasado ${days} d`;
  return `Atrasado ${days} ${days === 1 ? "día" : "días"}`;
}

/** "~20 cajas por pedido" o "sin cantidad" si ningún pedido tiene la cantidad completa. */
export function quantityLabel(product: FrequentProduct): string {
  if (product.averageQuantity === null) return "sin cantidad";
  return `~${number.format(product.averageQuantity)} ${product.unit} por pedido`;
}

/** "En 2 de 3 despachos" y, si el promedio no usa todos, sobre cuántos pedidos se calculó. */
export function productFrequencyLabel(product: FrequentProduct, dispatchCount: number): string {
  const base = `En ${product.orderCount} de ${dispatchCount} despachos`;
  if (product.measuredOrderCount > 0 && product.measuredOrderCount < product.orderCount) {
    return `${base} · promedio de ${product.measuredOrderCount} con cantidad`;
  }
  return base;
}
