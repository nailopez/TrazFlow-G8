import { describe, expect, it } from "vitest";

import {
  basisLabel, cycleLabel, dayLabel, forecastsInMonth, monthCountLabel, monthParam, overdueBeforeLabel, overdueBeforeMonth,
  overdueLabel, parseMonth,
  productFrequencyLabel, quantityLabel, rangeLabel, shiftMonth, shortDate,
} from "./calendar";
import type { CustomerForecast, FrequentProduct } from "./forecast";

function forecast(overrides: Partial<CustomerForecast> = {}): CustomerForecast {
  return {
    customerId: "c1", customerName: "Cliente", dispatchCount: 3, lastDispatchDate: "2026-12-04",
    averageIntervalDays: 9, estimatedDate: "2026-12-13", rangeStart: "2026-12-12", rangeEnd: "2026-12-14",
    overdueDays: 0, products: [], ...overrides,
  };
}

function product(overrides: Partial<FrequentProduct> = {}): FrequentProduct {
  return { id: "p", name: "Arroz", sku: "ARR", unit: "cajas", orderCount: 3, averageQuantity: 20, measuredOrderCount: 3, ...overrides };
}

describe("parseMonth", () => {
  it("lee ?mes=aaaa-mm", () => {
    expect(parseMonth("2027-02", "2026-12-06")).toEqual({ year: 2027, month: 2 });
    expect(parseMonth(["2026-01", "2026-05"], "2026-12-06")).toEqual({ year: 2026, month: 1 });
  });

  it("usa el mes de hoy si falta o no es válido", () => {
    for (const value of [undefined, "", "2026-13", "2026-00", "26-12", "1999-05", "2026-12-01", "abc"]) {
      expect(parseMonth(value, "2026-12-06")).toEqual({ year: 2026, month: 12 });
    }
  });
});

describe("shiftMonth y monthParam", () => {
  it("cruza el año en las dos direcciones", () => {
    expect(shiftMonth({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftMonth({ year: 2026, month: 1 }, -1)).toEqual({ year: 2025, month: 12 });
    expect(shiftMonth({ year: 2026, month: 6 }, 0)).toEqual({ year: 2026, month: 6 });
  });

  it("arma el valor de la URL con dos dígitos", () => {
    expect(monthParam({ year: 2026, month: 3 })).toBe("2026-03");
  });
});

describe("forecastsInMonth", () => {
  it("deja solo los clientes con fecha estimada en el mes", () => {
    const list = [
      forecast({ customerId: "dic", estimatedDate: "2026-12-31" }),
      forecast({ customerId: "nov", estimatedDate: "2026-11-30" }),
      forecast({ customerId: "ene", estimatedDate: "2027-01-01" }),
      forecast({ customerId: "sin", estimatedDate: null }),
    ];
    expect(forecastsInMonth(list, { year: 2026, month: 12 }).map((item) => item.customerId)).toEqual(["dic"]);
  });
});

describe("textos", () => {
  it("cuenta los pedidos del mes en singular y plural", () => {
    expect(monthCountLabel(0, { year: 2026, month: 12 })).toBe("0 pedidos estimados en diciembre");
    expect(monthCountLabel(1, { year: 2026, month: 12 })).toBe("1 pedido estimado en diciembre");
  });

  it("formatea fechas y rango", () => {
    expect(dayLabel("2026-12-05")).toBe("5 de diciembre");
    expect(shortDate("2026-12-05")).toBe("05/12/2026");
    expect(rangeLabel(forecast())).toBe("12/12 al 14/12");
    expect(rangeLabel(forecast({ rangeStart: null, rangeEnd: null }))).toBe("13/12/2026");
  });

  it("describe el ciclo y la base del cálculo", () => {
    expect(cycleLabel(forecast())).toBe("Cada 9 días");
    expect(cycleLabel(forecast({ averageIntervalDays: 7.5 }))).toBe("Cada 7,5 días");
    expect(cycleLabel(forecast({ averageIntervalDays: 0 }))).toBe("Despachos en el mismo día");
    expect(basisLabel(forecast())).toBe("3 despachos confirmados");
    expect(basisLabel(forecast({ dispatchCount: 1 }))).toBe("1 despacho confirmado");
  });

  it("muestra el atraso", () => {
    expect(overdueLabel(30)).toBe("Atrasado 30 días");
    expect(overdueLabel(1)).toBe("Atrasado 1 día");
    expect(overdueLabel(4, true)).toBe("Atrasado 4 d");
  });

  it("describe cantidades y frecuencia de los productos", () => {
    expect(quantityLabel(product())).toBe("~20 cajas por pedido");
    expect(quantityLabel(product({ averageQuantity: 12.345 }))).toBe("~12,35 cajas por pedido");
    expect(quantityLabel(product({ averageQuantity: null, measuredOrderCount: 0 }))).toBe("sin cantidad");
    expect(productFrequencyLabel(product(), 3)).toBe("En 3 de 3 despachos");
    expect(productFrequencyLabel(product({ measuredOrderCount: 2 }), 3)).toBe("En 3 de 3 despachos · promedio de 2 con cantidad");
  });
});

describe("overdueBeforeMonth", () => {
  const december = { year: 2026, month: 12 };

  it("cuenta los atrasados de meses anteriores y devuelve el más reciente", () => {
    const list = [
      forecast({ customerId: "oct", estimatedDate: "2026-10-20", overdueDays: 47 }),
      forecast({ customerId: "nov", estimatedDate: "2026-11-11", overdueDays: 25 }),
      forecast({ customerId: "dic", estimatedDate: "2026-12-01", overdueDays: 5 }),
      forecast({ customerId: "prox", estimatedDate: "2026-12-20", overdueDays: 0 }),
      forecast({ customerId: "sin", estimatedDate: null }),
    ];
    expect(overdueBeforeMonth(list, december)).toEqual({ count: 2, latest: { year: 2026, month: 11 } });
  });

  it("devuelve null si no hay atrasados antes del mes", () => {
    expect(overdueBeforeMonth([forecast({ estimatedDate: "2026-12-01", overdueDays: 5 })], december)).toBeNull();
    expect(overdueBeforeMonth([], december)).toBeNull();
  });

  it("arma el texto en singular y plural", () => {
    expect(overdueBeforeLabel(1)).toBe("1 cliente con fecha superada en meses anteriores");
    expect(overdueBeforeLabel(3)).toBe("3 clientes con fecha superada en meses anteriores");
  });
});
