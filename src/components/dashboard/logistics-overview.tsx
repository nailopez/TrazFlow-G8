import Link from "next/link";
import { ArrowDownRight, ArrowRight, ArrowUpRight, CheckCircle2, ChevronRight, Minus, Scale, TriangleAlert, User } from "lucide-react";

import { TraceabilitySearch } from "@/components/traceability/traceability-search";
import { DismissibleNotice } from "@/components/ui/dismissible-notice";
import {
  AlertTypeBadge,
  Badge,
  InlineAlert,
  Panel,
  StatusBadge,
  type AlertStatus,
} from "@/components/ui/design-system";
import { AgendaPanel } from "@/components/dashboard/agenda-panel";
import { Sparkline } from "@/components/dashboard/sparkline";
import {
  addDays,
  expiryEvents,
  pointsWithData,
  sortAgenda,
  weeklyDelta,
  type AgendaEvent,
  type DistributorCoverage,
  type SeriesPoint,
  type WarehouseOccupancy,
} from "@/lib/dashboard/home";
import type { Loaded, OpenOrder } from "@/lib/dashboard/queries";
import type { CustomerForecast } from "@/lib/order-forecast/forecast";
import { formatOrderDate, orderDisplayCode } from "@/lib/orders/display";
import { ORDER_STATUS_LABELS } from "@/lib/orders/labels";
import type { StockAlertsResult } from "@/lib/stock-alerts/queries";
import type { ExpirationAlert } from "@/lib/types";
import { withOrigin } from "@/lib/navigation/back-link";

const NUMBER_FORMATTER = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });
const PRIORITY: Record<AlertStatus, number> = { critical: 0, caution: 1, upcoming: 2 };
const ATTENTION_LIMIT = 5;
const OCCUPANCY_LIMIT = 6;
const COVERAGE_LIMIT = 8;

export type ControlCenterData = {
  /** Día operativo de Argentina (aaaa-mm-dd). */
  today: string;
  expirationAlerts: ExpirationAlert[];
  stockData: StockAlertsResult;
  /** Pallets en depósito con 30 días o más sin actividad. */
  stalePallets: Loaded<number>;
  erp: Loaded<{ unreportedCount: number; failedCount: number }>;
  openOrders: Loaded<OpenOrder[]>;
  inTransitSeries: Loaded<SeriesPoint[]>;
  criticalSeries: Loaded<SeriesPoint[]>;
  staleSeries: Loaded<SeriesPoint[]>;
  accuracy: Loaded<{ clean: number; total: number }>;
  occupancy: Loaded<WarehouseOccupancy[]>;
  forecasts: Loaded<CustomerForecast[]>;
  coverage: Loaded<DistributorCoverage[]>;
  pendingRequests: Loaded<number>;
};

/** Cifras de Alertas críticas que también se guardan en el snapshot del día. */
export function criticalAlertCount(expirationAlerts: ExpirationAlert[], stockData: StockAlertsResult): number {
  return expirationAlerts.filter((alert) => alert.urgency === "critical").length
    + stockData.alerts.filter((alert) => alert.riskLevel === "critical").length;
}

/** Centro de control de logística: KPIs, paneles operativos y alertas que piden atención. */
export function LogisticsOverview({ data }: { data: ControlCenterData }) {
  const { expirationAlerts, stockData } = data;
  const attention = [
    ...expirationAlerts.map((alert) => ({
      id: `expiration-${alert.id}`,
      type: "expiration" as const,
      status: (alert.urgency === "warning" ? "caution" : alert.urgency) as AlertStatus,
      title: alert.productName,
      location: alert.currentLocation ?? "Sin ubicación registrada",
      identification: `SKU ${alert.productSku} · Lote ${alert.batchNumber}`,
      detail: `Vence en ${alert.daysRemaining} ${alert.daysRemaining === 1 ? "día" : "días"} · ${NUMBER_FORMATTER.format(alert.quantity)} ${alert.unitOfMeasure} disponibles`,
      href: withOrigin(`/dashboard/traceability?view=lotes&lote=${encodeURIComponent(alert.batchNumber)}`, "inicio"),
      action: "Revisar lote",
    })),
    ...stockData.alerts.map((alert) => ({
      id: `stock-${alert.id}`,
      type: "stock" as const,
      status: alert.riskLevel,
      title: alert.productName,
      location: alert.distributorName,
      identification: `SKU ${alert.productSku}`,
      detail: `${NUMBER_FORMATTER.format(alert.stockDays)} ${alert.stockDays === 1 ? "día" : "días"} de cobertura · ${NUMBER_FORMATTER.format(alert.currentStock)} ${alert.unitOfMeasure} disponibles`,
      href: "/dashboard/alerts",
      action: "Revisar alerta de stock",
    })),
  ].sort((first, second) => PRIORITY[first.status] - PRIORITY[second.status]);
  const criticalCount = attention.filter((alert) => alert.status === "critical").length;
  const cautionCount = attention.filter((alert) => alert.status === "caution").length;
  const upcomingCount = attention.filter((alert) => alert.status === "upcoming").length;
  const inTransit = data.openOrders.ok ? data.openOrders.data.filter((order) => order.status === "confirmed").length : null;

  return (
    <div className="control-dash">
      <div className="surface home-search">
        <TraceabilitySearch defaultQr="" palletCodes={[]} />
      </div>

      {data.erp.ok && data.erp.data.unreportedCount > 0 ? (
        <DismissibleNotice variant="warning" label="Cerrar aviso del ERP">
          <strong>
            {data.erp.data.unreportedCount === 1
              ? "1 orden despachada sin reportar al ERP."
              : `${data.erp.data.unreportedCount} órdenes despachadas sin reportar al ERP.`}
          </strong>{" "}
          <Link href="/dashboard/integrations?tab=actividad" className="font-semibold underline underline-offset-2">Ver ERP</Link>
        </DismissibleNotice>
      ) : null}

      {!stockData.inventorySourceAvailable ? (
        <InlineAlert variant="warning">
          Las alertas de stock no están disponibles por el momento. Este resumen incluye únicamente los vencimientos disponibles.
        </InlineAlert>
      ) : null}

      <section className="dash-kpis" aria-label="Indicadores principales">
        <DashKpi
          label="Alertas críticas"
          value={criticalCount}
          subtitle={stockData.inventorySourceAvailable ? "Vencimientos y riesgo de quiebre de stock" : "Solo vencimientos; stock no disponible"}
          href="/dashboard/alerts"
          series={data.criticalSeries}
          tone="var(--critical)"
          worseWhenUp="critical"
        />
        <DashKpi
          label="Mercadería inmovilizada"
          value={data.stalePallets.ok ? data.stalePallets.data : null}
          unit="pallets"
          subtitle="30 días o más sin movimiento en depósito"
          href="/dashboard/stagnant?days=30&status=in_warehouse"
          series={data.staleSeries}
          tone="var(--caution)"
          worseWhenUp="caution"
        />
        <DashKpi
          label="Órdenes en tránsito"
          value={inTransit}
          unit="órdenes"
          subtitle="Despachadas, sin entregar"
          href="/dashboard/orders?status=confirmed"
          series={data.inTransitSeries}
          tone="var(--brand)"
        />
      </section>

      <div className="dash-grid">
        <div className="dash-cell dash-span-4 dash-exact"><AccuracyPanel accuracy={data.accuracy} /></div>
        <div className="dash-cell dash-span-8 dash-occupancy"><OccupancyPanel occupancy={data.occupancy} /></div>
        <div className="dash-cell dash-span-8 dash-calendar"><CalendarPanel data={data} /></div>
        <div className="dash-cell dash-span-4 dash-review"><ReviewPanel data={data} /></div>

        <div className="dash-cell dash-span-8 dash-attention">
          <Panel
            title="Atención requerida"
            labelledBy="attention-title"
            description="Primero las críticas, después las de precaución y los próximos vencimientos."
            aside={<Link href="/dashboard/alerts" className="button-secondary button-sm">Ver todas las alertas</Link>}
            flush
          >
            {attention.length === 0 ? (
              <div className="panel-body">
                <InlineAlert variant={stockData.inventorySourceAvailable ? "success" : "info"}>
                  <p className="font-semibold">{stockData.inventorySourceAvailable ? "Sin alertas activas de stock o vencimiento" : "Sin alertas de vencimiento disponibles"}</p>
                  <p className="mt-1">No hay situaciones registradas en las fuentes disponibles que requieran revisión por estos motivos.</p>
                </InlineAlert>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap gap-2 px-[0.9375rem] pt-3" aria-label="Alertas por prioridad">
                  <Badge tone={criticalCount > 0 ? "danger" : "neutral"}>{criticalCount} críticas</Badge>
                  <Badge tone={cautionCount > 0 ? "warning" : "neutral"}>{cautionCount} de precaución</Badge>
                  <Badge tone={upcomingCount > 0 ? "info" : "neutral"}>{upcomingCount} próximas</Badge>
                </div>
                <ol className="attention-list mt-2">
                  {attention.slice(0, ATTENTION_LIMIT).map((alert) => (
                    <li key={alert.id} className="attention-item">
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap gap-2"><StatusBadge status={alert.status} /><AlertTypeBadge type={alert.type} /></div>
                        <p className="body-strong break-words">{alert.title}</p>
                        <p className="meta break-words">{alert.location} · {alert.identification}</p>
                        <p className="meta">{alert.detail}</p>
                      </div>
                      <Link href={alert.href} className="button-secondary button-sm shrink-0 self-start"
                        aria-label={`${alert.action}: ${alert.title}, ${alert.location}, ${alert.identification}`}>
                        {alert.action}
                      </Link>
                    </li>
                  ))}
                </ol>
              </>
            )}
            <p className="panel-foot">
              <span>
                {expirationAlerts.length} {expirationAlerts.length === 1 ? "vencimiento" : "vencimientos"} dentro de 90 días · {stockData.inventorySourceAvailable
                  ? `${stockData.alerts.length} ${stockData.alerts.length === 1 ? "alerta" : "alertas"} de stock (cobertura de hasta 14 días)`
                  : "alertas de stock: fuente no disponible"}
              </span>
              {attention.length > 0 ? <span>Mostrando {Math.min(attention.length, ATTENTION_LIMIT)} de {attention.length} alertas. El detalle completo está en Alertas.</span> : null}
            </p>
          </Panel>
        </div>

        <div className="dash-cell dash-span-4 dash-access">
          <Panel title="Continuar la operación" labelledBy="operational-access-title" description="Envíos, disponibilidad y mercadería para planificar.">
            <div className="access-links">
              <Link href="/dashboard/orders" className="button-secondary">Revisar órdenes</Link>
              <Link href="/dashboard/pallets" className="button-secondary">Consultar pallets</Link>
              <Link href="/dashboard/inventory" className="button-secondary">Consultar stock</Link>
              <Link href="/dashboard/lots" className="button-secondary">Revisar lotes</Link>
              <Link href="/dashboard/stagnant" className="button-secondary">Detectar inmovilizaciones</Link>
            </div>
          </Panel>
        </div>

        <div className="dash-cell dash-span-12 dash-coverage"><CoveragePanel coverage={data.coverage} stockAvailable={stockData.inventorySourceAvailable} /></div>
      </div>
    </div>
  );
}

/* ---------- KPI ---------- */

function DashKpi({ label, value, unit, subtitle, href, series, tone, worseWhenUp }: {
  label: string;
  value: number | null;
  unit?: string;
  subtitle: string;
  href: string;
  series: Loaded<SeriesPoint[]>;
  tone: string;
  /** Si subir es malo, el color de la variación cuando sube. Sin esto, la variación es neutra. */
  worseWhenUp?: "critical" | "caution";
}) {
  const points = series.ok ? series.data : [];
  const delta = series.ok ? weeklyDelta(points) : null;
  const deltaTone = !delta || delta.change === 0 || !worseWhenUp ? "muted" : delta.change > 0 ? worseWhenUp : "success";
  const DeltaIcon = !delta || delta.change === 0 ? Minus : delta.change > 0 ? ArrowUpRight : ArrowDownRight;
  const withData = points.filter((point) => point.value !== null);
  const history = withData.length >= 2
    ? `Últimos 30 días: de ${withData[0].value} a ${withData[withData.length - 1].value}.`
    : "";

  return (
    <Link href={href} className="dash-kpi" aria-label={`${label}: ${value ?? "no disponible"}${unit && value !== null ? ` ${unit}` : ""}. ${subtitle}.${delta ? ` ${delta.text}.` : ""} ${history}`.trim()}>
      <span className="dash-kpi-top">
        <span className="label">{label}</span>
        <ArrowRight className="dash-kpi-arrow" aria-hidden="true" />
      </span>
      <span className="dash-kpi-value">
        {value ?? "—"}
        {unit && value !== null ? <small>{unit}</small> : null}
      </span>
      <span className="dash-kpi-sub">{value === null ? "No se pudo consultar por el momento" : subtitle}</span>
      <span className="dash-kpi-spark">
        {pointsWithData(points) >= 2 ? <Sparkline series={points} tone={tone} /> : (
          <span className="dash-kpi-empty">{series.ok ? "Sin historial todavía: se arma con un dato por día." : "Historial no disponible."}</span>
        )}
      </span>
      {delta ? (
        <span className={`dash-kpi-delta is-${deltaTone}`}>
          <DeltaIcon aria-hidden="true" />
          {delta.text}
        </span>
      ) : null}
    </Link>
  );
}

/* ---------- Exactitud de despacho ---------- */

function accuracyTone(value: number) {
  return value >= 95 ? "var(--success)" : value >= 85 ? "var(--caution)" : "var(--critical)";
}

function AccuracyPanel({ accuracy }: { accuracy: ControlCenterData["accuracy"] }) {
  return (
    <Panel title="Exactitud de despacho" labelledBy="accuracy-title" description="Entregas de los últimos 30 días">
      {!accuracy.ok ? (
        <p className="dash-unavailable">No se pudo calcular la exactitud por el momento.</p>
      ) : accuracy.data.total === 0 ? (
        <p className="dash-unavailable">Todavía no hay entregas registradas en los últimos 30 días.</p>
      ) : (() => {
        const { clean, total } = accuracy.data;
        const value = Math.round(clean / total * 100);
        const length = Math.PI * 80;
        return (
          <div className="dash-accuracy">
            <div className="gauge" role="img" aria-label={`Exactitud de despacho: ${value} por ciento`}>
              <svg viewBox="0 0 200 116" aria-hidden="true" focusable="false">
                <path d="M20 100 A80 80 0 0 1 180 100" className="gauge-track" />
                <path d="M20 100 A80 80 0 0 1 180 100" className="gauge-fill" stroke={accuracyTone(value)}
                  strokeDasharray={length} strokeDashoffset={length * (1 - value / 100)} />
              </svg>
              <span className="gauge-value">{value}%</span>
            </div>
            <p className="gauge-caption">{clean} de {total} {total === 1 ? "entrega" : "entregas"} sin discrepancia</p>
            <div className="gauge-legend" aria-hidden="true">
              <span><i style={{ background: "var(--success)" }} /> ≥95%</span>
              <span><i style={{ background: "var(--caution)" }} /> 85–94%</span>
              <span><i style={{ background: "var(--critical)" }} /> &lt;85%</span>
            </div>
          </div>
        );
      })()}
    </Panel>
  );
}

/* ---------- Ocupación por depósito ---------- */

function occupancyTone(percent: number | null) {
  if (percent === null) return "var(--line-strong)";
  if (percent < 80) return "var(--success)";
  if (percent < 100) return "var(--caution)";
  return "var(--critical)";
}

function OccupancyPanel({ occupancy }: { occupancy: ControlCenterData["occupancy"] }) {
  if (!occupancy.ok) {
    return <Panel title="Ocupación por depósito" labelledBy="occupancy-title" description="Pallets ubicados sobre capacidad"><p className="dash-unavailable">No se pudo consultar la ocupación por el momento.</p></Panel>;
  }
  const shown = occupancy.data.slice(0, OCCUPANCY_LIMIT);
  return (
    <Panel title="Ocupación por depósito" labelledBy="occupancy-title" description="Pallets ubicados sobre capacidad">
      {shown.length === 0 ? <p className="dash-unavailable">No hay depósitos activos.</p> : (
        <ul className="occ-row">
          {shown.map((warehouse) => {
            const radius = 27;
            const circumference = 2 * Math.PI * radius;
            const dash = warehouse.percent === null ? circumference : circumference * Math.min(warehouse.percent, 100) / 100;
            const unmeasured = warehouse.pallets - warehouse.measuredPallets;
            const caption = warehouse.capacity === null
              ? `Capacidad sin definir · ${warehouse.pallets} ${warehouse.pallets === 1 ? "pallet" : "pallets"}`
              : `${warehouse.measuredPallets} / ${warehouse.capacity} pallets${unmeasured > 0 ? ` · +${unmeasured} sin capacidad definida` : ""}`;
            return (
              <li key={warehouse.code} className="occ-item">
                <span className="occ-name">{warehouse.name}</span>
                <span className="occ-ring" aria-hidden="true">
                  <svg viewBox="0 0 72 72" focusable="false">
                    <circle cx="36" cy="36" r={radius} className="occ-track" />
                    <circle cx="36" cy="36" r={radius} className="occ-fill" stroke={occupancyTone(warehouse.percent)} strokeDasharray={`${dash} ${circumference}`} />
                  </svg>
                  <span className={`occ-percent ${warehouse.percent === null ? "is-muted" : ""}`}>{warehouse.percent === null ? "—" : `${warehouse.percent}%`}</span>
                </span>
                <span className="sr-only">{warehouse.percent === null ? "Ocupación sin calcular." : `Ocupación ${warehouse.percent} %.`}</span>
                <span className="occ-caption">{caption}</span>
              </li>
            );
          })}
        </ul>
      )}
      <div className="dash-panel-foot">
        <span>{occupancy.data.length > shown.length ? `Mostrando ${shown.length} de ${occupancy.data.length} depósitos.` : ""}</span>
        <Link href="/dashboard/locations" className="dash-link">Ver ubicaciones</Link>
      </div>
    </Panel>
  );
}

/* ---------- Calendario ---------- */

function CalendarPanel({ data }: { data: ControlCenterData }) {
  const [year, month] = data.today.split("-").map(Number);
  const from = `${data.today.slice(0, 7)}-01`;
  const to = addDays(`${month === 12 ? year + 1 : year}-${String(month === 12 ? 1 : month + 1).padStart(2, "0")}-01`, -1);
  const events: AgendaEvent[] = [];
  const notes: string[] = [];

  if (data.openOrders.ok) {
    for (const order of data.openOrders.data) {
      const date = order.estimatedDispatchDate;
      if (order.status === "confirmed" || !date || date < from || date > to) continue;
      events.push({
        id: `dispatch-${order.id}`, kind: "dispatch", date, overdue: date < data.today,
        title: orderDisplayCode({ id: order.id, sourceSystem: order.sourceSystem, externalId: order.externalId }),
        detail: `${order.distributorName ?? "Distribuidor sin nombre"} · ${ORDER_STATUS_LABELS[order.status]}`,
        href: `/dashboard/orders/${order.id}`,
      });
    }
  } else notes.push("No se pudieron cargar los despachos programados.");

  events.push(...expiryEvents(data.expirationAlerts, from, to));

  if (data.forecasts.ok) {
    for (const forecast of data.forecasts.data) {
      if (!forecast.estimatedDate || forecast.estimatedDate < from || forecast.estimatedDate > to) continue;
      events.push({
        id: `forecast-${forecast.customerId}`, kind: "forecast", date: forecast.estimatedDate,
        title: forecast.customerName,
        detail: forecast.rangeStart && forecast.rangeEnd
          ? `Estimado entre ${formatOrderDate(forecast.rangeStart)} y ${formatOrderDate(forecast.rangeEnd)}`
          : "Fecha estimada por historial de pedidos",
        href: "/dashboard/next-orders",
        rangeStart: forecast.rangeStart, rangeEnd: forecast.rangeEnd,
      });
    }
  } else notes.push("No se pudieron cargar los pedidos estimados.");

  return <AgendaPanel year={year} month={month} today={data.today} events={sortAgenda(events)} notes={notes} />;
}

/* ---------- Para revisar ---------- */

function ReviewPanel({ data }: { data: ControlCenterData }) {
  const items: { id: string; icon: typeof User; title: string; detail: string; count: number; tone: "neutral" | "danger" | "warning"; href: string }[] = [];
  const missing: string[] = [];

  if (data.pendingRequests.ok) {
    if (data.pendingRequests.data > 0) items.push({ id: "requests", icon: User, title: "Solicitudes de acceso pendientes", detail: "Personas esperando que las apruebes", count: data.pendingRequests.data, tone: "neutral", href: "/dashboard/operators" });
  } else missing.push("solicitudes de acceso");

  if (data.openOrders.ok) {
    const withDiscrepancy = data.openOrders.data.filter((order) => order.status === "has_discrepancy").length;
    if (withDiscrepancy > 0) items.push({ id: "discrepancy", icon: Scale, title: "Órdenes con discrepancia en depósito", detail: "La carga no coincide con el pedido", count: withDiscrepancy, tone: "warning", href: "/dashboard/orders?status=has_discrepancy" });
  } else missing.push("órdenes con discrepancia");

  if (data.erp.ok) {
    if (data.erp.data.failedCount > 0) items.push({ id: "erp", icon: TriangleAlert, title: "Reportes al ERP con error", detail: "Revisalos y reintentá desde Integración ERP", count: data.erp.data.failedCount, tone: "danger", href: "/dashboard/integrations?tab=actividad" });
  } else missing.push("reportes al ERP");

  return (
    <Panel title="Para revisar" labelledBy="review-title" description="Pendientes que no son alertas de stock." flush>
      {items.length === 0 ? (
        <p className="review-empty"><CheckCircle2 aria-hidden="true" />{missing.length ? "Nada pendiente en lo que se pudo consultar" : "Todo en orden"}</p>
      ) : (
        <ul className="review-list">
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.id}>
                <Link href={item.href} className="review-row" aria-label={`${item.title}: ${item.count}. ${item.detail}`}>
                  <span className="review-icon"><Icon aria-hidden="true" /></span>
                  <span className="review-main">
                    <span className="review-title">{item.title}</span>
                    <span className="review-detail">{item.detail}</span>
                  </span>
                  <Badge tone={item.tone}>{item.count}</Badge>
                  <ChevronRight className="review-chevron" aria-hidden="true" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {missing.length ? <p className="review-note">No se pudo consultar: {missing.join(", ")}.</p> : null}
    </Panel>
  );
}

/* ---------- Cobertura de stock ---------- */

function CoveragePanel({ coverage, stockAvailable }: { coverage: ControlCenterData["coverage"]; stockAvailable: boolean }) {
  const span = 28;
  const target = 14;
  const title = "Cobertura de stock por distribuidora";
  const description = "Días hasta el quiebre del producto más comprometido";
  if (!coverage.ok || !stockAvailable) {
    return <Panel title={title} labelledBy="coverage-title" description={description}><p className="dash-unavailable">La cobertura no está disponible por el momento.</p></Panel>;
  }
  const rows = coverage.data.slice(0, COVERAGE_LIMIT);
  return (
    <Panel title={title} labelledBy="coverage-title" description={description}>
      {rows.length === 0 ? <p className="dash-unavailable">Todavía no hay stock informado por distribuidoras con consumo diario.</p> : (
        <div className="coverage-chart">
          <div className="coverage-axis" aria-hidden="true">
            <span className="coverage-axis-critical" style={{ left: `${(7 / span) * 100}%` }}>Crítico 7 d</span>
            <span className="coverage-axis-target" style={{ left: `${(target / span) * 100}%` }}>Objetivo 14 d</span>
          </div>
          <ul className="flex flex-col gap-[9px]">
            {rows.map((row) => {
              const days = Math.min(row.days, span);
              const color = row.days <= 7 ? "var(--critical)" : row.days <= 14 ? "var(--caution)" : "var(--success)";
              const left = days < target ? (days / span) * 100 : (target / span) * 100;
              const width = (Math.abs(days - target) / span) * 100;
              const label = NUMBER_FORMATTER.format(row.days < 10 ? Math.floor(row.days * 10) / 10 : Math.floor(row.days));
              return (
                <li key={row.distributor} className="coverage-row">
                  <div className="coverage-name">
                    <span title={row.distributor}>{row.distributor}</span>
                    <small title={row.product}>{row.product}</small>
                  </div>
                  <div className="coverage-track" aria-hidden="true">
                    <span className="coverage-line is-critical" />
                    <span className="coverage-line is-target" />
                    <span className="coverage-bar" style={{ left: `${left}%`, width: `${Math.max(width, 1.5)}%`, background: color }} />
                  </div>
                  <span className="coverage-days"><span className="sr-only">Cobertura: </span>{label} d</span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {coverage.data.length > 0 ? (
        <div className="dash-panel-foot">
          <span>{coverage.data.length > rows.length ? `Mostrando ${rows.length} de ${coverage.data.length} distribuidoras.` : ""}</span>
          <Link href="/dashboard/alerts" className="dash-link">Ver alertas de stock</Link>
        </div>
      ) : null}
    </Panel>
  );
}
