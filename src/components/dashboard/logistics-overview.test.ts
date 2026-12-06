import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { test, vi } from "vitest";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ExpirationAlert, DistributorStockAlert, UserRole } from "../../lib/types";
import type { StockAlertsResult } from "../../lib/stock-alerts/queries";
import type { ControlCenterData } from "./logistics-overview";
import type * as OverviewModule from "./logistics-overview";
import type * as PageModule from "../../app/dashboard/page";
import type * as QueriesModule from "../../lib/dashboard/queries";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const root = fileURLToPath(new URL("../../", import.meta.url));
const expiration: ExpirationAlert = {
  id: "p1", source: "warehouse", productName: "Producto próximo", productSku: "SKU-1", batchNumber: "LOTE / 1",
  quantity: 20, unitOfMeasure: "cajas", currentLocation: "Depósito central",
  expirationDate: "2026-12-20", daysRemaining: 60, urgency: "warning",
};
const stock: DistributorStockAlert = {
  id: "s1", distributorName: "Distribuidora central", productName: "Producto crítico", productSku: "SKU-2",
  currentStock: 10, dailyConsumption: 5, unitOfMeasure: "cajas", stockDays: 2, riskLevel: "critical",
};

type Options = {
  role?: UserRole;
  stockData?: StockAlertsResult;
  /** Lecturas nuevas que fallan, por nombre de llamada. */
  failing?: string[];
  /** Si está, cada lectura espera esta promesa antes de responder (para comprobar que corren en paralelo). */
  gate?: Promise<void>;
  rpcError?: boolean;
};

/** Render the real presentation with isolated data sources; never contact Supabase. */
function harness({ role = "logistics_manager", stockData = { alerts: [stock], inventorySourceAvailable: true }, failing = [], gate, rpcError = false }: Options = {}) {
  const calls: { name: string; args: unknown[] }[] = [];
  const started: string[] = [];
  const afterCallbacks: (() => unknown)[] = [];
  const cache = new Map<string, { exports: unknown }>();
  const query = {
    select: (...args: unknown[]) => { calls.push({ name: "select", args }); return query; },
    order: (...args: unknown[]) => { calls.push({ name: "order", args }); return query; },
    eq: (...args: unknown[]) => { calls.push({ name: "eq", args }); return query; },
    in: (...args: unknown[]) => { calls.push({ name: "in", args }); return query; },
    data: [{ id: "order-1", status: role === "warehouse_operator" ? "draft" : "confirmed", distributors: { name: "Destino" }, order_pallets: [{ validated_at: null }] }],
  };
  const client = {
    from: (...args: unknown[]) => { calls.push({ name: "from", args }); return query; },
    rpc: async (...args: unknown[]) => {
      calls.push({ name: "rpc", args });
      if (rpcError) throw new Error("red caída");
      return { data: null, error: null };
    },
  };
  /** Lectura simulada: registra la llamada, respeta la compuerta y falla si se pidió. */
  const read = <T,>(name: string, value: T) => async (...args: unknown[]) => {
    started.push(name);
    calls.push({ name, args });
    if (gate) await gate;
    if (failing.includes(name)) throw new Error(`${name} no disponible`);
    return value;
  };
  function load(file: string): unknown {
    if (cache.has(file)) return cache.get(file)!.exports;
    const compiledModule = { exports: {} };
    cache.set(file, compiledModule);
    const code = ts.transpileModule(readFileSync(file, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    }).outputText;
    const resolveFile = (base: string) => {
      const target = [".tsx", ".ts"].map((extension) => base + extension).find(existsSync);
      assert.ok(target, `Module exists: ${base}`);
      return target;
    };
    new Function("require", "module", "exports", code)((name: string) => {
      if (name === "server-only") return {};
      if (name === "@/lib/auth/session") return {
        requireUserProfile: async () => ({ id: "user-1", role, companyId: "company-1" }),
        hasRole: (profile: { role: UserRole }, ...roles: UserRole[]) => roles.includes(profile.role),
      };
      if (name === "@/lib/pallets/queries") return {
        getExpirationAlerts: read("expiration", [expiration]),
        getStalePallets: read("stale", [{ status: "in_warehouse" }, { status: "in_warehouse" }, { status: "delivered" }]),
      };
      if (name === "@/lib/stock-alerts/queries") return { getDistributorStockAlerts: read("stock", stockData) };
      if (name === "@/lib/erp-integration/queries") return { getIntegrationSummary: read("erpSummary", { unreportedCount: 2, failedCount: 1 }) };
      if (name === "@/lib/order-forecast/queries") return { getCustomerOrderForecasts: read("forecasts", { forecasts: [], calculatedAt: "" }) };
      if (name === "@/lib/pending-access-requests/queries") return { getPendingAccessRequests: read("pendingRequests", [{}, {}]) };
      if (name === "@/lib/dashboard/queries") {
        // settle y recordDailySnapshot son los reales; las lecturas se simulan.
        const real = load(resolveFile(resolve(root, "lib/dashboard/queries"))) as typeof QueriesModule;
        return {
          ...real,
          getOpenOrders: read("openOrders", [{ id: "order-9", status: "has_discrepancy", estimatedDispatchDate: null, sourceSystem: null, externalId: null, distributorName: "Norte" }]),
          getInTransitSeries: read("inTransit", []),
          getDailySnapshots: read("snapshots", []),
          getDispatchAccuracy: read("accuracy", { clean: 3, total: 4 }),
          getWarehouseOccupancy: read("occupancy", []),
          getDistributorCoverage: read("coverage", []),
        };
      }
      if (name === "@/lib/supabase/server") return { createClient: async () => client };
      if (name === "next/server") return { after: (callback: () => unknown) => { afterCallbacks.push(callback); } };
      if (name === "next/link") return function TestLink({ children, href, ...props }: { children: ReactNode; href: string }) { return createElement("a", { ...props, href }, children); };
      // AutoRefresh necesita el router de Next montado; en este render estático no hace nada.
      if (name === "@/components/ui/auto-refresh") return { AutoRefresh: () => null };
      if (name === "next/form") return function TestForm({ children, ...props }: { children: ReactNode }) { return createElement("form", props, children); };
      if (name.startsWith("@/")) return load(resolveFile(resolve(root, name.slice(2))));
      if (name.startsWith(".")) return load(resolveFile(resolve(dirname(file), name)));
      return require(name);
    }, compiledModule, compiledModule.exports);
    return compiledModule.exports;
  }
  const overview = load(resolve(root, "components/dashboard/logistics-overview.tsx")) as typeof OverviewModule;
  const page = load(resolve(root, "app/dashboard/page.tsx")) as typeof PageModule;
  return { overview, page, calls, started, afterCallbacks };
}

const series = (values: (number | null)[]) => values.map((value, index) => ({ day: `2026-11-${String(index + 7).padStart(2, "0")}`, value }));

function baseData(overrides: Partial<ControlCenterData> = {}): ControlCenterData {
  return {
    today: "2026-12-06",
    expirationAlerts: [expiration],
    stockData: { alerts: [stock], inventorySourceAvailable: true },
    stalePallets: { ok: true, data: 4 },
    erp: { ok: true, data: { unreportedCount: 0, failedCount: 0 } },
    openOrders: { ok: true, data: [] },
    inTransitSeries: { ok: true, data: [] },
    criticalSeries: { ok: true, data: [] },
    staleSeries: { ok: true, data: [] },
    accuracy: { ok: true, data: { clean: 0, total: 0 } },
    occupancy: { ok: true, data: [] },
    forecasts: { ok: true, data: [] },
    coverage: { ok: true, data: [] },
    pendingRequests: { ok: true, data: 0 },
    ...overrides,
  };
}

function render(data: ControlCenterData) {
  const { overview } = harness();
  return renderToStaticMarkup(createElement(overview.LogisticsOverview, { data }));
}

test("prioriza alertas críticas y limita el resumen a cinco sin perder los totales", () => {
  const html = render(baseData({
    expirationAlerts: Array.from({ length: 6 }, (_, index) => ({ ...expiration, id: `p-${index}`, productName: `Próximo ${index}` })),
  }));
  // El orden se mide dentro de la lista de Atención requerida (el calendario también nombra productos).
  const list = html.slice(html.indexOf('class="attention-list'));
  assert.ok(list.indexOf("Producto crítico") >= 0 && list.indexOf("Producto crítico") < list.indexOf("Próximo 0"));
  assert.equal((html.match(/class="attention-item"/g) ?? []).length, 5);
  assert.match(html, /Mostrando 5 de 7 alertas/);
  assert.match(html, /6 de precaución/);
  assert.match(html, /6 vencimientos dentro de 90 días · 1 alerta de stock/);
  assert.match(html, /view=lotes&amp;lote=LOTE%20%2F%201/);
});

test("distingue ausencia de alertas de una fuente de stock no disponible", () => {
  const empty = render(baseData({ expirationAlerts: [], stockData: { alerts: [], inventorySourceAvailable: true } }));
  assert.match(empty, /Sin alertas activas de stock o vencimiento/);
  assert.doesNotMatch(empty, /fuente no disponible/);
  const partial = render(baseData({ expirationAlerts: [], stockData: { alerts: [], inventorySourceAvailable: false } }));
  assert.match(partial, /alertas de stock: fuente no disponible/);
  assert.match(partial, /Sin alertas de vencimiento disponibles/);
  assert.match(partial, /Las alertas de stock no están disponibles por el momento/);
  assert.match(partial, /Solo vencimientos; stock no disponible/);
  assert.match(partial, /La cobertura no está disponible por el momento/);
  assert.doesNotMatch(partial, /Sin alertas activas de stock o vencimiento/);
});

test("mantiene destinos existentes y la consulta de trazabilidad por QR", () => {
  const html = render(baseData());
  for (const route of ["orders", "pallets", "inventory", "lots", "stagnant", "alerts"]) assert.match(html, new RegExp(`href="/dashboard/${route}"`));
  assert.match(html, /action="\/dashboard\/traceability"/);
  assert.match(html, /name="qr"/);
  assert.doesNotMatch(html, /\/dashboard\/stock-report/);
  assert.match(html, /href="\/dashboard\/stagnant\?days=30&amp;status=in_warehouse"/);
  assert.match(html, /href="\/dashboard\/orders\?status=confirmed"/);
});

test("los KPIs muestran estado vacío sin historial y minigráfico con variación cuando hay datos", () => {
  const empty = render(baseData());
  assert.equal((empty.match(/Sin historial todavía/g) ?? []).length, 3);
  assert.doesNotMatch(empty, /class="spark"/);
  assert.doesNotMatch(empty, /en 7 días/);

  const filled = render(baseData({
    criticalSeries: { ok: true, data: series([1, null, null, 0, 0, 0, 0, 3]) },
    inTransitSeries: { ok: false },
  }));
  assert.equal((filled.match(/class="spark"/g) ?? []).length, 1);
  assert.match(filled, /dash-kpi-delta is-critical/);
  assert.match(filled, /\+2 en 7 días/);
  assert.match(filled, /Historial no disponible/);
});

test("los paneles nuevos muestran su estado vacío o no disponible sin inventar cifras", () => {
  const html = render(baseData({
    accuracy: { ok: false }, occupancy: { ok: false }, forecasts: { ok: false }, openOrders: { ok: false },
    stalePallets: { ok: false }, pendingRequests: { ok: false },
  }));
  assert.match(html, /No se pudo calcular la exactitud por el momento/);
  assert.match(html, /No se pudo consultar la ocupación por el momento/);
  assert.match(html, /No se pudieron cargar los pedidos estimados/);
  assert.match(html, /No se pudieron cargar los despachos programados/);
  assert.match(html, /No se pudo consultar: solicitudes de acceso, órdenes con discrepancia/);
  assert.match(html, /No se pudo consultar por el momento/);

  const noDeliveries = render(baseData());
  assert.match(noDeliveries, /Todavía no hay entregas registradas en los últimos 30 días/);
  assert.match(noDeliveries, /Todo en orden/);
  assert.match(noDeliveries, /Todavía no hay stock informado por distribuidoras/);
});

test("exactitud, ocupación, cobertura, revisión, calendario y aviso del ERP usan los datos reales", () => {
  const html = render(baseData({
    accuracy: { ok: true, data: { clean: 9, total: 10 } },
    occupancy: { ok: true, data: [
      { code: "A", name: "Central", pallets: 5, measuredPallets: 4, capacity: 8, percent: 50 },
      { code: "B", name: "Anexo", pallets: 2, measuredPallets: 0, capacity: null, percent: null },
    ] },
    coverage: { ok: true, data: [{ distributor: "Norte", product: "Yerba", days: 3.27 }, { distributor: "Sur", product: "Té", days: 40 }] },
    erp: { ok: true, data: { unreportedCount: 3, failedCount: 2 } },
    pendingRequests: { ok: true, data: 1 },
    openOrders: { ok: true, data: [
      { id: "o-1", status: "has_discrepancy", estimatedDispatchDate: "2026-12-03", sourceSystem: "erp", externalId: "SO-7", distributorName: "Norte" },
      { id: "o-2", status: "confirmed", estimatedDispatchDate: "2026-12-10", sourceSystem: null, externalId: null, distributorName: "Sur" },
    ] },
  }));
  assert.match(html, /90%/);
  assert.match(html, /9 de 10 entregas sin discrepancia/);
  assert.match(html, /4 \/ 8 pallets · \+1 sin capacidad definida/);
  assert.match(html, /Capacidad sin definir · 2 pallets/);
  assert.match(html, /3,2 d/);
  assert.match(html, /40 d/);
  assert.match(html, /3 órdenes despachadas sin reportar al ERP/);
  assert.match(html, /href="\/dashboard\/integrations\?tab=actividad"/);
  assert.match(html, /Solicitudes de acceso pendientes: 1/);
  assert.match(html, /Órdenes con discrepancia en depósito: 1/);
  assert.match(html, /Reportes al ERP con error: 2/);
  assert.match(html, /Calendario — Diciembre 2026/);
  // Un despacho pendiente con fecha pasada figura como atrasado; la orden en tránsito no se agenda.
  assert.match(html, /aria-label="3 de diciembre de 2026: 1 evento"/);
  assert.match(html, /Atrasada · SO-7/);
  assert.doesNotMatch(html, /aria-label="10 de diciembre de 2026/);
  // El vencimiento del 20 aparece en el calendario.
  assert.match(html, /aria-label="20 de diciembre de 2026: 1 evento"/);
  assert.doesNotMatch(render(baseData()), /sin reportar al ERP/);
});

test("logística lee todo en paralelo, con la misma empresa, y guarda el snapshot después de responder", async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolveGate) => { release = resolveGate; });
  const { page, calls, started, afterCallbacks } = harness({ gate });
  const rendering = page.default({ searchParams: Promise.resolve({ created: "1" }) });
  // Todas las lecturas arrancan antes de que termine cualquiera.
  await vi.waitFor(() => assert.equal(started.length, 12));
  release();
  const html = renderToStaticMarkup(await rendering);
  assert.match(html, /Centro de control/);
  assert.match(html, /Orden de despacho creada correctamente/);
  assert.match(html, /href="\/dashboard\/orders\/new"/);
  assert.deepEqual(new Set(started), new Set(["expiration", "stock", "stale", "erpSummary", "openOrders", "inTransit", "snapshots", "accuracy", "occupancy", "forecasts", "coverage", "pendingRequests"]));
  for (const name of ["expiration", "stock", "openOrders", "occupancy", "coverage"]) {
    assert.deepEqual(calls.find((call) => call.name === name)?.args, ["company-1"], `${name} usa la empresa de la sesión`);
  }
  assert.deepEqual(calls.find((call) => call.name === "stale")?.args, ["company-1", 30]);
  assert.equal((calls.find((call) => call.name === "snapshots")?.args ?? [])[0], "company-1");
  // Inmovilizada cuenta solo lo que está en depósito.
  assert.match(html, /Mercadería inmovilizada: 2 pallets/);
  assert.equal(calls.filter((call) => call.name === "rpc").length, 0, "el snapshot no se guarda durante el render");
  assert.equal(afterCallbacks.length, 1);
  await afterCallbacks[0]();
  assert.deepEqual(calls.filter((call) => call.name === "rpc").map((call) => call.args), [
    ["record_dashboard_snapshot", { p_critical_alerts: 1, p_stale_pallets: 2 }],
  ]);
});

test("si falla una lectura nueva o el snapshot, Inicio carga igual", async () => {
  const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
  try {
    const { page, afterCallbacks } = harness({ failing: ["openOrders", "accuracy", "erpSummary", "inTransit"], rpcError: true });
    const html = renderToStaticMarkup(await page.default({ searchParams: Promise.resolve({}) }));
    assert.match(html, /Centro de control/);
    assert.match(html, /No se pudo calcular la exactitud por el momento/);
    assert.match(html, /Órdenes en tránsito: no disponible/);
    await assert.doesNotReject(async () => { await afterCallbacks[0](); });
    assert.ok(errors.mock.calls.some(([message]) => String(message).includes("No se pudo guardar el snapshot")));
  } finally {
    errors.mockRestore();
  }
});

test("sin la fuente de stock o sin la inmovilizada no se guarda un snapshot parcial", async () => {
  const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
  try {
    const withoutStock = harness({ stockData: { alerts: [], inventorySourceAvailable: false } });
    await withoutStock.page.default({ searchParams: Promise.resolve({}) });
    assert.equal(withoutStock.afterCallbacks.length, 0);
    const withoutStale = harness({ failing: ["stale"] });
    await withoutStale.page.default({ searchParams: Promise.resolve({}) });
    assert.equal(withoutStale.afterCallbacks.length, 0);
  } finally {
    errors.mockRestore();
  }
});

test("las lecturas originales siguen siendo obligatorias", async () => {
  const { page } = harness({ failing: ["expiration"] });
  await assert.rejects(() => page.default({ searchParams: Promise.resolve({}) }), /expiration no disponible/);
});

for (const role of ["warehouse_operator"] as const) {
  test(`${role} conserva su consulta operativa y no recibe el centro logístico`, async () => {
    const { page, calls, afterCallbacks } = harness({ role });
    const html = renderToStaticMarkup(await page.default({ searchParams: Promise.resolve({ created: "1" }) }));
    assert.match(html, /Confirmar despacho/);
    assert.match(html, /href="\/dashboard\/orders\/order-1"/);
    assert.doesNotMatch(html, /Centro de control|Continuar la operación|Orden de despacho creada correctamente/);
    assert.equal(calls.filter((call) => call.name === "from" && call.args[0] === "dispatch_orders").length, 1);
    const logisticsReads = ["expiration", "stock", "stale", "erpSummary", "openOrders", "inTransit", "snapshots", "accuracy", "occupancy", "forecasts", "coverage", "pendingRequests"];
    assert.equal(calls.filter((call) => logisticsReads.includes(call.name)).length, 0);
    assert.equal(afterCallbacks.length, 0);
    assert.ok(calls.some((call) => call.name === "eq" && call.args[0] === "company_id" && call.args[1] === "company-1"));
  });
}

test("driver_operator es redirigido a Mis entregas", async () => {
  const { page, calls } = harness({ role: "driver_operator" });
  await assert.rejects(
    () => page.default({ searchParams: Promise.resolve({}) }),
    (error: unknown) => typeof error === "object" && error !== null && "digest" in error && String(error.digest).includes("/dashboard/deliveries"),
  );
  assert.equal(calls.filter((call) => call.name === "expiration" || call.name === "stock").length, 0);
});
