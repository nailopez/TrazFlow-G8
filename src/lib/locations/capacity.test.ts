import { describe, expect, it } from "vitest";
import { occupancy, occupancyCounts, parseCapacity } from "./capacity";

describe("capacidad de ubicaciones", () => {
  it.each([[null, null], ["", null], [" 5 ", 5], ["0", undefined], ["-1", undefined], ["1.5", undefined], ["1e2", undefined], ["2147483648", undefined]])("valida %s", (input, expected) => {
    expect(parseCapacity(input)).toBe(expected);
  });
  it.each([[0, 10, "Vacía", "empty"], [1, 10, "Disponible", "available"], [8, 10, "Casi completa", "almost"], [10, 10, "Completa", "full"], [11, 10, "Capacidad excedida", "over"]] as const)("clasifica %i de %i", (count, capacity, label, state) => {
    expect(occupancy(count, capacity)).toMatchObject({ label, state });
  });
  it("conserva el porcentaje excedido y no calcula capacidad desconocida", () => {
    expect(occupancy(3, 2).percent).toBe(150);
    expect(occupancy(3, null)).toMatchObject({ label: "Capacidad sin definir", percent: null, state: "nocap" });
  });
  it("cuenta solo pallets presentes con ubicación física", () => {
    const counts = occupancyCounts([
      { status: "in_warehouse", currentLocationId: "a" },
      { status: "assigned", currentLocationId: "a" },
      { status: "delivered", currentLocationId: "a" },
      { status: "in_warehouse", currentLocationId: null },
    ]);
    expect(counts.get("a")).toBe(2);
  });
});
