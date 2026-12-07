import type { Metadata } from "next";
import { BrandLogo } from "@/components/brand-mark";
import { LoginForm } from "@/app/login/login-form";
import Link from "next/link";
import { InlineAlert } from "@/components/ui/design-system";

export const metadata: Metadata = {
  title: "Ingresar | TrazFlow",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ "verify-email"?: string; registered?: string; "password-reset"?: string; next?: string }> }) {
  const params = await searchParams;
  const successMessage = params["verify-email"] === "1"
    ? "Después de verificar tu mail, iniciá sesión para completar tu solicitud de acceso."
    : params.registered === "1"
      ? "Cuenta creada. Iniciá sesión para completar tu solicitud de acceso."
      : params["password-reset"] === "1"
        ? "Contraseña cambiada. Cerramos todas tus sesiones: ingresá con la contraseña nueva."
        : null;
  return (
    <main className="relative grid min-h-dvh overflow-hidden bg-[var(--canvas)] lg:grid-cols-[1.1fr_0.9fr]">
      <section className="auth-hero hidden p-12 lg:flex lg:flex-col lg:justify-between">
        <BrandLogo inverse />
        <div className="max-w-lg">
          <p className="mb-4 text-sm font-bold tracking-[0.18em] text-[var(--brand-on-dark)]">TRAZABILIDAD LOGÍSTICA</p>
          <h1 className="auth-hero-title">Cada pallet, siempre bajo control.</h1>
          <p className="mt-6 max-w-md text-lg leading-relaxed auth-hero-text">Gestioná despachos y recepciones con visibilidad completa desde el depósito hasta la distribuidora.</p>
        </div>
        <p className="auth-hero-meta text-sm">Control de inventario y movimientos en tiempo real.</p>
      </section>

      <section className="flex min-h-screen items-center justify-center px-5 py-12 sm:px-8">
      <div className="w-full max-w-md space-y-8">
        <div className="text-center">
          <div className="mb-5 flex justify-center lg:hidden"><BrandLogo /></div>
          <h1 className="auth-title">Bienvenido a TrazFlow</h1>
          <p className="mt-2 text-sm text-[var(--ink-3)]">
            Ingresá con tu cuenta para continuar
          </p>
        </div>

        <div className="surface p-6 sm:p-8">
          {successMessage && <InlineAlert variant="success" className="mb-6">{successMessage}</InlineAlert>}
          {params["password-reset"] === "partial" && <InlineAlert variant="warning" className="mb-6">Contraseña cambiada, pero no pudimos confirmar que se hayan cerrado todas tus sesiones.</InlineAlert>}
          <LoginForm next={params.next} />
        </div>

      <p className="text-center text-sm text-[var(--ink-3)]">
        ¿No tenés cuenta?{" "}
        <Link href="/register" className="auth-link">
          Registrate
        </Link>
      </p>
      </div>
      </section>
    </main>
  );
}
