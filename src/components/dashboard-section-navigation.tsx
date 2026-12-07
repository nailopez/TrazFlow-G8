"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { getDashboardNavigation } from "@/lib/dashboard-navigation";
import type { UserRole } from "@/lib/types";

export function DashboardSectionNavigation({ role }: { role: UserRole }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const area = getDashboardNavigation(role, pathname, params).find((entry) => entry.active);
  if (!area || (area.items.length < 2 && area.id !== "account")) return null;
  const current = area.items.find((item) => item.active);
  // Stock and locations share warehouse scope. Do not carry unrelated filters or action params.
  const warehouse = params.get("deposito");
  const scopedHref = (href: string) => warehouse && warehouse !== "sin-deposito" && ["/dashboard/inventory", "/dashboard/locations"].includes(href)
    ? `${href}?deposito=${encodeURIComponent(warehouse)}` : href;

  return <div className="section-navigation no-print">
    <nav aria-label="Ubicación actual" className="section-breadcrumb">
      <Link href="/dashboard">Inicio</Link>
      <ChevronRight aria-hidden="true" />
      <span>{area.label}</span>
      {current && pathname !== current.href ? <><ChevronRight aria-hidden="true" /><Link href={scopedHref(current.href)}>{current.label}</Link></> : null}
    </nav>
    <nav aria-label={`Secciones de ${area.label.toLocaleLowerCase("es-AR")}`} className="section-links">
      {area.items.map((item) => <Link key={item.href} href={scopedHref(item.href)} aria-current={item.active ? "page" : undefined} className="section-link">
        {item.label}
      </Link>)}
    </nav>
  </div>;
}
