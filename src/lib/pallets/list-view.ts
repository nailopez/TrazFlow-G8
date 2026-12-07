/**
 * Cálculos puros del listado de Pallets (rediseño): filtros, opciones de depósito, resumen del contenido y la
 * columna "Último movimiento". No consultan la base.
 */
import { addDays, argentinaDay } from "@/lib/dashboard/home";
import type { PalletWithHistory } from "@/lib/types";
import { warehouseLabel, type Warehouse } from "@/lib/warehouses/types";

/** Valor del filtro de depósito para los pallets que no tienen uno asignado. */
export const NO_WAREHOUSE = "__none__";

export type PalletFilters = { search: string; location: string; status: string; warehouse: string };

export function normalizeText(value: string): string {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("es-AR");
}

/** Texto donde busca la barra: QR, producto, SKU, lote, id del ERP y cada ítem de un pallet mixto. */
function searchableValues(pallet: PalletWithHistory): string[] {
  return [pallet.qrCode, pallet.productName, pallet.productSku, pallet.batchNumber, pallet.origin?.externalId ?? ""]
    .concat((pallet.contents ?? []).flatMap((item) => [item.productName, item.productSku, item.batchNumber]));
}

export function filterPallets(pallets: PalletWithHistory[], filters: PalletFilters): PalletWithHistory[] {
  const query = normalizeText(filters.search.trim());
  return pallets.filter((pallet) =>
    (!filters.location || (pallet.currentLocation?.trim() || "") === filters.location) &&
    (!filters.status || pallet.status === filters.status) &&
    (!filters.warehouse || (pallet.warehouseCode || NO_WAREHOUSE) === filters.warehouse) &&
    (!query || searchableValues(pallet).some((value) => normalizeText(value).includes(query))),
  );
}

/** Ubicaciones distintas de los pallets ("" = sin ubicación registrada), ordenadas. */
export function locationOptions(pallets: PalletWithHistory[]): string[] {
  return Array.from(new Set(pallets.map((pallet) => pallet.currentLocation?.trim() || "")))
    .sort((a, b) => a.localeCompare(b, "es-AR"));
}

/**
 * Depósitos que tienen pallets, con el nombre del catálogo si está. Si algún pallet no tiene depósito, suma la
 * opción "Sin depósito". Un depósito sin pallets no se ofrece: filtrarlo daría siempre vacío.
 */
export function warehouseOptions(pallets: PalletWithHistory[], warehouses: Warehouse[]): { value: string; label: string }[] {
  const byCode = new Map(warehouses.map((warehouse) => [warehouse.code, warehouse]));
  const codes = Array.from(new Set(pallets.map((pallet) => pallet.warehouseCode || NO_WAREHOUSE)));
  const named = codes.filter((code) => code !== NO_WAREHOUSE)
    .map((code) => ({ value: code, label: byCode.has(code) ? warehouseLabel(byCode.get(code)!) : code }))
    .sort((a, b) => a.label.localeCompare(b.label, "es-AR"));
  return codes.includes(NO_WAREHOUSE) ? named.concat([{ value: NO_WAREHOUSE, label: "Sin depósito" }]) : named;
}

/**
 * Resumen del contenido para la tabla: el primer producto y, si el pallet es mixto, "+N" (los demás ítems); si
 * no, su SKU. `all` lista todos los productos para el nombre accesible y el tooltip.
 */
export function contentSummary(pallet: PalletWithHistory): { product: string; extra: string; mixed: boolean; all: string } {
  const items = pallet.contents ?? [];
  if (items.length > 1) {
    return {
      product: items[0].productName,
      extra: `+${items.length - 1}`,
      mixed: true,
      all: items.map((item) => `${item.productName} (${item.productSku}, lote ${item.batchNumber})`).join(", "),
    };
  }
  return { product: pallet.productName, extra: pallet.productSku === "—" ? "" : pallet.productSku, mixed: false, all: pallet.productName };
}

const TIME = new Intl.DateTimeFormat("es-AR", {
  timeZone: "America/Argentina/Buenos_Aires", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
const FULL = new Intl.DateTimeFormat("es-AR", {
  timeZone: "America/Argentina/Buenos_Aires", day: "2-digit", month: "2-digit", year: "numeric",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

/** Fecha del último movimiento: el último evento de trazabilidad o, si no tiene, el alta del pallet. */
export function lastMovementAt(pallet: PalletWithHistory): string | null {
  return pallet.lastEventAt ?? pallet.palletCreatedAt ?? null;
}

/**
 * "Hoy 14:32", "Ayer 09:10", "Hace 5 días" (hasta 30) o la fecha dd/mm/aaaa. Los días se cuentan en el día
 * operativo de Argentina. `full` es la fecha y hora completas, para el tooltip.
 */
export function formatLastMovement(iso: string | null, now: Date = new Date()): { text: string; full: string } | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const full = FULL.format(date);
  const day = argentinaDay(date);
  const today = argentinaDay(now);
  if (day === today) return { text: `Hoy ${TIME.format(date)}`, full };
  if (day === addDays(today, -1)) return { text: `Ayer ${TIME.format(date)}`, full };
  const days = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / 86_400_000);
  if (days > 1 && days <= 30) return { text: `Hace ${days} días`, full };
  return { text: full.slice(0, 10), full };
}
