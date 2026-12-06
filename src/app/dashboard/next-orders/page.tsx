import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertTriangle, ChevronLeft, ChevronRight } from "lucide-react";
import { hasRole, requireUserProfile } from "@/lib/auth/session";
import { getCustomerOrderForecasts } from "@/lib/order-forecast/queries";
import { businessDate } from "@/lib/order-forecast/forecast";
import {
  forecastsInMonth, MONTHS, monthCountLabel, monthParam, overdueBeforeLabel, overdueBeforeMonth, parseMonth, shiftMonth,
} from "@/lib/order-forecast/calendar";
import { ForecastCalendar } from "@/components/order-forecast/forecast-calendar";
import { PageHeader } from "@/components/ui/design-system";

export const metadata: Metadata = { title: "Próximos pedidos | TrazFlow" };

const calculatedFormat = new Intl.DateTimeFormat("es-AR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Argentina/Buenos_Aires" });

export default async function NextOrdersPage({ searchParams }: { searchParams: Promise<{ mes?: string | string[] }> }) {
  const profile = await requireUserProfile();
  if (!hasRole(profile, "logistics_manager")) redirect("/dashboard");
  const [{ forecasts, calculatedAt }, params] = await Promise.all([getCustomerOrderForecasts(), searchParams]);
  // El mes va en la URL (?mes=aaaa-mm) para que sobreviva a una recarga.
  const today = businessDate(new Date(calculatedAt));
  const month = parseMonth(params.mes, today);
  const monthForecasts = forecastsInMonth(forecasts, month);
  const monthName = MONTHS[month.month - 1];
  const previous = shiftMonth(month, -1);
  const next = shiftMonth(month, 1);
  // En el mes actual, los atrasados cuya fecha cayó antes no se ven en el calendario: se avisa con un link a ese mes.
  const isCurrentMonth = monthParam(month) === today.slice(0, 7);
  const earlierOverdue = isCurrentMonth ? overdueBeforeMonth(forecasts, month) : null;

  return <div className="app-page">
    <PageHeader
      title="Próximos pedidos"
      description="Cuándo podría volver a pedir cada cliente, según sus despachos confirmados. Tocá un día para ver sus pedidos."
      action={<nav className="seg upcoming-month" aria-label="Cambiar de mes">
        <Link href={`/dashboard/next-orders?mes=${monthParam(previous)}`} className="seg-item" aria-label={`Mes anterior: ${MONTHS[previous.month - 1]} ${previous.year}`}>
          <ChevronLeft aria-hidden="true" />
        </Link>
        <span className="upcoming-month-label">{monthName} {month.year}</span>
        <Link href={`/dashboard/next-orders?mes=${monthParam(next)}`} className="seg-item" aria-label={`Mes siguiente: ${MONTHS[next.month - 1]} ${next.year}`}>
          <ChevronRight aria-hidden="true" />
        </Link>
      </nav>}
    />

    <section className="upcoming" aria-label={`Pedidos estimados de ${monthName} ${month.year}`}>
      <div className="upcoming-summary">
        {earlierOverdue ? <p className="upcoming-earlier">
          <AlertTriangle aria-hidden="true" />
          <span>{overdueBeforeLabel(earlierOverdue.count)}</span>
          <Link href={`/dashboard/next-orders?mes=${monthParam(earlierOverdue.latest)}`}>Ver {MONTHS[earlierOverdue.latest.month - 1]}</Link>
        </p> : null}
        <p className="upcoming-count" role="status">{monthCountLabel(monthForecasts.length, month)}</p>
      </div>
      <ForecastCalendar key={monthParam(month)} year={month.year} month={month.month} today={today} forecasts={monthForecasts} />
    </section>

    <footer className="panel-foot upcoming-foot">
      <div className="min-w-0">
        <p>Las fechas se calculan con el ciclo de compra de cada cliente.</p>
        <p className="meta">Sin pedidos confirmados suficientes (al menos 3) no hay estimación.</p>
      </div>
      <p className="meta">Calculado al abrir la pantalla: {calculatedFormat.format(new Date(calculatedAt))}</p>
      <details className="upcoming-how">
        <summary>Cómo calculamos las fechas</summary>
        <div>
          <p>Usamos la fecha real de confirmación de todos los despachos del cliente, incluidos los ya entregados. Sumamos al último despacho el intervalo promedio entre despachos.</p>
          <p>El rango se amplía según la variación de esos intervalos (promedio ± un desvío estándar). Es orientativo: no garantiza una fecha ni crea órdenes automáticamente.</p>
          <p>Los días se calculan en horario argentino. Si hubo varios despachos el mismo día, estimamos como mínimo un día después del último. Las cantidades se promedian por pedido que contiene el producto, sumando sus pallets.</p>
        </div>
      </details>
    </footer>
  </div>;
}
