import { PRODUCT_UNITS } from "@/lib/pallets/units";
import type { Pallet } from "@/lib/types";

/**
 * Stock por depósito: cálculos puros para la pantalla Stock. El stock es lo que está físicamente en el depósito:
 * pallets en depósito y asociados a una orden que todavía no salió. Lo que viaja o se entregó se ve en Pallets.
 */
export const STOCK_STATUSES = ["in_warehouse", "assigned"] as const;
export type StockStatus = (typeof STOCK_STATUSES)[number];

/** Clave del grupo de pallets sin depósito asignado. */
export const NO_WAREHOUSE = "";

export function isInStock(pallet: Pick<Pallet, "status">): boolean {
  return (STOCK_STATUSES as readonly string[]).includes(pallet.status);
}

export type WarehouseStock = {
  /** Código del depósito; NO_WAREHOUSE para los pallets sin depósito. */
  code: string;
  name: string;
  active: boolean;
  pallets: number;
  lots: number;
  /** Posiciones distintas con al menos un pallet. */
  usedPositions: number;
  /** Ocupación sobre la capacidad cargada; null si sus ubicaciones no tienen capacidad. */
  percent: number | null;
  /** Hay un conteo de inventario abierto en el depósito. */
  counting: boolean;
};

type Occupancy = { code: string; percent: number | null };

function lotsOf(pallet: Pallet): string[] {
  return pallet.contents?.length ? pallet.contents.map((item) => item.batchNumber) : [pallet.batchNumber];
}

/** Posición del pallet: la ubicación física (TRZ-105) o, si no tiene, el texto de ubicación anterior. */
export function palletPosition(pallet: Pick<Pallet, "location" | "currentLocation">): string | null {
  return pallet.location?.code ?? (pallet.currentLocation?.trim() || null);
}

/**
 * Una tarjeta por depósito activo (o inactivo con stock) y, si hay, una de pallets sin depósito. `pallets` debe
 * venir ya filtrado por isInStock.
 */
export function warehouseStock(
  warehouses: { code: string; name: string; active: boolean }[],
  pallets: Pallet[],
  occupancy: Occupancy[],
  countingWarehouses: string[],
): WarehouseStock[] {
  const byWarehouse = new Map<string, Pallet[]>();
  for (const pallet of pallets) {
    const key = pallet.warehouseCode ?? NO_WAREHOUSE;
    byWarehouse.set(key, (byWarehouse.get(key) ?? []).concat(pallet));
  }
  const percentByCode = new Map(occupancy.map((item) => [item.code, item.percent]));
  const summary = (code: string, name: string, active: boolean): WarehouseStock => {
    const own = byWarehouse.get(code) ?? [];
    return {
      code, name, active,
      pallets: own.length,
      lots: new Set(own.flatMap(lotsOf)).size,
      usedPositions: new Set(own.map((pallet) => pallet.currentLocationId ?? palletPosition(pallet)).filter(Boolean)).size,
      percent: percentByCode.get(code) ?? null,
      counting: countingWarehouses.includes(code),
    };
  };
  const known = new Set(warehouses.map((warehouse) => warehouse.code));
  const cards = warehouses
    .filter((warehouse) => warehouse.active || byWarehouse.has(warehouse.code))
    .map((warehouse) => summary(warehouse.code, warehouse.name, warehouse.active));
  // Pallets de un depósito que no está en la lista (por ejemplo, sin permiso de lectura): van con los sin depósito.
  const orphans = pallets.filter((pallet) => !pallet.warehouseCode || !known.has(pallet.warehouseCode));
  if (orphans.length) {
    byWarehouse.set(NO_WAREHOUSE, orphans);
    cards.push(summary(NO_WAREHOUSE, "Sin depósito asignado", true));
  }
  return cards;
}

/** Pallets de un depósito (o los sin depósito, con NO_WAREHOUSE). */
export function palletsOfWarehouse<T extends Pallet>(pallets: T[], code: string, knownCodes: string[]): T[] {
  if (code !== NO_WAREHOUSE) return pallets.filter((pallet) => pallet.warehouseCode === code);
  return pallets.filter((pallet) => !pallet.warehouseCode || !knownCodes.includes(pallet.warehouseCode));
}

function normalize(value: string) {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("es-AR");
}

/** Busca por código de pallet, producto, SKU o lote (sin importar mayúsculas ni acentos). */
export function matchesSearch(pallet: Pallet, query: string): boolean {
  const needle = normalize(query.trim());
  if (!needle) return true;
  const values = [pallet.qrCode, pallet.productName, pallet.productSku, pallet.batchNumber,
    ...(pallet.contents ?? []).flatMap((item) => [item.productName, item.productSku, item.batchNumber])];
  return values.some((value) => normalize(value).includes(needle));
}

export type StockFilters = { status: string; product: string; lot: string; position: string };
export const EMPTY_FILTERS: StockFilters = { status: "", product: "", lot: "", position: "" };

export function productsOf(pallet: Pallet): string[] {
  return pallet.contents?.length ? pallet.contents.map((item) => item.productName) : [pallet.productName];
}

export function matchesFilters(pallet: Pallet, filters: StockFilters): boolean {
  return (!filters.status || pallet.status === filters.status)
    && (!filters.product || productsOf(pallet).includes(filters.product))
    && (!filters.lot || lotsOf(pallet).includes(filters.lot))
    && (!filters.position || (palletPosition(pallet) ?? NO_POSITION) === filters.position);
}

export const NO_POSITION = "Sin posición";

/** Opciones de los filtros de un depósito, ordenadas. */
export function filterOptions(pallets: Pallet[]) {
  const sorted = (values: string[]) => Array.from(new Set(values)).sort((a, b) => a.localeCompare(b, "es-AR"));
  return {
    products: sorted(pallets.flatMap(productsOf)),
    lots: sorted(pallets.flatMap(lotsOf)),
    positions: sorted(pallets.map((pallet) => palletPosition(pallet) ?? NO_POSITION)),
  };
}

/** Totales por unidad: cada pallet (o cada ítem de un pallet mixto) suma en la unidad de su producto. */
export function stockTotals(pallets: Pallet[]): { totals: { unit: string; total: number }[]; undefinedCount: number } {
  const entries = pallets.flatMap<Pick<Pallet, "quantity" | "unitOfMeasure">>((pallet) => pallet.contents?.length ? pallet.contents : [pallet]);
  const defined = entries.filter((item) => item.quantity !== null);
  const totals = PRODUCT_UNITS.map((unit) => ({
    unit,
    total: defined.filter((item) => item.unitOfMeasure === unit).reduce((sum, item) => sum + item.quantity!, 0),
  })).filter(({ total }) => total > 0);
  return { totals, undefinedCount: entries.length - defined.length };
}
