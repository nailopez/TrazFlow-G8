import { describe, expect, it } from "vitest";
import type { PalletWithHistory } from "@/lib/types";
import type { Warehouse } from "@/lib/warehouses/types";
import {
  contentSummary, filterPallets, formatLastMovement, lastMovementAt, locationOptions, NO_WAREHOUSE, warehouseOptions,
} from "./list-view";

function pallet(overrides: Partial<PalletWithHistory> & { id: string }): PalletWithHistory {
  return {
    qrCode: overrides.id, status: "in_warehouse", currentLocation: null, warehouseCode: "CENTRAL",
    productName: "Azúcar común", productSku: "AZ-1", batchNumber: "L1", quantity: 10, unitOfMeasure: "cajas",
    contents: [], hasHistory: false, palletCreatedAt: "2026-12-01T12:00:00Z", ...overrides,
  } as PalletWithHistory;
}

const warehouse = (code: string, name: string): Warehouse =>
  ({ code, name, externalId: null, sourceSystem: "trazflow", active: true, syncedAt: null });

describe("filtros del listado de pallets", () => {
  const pallets = [
    pallet({ id: "PAL-1", currentLocation: "A-01", status: "assigned" }),
    pallet({ id: "PAL-2", warehouseCode: "NORTE", productName: "Café molido", productSku: "CF-9" }),
    pallet({ id: "PAL-3", warehouseCode: null, origin: { sourceSystem: "erp", externalId: "ERP-77", syncedAt: null } }),
    pallet({ id: "PAL-M", productName: "Pallet mixto (2 ítems)", contents: [
      { productName: "Yerba", productSku: "YR-1", batchNumber: "LY", quantity: 1, unitOfMeasure: "cajas" },
      { productName: "Té en saquitos", productSku: "TE-2", batchNumber: "LT", quantity: 2, unitOfMeasure: "cajas" },
    ] as never }),
  ];
  const none = { search: "", location: "", status: "", warehouse: "" };

  it("busca sin acentos por QR, producto, SKU, id del ERP y los ítems de un mixto", () => {
    expect(filterPallets(pallets, { ...none, search: "cafe" }).map((p) => p.id)).toEqual(["PAL-2"]);
    expect(filterPallets(pallets, { ...none, search: "erp-77" }).map((p) => p.id)).toEqual(["PAL-3"]);
    expect(filterPallets(pallets, { ...none, search: "te en" }).map((p) => p.id)).toEqual(["PAL-M"]);
  });

  it("filtra por estado, ubicación y depósito, incluido Sin depósito", () => {
    expect(filterPallets(pallets, { ...none, status: "assigned" }).map((p) => p.id)).toEqual(["PAL-1"]);
    expect(filterPallets(pallets, { ...none, location: "A-01" }).map((p) => p.id)).toEqual(["PAL-1"]);
    expect(filterPallets(pallets, { ...none, warehouse: "NORTE" }).map((p) => p.id)).toEqual(["PAL-2"]);
    expect(filterPallets(pallets, { ...none, warehouse: NO_WAREHOUSE }).map((p) => p.id)).toEqual(["PAL-3"]);
  });

  it("ofrece las ubicaciones con pallets y los depósitos con su nombre, Sin depósito al final", () => {
    expect(locationOptions(pallets)).toEqual(["", "A-01"]);
    expect(warehouseOptions(pallets, [warehouse("CENTRAL", "Depósito central"), warehouse("SUR", "Sur")])).toEqual([
      { value: "CENTRAL", label: "CENTRAL · Depósito central" },
      { value: "NORTE", label: "NORTE" },
      { value: NO_WAREHOUSE, label: "Sin depósito" },
    ]);
  });
});

describe("resumen del contenido", () => {
  it("un producto muestra su SKU; un mixto, el primero y +N con todos en el detalle", () => {
    expect(contentSummary(pallet({ id: "A" }))).toMatchObject({ product: "Azúcar común", extra: "AZ-1", mixed: false });
    const mixed = contentSummary(pallet({ id: "M", contents: [
      { productName: "Yerba", productSku: "YR-1", batchNumber: "LY" },
      { productName: "Té", productSku: "TE-2", batchNumber: "LT" },
      { productName: "Mate", productSku: "MA-3", batchNumber: "LM" },
    ] as never }));
    expect(mixed).toEqual({ product: "Yerba", extra: "+2", mixed: true, all: "Yerba (YR-1, lote LY), Té (TE-2, lote LT), Mate (MA-3, lote LM)" });
  });
});

describe("último movimiento", () => {
  const now = new Date("2026-12-07T15:00:00Z"); // 12:00 en Argentina

  it("usa el último evento y, si no hay, el alta del pallet", () => {
    expect(lastMovementAt(pallet({ id: "A", lastEventAt: "2026-12-05T10:00:00Z" }))).toBe("2026-12-05T10:00:00Z");
    expect(lastMovementAt(pallet({ id: "B" }))).toBe("2026-12-01T12:00:00Z");
  });

  it("dice Hoy, Ayer, Hace N días o la fecha, con el día de Argentina y hora de 24 h", () => {
    expect(formatLastMovement("2026-12-07T03:30:00Z", now)?.text).toBe("Hoy 00:30");
    expect(formatLastMovement("2026-12-07T02:30:00Z", now)?.text).toBe("Ayer 23:30");
    expect(formatLastMovement("2026-12-02T15:00:00Z", now)?.text).toBe("Hace 5 días");
    expect(formatLastMovement("2026-10-01T15:00:00Z", now)).toEqual({ text: "01/10/2026", full: "01/10/2026, 12:00" });
    expect(formatLastMovement(null, now)).toBeNull();
  });
});
