import { TriangleAlert } from "lucide-react";
import { InlineAlert } from "@/components/ui/design-system";
import { exceededPlanLimits, type PlanUsageResult, type PlanUsage } from "@/lib/plans/usage";
import type { SubscriptionPlan } from "@/lib/plans/types";

export function UsageSummary({ result }: { result: PlanUsageResult }) {
  if (!result.available) return <InlineAlert variant="warning">No pudimos consultar el consumo. No podemos verificar los límites del plan. Actualizá la página para reintentar.</InlineAlert>;
  const { usage } = result;
  return <div className="space-y-4 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="panel-title">Consumo actual</h3>
      <span className="meta">{usage.monthStart.slice(0, 7)} · Argentina</span>
    </div>
    <dl className="grid grid-cols-2 gap-4">
      <div>
        <dt className="label">Operadores activos</dt>
        <dd className="value plan-usage-value">{usage.operators.toLocaleString("es-AR")}</dd>
        <dd className="meta mt-1">Depósito y chofer</dd>
      </div>
      <div>
        <dt className="label">Pallets del mes</dt>
        <dd className="value plan-usage-value">{!usage.palletsComplete ? <span className="mr-1 font-[family-name:var(--font-ui)] text-xs font-normal tracking-normal text-[var(--ink-3)]">al menos</span> : null}{usage.pallets.toLocaleString("es-AR")}</dd>
        <dd className="meta mt-1">Incluye eliminados desde el inicio del registro</dd>
      </div>
    </dl>
    {!usage.palletsComplete ? <InlineAlert variant="warning" announce={false}>
      <p className="font-medium">El consumo de pallets de este mes puede estar incompleto.</p>
      <p className="mt-1 text-xs leading-relaxed">No se pueden reconstruir los eliminados antes del inicio del registro. Una cifra dentro del límite no garantiza disponibilidad de cupo.</p>
    </InlineAlert> : null}
  </div>;
}

export function PlanLimitNotice({ plan, usage, context }: {
  plan: SubscriptionPlan; usage: PlanUsage; context: "assigned" | "selected" | "lower";
}) {
  const limits = exceededPlanLimits(plan, usage);
  if (limits.length === 0) return null;
  const label = context === "assigned" ? "plan asignado" : context === "lower" ? "plan inferior seleccionado" : "plan seleccionado provisionalmente";
  return <InlineAlert variant="danger">
    <div className="flex items-start gap-3">
      <TriangleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
      <div className="min-w-0 space-y-2">
        <p className="font-semibold">Tu uso supera los límites del {label}: {plan.name}.</p>
        <ul className="list-disc space-y-1 pl-4">{limits.map((limit) => <li key={limit}>{limit}</li>)}</ul>
        <p className="text-xs leading-relaxed">{context === "lower" ? "Tu uso actual excede la capacidad de este plan. Este aviso no bloquea la selección ni cambia tu plan." : "Evaluá un plan con mayor capacidad. Este aviso no bloquea operaciones ni cambia tu plan."}</p>
      </div>
    </div>
  </InlineAlert>;
}
