import { requireUserProfile, hasRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getExpirationAlerts, getStalePallets } from "@/lib/pallets/queries";
import { getDistributorStockAlerts } from "@/lib/stock-alerts/queries";
import { EmptyState, OrderStatusBadge, PageHeader, ProgressRing, SectionHeader } from "@/components/ui/design-system";
import type { OrderStatus } from "@/lib/types";
import Link from "next/link";
import { formatOrderDate, orderDisplayCode } from "@/lib/orders/display";
import { AutoRefresh } from "@/components/ui/auto-refresh";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { Plus } from "lucide-react";
import { criticalAlertCount, LogisticsOverview, type ControlCenterData } from "@/components/dashboard/logistics-overview";
import { CreatedOrderNotice } from "@/components/ui/feedback";
import { addDays, argentinaDay, fillSeries, withToday } from "@/lib/dashboard/home";
import {
  getDailySnapshots, getDispatchAccuracy, getDistributorCoverage, getInTransitSeries, getOpenOrders, getWarehouseOccupancy,
  recordDailySnapshot, settle, type DailySnapshot,
} from "@/lib/dashboard/queries";
import { getIntegrationSummary } from "@/lib/erp-integration/queries";
import { getCustomerOrderForecasts } from "@/lib/order-forecast/queries";
import { getPendingAccessRequests } from "@/lib/pending-access-requests/queries";

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ created?: string }> }) {
  const { created } = await searchParams;
  const profile = await requireUserProfile();

  if (hasRole(profile, "driver_operator")) redirect("/dashboard/deliveries");

  if (hasRole(profile, "warehouse_operator")) {
    const supabase = await createClient();
    let query = supabase.from("dispatch_orders").select("id, status, source_system, external_id, estimated_dispatch_date, distributors ( name ), order_pallets ( validated_at )").order("created_at", { ascending: true });
    query = query.eq("company_id", profile.companyId).in("status", ["draft", "validating", "has_discrepancy"]);
    const { data: orders } = await query;

    const heading = "Confirmar despacho";
    const assignedOrders = (orders ?? []).filter((order) => (order.order_pallets ?? []).length > 0);
    return (
      <div className="app-page">
        {/* Las órdenes que logística arma aparecen solas. */}
        <AutoRefresh />
        <PageHeader title={heading} description="Elegí una orden para validar los pallets con la cámara o ingresando su código." />
        {assignedOrders.length > 0 ? (
          <section className="section-stack" aria-labelledby="warehouse-orders-title">
            <h2 id="warehouse-orders-title" className="sr-only">Órdenes para validar</h2>
            <div className="grid-cards">
              {assignedOrders.map((order) => {
                const distributor = Array.isArray(order.distributors) ? order.distributors[0] : order.distributors;
                const pallets = order.order_pallets ?? [];
                const validated = pallets.filter((pallet) => pallet.validated_at).length;
                return (
                  <Link
                    key={order.id}
                    href={`/dashboard/orders/${order.id}`}
                    className="surface operation-card"
                  >
                    <div className="flex items-start gap-3">
                      <ProgressRing completed={validated} total={pallets.length} label="pallets confirmados" />
                      <div className="min-w-0 flex-1">
                        <p className="code text-sm font-semibold text-[var(--ink)]">{orderDisplayCode({ id: order.id, sourceSystem: order.source_system, externalId: order.external_id })}</p>
                        <p className="mt-0.5 break-words text-[13px] text-[var(--ink-2)]">{distributor?.name ?? "Distribuidor sin nombre"}</p>
                      </div>
                      <OrderStatusBadge status={order.status as OrderStatus} />
                    </div>
                    <div className="op-foot">
                      <span>{pallets.length - validated} {pallets.length - validated === 1 ? "pendiente" : "pendientes"} de {pallets.length}</span>
                      {order.estimated_dispatch_date ? <span>Despacho {formatOrderDate(order.estimated_dispatch_date)}</span> : null}
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        ) : (
          <div className="surface"><EmptyState title="No hay órdenes pendientes" description="Cuando haya una orden lista para operar, aparecerá acá." /></div>
        )}
      </div>
    );
  }

  if (hasRole(profile, "logistics_manager")) {
    const companyId = profile.companyId;
    const today = argentinaDay(new Date());
    const historyFrom = addDays(today, -29);
    // El cliente se crea durante el render: dentro de after() no se pueden leer cookies.
    const snapshotClient = await createClient();
    // Todas las lecturas en paralelo. Las dos originales siguen siendo obligatorias; el resto, si falla,
    // deja su panel como "no disponible" y el Centro de control carga igual.
    const [expirationAlerts, stockData, stale, erp, openOrders, inTransit, snapshots, accuracy, occupancy, forecasts, coverage, pendingRequests] = await Promise.all([
      getExpirationAlerts(companyId),
      getDistributorStockAlerts(companyId),
      settle("la mercadería inmovilizada", async () => (await getStalePallets(companyId, 30)).filter((pallet) => pallet.status === "in_warehouse").length),
      settle("el resumen del ERP", async () => {
        const summary = await getIntegrationSummary();
        return { unreportedCount: summary.unreportedCount, failedCount: summary.failedCount };
      }),
      settle("las órdenes abiertas", () => getOpenOrders(companyId)),
      settle("la serie de órdenes en tránsito", () => getInTransitSeries(30)),
      settle("el historial del centro de control", () => getDailySnapshots(companyId, historyFrom)),
      settle("la exactitud de despacho", () => getDispatchAccuracy(30)),
      settle("la ocupación por depósito", () => getWarehouseOccupancy(companyId)),
      settle("los pedidos estimados", async () => (await getCustomerOrderForecasts()).forecasts),
      settle("la cobertura por distribuidora", () => getDistributorCoverage(companyId)),
      settle("las solicitudes de acceso", async () => (await getPendingAccessRequests()).length),
    ]);

    const criticalToday = criticalAlertCount(expirationAlerts, stockData);
    const staleToday = stale.ok ? stale.data : null;
    // Solo se guarda un día completo: sin la fuente de stock o sin la inmovilizada, la cifra sería parcial.
    if (stockData.inventorySourceAvailable && staleToday !== null) {
      after(() => recordDailySnapshot(snapshotClient, { criticalAlerts: criticalToday, stalePallets: staleToday }));
    }
    const snapshotSeries = (pick: (row: DailySnapshot) => number, todayValue: number | null) => snapshots.ok
      ? { ok: true as const, data: withToday(fillSeries(snapshots.data.map((row) => ({ day: row.day, value: pick(row) })), today), today, todayValue) }
      : { ok: false as const };

    const data: ControlCenterData = {
      today, expirationAlerts, stockData, stalePallets: stale, erp, openOrders,
      inTransitSeries: inTransit.ok ? { ok: true, data: fillSeries(inTransit.data, today) } : { ok: false },
      criticalSeries: snapshotSeries((row) => row.criticalAlerts, stockData.inventorySourceAvailable ? criticalToday : null),
      staleSeries: snapshotSeries((row) => row.stalePallets, staleToday),
      accuracy, occupancy, forecasts, coverage, pendingRequests,
    };

    return (
      <div className="app-page">
        <PageHeader
          title="Centro de control"
          description="Priorizá los riesgos de stock y vencimiento, y continuá la operación desde un mismo lugar."
          action={<Link href="/dashboard/orders/new" className="button-primary"><Plus aria-hidden="true" className="size-4" />Nueva orden</Link>}
        />
        {created === "1" && <CreatedOrderNotice />}
        <LogisticsOverview data={data} />
      </div>
    );
  }

  return (
    <div className="app-page">
      <PageHeader title="Panel de control" description="Una vista general de las operaciones que requieren tu atención." />

      <section className="section-stack" aria-labelledby="quick-access-title">
        <SectionHeader id="quick-access-title" title="Accesos rápidos" description="Ingresá a las áreas principales de la operación logística." />
        <div className="grid gap-4 md:grid-cols-2">
          <div className="surface group p-6 transition-colors hover:border-[var(--brand-border)]">
            <h3 className="text-lg font-semibold">Órdenes de despacho</h3>
            <p className="mt-2 text-sm text-[var(--ink-2)]">
              Gestioná, asociá pallets y confirmá los despachos de mercadería de forma rápida y ordenada.
            </p>
            <div className="mt-6">
              <Link href="/dashboard/orders" className="table-action">Ver órdenes →</Link>
            </div>
          </div>

          <div className="surface group p-6 transition-colors hover:border-[var(--brand-border)]">
            <h3 className="text-lg font-semibold">Seguimiento de pallets</h3>
            <p className="mt-2 text-sm text-[var(--ink-2)]">
              Buscá y escaneá pallets por su código QR para consultar todo su historial de movimientos.
            </p>
            <div className="mt-6">
              <Link href="/dashboard/traceability" className="table-action">Ir al seguimiento →</Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
