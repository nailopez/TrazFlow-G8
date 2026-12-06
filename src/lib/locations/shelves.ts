import type { Pallet } from "@/lib/types";
import { occupancy, type OccupancyState } from "./capacity";
import type { WarehouseLocation } from "./types";

/**
 * Vista de estanterías de Ubicaciones: cada pasillo con sus estanterías de frente y los niveles apilados.
 * Sin dependencias de servidor: la usa el panel cliente.
 *
 * Las coordenadas son las de la distribución del depósito (1 a 4, con nombres propios):
 * - 1.ª: el pasillo (la sección).
 * - 2.ª: la estantería (una columna).
 * - 3.ª: el nivel (las filas, de arriba hacia abajo).
 * - 4.ª: las posiciones de un mismo nivel, una al lado de la otra.
 * Con 1 o 2 coordenadas no hay niveles: las casillas van en una fila por pasillo.
 */

export type ShelfPallet = Pick<Pallet, "id" | "qrCode" | "productName" | "productSku" | "batchNumber">;

export type ShelfPosition = {
  location: WarehouseLocation;
  pallets: ShelfPallet[];
  count: number;
  state: OccupancyState;
  /** "Disponible", "Casi completa"… (el mismo texto que usaba el catálogo). */
  label: string;
  percent: number | null;
};

export type ShelfLevel = { value: string | null; positions: ShelfPosition[] };
export type ShelfColumn = { value: string | null; levels: ShelfLevel[] };
export type ShelfAisle = {
  value: string | null;
  /** Totales del pasillo entero, aunque el buscador oculte algunas casillas. */
  totals: PlacesSummary;
  /** Con 3 o 4 coordenadas: estanterías con niveles. Si no, `null` y se usa `flat`. */
  columns: ShelfColumn[] | null;
  flat: ShelfPosition[];
};

export type PlacesSummary = {
  positions: number;
  pallets: number;
  /** Pallets en posiciones con capacidad cargada (lo que se compara contra `capacity`). */
  used: number;
  capacity: number;
};

const STOCK_STATUSES = new Set(["in_warehouse", "assigned"]);
const collator = new Intl.Collator("es-AR", { numeric: true, sensitivity: "base" });
const compare = (a: string | null, b: string | null) => collator.compare(a ?? "", b ?? "");

export function normalizeQuery(value: string) {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("es-AR").trim();
}

/** Posiciones de un depósito con los pallets que están físicamente en cada una (en depósito o asociados). */
export function warehousePositions(
  locations: WarehouseLocation[],
  pallets: (ShelfPallet & Pick<Pallet, "status" | "currentLocationId">)[],
  warehouseCode: string,
): ShelfPosition[] {
  const byLocation = new Map<string, ShelfPallet[]>();
  for (const pallet of pallets) {
    if (!pallet.currentLocationId || !STOCK_STATUSES.has(pallet.status)) continue;
    const list = byLocation.get(pallet.currentLocationId) ?? [];
    list.push(pallet);
    byLocation.set(pallet.currentLocationId, list);
  }
  return locations
    .filter((location) => location.warehouse_code === warehouseCode)
    .map((location) => {
      const inside = (byLocation.get(location.id) ?? []).slice().sort((a, b) => collator.compare(a.qrCode, b.qrCode));
      const state = occupancy(inside.length, location.capacity);
      return { location, pallets: inside, count: inside.length, state: state.state, label: state.label, percent: state.percent };
    })
    .sort((a, b) => compare(a.location.code, b.location.code));
}

/** Hay lugar libre solo si la capacidad está cargada y no se llenó. */
export function hasFreeSpace(position: ShelfPosition) {
  return position.location.capacity !== null && position.location.capacity > 0 && position.count < position.location.capacity;
}

/** Busca por código de posición, coordenadas, código de pallet, producto o SKU. */
export function matchesPosition(position: ShelfPosition, query: string, onlyFree: boolean) {
  if (onlyFree && !hasFreeSpace(position)) return false;
  const terms = normalizeQuery(query).split(/\s+/).filter(Boolean);
  if (!terms.length) return true;
  const { location } = position;
  const text = normalizeQuery([
    location.code, location.aisle, location.rack, location.level, location.position,
    ...position.pallets.flatMap((pallet) => [pallet.qrCode, pallet.productName, pallet.productSku]),
  ].filter(Boolean).join(" "));
  return terms.every((term) => text.includes(term));
}

export function placesSummary(positions: ShelfPosition[]): PlacesSummary {
  return positions.reduce<PlacesSummary>((total, position) => {
    const known = position.location.capacity !== null;
    return {
      positions: total.positions + 1,
      pallets: total.pallets + position.count,
      used: total.used + (known ? position.count : 0),
      capacity: total.capacity + (known ? position.location.capacity ?? 0 : 0),
    };
  }, { positions: 0, pallets: 0, used: 0, capacity: 0 });
}

/** "3 de 10 lugares", o "3 pallets" si ninguna posición tiene capacidad cargada. */
export function placesLabel(summary: PlacesSummary) {
  return summary.capacity > 0 ? `${summary.used} de ${summary.capacity} lugares` : `${summary.pallets} ${summary.pallets === 1 ? "pallet" : "pallets"}`;
}

function groupBy<T>(items: T[], key: (item: T) => string | null): { value: string | null; items: T[] }[] {
  const groups = new Map<string, { value: string | null; items: T[] }>();
  for (const item of items) {
    const value = key(item);
    const id = value ?? "\u0000";
    const group = groups.get(id) ?? { value, items: [] };
    group.items.push(item);
    groups.set(id, group);
  }
  return Array.from(groups.values());
}

/**
 * Arma los pasillos con las casillas visibles (`visible`). Los totales de cada pasillo salen de `all`, para que la
 * barra no cambie al buscar. `levels` es la cantidad de coordenadas de la distribución del depósito.
 */
export function shelfAisles(visible: ShelfPosition[], all: ShelfPosition[], levels: number): ShelfAisle[] {
  // Con una sola coordenada, cada posición sería su propio pasillo: van todas juntas.
  const aisleOf = (position: ShelfPosition) => levels <= 1 ? null : position.location.aisle;
  const totals = new Map(groupBy(all, aisleOf).map((group) => [group.value ?? "\u0000", placesSummary(group.items)] as const));
  return groupBy(visible, aisleOf)
    .sort((a, b) => compare(a.value, b.value))
    .map(({ value, items }) => {
      const sorted = items.slice().sort((a, b) => compare(a.location.code, b.location.code));
      const columns = levels < 3 ? null : groupBy(sorted, (position) => position.location.rack)
        .sort((a, b) => compare(a.value, b.value))
        .map((column) => ({
          value: column.value,
          // De arriba hacia abajo: el nivel más alto primero, como se ve la estantería de frente.
          levels: groupBy(column.items, (position) => position.location.level)
            .sort((a, b) => compare(b.value, a.value))
            .map((level) => ({ value: level.value, positions: level.items.slice().sort((a, b) => compare(a.location.position, b.location.position) || compare(a.location.code, b.location.code)) })),
        }));
      return { value, totals: totals.get(value ?? "\u0000") ?? placesSummary(items), columns, flat: sorted };
    });
}

/**
 * Dónde está un pallet que se buscó pero no aparece en las estanterías del depósito que se está mirando:
 * - `other`: está en una posición de otro depósito (el nombre del depósito es un link que cambia la vista).
 * - `unplaced`: está en un depósito pero sin posición asignada.
 * - `no_warehouse`: no tiene depósito.
 * - `gone`: ya no está en depósito (en viaje, entregado…).
 */
export type PalletHint = {
  pallet: Pick<Pallet, "id" | "qrCode" | "status">;
  kind: "other" | "unplaced" | "no_warehouse" | "gone";
  warehouseCode: string | null;
};

export const MAX_PALLET_HINTS = 5;

/** Pallets cuyo código coincide con la búsqueda y que no se ven en las casillas de `warehouseCode`. */
export function palletHints(
  pallets: Pick<Pallet, "id" | "qrCode" | "status" | "currentLocationId" | "warehouseCode">[],
  locations: Pick<WarehouseLocation, "id" | "warehouse_code">[],
  query: string,
  warehouseCode: string,
): PalletHint[] {
  const term = normalizeQuery(query);
  if (!term) return [];
  const locationWarehouse = new Map(locations.map((location) => [location.id, location.warehouse_code] as const));
  const hints: PalletHint[] = [];
  for (const pallet of pallets) {
    if (!normalizeQuery(pallet.qrCode).includes(term)) continue;
    if (!STOCK_STATUSES.has(pallet.status)) { hints.push({ pallet, kind: "gone", warehouseCode: pallet.warehouseCode ?? null }); continue; }
    const placedIn = pallet.currentLocationId ? locationWarehouse.get(pallet.currentLocationId) : undefined;
    if (placedIn === warehouseCode) continue; // Ya se ve en su casilla.
    if (placedIn) hints.push({ pallet, kind: "other", warehouseCode: placedIn });
    else if (pallet.warehouseCode) hints.push({ pallet, kind: "unplaced", warehouseCode: pallet.warehouseCode });
    else hints.push({ pallet, kind: "no_warehouse", warehouseCode: null });
  }
  return hints.sort((a, b) => collator.compare(a.pallet.qrCode, b.pallet.qrCode));
}
