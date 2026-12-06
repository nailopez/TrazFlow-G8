import { describe, expect, it } from "vitest";

import {
  addDays, buildDayPlan, filterDriversByName, fullDayLabel, isValidDate, palletsLabel, shortDay, weekDates, weekLabel, weekStart, weekSummary,
  weekdayShort, type PlannableOrder,
} from "./week";

const drivers = [{ id: "ana", name: "Ana" }, { id: "beto", name: "Beto" }, { id: "caro", name: "Caro" }];
const vehicles = [
  { driverId: "ana", name: "Camión 1", capacityPallets: 6 },
  { driverId: "beto", name: "Camión 2", capacityPallets: 10 },
];

function order(id: string, estimatedDate: string, palletCount: number, driverId: string | null): PlannableOrder {
  return { id, label: id, estimatedDate, palletCount, driverId, distributor: `Cliente ${id}` };
}

describe("fechas", () => {
  it("la semana empieza el lunes", () => {
    expect(weekStart("2026-12-06")).toBe("2026-11-30"); // domingo
    expect(weekStart("2026-12-07")).toBe("2026-12-07"); // lunes
    expect(weekDates("2026-12-09")).toEqual(["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"]);
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("valida la fecha de la URL", () => {
    expect(isValidDate("2026-12-06")).toBe(true);
    for (const value of [undefined, "", "2026-02-30", "2026-13-01", "06/12/2026"]) expect(isValidDate(value)).toBe(false);
  });

  it("arma los textos", () => {
    expect(weekLabel("2026-12-09")).toBe("Semana del 7 al 13 de diciembre");
    expect(weekLabel("2026-12-30")).toBe("Semana del 28 de diciembre al 3 de enero");
    expect(weekdayShort("2026-12-07")).toBe("LUN");
    expect(fullDayLabel("2026-12-07")).toBe("lunes 7 de diciembre");
    expect(shortDay("2026-12-07")).toBe("7/12");
    expect(palletsLabel(0)).toBe("sin pallets armados");
    expect(palletsLabel(1)).toBe("1 pallet");
    expect(palletsLabel(4)).toBe("4 pallets");
  });
});

describe("buildDayPlan", () => {
  const orders = [
    order("A-hoy", "2026-12-07", 3, "ana"),
    order("A-atrasada", "2026-12-05", 2, "ana"),
    order("A-no-entra", "2026-12-07", 4, "ana"),
    order("A-enorme", "2026-12-07", 9, "ana"),
    order("A-futura", "2026-12-08", 1, "ana"),
    order("C-sin-vehiculo", "2026-12-07", 5, "caro"),
    order("libre-1", "2026-12-06", 1, null),
    order("libre-5", "2026-12-07", 5, null),
    order("libre-futura", "2026-12-09", 1, null),
  ];

  it("separa del día, atrasadas y las que no entran", () => {
    const plan = buildDayPlan(drivers, vehicles, orders, "2026-12-07");
    const ana = plan.drivers.find((driver) => driver.driverId === "ana")!;
    expect(ana.late.map((item) => item.id)).toEqual(["A-atrasada"]);
    expect(ana.onDay.map((item) => item.id)).toEqual(["A-hoy"]);
    expect(ana.overflow.map((item) => [item.id, item.reason])).toEqual([["A-enorme", "oversized"], ["A-no-entra", "deferred"]]);
    expect(ana.loadedPallets).toBe(5);
    expect(ana.freePallets).toBe(1);
  });

  it("sugiere órdenes sin chofer que entran en el lugar libre, las más antiguas primero", () => {
    const plan = buildDayPlan(drivers, vehicles, orders, "2026-12-07");
    expect(plan.unassigned.map((item) => item.id)).toEqual(["libre-1", "libre-5"]);
    expect(plan.drivers.find((driver) => driver.driverId === "ana")!.suggested.map((item) => item.id)).toEqual(["libre-1"]);
  });

  it("un chofer sin vehículo muestra todas sus órdenes, sin sugerencias", () => {
    const plan = buildDayPlan(drivers, vehicles, orders, "2026-12-07");
    const caro = plan.drivers.find((driver) => driver.driverId === "caro")!;
    expect(caro.vehicle).toBeNull();
    expect(caro.onDay.map((item) => item.id)).toEqual(["C-sin-vehiculo"]);
    expect(caro.loadedPallets).toBe(5);
    expect(caro.suggested).toEqual([]);
  });

  it("solo lista choferes con órdenes, pero informa el lugar libre de todos", () => {
    const plan = buildDayPlan(drivers, vehicles, orders, "2026-12-07");
    expect(plan.drivers.map((driver) => driver.driverId)).toEqual(["ana", "caro"]);
    expect(plan.capacity).toEqual([
      { driverId: "ana", driverName: "Ana", vehicle: vehicles[0], freePallets: 1 },
      { driverId: "beto", driverName: "Beto", vehicle: vehicles[1], freePallets: 10 },
      { driverId: "caro", driverName: "Caro", vehicle: null, freePallets: 0 },
    ]);
  });
});

describe("weekSummary", () => {
  it("cuenta choferes con viaje y marca los días con órdenes que no entran", () => {
    const summary = weekSummary(drivers, vehicles, [
      order("A1", "2026-12-08", 4, "ana"),
      order("A2", "2026-12-10", 4, "ana"),
      order("B1", "2026-12-10", 1, "beto"),
    ], "2026-12-09");
    expect(summary.map((day) => [day.date, day.drivers, day.overflow])).toEqual([
      ["2026-12-07", 0, false],
      ["2026-12-08", 1, false],
      ["2026-12-09", 1, false],
      ["2026-12-10", 2, true],
      ["2026-12-11", 2, true],
      ["2026-12-12", 2, true],
      ["2026-12-13", 2, true],
    ]);
  });
});

describe("filterDriversByName", () => {
  const list = [{ driverName: "José Pérez" }, { driverName: "Ana Gómez" }, { driverName: "Josefina Ruiz" }];

  it("busca sin importar mayúsculas ni acentos", () => {
    expect(filterDriversByName(list, "jose").map((item) => item.driverName)).toEqual(["José Pérez", "Josefina Ruiz"]);
    expect(filterDriversByName(list, "  GÓMEZ ").map((item) => item.driverName)).toEqual(["Ana Gómez"]);
    expect(filterDriversByName(list, "perez").map((item) => item.driverName)).toEqual(["José Pérez"]);
  });

  it("sin búsqueda devuelve todos y sin coincidencias, ninguno", () => {
    expect(filterDriversByName(list, "")).toEqual(list);
    expect(filterDriversByName(list, "zzz")).toEqual([]);
  });
});
