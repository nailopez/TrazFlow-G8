import type { Pallet } from "@/lib/types";

/** Lo que muestra la pantalla de Conteo, sin depender del servidor. */

export type CountRowState = "matched" | "different" | "pending";
export type CountRow = { pallet: Pallet; state: CountRowState };
export type CountFilter = "all" | "pending" | "different";

/** Escaneados primero (en el orden en que llegaron) y después los pendientes, sin repetir pallets. */
export function countRows(expected: readonly Pallet[], observations: readonly { pallet: Pallet; kind: "matched" | "different" }[]): CountRow[] {
  const matched = new Set(observations.filter((item) => item.kind === "matched").map((item) => item.pallet.id));
  const scanned: CountRow[] = observations.map((item) => ({ pallet: item.pallet, state: item.kind }));
  const pending: CountRow[] = expected.filter((pallet) => !matched.has(pallet.id)).map((pallet) => ({ pallet, state: "pending" }));
  return scanned.concat(pending);
}

export function filterCountRows(rows: readonly CountRow[], filter: CountFilter): CountRow[] {
  return filter === "all" ? rows.slice() : rows.filter((row) => row.state === filter);
}

export function countTotals(expected: readonly Pallet[], rows: readonly CountRow[]) {
  const matched = rows.filter((row) => row.state === "matched").length;
  const different = rows.filter((row) => row.state === "different").length;
  const pending = rows.filter((row) => row.state === "pending").length;
  return { expected: expected.length, matched, different, pending, scanned: matched + different };
}

/** "Volver" según de dónde se llegó (?desde=): Stock o Ubicaciones, con el depósito elegido. */
export function countBackLink(from: string, warehouse: string): { href: string; label: string } | null {
  const query = warehouse ? `?deposito=${encodeURIComponent(warehouse)}` : "";
  if (from === "stock") return { href: `/dashboard/inventory${query}`, label: "Volver a Stock" };
  if (from === "ubicaciones") return { href: `/dashboard/locations${query}`, label: "Volver a Ubicaciones" };
  return null;
}

/** Conteos de un depósito (o de todos si no hay uno elegido), abiertos primero y después del más nuevo al más viejo. */
export function sessionsOf<T extends { warehouse_code: string; started_at: string; closed_at: string | null }>(sessions: readonly T[], warehouse: string): T[] {
  return sessions
    .filter((session) => !warehouse || session.warehouse_code === warehouse)
    .slice()
    .sort((a, b) => Number(Boolean(a.closed_at)) - Number(Boolean(b.closed_at)) || b.started_at.localeCompare(a.started_at));
}

const dateTime = new Intl.DateTimeFormat("es-AR", { dateStyle: "short", timeStyle: "short", hourCycle: "h23", timeZone: "America/Argentina/Buenos_Aires" });
export function formatCountDate(value: string) {
  return dateTime.format(new Date(value));
}
