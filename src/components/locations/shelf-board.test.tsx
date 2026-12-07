import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { shelfAisles, warehousePositions } from "@/lib/locations/shelves";
import type { WarehouseLocation } from "@/lib/locations/types";
import { PositionDetail, ShelfBoard } from "./shelf-board";

const layout = ["Pasillo", "Estantería", "Nivel"].map((label) => ({ label }));
const location = (id: string, level: string, capacity: number | null): WarehouseLocation =>
  ({ id, company_id: "c", warehouse_code: "DEP-01", code: `A-1-${level}`, aisle: "A", rack: "1", level, position: null, capacity });
const pallet = { id: "p1", qrCode: "PAL-1", productName: "Yerba", productSku: "Y-1", batchNumber: "L7", status: "in_warehouse", currentLocationId: "a" } as const;
const positions = warehousePositions([location("a", "1", 1), location("b", "2", null)], [pallet] as never, "DEP-01");

describe("estanterías de Ubicaciones", () => {
  it("dibuja la estantería con su estado, ocupación y pallets, y marca la elegida", () => {
    const html = renderToStaticMarkup(<ShelfBoard aisles={shelfAisles(positions, positions, 3)} layout={layout} selectedId="a" onSelect={() => {}} />);
    expect(html).toContain("Pasillo A");
    expect(html).toContain("Estantería 1");
    expect(html).toContain("ubi-pos is-full");
    expect(html).toContain("ubi-pos is-nocap");
    expect(html).toContain("PAL-1");
    expect(html).toContain('aria-pressed="true"');
    // El nivel 2 va arriba del 1.
    expect(html.indexOf("Nivel 2")).toBeLessThan(html.indexOf("Nivel 1"));
  });

  it("TRZ-67: solo logística edita capacidad; depósito ubica pallets; los dos ven ocupación y QR", () => {
    const props = { position: positions[0], warehouseName: "DEP-01 · Central", layout, onPlace: () => {}, onEditCapacity: () => {} };
    const manager = renderToStaticMarkup(<PositionDetail {...props} canMove={false} canEditCapacity canSeeStock />);
    const operator = renderToStaticMarkup(<PositionDetail {...props} canMove canEditCapacity={false} canSeeStock={false} />);
    for (const html of [manager, operator]) {
      expect(html).toContain("Completa");
      expect(html).toContain("QR / Imprimir");
      expect(html).toContain('href="/dashboard/traceability?qr=PAL-1&amp;desde=ubicaciones%3ADEP-01"');
      expect(html).toContain("Lote L7");
      expect(html).toContain('href="/dashboard/inventory/count?deposito=DEP-01&amp;posicion=A-1-1&amp;desde=ubicaciones"');
    }
    expect(manager).toContain("Editar capacidad");
    expect(manager).toContain('href="/dashboard/inventory?deposito=DEP-01"');
    expect(manager).not.toContain("Ubicar un pallet acá");
    expect(operator).not.toContain("Editar capacidad");
    expect(operator).not.toContain("Ver stock del depósito");
    expect(operator).toContain("Ubicar un pallet acá");
  });

  it("una posición vacía avisa que solo depósito puede ubicar", () => {
    const empty = warehousePositions([location("a", "1", 2)], [], "DEP-01")[0];
    const html = renderToStaticMarkup(<PositionDetail position={empty} warehouseName="Central" layout={layout} canMove={false} canEditCapacity canSeeStock onPlace={() => {}} onEditCapacity={() => {}} />);
    expect(html).toContain("Esta posición está libre.");
    expect(html).toContain("Solo el rol Depósito puede ubicar pallets.");
  });
});
