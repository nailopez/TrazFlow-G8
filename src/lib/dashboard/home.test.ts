import assert from "node:assert/strict";
import { test } from "vitest";

import {
  addDays,
  argentinaDay,
  distributorCoverage,
  expiryEvents,
  fillSeries,
  monthCells,
  pointsWithData,
  sortAgenda,
  warehouseOccupancy,
  weeklyDelta,
  withToday,
} from "./home";

test("el día operativo es el de Argentina, no el de UTC", () => {
  assert.equal(argentinaDay(new Date("2026-12-07T02:30:00Z")), "2026-12-06");
  assert.equal(argentinaDay(new Date("2026-12-07T03:30:00Z")), "2026-12-07");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
});

test("la serie tiene un punto por día y deja en null los días sin dato", () => {
  const series = fillSeries([{ day: "2026-12-04", value: 3 }, { day: "2026-12-06", value: 5 }, { day: "2026-10-01", value: 9 }], "2026-12-06", 5);
  assert.deepEqual(series, [
    { day: "2026-12-02", value: null },
    { day: "2026-12-03", value: null },
    { day: "2026-12-04", value: 3 },
    { day: "2026-12-05", value: null },
    { day: "2026-12-06", value: 5 },
  ]);
  assert.equal(pointsWithData(series), 2);
  assert.deepEqual(withToday(series, "2026-12-06", 7).at(-1), { day: "2026-12-06", value: 7 });
  assert.deepEqual(withToday(series, "2026-12-06", null).at(-1), { day: "2026-12-06", value: null });
});

test("la variación compara contra hace 7 días y no se inventa si falta un dato", () => {
  const values = (list: (number | null)[]) => list.map((value, index) => ({ day: addDays("2026-12-01", index), value }));
  assert.deepEqual(weeklyDelta(values([2, 0, 0, 0, 0, 0, 0, 4])), { change: 2, text: "+2 en 7 días" });
  assert.deepEqual(weeklyDelta(values([5, 0, 0, 0, 0, 0, 0, 3])), { change: -2, text: "−2 en 7 días" });
  assert.deepEqual(weeklyDelta(values([3, 0, 0, 0, 0, 0, 0, 3])), { change: 0, text: "sin cambios en 7 días" });
  assert.equal(weeklyDelta(values([null, 0, 0, 0, 0, 0, 0, 3])), null);
  assert.equal(weeklyDelta(values([1, 2, 3])), null);
});

test("el mes arranca en lunes y completa semanas con días vecinos", () => {
  const cells = monthCells(2026, 12);
  assert.equal(cells.length % 7, 0);
  assert.deepEqual(cells[0], { day: 30, date: "2026-11-30", outside: true });
  assert.deepEqual(cells[1], { day: 1, date: "2026-12-01", outside: false });
  assert.equal(cells.filter((cell) => !cell.outside).length, 31);
  assert.deepEqual(cells.at(-1), { day: 3, date: "2027-01-03", outside: true });
  assert.equal(monthCells(2026, 2).filter((cell) => !cell.outside).length, 28);
});

test("los vencimientos se agrupan por día, lote y producto, y solo los del rango", () => {
  const alert = { expirationDate: "2026-12-10", batchNumber: "L / 1", productName: "Yerba", productSku: "Y-1", source: "warehouse" };
  const events = expiryEvents([alert, alert, { ...alert, batchNumber: "L2" }, { ...alert, expirationDate: "2027-01-02" }], "2026-12-01", "2026-12-31");
  assert.equal(events.length, 2);
  const first = events.find((event) => event.detail.startsWith("Lote L / 1"))!;
  assert.equal(first.detail, "Lote L / 1 · 2 registros con stock");
  assert.equal(first.href, "/dashboard/traceability?view=lotes&lote=L%20%2F%201&desde=inicio");
  const sorted = sortAgenda([
    { id: "c", kind: "forecast", date: "2026-12-10", title: "Z", detail: "" },
    { id: "b", kind: "dispatch", date: "2026-12-10", title: "Y", detail: "" },
    { id: "a", kind: "expiry", date: "2026-12-09", title: "X", detail: "" },
  ]);
  assert.deepEqual(sorted.map((event) => event.id), ["a", "b", "c"]);
});

test("la ocupación usa solo pallets ubicados y ubicaciones con capacidad para el porcentaje", () => {
  const result = warehouseOccupancy(
    [{ code: "A", name: "Central", active: true }, { code: "B", name: "Sin capacidad", active: true }, { code: "C", name: "Inactivo", active: false }],
    [
      { id: "a1", warehouse_code: "A", capacity: 2 },
      { id: "a2", warehouse_code: "A", capacity: 2 },
      { id: "a3", warehouse_code: "A", capacity: null },
      { id: "b1", warehouse_code: "B", capacity: null },
    ],
    [
      { current_location_id: "a1", status: "in_warehouse" },
      { current_location_id: "a1", status: "assigned" },
      { current_location_id: "a2", status: "in_warehouse" },
      { current_location_id: "a2", status: "in_transit" },
      { current_location_id: "a3", status: "in_warehouse" },
      { current_location_id: "b1", status: "in_warehouse" },
      { current_location_id: null, status: "in_warehouse" },
    ],
  );
  assert.deepEqual(result, [
    { code: "A", name: "Central", pallets: 4, measuredPallets: 3, capacity: 4, percent: 75 },
    { code: "B", name: "Sin capacidad", pallets: 1, measuredPallets: 0, capacity: null, percent: null },
  ]);
});

test("la cobertura toma el producto más comprometido de cada distribuidora y omite el consumo cero", () => {
  const result = distributorCoverage([
    { distributor: "Norte", product: "Yerba", currentStock: 100, dailyConsumption: 10 },
    { distributor: "Norte", product: "Azúcar", currentStock: 30, dailyConsumption: 10 },
    { distributor: "Sur", product: "Café", currentStock: 50, dailyConsumption: 0 },
    { distributor: "Oeste", product: "Té", currentStock: 40, dailyConsumption: 2 },
  ]);
  assert.deepEqual(result, [
    { distributor: "Norte", product: "Azúcar", days: 3 },
    { distributor: "Oeste", product: "Té", days: 20 },
  ]);
});
