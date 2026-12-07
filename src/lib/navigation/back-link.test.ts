import { describe, expect, it } from "vitest";
import { backFromOrigin, firstParam, withOrigin } from "./back-link";

describe("withOrigin", () => {
  it("agrega desde con ? o & y lo codifica", () => {
    expect(withOrigin("/dashboard/pallets/armar", "pallets")).toBe("/dashboard/pallets/armar?desde=pallets");
    expect(withOrigin("/dashboard/traceability?qr=PAL-1", "lote:L 1/2")).toBe("/dashboard/traceability?qr=PAL-1&desde=lote%3AL%201%2F2");
    expect(withOrigin("/dashboard/pallets", undefined)).toBe("/dashboard/pallets");
  });
});

describe("backFromOrigin", () => {
  it("vuelve a cada pantalla de logística", () => {
    expect(backFromOrigin("pallets", "logistics_manager")).toEqual({ href: "/dashboard/pallets", label: "Volver a Pallets" });
    expect(backFromOrigin("stock:CENTRAL", "logistics_manager")).toEqual({ href: "/dashboard/inventory?deposito=CENTRAL", label: "Volver a Stock" });
    expect(backFromOrigin("inmovilizada", "logistics_manager")?.label).toBe("Volver a Mercadería inmovilizada");
    expect(backFromOrigin("lote:L 1/2", "logistics_manager")).toEqual({ href: "/dashboard/traceability?view=lotes&lote=L%201%2F2", label: "Volver al lote L 1/2" });
    expect(backFromOrigin("ficha:PAL-1", "logistics_manager")).toEqual({ href: "/dashboard/traceability?qr=PAL-1", label: "Volver a la ficha de PAL-1" });
    expect(backFromOrigin("orden:30000000-0000-4000-8000-000000000001", "logistics_manager"))
      .toEqual({ href: "/dashboard/orders/30000000-0000-4000-8000-000000000001", label: "Volver a la orden" });
  });

  it("depósito solo vuelve a pantallas que puede abrir", () => {
    expect(backFromOrigin("ubicaciones:CENTRAL", "warehouse_operator")).toEqual({ href: "/dashboard/locations?deposito=CENTRAL", label: "Volver a Ubicaciones" });
    expect(backFromOrigin("pallets", "warehouse_operator")).toBeNull();
    expect(backFromOrigin("stock:CENTRAL", "warehouse_operator")).toBeNull();
  });

  it("ignora orígenes desconocidos, vacíos o mal formados", () => {
    expect(backFromOrigin("", "logistics_manager")).toBeNull();
    expect(backFromOrigin("https://otro.sitio", "logistics_manager")).toBeNull();
    expect(backFromOrigin("orden:no-es-un-id", "logistics_manager")).toBeNull();
    expect(backFromOrigin("lote:", "logistics_manager")).toBeNull();
  });

  it("firstParam toma el primer valor", () => {
    expect(firstParam(["a", "b"])).toBe("a");
    expect(firstParam(undefined)).toBe("");
  });
});
