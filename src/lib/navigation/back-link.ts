/**
 * "Volver" según de dónde vino el usuario. Las pantallas de detalle (ficha del pallet o del lote, imprimir
 * etiquetas, armar pallet) se abren desde muchos lugares: el link que lleva hasta ahí agrega `?desde=` y el detalle
 * vuelve a ese lugar. Sin `desde` (o con uno que no se reconoce), cada pantalla usa su "Volver" de siempre.
 *
 * Valores de `desde`: pallets, lotes, stock, ubicaciones, inmovilizada, alertas, inicio, ordenes, y los que llevan
 * un dato después de ":" (stock:DEPOSITO, ubicaciones:DEPOSITO, lote:CODIGO, orden:ID, ficha:QR).
 */
import type { UserRole } from "@/lib/types";

export type BackLink = { href: string; label: string };

export type Origin =
  | "pallets" | "lotes" | "stock" | "ubicaciones" | "inmovilizada" | "alertas" | "inicio" | "ordenes"
  | `stock:${string}` | `ubicaciones:${string}` | `lote:${string}` | `orden:${string}` | `ficha:${string}`;

/** Agrega `desde` a un link interno (respeta si ya tiene parámetros). */
export function withOrigin(href: string, origin: Origin | null | undefined): string {
  if (!origin) return href;
  return `${href}${href.includes("?") ? "&" : "?"}desde=${encodeURIComponent(origin)}`;
}

const LOGISTICS_ONLY = new Set(["pallets", "lotes", "stock", "inmovilizada", "alertas", "inicio", "ordenes", "lote", "orden"]);

/**
 * A dónde lleva "Volver" para ese `desde`, o null si no se reconoce (o el rol no puede entrar ahí: por ejemplo,
 * depósito nunca vuelve a Pallets). El dato después de ":" se limita para no armar links raros.
 */
export function backFromOrigin(desde: string | null | undefined, role: UserRole): BackLink | null {
  if (!desde) return null;
  const [kind, ...rest] = desde.split(":");
  const value = rest.join(":").trim();
  if (value.length > 512) return null;
  if (LOGISTICS_ONLY.has(kind) && role !== "logistics_manager") return null;
  switch (kind) {
    case "pallets": return { href: "/dashboard/pallets", label: "Volver a Pallets" };
    case "lotes": return { href: "/dashboard/lots", label: "Volver a Lotes" };
    // Con depósito, Stock reabre su detalle y Ubicaciones muestra sus estanterías.
    case "stock": return { href: `/dashboard/inventory${value ? `?deposito=${encodeURIComponent(value)}` : ""}`, label: "Volver a Stock" };
    case "ubicaciones": return { href: `/dashboard/locations${value ? `?deposito=${encodeURIComponent(value)}` : ""}`, label: "Volver a Ubicaciones" };
    case "inmovilizada": return { href: "/dashboard/stagnant", label: "Volver a Mercadería inmovilizada" };
    case "alertas": return { href: "/dashboard/alerts", label: "Volver a Alertas" };
    case "inicio": return { href: "/dashboard", label: "Volver a Inicio" };
    case "ordenes": return { href: "/dashboard/orders", label: "Volver a Órdenes" };
    case "lote": return value ? { href: `/dashboard/traceability?view=lotes&lote=${encodeURIComponent(value)}`, label: `Volver al lote ${value}` } : null;
    case "orden": return /^[0-9a-f-]{36}$/i.test(value) ? { href: `/dashboard/orders/${value}`, label: "Volver a la orden" } : null;
    case "ficha": return value ? { href: `/dashboard/traceability?qr=${encodeURIComponent(value)}`, label: `Volver a la ficha de ${value}` } : null;
    default: return null;
  }
}

/** Primer valor de un parámetro de búsqueda de Next (puede llegar como string[]). */
export function firstParam(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}
