import type { Metadata } from "next";
import Link from "next/link";
import { BrandLogo } from "@/components/brand-mark";
import { getRegistrationCompanies } from "@/lib/registration/queries";
import { RegisterWizard } from "./register-wizard";

export const metadata: Metadata = { title: "Crear cuenta | TrazFlow" };

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  const companies = await getRegistrationCompanies();

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[var(--canvas)] px-5 py-12 sm:px-8">
      <div className="w-full max-w-md space-y-8">
        <div className="text-center">
          <div className="mb-5 flex justify-center"><BrandLogo /></div>
          <h1 className="auth-title">Crear cuenta</h1>
          <p className="mt-2 text-sm text-[var(--ink-3)]">Sumate a tu empresa o dala de alta en TrazFlow</p>
        </div>

        <div className="surface p-6 sm:p-8">
          <RegisterWizard companies={companies ?? []} error={error} />
        </div>

        <p className="text-center text-sm text-[var(--ink-3)]">
          ¿Ya tenés cuenta?{" "}
          <Link href="/login" className="auth-link">Ingresá</Link>
        </p>
      </div>
    </main>
  );
}
