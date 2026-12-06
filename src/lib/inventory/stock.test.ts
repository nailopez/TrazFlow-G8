import { describe, expect, it } from "vitest";

import type { PalletContent } from "@/lib/pallets/contents";
import type { Pallet } from "@/lib/types";
import {
  EMPTY_FILTERS, filterOptions, isInStock, matchesFilters, matchesSearch, NO_POSITION, NO_WAREHOUSE, palletPosition,
  palletsOfWarehouse, stockTotals, warehouseStock,
} from "./stock";

function pallet(overrides: Partial<Pallet> = {}): Pallet {
  return {
    id: "p1", qrCode: "PAL-001", status: "in_warehouse", currentLocation: null, currentLocationId: null, location: null,
    warehouseCode: "CEN", productName: "Arroz", productSku: "ARR-1", batchNumber: "L1", quantity: 10, unitOfMeasure: "cajas",
    ...overrides,
  };
}

function content(overrides: Partial<PalletContent>): PalletContent {
  return {
    itemId: "i", palletId: "p", companyId: "c", batchId: "b", batchNumber: "L1", expirationDate: null, productId: "pr",
    productName: "Arroz", productSku: "ARR-1", unitOfMeasure: "cajas", quantity: 10, lotSourceSystem: "trazflow", ...overrides,
  };
}

const location = (code: string) => ({ warehouseCode: "CEN", code, aisle: "A", rack: null, level: null, position: null });

describe("isInStock", () => {
  it("solo en depósito y asociados a una orden", () => {
    expect(["in_warehouse", "assigned"].every((status) => isInStock({ status: status as Pallet["status"] }))).toBe(true);
    expect(["in_transit", "delivered", "received", "discrepancy", "delivery_discrepancy"]
      .some((status) => isInStock({ status: status as Pallet["status"] }))).toBe(false);
  });
});

describe("warehouseStock", () => {
  const warehouses = [
    { code: "CEN", name: "Central", active: true },
    { code: "NOR", name: "Norte", active: true },
    { code: "VIE", name: "Viejo", active: false },
    { code: "OLD", name: "Cerrado", active: false },
  ];
  const pallets = [
    pallet({ id: "1", currentLocationId: "loc-1", batchNumber: "L1" }),
    pallet({ id: "2", currentLocationId: "loc-1", batchNumber: "L2" }),
    pallet({ id: "3", currentLocationId: "loc-2", contents: [content({ batchNumber: "L2" }), content({ batchNumber: "L3" })] }),
    pallet({ id: "4", warehouseCode: "VIE" }),
    pallet({ id: "5", warehouseCode: null }),
    pallet({ id: "6", warehouseCode: "DESCONOCIDO" }),
  ];

  it("resume pallets, lotes, posiciones, ocupación y conteo por depósito", () => {
    const cards = warehouseStock(warehouses, pallets, [{ code: "CEN", percent: 42 }], ["NOR"]);
    expect(cards.map((card) => card.code)).toEqual(["CEN", "NOR", "VIE", NO_WAREHOUSE]);
    expect(cards[0]).toEqual({ code: "CEN", name: "Central", active: true, pallets: 3, lots: 3, usedPositions: 2, percent: 42, counting: false });
    expect(cards[1]).toMatchObject({ pallets: 0, percent: null, counting: true });
    expect(cards[2]).toMatchObject({ code: "VIE", active: false, pallets: 1 });
    expect(cards[3]).toMatchObject({ name: "Sin depósito asignado", pallets: 2 });
  });

  it("no agrega la tarjeta sin depósito si no hace falta", () => {
    expect(warehouseStock(warehouses, [pallet()], [], []).map((card) => card.code)).toEqual(["CEN", "NOR"]);
  });

  it("separa los pallets de cada depósito", () => {
    const known = warehouses.map((warehouse) => warehouse.code);
    expect(palletsOfWarehouse(pallets, "CEN", known).map((item) => item.id)).toEqual(["1", "2", "3"]);
    expect(palletsOfWarehouse(pallets, NO_WAREHOUSE, known).map((item) => item.id)).toEqual(["5", "6"]);
  });
});

describe("búsqueda y filtros", () => {
  const mixed = pallet({ qrCode: "PAL-MIX", contents: [content({ productName: "Queso Crémoso", productSku: "QSO", batchNumber: "LQ" })] });

  it("busca por código, producto, SKU y lote, también dentro de pallets mixtos", () => {
    expect(matchesSearch(pallet(), "pal-001")).toBe(true);
    expect(matchesSearch(pallet(), "arr-1")).toBe(true);
    expect(matchesSearch(mixed, "cremoso")).toBe(true);
    expect(matchesSearch(mixed, "lq")).toBe(true);
    expect(matchesSearch(pallet(), "fideos")).toBe(false);
    expect(matchesSearch(pallet(), "  ")).toBe(true);
  });

  it("filtra por estado, producto, lote y posición", () => {
    const placed = pallet({ location: location("A-01") });
    expect(matchesFilters(placed, EMPTY_FILTERS)).toBe(true);
    expect(matchesFilters(placed, { ...EMPTY_FILTERS, status: "assigned" })).toBe(false);
    expect(matchesFilters(placed, { ...EMPTY_FILTERS, product: "Arroz", lot: "L1", position: "A-01" })).toBe(true);
    expect(matchesFilters(pallet(), { ...EMPTY_FILTERS, position: NO_POSITION })).toBe(true);
    expect(matchesFilters(mixed, { ...EMPTY_FILTERS, product: "Queso Crémoso" })).toBe(true);
  });

  it("arma las opciones de los filtros sin repetir", () => {
    expect(filterOptions([pallet({ location: location("B-02") }), pallet(), mixed])).toEqual({
      products: ["Arroz", "Queso Crémoso"], lots: ["L1", "LQ"], positions: ["B-02", NO_POSITION],
    });
  });

  it("la posición usa la ubicación física y, si no hay, el texto anterior", () => {
    expect(palletPosition({ location: location("A-01"), currentLocation: "Viejo" })).toBe("A-01");
    expect(palletPosition({ location: null, currentLocation: " Estante 3 " })).toBe("Estante 3");
    expect(palletPosition({ location: null, currentLocation: null })).toBeNull();
  });
});

describe("stockTotals", () => {
  it("suma por unidad y cuenta los que no tienen cantidad", () => {
    expect(stockTotals([
      pallet({ quantity: 10 }),
      pallet({ quantity: null }),
      pallet({ unitOfMeasure: "kilogramos", quantity: 2.5 }),
      pallet({ contents: [content({ quantity: 5 }), content({ unitOfMeasure: "unidades", quantity: 3 })] }),
    ])).toEqual({ totals: [{ unit: "unidades", total: 3 }, { unit: "cajas", total: 15 }, { unit: "kilogramos", total: 2.5 }], undefinedCount: 1 });
  });
});
