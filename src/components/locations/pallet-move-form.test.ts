import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "vitest";
import type { PalletMoveForm } from "./pallet-move-form";
import type { LocationActionState } from "../../lib/locations/types";

const require = createRequire(import.meta.url);
const ts = require("typescript");
type Element = { type: unknown; props: Record<string, unknown> };
function nodes(value: unknown): Element[] {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (!value || typeof value !== "object" || !("props" in value)) return [];
  const node = value as Element;
  if (typeof node.type === "function") return nodes(node.type(node.props));
  return [node, ...nodes(node.props.children)];
}
function text(value: unknown): string {
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (Array.isArray(value)) return value.map(text).join(" ").replace(/\s+/g, " ").trim();
  if (value && typeof value === "object" && "props" in value) return text((value as Element).props.children);
  return "";
}
function harness() {
  const states: unknown[] = [];
  const pending: Promise<unknown>[] = [];
  const calls: FormData[] = [];
  let cursor = 0;
  let nextResult: LocationActionState = { success: "Movimiento registrado", error: null };
  const hooks = {
    useCallback: (fn: unknown) => fn,
    useMemo: (fn: () => unknown) => fn(),
    useState: (initial: unknown) => {
      const index = cursor++;
      if (!(index in states)) states[index] = initial;
      return [states[index], (update: unknown) => { states[index] = typeof update === "function" ? update(states[index]) : update; }];
    },
    useTransition: () => [false, (fn: () => Promise<void>) => pending.push(fn())],
  };
  const feedback = () => {
    const [state, setState] = hooks.useState({ error: null, success: null }) as [LocationActionState, (state: LocationActionState) => void];
    return { state, show: setState, clear: () => setState({ error: null, success: null }), clearError: () => { if (state.error) setState({ error: null, success: null }); } };
  };
  const compiled = { exports: {} as { PalletMoveForm: typeof PalletMoveForm } };
  const code = ts.transpileModule(readFileSync(new URL("./pallet-move-form.tsx", import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  new Function("require", "module", "exports", code)((name: string) => {
    if (name === "react") return hooks;
    if (name === "next/link") return { default: "link" };
    if (name === "next/navigation") return { useRouter: () => ({ refresh: () => {} }) };
    if (name.endsWith("use-location-feedback")) return { useLocationFeedback: feedback };
    if (name.endsWith("/rules")) return { canLocatePallet: (s: string) => ["in_warehouse", "assigned"].includes(s), findScannedLocation: () => undefined };
    if (name === "lucide-react") return { ScanLine: "icon" };
    if (name.endsWith("/actions")) return { assignLocation: async (_state: unknown, form: FormData) => { calls.push(form); return nextResult; } };
    if (name.endsWith("design-system")) return { InlineAlert: "alert" };
    if (name.endsWith("searchable-select")) return { SearchableSelect: "searchable-select" };
    if (name === "@/lib/locations/capacity") return require("../../lib/locations/capacity.ts");
    if (name === "@/lib/locations/suggest") return require("../../lib/locations/suggest.ts");
    if (name === "@/lib/locations/format") return require("../../lib/locations/format.ts");
    if (name === "@/lib/warehouses/layout") return require("../../lib/warehouses/layout.ts");
    if (name.endsWith("pallet-code-actions")) return { resolvePalletScan: async (code: string) => code === "000123" ? { id: "pallet", qrCode: "PAL-1" } : null };
    if (name.endsWith("qr-scanner")) return { QrScanner: "scanner" };
    if (name.endsWith("pallet-scan-details")) return { PalletScanDetails: "pallet-scan-details" };
    if (name === "@/lib/warehouses/types") return require("../../lib/warehouses/types.ts");
    if (name === "@/lib/navigation/back-link") return require("../../lib/navigation/back-link.ts");
    return require(name);
  }, compiled, compiled.exports);
  const props: Omit<Parameters<typeof PalletMoveForm>[0], "counts"> = {
    locations: ["a", "b"].map((id) => ({ id, company_id: "company", warehouse_code: "DEP-01", code: id.toUpperCase(), aisle: "1", rack: "1", level: "1", position: id, capacity: null })),
    pallets: [{ id: "pallet", qrCode: "PAL-1", status: "in_warehouse", currentLocation: null, warehouseCode: "DEP-01", productName: "Producto", productSku: "SKU", batchNumber: "L", quantity: 1, unitOfMeasure: "unidades" }],
    locationIds: { pallet: null }, companyId: "company", canMove: true, initialPalletId: "pallet",
  };
  const capacity = require("../../lib/locations/capacity.ts");
  // Como en el panel: la ocupación sale de los pallets de cada render.
  const render = () => { cursor = 0; return nodes(compiled.exports.PalletMoveForm({ ...props, counts: capacity.occupancyCounts(props.pallets) })); };
  const select = (tree: Element[], name: string) => tree.find((n) => n.type === "searchable-select" && n.props.name === name)!;
  const change = (tree: Element[], name: string, value: string) => {
    (select(tree, name).props.onChange as (value: string) => void)(value);
  };
  const submit = async (tree: Element[]) => {
    const previousFormData = globalThis.FormData;
    const values = tree.filter((n) => n.type === "searchable-select" || n.props.type === "hidden").map((n) => [n.props.name, n.props.value] as [string, string]);
    // Browser FormData reads the selected DOM values; supply those values in Node.
    globalThis.FormData = class extends previousFormData {
      constructor() { super(); for (const [name, value] of values) this.set(name, value); }
    };
    try {
      const form = tree.filter((n) => n.type === "form")[0];
      (form.props.onSubmit as (e: unknown) => void)({ preventDefault: () => {}, currentTarget: {} });
      await Promise.all(pending.splice(0));
    } finally { globalThis.FormData = previousFormData; }
  };
  return { props, render, select, change, submit, calls, flush: () => Promise.all(pending.splice(0)), setResult: (state: LocationActionState) => { nextResult = state; } };
}

test("confirmar conserva selección, actualiza contexto y explica el destino idéntico", async () => {
  const h = harness();
  h.change(h.render(), "locationId", "a");
  await h.submit(h.render());
  assert.equal(h.calls.length, 1);
  assert.equal(h.calls[0].get("expectedLocationId"), "");
  h.props.pallets[0] = { ...h.props.pallets[0], currentLocation: "DEP-01 / A" };
  h.props.locationIds.pallet = "a";
  const tree = h.render();
  assert.equal(h.select(tree, "palletId").props.value, "pallet");
  assert.equal(h.select(tree, "locationId").props.value, "a");
  assert.ok(tree.some((n) => text(n.props.children).includes("Ubicación actual: DEP-01 / A")));
  assert.ok(tree.some((n) => text(n.props.children).includes("El pallet ya se encuentra en esta ubicación.")));
  assert.equal(tree.find((n) => n.type === "button" && text(n.props.children) === "Confirmar ubicación")!.props.disabled, true);
  assert.equal(tree.find((n) => n.props.name === "expectedLocationId")!.props.value, "a");
  await h.submit(tree); // Even a forced submit must not send a duplicate movement.
  assert.equal(h.calls.length, 1);
  h.change(h.render(), "locationId", "b");
  await h.submit(h.render());
  assert.equal(h.calls.length, 2);
  assert.equal(h.calls[1].get("expectedLocationId"), "a");
});

test("un error de movimiento conserva la selección y se limpia al corregirla", async () => {
  const h = harness();
  h.setResult({ error: "La ubicación cambió mientras operabas.", success: null });
  h.change(h.render(), "locationId", "a");
  await h.submit(h.render());
  let tree = h.render();
  assert.equal(h.select(tree, "locationId").props.value, "a");
  assert.ok(tree.some((n) => n.type === "alert" && text(n.props.children).includes("La ubicación cambió")));
  h.change(tree, "locationId", "b");
  tree = h.render();
  assert.ok(!tree.some((n) => n.type === "alert" && text(n.props.children).includes("La ubicación cambió")));
});

test("TRZ-101: solo se ofrecen ubicaciones del depósito del pallet", () => {
  const h = harness();
  h.props.locations.push({ id: "n", company_id: "company", warehouse_code: "DEPOSITO-NORTE", code: "N1", aisle: "1", rack: "1", level: "1", position: "n", capacity: null });
  const options = (tree: Element[]) => (h.select(tree, "locationId").props.options as { value: string }[]).map((option) => option.value);
  assert.deepEqual(options(h.render()), ["a", "b"]);
  h.props.pallets[0] = { ...h.props.pallets[0], warehouseCode: "DEPOSITO-NORTE" };
  assert.deepEqual(options(h.render()), ["n"]);
});



test("TRZ-67: aceptar solo selecciona, permite otra ubicación y confirma por el flujo existente", async () => {
  const h = harness();
  h.props.warehouses = [{ code: "DEP-01", name: "Central", externalId: null, sourceSystem: "trazflow", active: true, syncedAt: null }];
  h.props.locations[0].capacity = 2;
  let tree = h.render();
  assert.ok(tree.some((n) => text(n.props.children).includes("Ubicación sugerida")));
  (tree.find((n) => n.type === "button" && text(n.props.children) === "Aceptar sugerencia")!.props.onClick as () => void)();
  tree = h.render();
  assert.equal(h.select(tree, "locationId").props.value, "a");
  assert.equal(h.calls.length, 0);
  h.change(tree, "locationId", "b");
  tree = h.render();
  assert.ok(tree.some((n) => text(n.props.children).includes("no se puede verificar el espacio")));
  await h.submit(tree);
  assert.equal(h.calls.length, 1);
  assert.equal(h.calls[0].get("locationId"), "b");
});

test("TRZ-67: escaneo y cambio de pallet recalculan sin mover; actualización conserva destino válido", () => {
  const h = harness();
  h.props.warehouses = [{ code: "DEP-01", name: "Central", externalId: null, sourceSystem: "trazflow", active: true, syncedAt: null }];
  h.props.locations[0].capacity = 1;
  h.props.pallets.push({ ...h.props.pallets[0], id: "other", qrCode: "PAL-2", currentLocationId: null });
  h.props.locationIds.other = null;
  let tree = h.render();
  h.change(tree, "locationId", "a");
  h.props.pallets.push({ ...h.props.pallets[0], id: "occupied", currentLocationId: "a" });
  tree = h.render();
  assert.equal(h.select(tree, "locationId").props.value, "a");
  assert.ok(tree.some((n) => text(n.props.children).includes("ubicación está completa")));
  h.change(tree, "palletId", "other");
  tree = h.render();
  assert.equal(h.select(tree, "locationId").props.value, "");
  (tree.find((n) => n.type === "button" && text(n.props.children) === "Escanear pallet")!.props.onClick as () => void)();
  tree = h.render();
  (tree.find((n) => n.type === "scanner")!.props.onScan as (value: string) => void)("PAL-1");
  tree = h.render();
  assert.equal(h.select(tree, "palletId").props.value, "pallet");
  assert.ok(tree.some((n) => text(n.props.children).includes("Ubicación sugerida")));
  assert.equal(h.calls.length, 0);
  h.props.locationIds.pallet = "a";
  assert.ok(!h.render().some((n) => n.type === "button" && text(n.props.children) === "Aceptar sugerencia"));
});

test("TRZ-67: permite confirmar movimientos a destinos completos o excedidos", async () => {
  for (const count of [1, 2]) {
    const h = harness();
    h.props.locations[0].capacity = 1;
    h.props.locationIds.pallet = "b";
    h.props.pallets[0] = { ...h.props.pallets[0], currentLocationId: "b" };
    for (let i = 0; i < count; i++) {
      h.props.pallets.push({ ...h.props.pallets[0], id: `occupied-${i}`, currentLocationId: "a" });
    }
    h.change(h.render(), "locationId", "a");
    const tree = h.render();
    assert.ok(tree.some((n) => text(n.props.children).includes(count === 1 ? "ubicación está completa" : "ubicación está con capacidad excedida")));
    assert.equal(tree.find((n) => n.type === "button" && text(n.props.children) === "Confirmar ubicación")!.props.disabled, false);
    await h.submit(tree);
    assert.equal(h.calls.length, 1);
    assert.equal(h.calls[0].get("locationId"), "a");
    assert.equal(h.calls[0].get("expectedLocationId"), "b");
  }
});




test("USB3: resuelve el código externo por UUID antes de seleccionar el pallet para mover", async () => {
  const h = harness();
  h.change(h.render(), "palletId", "");
  const button = h.render().find((n) => n.type === "button" && text(n.props.children) === "Escanear pallet");
  (button!.props.onClick as () => void)();
  const scanner = h.render().find((n) => n.type === "scanner");
  (scanner!.props.onScan as (code: string) => void)("000123");
  await h.flush();
  assert.equal(h.select(h.render(), "palletId").props.value, "pallet");
  assert.equal(h.calls.length, 0);
});

test("desde una posición: el destino queda elegido y se conserva al elegir un pallet del mismo depósito", () => {
  const h = harness();
  h.props.initialPalletId = "";
  h.props.initialLocationId = "b";
  h.props.pallets.push({ ...h.props.pallets[0], id: "norte", qrCode: "PAL-N", warehouseCode: "DEPOSITO-NORTE" });
  let tree = h.render();
  assert.equal(h.select(tree, "locationId").props.value, "b");
  h.change(tree, "palletId", "pallet");
  tree = h.render();
  assert.equal(h.select(tree, "locationId").props.value, "b");
  h.change(tree, "palletId", "norte");
  assert.equal(h.select(h.render(), "locationId").props.value, "");
});
