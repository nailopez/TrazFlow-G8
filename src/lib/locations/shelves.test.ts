import { describe, expect, it } from "vitest";
import type { WarehouseLocation } from "./types";
import { hasFreeSpace, matchesPosition, palletHints, placesLabel, placesSummary, shelfAisles, warehousePositions } from "./shelves";

function location(code: string, coords: (string | null)[], capacity: number | null = 2, warehouse = "DEP-01"): WarehouseLocation {
  const [aisle, rack = null, level = null, position = null] = coords;
  return { id: code, company_id: "c", warehouse_code: warehouse, code, aisle: aisle ?? "", rack, level, position, capacity };
}
function pallet(id: string, locationId: string | null, status = "in_warehouse") {
  return { id, qrCode: id, productName: "Azúcar común", productSku: "AZ-1", batchNumber: "L1", status, currentLocationId: locationId } as const;
}

describe("posiciones del depósito", () => {
  const locations = [
    location("A-1-2", ["A", "1", "2", "1"]),
    location("A-1-1", ["A", "1", "1", "1"]),
    location("A-10-1", ["A", "10", "1", "1"], null),
    location("A-2-1", ["A", "2", "1", "1"], 1),
    location("N-1", ["N", "1", "1", "1"], 4, "NORTE"),
  ];
  const pallets = [
    pallet("PAL-2", "A-1-1"), pallet("PAL-1", "A-1-1", "assigned"),
    pallet("PAL-3", "A-2-1"), pallet("PAL-4", "A-2-1"),
    pallet("PAL-V", "A-1-2", "in_transit"), pallet("PAL-E", "A-1-2", "delivered"),
    pallet("PAL-S", null),
  ];
  const positions = warehousePositions(locations, pallets as never, "DEP-01");

  it("toma solo las del depósito, en orden natural, con los pallets en depósito o asociados", () => {
    expect(positions.map((p) => p.location.code)).toEqual(["A-1-1", "A-1-2", "A-2-1", "A-10-1"]);
    expect(positions[0].pallets.map((p) => p.qrCode)).toEqual(["PAL-1", "PAL-2"]);
    expect(positions[1]).toMatchObject({ count: 0, state: "empty" });
    expect(positions[0]).toMatchObject({ count: 2, state: "full", label: "Completa" });
    expect(positions[2]).toMatchObject({ count: 2, state: "over" });
    expect(positions[3]).toMatchObject({ state: "nocap", percent: null });
  });

  it("lugar libre solo con capacidad cargada y sin llenar", () => {
    expect(positions.map(hasFreeSpace)).toEqual([false, true, false, false]);
  });

  it("busca sin acentos por código, coordenada, pallet, producto y SKU, y combina con lugar libre", () => {
    const codes = (query: string, free = false) => positions.filter((p) => matchesPosition(p, query, free)).map((p) => p.location.code);
    expect(codes("")).toHaveLength(4);
    expect(codes("a-2")).toEqual(["A-2-1"]);
    expect(codes("pal-3")).toEqual(["A-2-1"]);
    expect(codes("azucar")).toEqual(["A-1-1", "A-2-1"]);
    expect(codes("az-1 pal-1")).toEqual(["A-1-1"]);
    expect(codes("", true)).toEqual(["A-1-2"]);
    expect(codes("pal-3", true)).toEqual([]);
  });

  it("resume lugares: la capacidad y lo usado cuentan solo posiciones con capacidad", () => {
    const summary = placesSummary(positions);
    expect(summary).toEqual({ positions: 4, pallets: 4, used: 4, capacity: 5 });
    expect(placesLabel(summary)).toBe("4 de 5 lugares");
    expect(placesLabel(placesSummary(positions.slice(3)))).toBe("0 pallets");
  });

  it("arma estanterías con niveles de arriba hacia abajo y totales del pasillo entero", () => {
    const visible = positions.filter((p) => p.location.code !== "A-1-2");
    const [aisle] = shelfAisles(visible, positions, 4);
    expect(aisle.value).toBe("A");
    expect(aisle.totals.positions).toBe(4);
    expect(aisle.columns!.map((c) => c.value)).toEqual(["1", "2", "10"]);
    expect(aisle.columns![0].levels.map((l) => l.value)).toEqual(["1"]);
    const [full] = shelfAisles(positions, positions, 3);
    expect(full.columns![0].levels.map((l) => l.value)).toEqual(["2", "1"]);
  });

  it("con 1 o 2 coordenadas usa una fila de casillas", () => {
    const flat = [location("S1", ["S1"]), location("S2", ["S2"])];
    const one = warehousePositions(flat, [], "DEP-01");
    const aisles = shelfAisles(one, one, 1);
    expect(aisles).toHaveLength(1);
    expect(aisles[0]).toMatchObject({ value: null, columns: null });
    expect(aisles[0].flat.map((p) => p.location.code)).toEqual(["S1", "S2"]);
    const two = warehousePositions([location("X-1", ["X", "1"]), location("Y-1", ["Y", "1"])], [], "DEP-01");
    expect(shelfAisles(two, two, 2).map((a) => [a.value, a.columns])).toEqual([["X", null], ["Y", null]]);
  });
});

describe("avisos de pallets buscados fuera de las estanterías", () => {
  const locations = [{ id: "c1", warehouse_code: "CENTRAL" }, { id: "n1", warehouse_code: "NORTE" }];
  const p = (qrCode: string, status: string, currentLocationId: string | null, warehouseCode: string | null) =>
    ({ id: qrCode, qrCode, status, currentLocationId, warehouseCode }) as never;
  const pallets = [
    p("PAL-01", "in_warehouse", "c1", "CENTRAL"),
    p("PAL-02", "assigned", "n1", "NORTE"),
    p("PAL-03", "in_warehouse", null, "CENTRAL"),
    p("PAL-04", "in_warehouse", null, null),
    p("PAL-05", "delivered", null, "CENTRAL"),
  ];

  it("no avisa sin búsqueda ni por los pallets que ya se ven en su casilla", () => {
    expect(palletHints(pallets, locations, "  ", "CENTRAL")).toEqual([]);
    expect(palletHints(pallets, locations, "pal-01", "CENTRAL")).toEqual([]);
  });

  it("dice dónde está cada uno según el depósito que se mira", () => {
    const kinds = (warehouse: string) => palletHints(pallets, locations, "pal", warehouse).map((h) => [h.pallet.qrCode, h.kind, h.warehouseCode]);
    expect(kinds("CENTRAL")).toEqual([
      ["PAL-02", "other", "NORTE"], ["PAL-03", "unplaced", "CENTRAL"], ["PAL-04", "no_warehouse", null], ["PAL-05", "gone", "CENTRAL"],
    ]);
    expect(kinds("NORTE")[0]).toEqual(["PAL-01", "other", "CENTRAL"]);
  });
});
