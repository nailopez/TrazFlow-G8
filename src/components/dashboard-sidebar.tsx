"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

import {
  Bell, Boxes, Building2, ChevronRight, ClipboardList, Home, LogOut, Menu, User, X,
} from "lucide-react";

import { getDashboardNavigation } from "@/lib/dashboard-navigation";
import { LogoutButton } from "@/components/logout-button";
import { BrandLogo } from "@/components/brand-mark";
import type { UserRole } from "@/lib/types";
import type { CompanyPlanResult } from "@/lib/plans/types";

type DashboardSidebarProps = { role: UserRole; companyPlan?: CompanyPlanResult | null };

const roleDetails = {
  logistics_manager: { label: "Logística" },
  warehouse_operator: { label: "Depósito" },
  driver_operator: { label: "Chofer" },
} as const;

// Un ícono propio por sección, como en el prototipo del rediseño.
const iconProps = { size: 17, strokeWidth: 1.75, "aria-hidden": true } as const;

export function DashboardSidebar({ role, companyPlan }: DashboardSidebarProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const roleDetail = roleDetails[role];

  // Also close on browser history / query-string navigation and desktop resize.
  useEffect(() => {
    dialogRef.current?.close();
  }, [pathname, searchParams]);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1024px)");
    const closeOnDesktop = () => {
      if (desktop.matches) dialogRef.current?.close();
    };
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, [menuOpen]);

  const closeMenu = () => dialogRef.current?.close();
  const areas = getDashboardNavigation(role, pathname, searchParams);
  const accountArea = areas.find((area) => area.id === "account")!;
  const icons = { home: <Home {...iconProps} />, dispatch: <ClipboardList {...iconProps} />, inventory: <Boxes {...iconProps} />, monitoring: <Bell {...iconProps} />, company: <Building2 {...iconProps} />, account: <User {...iconProps} /> };
  const links = areas.filter((area) => area.id !== "account");

  const navigation = (
    <nav className="nav" aria-label="Navegación principal">
      <p className="nav-kicker">Navegación</p>
      <ul className="nav-list">
        {links.map((link) => (
          <li key={link.href}>
            <Link href={link.href} onNavigate={closeMenu} aria-current={link.active ? "page" : undefined} className="nav-item">
              <span className="nav-icon">{icons[link.id]}</span>
              <span className="nav-copy"><span>{link.label}</span><span className="nav-description">{link.description}</span></span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );

  const account = (
    <div className="account-foot">
      <p className="nav-kicker account-kicker">Tu cuenta</p>
      <Link href={accountArea.href} onNavigate={closeMenu}
        aria-current={accountArea.active ? "page" : undefined}
        aria-label="Mi cuenta" className="account-card">
        <span className="account-avatar"><User aria-hidden="true" /></span>
        <span className="account-main">
          <span className="account-role">Mi cuenta</span>
          <span className="account-plan">{roleDetail.label}{role === "logistics_manager" && companyPlan?.available && companyPlan.plan ? ` · Plan ${companyPlan.plan.name}` : ""}</span>
          <span className="account-cta">{accountArea.description}</span>
        </span>
        <ChevronRight className="account-chevron" aria-hidden="true" />
      </Link>
      <div className="account-links">
        <LogoutButton className="account-action">
          <LogOut aria-hidden="true" /> Cerrar sesión
        </LogoutButton>
      </div>
    </div>
  );

  return (
    <>
      <header className="sticky top-0 z-20 flex h-[76px] items-center justify-between gap-3 border-b border-[var(--line)] bg-[var(--surface)] px-5 lg:hidden">
        <button type="button" aria-expanded={menuOpen} aria-controls="dashboard-mobile-menu" aria-haspopup="dialog"
          className="button-secondary gap-2"
          onClick={() => { dialogRef.current?.showModal(); setMenuOpen(true); }}>
          <Menu aria-hidden="true" /> Menú
        </button>
        <Link href="/dashboard" aria-label="TrazFlow, inicio" className="rounded-lg"><BrandLogo /></Link>
      </header>
      <aside className="sticky top-0 hidden h-dvh w-[288px] shrink-0 flex-col border-r border-[var(--line)] bg-[var(--surface)] lg:flex">
        <div className="flex h-[76px] shrink-0 items-center border-b border-[var(--line)] px-6">
          <Link href="/dashboard" aria-label="TrazFlow, inicio" className="rounded-lg"><BrandLogo /></Link>
        </div>
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
          <div className="flex-1">{navigation}</div>
          {account}
        </div>
      </aside>
      <dialog ref={dialogRef} id="dashboard-mobile-menu" aria-labelledby="dashboard-menu-title" aria-modal="true"
        onClose={() => setMenuOpen(false)}
        onClick={(event) => { if (event.target === event.currentTarget) closeMenu(); }}
        className="dashboard-mobile-menu fixed inset-y-0 left-0 m-0 h-dvh max-h-dvh w-[min(288px,86%)] max-w-none overflow-hidden border-0 border-r border-[var(--line)] bg-[var(--surface)] p-0 text-[var(--ink)] shadow-[var(--shadow-pop)] backdrop:bg-[rgb(23_19_15/0.42)]">
        <div className="flex h-full flex-col">
          {/* Sin logo: en pantallas chicas ya está en la barra superior, que sigue visible detrás del menú. */}
          <div className="flex min-h-[76px] shrink-0 items-center border-b border-[var(--line)] px-3">
            <button type="button" autoFocus onClick={closeMenu} aria-label="Cerrar menú" className="button-ghost button-icon">
              <X aria-hidden="true" />
            </button>
          </div>
          <h2 id="dashboard-menu-title" className="sr-only">Menú de navegación de TrazFlow</h2>
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
            <div className="flex-1">{navigation}</div>
            {account}
          </div>
        </div>
      </dialog>
    </>
  );
}

