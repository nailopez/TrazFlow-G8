import { describe, expect, it } from "vitest";
import type { Pallet } from "@/lib/types";
import { countBackLink, countRows, countTotals, filterCountRows, formatCountDate, sessionsOf } from "./view";

const pallet = (id: string) => ({ id, qrCode: id }) as Pallet;

describe("vista del conteo", () => {
  const expected = [pallet("A"), pallet("B"), pallet("C")];
  const observations = [{ pallet: pallet("B"), kind: "matched" as const }, { pallet: pallet("X"), kind: "different" as const }];
  const rows = countRows(expected, observations);

  it("muestra primero lo escaneado y después lo pendiente", () => {
    expect(rows.map((row) => [row.pallet.id, row.state])).toEqual([["B", "matched"], ["X", "different"], ["A", "pending"], ["C", "pending"]]);
  });

  it("filtra por pendientes y diferencias, y suma los totales", () => {
    expect(filterCountRows(rows, "pending").map((row) => row.pallet.id)).toEqual(["A", "C"]);
    expect(filterCountRows(rows, "different").map((row) => row.pallet.id)).toEqual(["X"]);
    expect(filterCountRows(rows, "all")).toHaveLength(4);
    expect(countTotals(expected, rows)).toEqual({ expected: 3, matched: 1, different: 1, pending: 2, scanned: 2 });
  });

  it("Volver lleva a la pantalla de origen con el depósito", () => {
    expect(countBackLink("stock", "DEP 1")).toEqual({ href: "/dashboard/inventory?deposito=DEP%201", label: "Volver a Stock" });
    expect(countBackLink("ubicaciones", "")).toEqual({ href: "/dashboard/locations", label: "Volver a Ubicaciones" });
    expect(countBackLink("", "DEP")).toBeNull();
    expect(countBackLink("otra", "DEP")).toBeNull();
  });

  it("lista los conteos del depósito, abiertos primero y del más nuevo al más viejo", () => {
    const sessions = [
      { id: "1", warehouse_code: "A", started_at: "2026-12-01T10:00:00Z", closed_at: "2026-12-01T11:00:00Z" },
      { id: "2", warehouse_code: "A", started_at: "2026-12-03T10:00:00Z", closed_at: "2026-12-03T11:00:00Z" },
      { id: "3", warehouse_code: "A", started_at: "2026-11-01T10:00:00Z", closed_at: null },
      { id: "4", warehouse_code: "B", started_at: "2026-12-05T10:00:00Z", closed_at: null },
    ];
    expect(sessionsOf(sessions, "A").map((s) => s.id)).toEqual(["3", "2", "1"]);
    expect(sessionsOf(sessions, "").map((s) => s.id)).toEqual(["4", "3", "2", "1"]);
  });

  it("fecha y hora de Argentina", () => {
    expect(formatCountDate("2026-12-06T02:30:00Z")).toBe("5/12/26, 23:30");
  });
});
