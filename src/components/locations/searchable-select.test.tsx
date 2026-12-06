import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { filterOptions, SearchableSelect } from "./searchable-select";
import { AddLocationsDialog } from "./add-locations-dialog";

describe("buscador de ubicaciones", () => {
  const options = [
    { value: "1", label: "DEP-01 · Depósito Central", search: "Pasillo A" },
    { value: "2", label: "PAL-02 · Semillas", search: "SKU-42" },
  ];
  it("busca sin distinguir acentos ni mayúsculas en todos los campos", () => {
    expect(filterOptions(options, "deposito central").map((item) => item.value)).toEqual(["1"]);
    expect(filterOptions(options, "sku-42").map((item) => item.value)).toEqual(["2"]);
    expect(filterOptions(options, "pasillo A").map((item) => item.value)).toEqual(["1"]);
    expect(filterOptions(options, "inexistente")).toEqual([]);
  });
  it("conserva el valor seleccionado y el campo enviado por el formulario", () => {
    const markup = renderToStaticMarkup(<SearchableSelect label="Pallet" placeholder="Elegir" options={options} value="2" name="palletId" onChange={() => {}} />);
    expect(markup).toContain('name="palletId" value="2"');
    expect(markup).toContain("PAL-02 · Semillas");
  });
  it("Agregar posiciones: por rango y capacidad solo para logística", () => {
    const warehouses = [{ code: "DEP-01", name: "Central", externalId: null, sourceSystem: "trazflow" as const, active: true, syncedAt: null }];
    const layouts = { "DEP-01": [{ label: "Pasillo" }, { label: "Estantería" }] };
    const props = { open: true, onClose: () => {}, warehouses, layouts, warehouseCode: "DEP-01" };
    const manager = renderToStaticMarkup(<AddLocationsDialog {...props} canGenerate />);
    const operator = renderToStaticMarkup(<AddLocationsDialog {...props} canGenerate={false} />);
    expect(manager).toContain("Varias por rango");
    expect(manager).toContain('name="capacity"');
    expect(operator).not.toContain("Varias por rango");
    expect(operator).not.toContain('name="capacity"');
    // Con un solo depósito activo, el alta lo nombra y lo envía.
    expect(operator).toContain("Depósito DEP-01 · Central");
    expect(operator).toContain('name="warehouseCode" value="DEP-01"');
    expect(operator).toContain("Estantería");
  });
});
