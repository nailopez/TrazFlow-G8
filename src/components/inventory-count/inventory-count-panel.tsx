"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, ClipboardCheck, Lock, RefreshCw } from "lucide-react";
import { QrScanner } from "@/components/pallet-validation/qr-scanner";
import { PalletContentList } from "@/components/pallets/content-list";
import { Badge, EmptyState, InlineAlert } from "@/components/ui/design-system";
import { ConfirmationDialog } from "@/components/ui/modal";
import { ScanButton } from "@/components/ui/scan-button";
import { reviewInventoryChanges } from "@/lib/inventory-count/actions";
import { startInventorySession, scanInventorySession, closeInventorySession, getInventorySession, listInventorySessions, countInventoryDifferences, type InventoryItem, type InventorySession } from "@/lib/inventory-count/persistent-actions";
import { createReviewPredicate, type InventoryReview } from "@/lib/inventory-count/history";
import { countRows, countTotals, filterCountRows, formatCountDate, sessionsOf, type CountFilter } from "@/lib/inventory-count/view";
import type { WarehouseLocation } from "@/lib/locations/types";
import type { Pallet } from "@/lib/types";

type Warehouse = { code: string; name: string; active: boolean };
type Observation = { pallet: Pallet; kind: "matched" | "different" };

/** Cuántos conteos anteriores se muestran antes de "Mostrar más". */
const HISTORY_PAGE = 8;

export function InventoryCountPanel({ warehouses, locations, initialWarehouse = "", initialLocation = "" }: {
  warehouses: Warehouse[]; locations: WarehouseLocation[];
  /** Depósito elegido desde Stock o Ubicaciones. Si tiene un conteo abierto (del mismo alcance), se retoma solo. */
  initialWarehouse?: string;
  /** Posición elegida desde el detalle de una casilla en Ubicaciones (?posicion=). */
  initialLocation?: string;
}) {
  const [sessions, setSessions] = useState<InventorySession[]>([]);
  const [session, setSession] = useState<InventorySession | null>(null);
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [listError, setListError] = useState(false);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [differencesById, setDifferencesById] = useState<Record<string, number>>({});
  const [historyLimit, setHistoryLimit] = useState(HISTORY_PAGE);
  const [warehouse, setWarehouse] = useState(warehouses.some(w => w.code === initialWarehouse) ? initialWarehouse : "");
  const resumed = useRef(false);
  const [location, setLocation] = useState(locations.some(l => l.id === initialLocation && l.warehouse_code === initialWarehouse) ? initialLocation : "");
  const [expected, setExpected] = useState<Pallet[] | null>(null);
  const [startedAt, setStartedAt] = useState("");
  const [finishedAt, setFinishedAt] = useState("");
  const [review, setReview] = useState<InventoryReview | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [observations, setObservations] = useState<Observation[]>([]);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [camera, setCamera] = useState(false);
  const [closing, setClosing] = useState(false);
  const [filter, setFilter] = useState<CountFilter>("all");
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const locked = useRef(false);
  const reviewGeneration = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  const focus = () => requestAnimationFrame(() => input.current?.focus());
  useEffect(() => { if (expected && !camera && !busy) input.current?.focus(); }, [expected, camera, busy]);

  const refreshSessions = useCallback(async () => {
    setSessionsLoading(true);
    try {
      const list = await listInventorySessions();
      setSessions(list); setListError(false);
      // Opcional: si falla, la lista se muestra igual sin la cantidad de diferencias.
      const closedIds = list.filter(item => item.closed_at).slice(0, 20).map(item => item.id);
      countInventoryDifferences(closedIds).then(setDifferencesById, () => setDifferencesById({}));
    }
    catch { setListError(true); }
    finally { setSessionsLoading(false); }
  }, []);
  useEffect(() => { const timer = setTimeout(() => { void refreshSessions(); }, 0); return () => clearTimeout(timer); }, [refreshSessions]);
  async function openSession(id: string) {
    const result = await getInventorySession(id);
    setSession(result.session); setItems(result.items);
    setWarehouse(result.session.warehouse_code); setLocation(result.session.location_id ?? "");
    setStartedAt(result.session.started_at); setFinishedAt(result.session.captured_at);
    setExpected(result.items.filter(item => item.expected).map(item => item.snapshot));
    setObservations(result.items.filter(item => item.scanned_snapshot).map(item => ({
      pallet: item.scanned_snapshot!,
      kind: item.final_classification === "different" || !item.expected || (result.session.location_id !== null && item.scanned_snapshot!.currentLocationId !== result.session.location_id) ? "different" as const : "matched" as const,
    })));
    setReview(null);
    return result;
  }
  useEffect(() => {
    if (resumed.current || sessionsLoading || !initialWarehouse) return;
    resumed.current = true;
    // Se retoma solo un conteo abierto del mismo alcance: con ?posicion=, el de esa posición.
    const open = sessions.find(item => item.warehouse_code === initialWarehouse && !item.closed_at && (!initialLocation || item.location_id === initialLocation));
    if (open) { const timer = setTimeout(() => { void selectSession(open.id); }, 0); return () => clearTimeout(timer); }
  });
  async function selectSession(id: string) {
    if (locked.current) return;
    locked.current = true; setBusy(true); setMessage(null); setFilter("all");
    try { await openSession(id); }
    catch { setMessage({ error: true, text: "No se pudo recuperar el conteo." }); }
    finally { locked.current = false; setBusy(false); }
  }
  async function begin() {
    if (!warehouse || locked.current) return;
    locked.current = true; setBusy(true); setMessage(null); setFilter("all");
    try {
      const id = await startInventorySession(warehouse, location);
      try { await openSession(id); }
      catch { setMessage({ error: true, text: "El conteo se creó, pero no se pudo abrir. Recuperalo desde la lista." }); }
      await refreshSessions();
    }
    catch { setMessage({ error: true, text: "No se pudo iniciar el conteo. Revisá el alcance e intentá nuevamente." }); }
    finally { locked.current = false; setBusy(false); }
  }
  /** Sale de la sesión a la vista (no la cierra): permite elegir otro depósito o posición. */
  function leaveSession(clearWarehouse: boolean) {
    setExpected(null); setSession(null); setItems([]); setObservations([]); setReview(null); setStartedAt(""); setFinishedAt(""); setMessage(null); setFilter("all");
    if (clearWarehouse) { setWarehouse(""); setLocation(""); }
  }
  const refreshReview = useCallback(async () => {
    if (!expected || !startedAt || session?.closed_at) return;
    const generation = ++reviewGeneration.current;
    setReviewing(true); setReview(null);
    try {
      const ids = Array.from(new Set(expected.map(item => item.id).concat(observations.map(item => item.pallet.id))));
      const result = await reviewInventoryChanges(warehouse, location, startedAt, ids);
      if (generation === reviewGeneration.current) setReview(result);
    } catch { if (generation === reviewGeneration.current) setReview({ available: false, movedIds: [], current: [] }); }
    finally { if (generation === reviewGeneration.current) setReviewing(false); }
  }, [expected, observations, warehouse, location, startedAt, session?.closed_at]);
  useEffect(() => {
    if (!expected || session?.closed_at) return;
    const generationRef = reviewGeneration;
    const initial = setTimeout(() => { void refreshReview(); }, 0);
    const timer = setInterval(() => { void refreshReview(); }, 30000);
    return () => { clearTimeout(initial); clearInterval(timer); generationRef.current++; };
  }, [expected, refreshReview, session?.closed_at]);
  const scan = useCallback(async (value: string) => {
    setCamera(false);
    if (locked.current || !value.trim() || !expected) return;
    locked.current = true; setBusy(true); setMessage(null);
    try {
      if (!session || session.closed_at) throw new Error("Inventario cerrado");
      const { outcome, palletId } = await scanInventorySession(session.id, value);
      if (outcome !== "saved") {
        const texts: Record<string, string> = { duplicate: "Este pallet ya fue contado.", unknown: "El pallet no existe o no está disponible para tu empresa.", other_warehouse: "El pallet pertenece a otro depósito o no tiene depósito asignado.", not_in_warehouse: "El pallet no figura actualmente en depósito." };
        setMessage({ error: true, text: texts[outcome] ?? "No se pudo registrar el pallet." });
        void refreshReview(); return;
      }
      try {
        const updated = await openSession(session.id);
        const item = updated.items.find(row => row.pallet_id === palletId);
        const different = item && (!item.expected || (updated.session.location_id !== null && item.scanned_snapshot?.currentLocationId !== updated.session.location_id));
        setMessage({ error: Boolean(different), text: different ? "Pallet encontrado fuera del alcance esperado. Requiere revisión." : "Pallet contado." });
      }
      catch { setMessage({ error: true, text: "El escaneo se guardó, pero no se pudo actualizar la vista. Volvé a abrir el conteo." }); }
    } catch {
      let closed = false;
      if (session) {
        try { closed = Boolean((await openSession(session.id)).session.closed_at); } catch { /* Conservar el código para reintentar. */ }
      }
      setMessage({ error: true, text: closed ? "El conteo ya fue cerrado; no admite nuevos escaneos." : "No se pudo confirmar el guardado. Conservá el código e intentá nuevamente." });
      return;
    }
    finally { locked.current = false; setBusy(false); focus(); }
    setCode("");
  }, [session, refreshReview, expected]);
  async function closeCount() {
    if (!session || session.closed_at || locked.current) return;
    locked.current = true; setBusy(true); setMessage(null);
    try { await closeInventorySession(session.id); await openSession(session.id); await refreshSessions(); setClosing(false); setMessage({ error: false, text: "Conteo cerrado." }); }
    catch { setClosing(false); setMessage({ error: true, text: "No se pudo confirmar el cierre. Volvé a consultar el conteo." }); }
    finally { locked.current = false; setBusy(false); }
  }

  const rows = countRows(expected ?? [], observations);
  const totals = countTotals(expected ?? [], rows);
  const visibleRows = filterCountRows(rows, filter);
  const expectedById = new Map((expected ?? []).map(item => [item.id, item]));
  const itemsById = new Map(items.map(item => [item.pallet_id, item]));
  const needsLiveReview = createReviewPredicate(review);
  const observationNeedsReview = (pallet: Pallet) => session?.closed_at ? itemsById.get(pallet.id)?.final_review !== false : needsLiveReview(expectedById.get(pallet.id) ?? pallet);
  const pendingNeedsReview = (pallet: Pallet) => session?.closed_at ? itemsById.get(pallet.id)?.final_review !== false : needsLiveReview(pallet);
  const needsReview = (row: { pallet: Pallet; state: string }) => row.state === "pending" ? pendingNeedsReview(row.pallet) : row.state === "different" || observationNeedsReview(row.pallet);
  const reviewCount = new Set(rows.filter(needsReview).map(row => row.pallet.id)).size;
  const closed = Boolean(session?.closed_at);
  const warehouseName = (code: string) => { const found = warehouses.find(w => w.code === code); return found ? `${found.code} · ${found.name}` : code; };
  const locationCode = (id: string | null) => id ? locations.find(item => item.id === id)?.code ?? "Posición" : null;
  const history = sessionsOf(sessions, warehouse);

  function rowLabel(row: { pallet: Pallet; state: string }) {
    if (row.state === "pending") return pendingNeedsReview(row.pallet) ? "Pendiente · Requiere revisión" : "Pendiente de escaneo";
    if (row.state === "matched") return observationNeedsReview(row.pallet) ? "Coincide · Requiere revisión" : "Coincide";
    return location && row.pallet.currentLocationId !== location ? "Encontrado en ubicación diferente · Requiere revisión" : "No incluido en la lista inicial · Requiere revisión";
  }
  function rowReason(row: { pallet: Pallet; state: string }) {
    if (!needsReview(row)) return null;
    if (closed) return "Resultado conservado al cerrar.";
    if (review?.movedIds.includes(row.pallet.id)) return "Movimiento posterior detectado.";
    if (row.state === "pending") return review?.available ? "El estado actual cambió o no está disponible." : "Historial no disponible; verificar manualmente.";
    return review?.available && observationNeedsReview(row.pallet) ? "El estado actual cambió o no está disponible." : review?.available ? "Sin movimiento posterior registrado; el historial puede estar incompleto." : "Historial no disponible; verificar manualmente.";
  }

  return <div className="count-board">
    {/* Alcance: depósito (en negrita, con "Cambiar") y posición opcional. */}
    <section className="count-context" aria-label="Alcance del conteo">
      {!warehouse ? <div className="count-context-field">
        <label htmlFor="count-warehouse" className="label">Depósito</label>
        <select id="count-warehouse" className="form-control" value={warehouse} disabled={busy} onChange={event => { setWarehouse(event.target.value); setLocation(""); setHistoryLimit(HISTORY_PAGE); }}>
          <option value="">Elegí un depósito</option>
          {warehouses.map(w => <option key={w.code} value={w.code}>{w.code} · {w.name}{w.active ? "" : " (inactivo)"}</option>)}
        </select>
      </div> : <div className="count-scope">
        <span className="label">Depósito</span>
        <p className="count-scope-name">{warehouseName(warehouse)}{expected !== null ? <span className="count-scope-position"> · {location ? `Posición ${locationCode(location)}` : "Todo el depósito"}</span> : null}</p>
        {/* Dentro de un conteo, "Cambiar" vuelve a la lista de este depósito (el conteo sigue abierto); en la lista, deja elegir otro depósito. */}
        <button type="button" className="button-secondary button-sm" disabled={busy} onClick={() => { leaveSession(expected === null); setHistoryLimit(HISTORY_PAGE); }}>Cambiar</button>
        {expected !== null ? <span className="count-scope-status">{closed ? <Badge tone="neutral"><Lock aria-hidden="true" />Conteo cerrado</Badge> : <Badge tone="warning">Conteo abierto</Badge>}</span> : null}
      </div>}
      {warehouse && expected === null ? <div className="count-context-field">
        <label htmlFor="count-location" className="label">Posición (opcional)</label>
        <select id="count-location" className="form-control" value={location} disabled={busy} onChange={event => setLocation(event.target.value)}>
          <option value="">Todo el depósito</option>
          {locations.filter(item => item.warehouse_code === warehouse).map(item => <option key={item.id} value={item.id}>{item.code}</option>)}
        </select>
      </div> : null}
      {warehouse && expected === null ? <button type="button" className="button-primary count-start" disabled={busy} onClick={begin}><ClipboardCheck aria-hidden="true" />{busy ? "Cargando…" : "Iniciar conteo"}</button> : null}
    </section>

    {message && <div aria-live="polite"><InlineAlert variant={message.error ? "warning" : "success"}>{message.text}</InlineAlert></div>}

    {expected === null ? <>
      {!warehouse ? <section className="panel"><EmptyState title="Elegí un depósito" description="El conteo compara los pallets registrados con los que encontrás en el depósito. Los escaneos se guardan en el conteo y no modifican ubicaciones ni stock." /></section> : null}
      <section className="panel count-history" aria-labelledby="count-history-title">
        <div className="panel-head">
          <h2 id="count-history-title" className="panel-title">{warehouse ? "Conteos anteriores de este depósito" : "Conteos recientes"}</h2>
          <button type="button" className="button-ghost button-sm" disabled={busy || sessionsLoading} onClick={() => void refreshSessions()}><RefreshCw aria-hidden="true" />Actualizar lista</button>
        </div>
        {listError && <div className="panel-body"><InlineAlert variant="warning">No se pudo consultar la lista de conteos.</InlineAlert></div>}
        {sessionsLoading ? <p role="status" className="count-history-empty">Cargando conteos…</p>
          : history.length === 0 ? <p className="count-history-empty">{listError ? "La lista no está disponible." : warehouse ? "Este depósito todavía no tiene conteos." : "No hay conteos guardados."}</p>
            : <ul className="count-history-list">{history.slice(0, historyLimit).map(item => {
              const date = formatCountDate(item.started_at);
              const differences = differencesById[item.id];
              const scope = locationCode(item.location_id);
              return <li key={item.id} className="count-history-row">
                <div className="count-history-main">
                  <p className="body-strong">{date}{!warehouse ? <span className="count-history-warehouse"> · {warehouseName(item.warehouse_code)}</span> : null}{scope ? <span className="count-history-warehouse"> · Posición {scope}</span> : null}</p>
                  <p className="meta">{item.started_by_name ?? "Responsable sin nombre"}{item.closed_at ? ` · Cerrado ${formatCountDate(item.closed_at)}${item.closed_by_name ? ` por ${item.closed_by_name}` : ""}` : ""}</p>
                </div>
                <div className="count-history-side">
                  {item.closed_at ? <Badge tone="neutral">Cerrado</Badge> : <Badge tone="warning">Abierto</Badge>}
                  {item.closed_at && differences !== undefined ? <span className={`count-history-diff${differences ? " is-diff" : ""}`}>{differences === 0 ? "Sin diferencias" : `${differences} ${differences === 1 ? "diferencia" : "diferencias"}`}</span> : null}
                  <button type="button" className={item.closed_at ? "button-secondary button-sm" : "button-primary button-sm"} disabled={busy} onClick={() => void selectSession(item.id)}
                    aria-label={`${item.closed_at ? "Ver" : "Retomar"} conteo de ${item.warehouse_code} del ${date}`}>{item.closed_at ? "Ver" : "Retomar"}</button>
                </div>
              </li>;
            })}</ul>}
        {history.length > historyLimit ? <div className="panel-foot"><button type="button" className="button-ghost button-sm" onClick={() => setHistoryLimit(limit => limit + HISTORY_PAGE)}>Mostrar más ({history.length - historyLimit})</button></div> : null}
      </section>
    </> : <>
      <section className="count-status" aria-live="polite" aria-label="Estado del conteo">
        <div className="count-summary">
          {/* N = los pallets que estaban en el depósito (o la posición) al iniciar el conteo. */}
          <div><b className={totals.matched ? "is-ok" : ""}>{totals.matched} <small>de {totals.expected}</small></b><span>coinciden</span></div>
          <div><b>{totals.scanned}</b><span>escaneados</span></div>
          <div><b className={totals.different ? "is-bad" : ""}>{totals.different}</b><span>con diferencia</span></div>
          <div><b className={reviewCount ? "is-warn" : ""}>{reviewCount}</b><span>requieren revisión</span></div>
        </div>
        <p className="sr-only">Esperados: {totals.expected} · Coincidencias: {totals.matched} · Pendientes: {totals.pending} · Diferencias: {totals.different} · Requieren revisión: {reviewCount}</p>
      </section>

      {!closed && <section className="panel count-scan" aria-label="Contar un pallet">
        <div className="panel-body">
          <form onSubmit={event => { event.preventDefault(); void scan(code); }} className="count-scan-form">
            <div className="count-scan-field"><label htmlFor="count-code" className="label">Código del pallet</label><input ref={input} id="count-code" className="form-control" value={code} onChange={event => setCode(event.target.value)} disabled={busy} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={512} placeholder="Escaneá o ingresá el código" /></div>
            <button className="button-primary" disabled={busy || !code.trim()}>{busy ? "Consultando…" : "Contar"}</button>
          </form>
          <ScanButton disabled={busy} busy={busy} onClick={() => setCamera(true)} label="Escanear con cámara" busyLabel="Consultando…" />
        </div>
      </section>}

      {totals.different > 0 ? <InlineAlert variant="warning"><strong>{totals.different} {totals.different === 1 ? "diferencia" : "diferencias"}.</strong> El conteo no modifica ubicaciones ni stock: revisalas antes de corregir.</InlineAlert> : null}

      <div className="count-toolbar">
        <div className="seg" role="group" aria-label="Qué pallets ver">
          {([["all", "Todos", rows.length], ["pending", "Pendientes", totals.pending], ["different", "Diferencias", totals.different]] as const).map(([value, label, count]) =>
            <button key={value} type="button" className="seg-item" aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}<span className="seg-count">{count}</span></button>)}
        </div>
        {!closed && <button type="button" className="button-ghost button-sm" disabled={reviewing} onClick={() => void refreshReview()}><RefreshCw aria-hidden="true" />{reviewing ? "Revisando movimientos…" : "Actualizar revisión de movimientos"}</button>}
      </div>
      {!closed && !review?.available && <p className="count-review-note">{reviewing ? "Consultando historial…" : "No se pudo confirmar el historial; las diferencias requieren revisión."}</p>}

      <section className="panel" aria-labelledby="count-rows-title">
        <div className="panel-head"><h2 id="count-rows-title" className="panel-title">Pallets del conteo</h2></div>
        {visibleRows.length === 0
          ? <EmptyState title={filter === "pending" ? "No quedan pallets pendientes" : filter === "different" ? "Sin diferencias" : expected.length === 0 ? "No hay pallets esperados en este alcance" : "Todavía no hay pallets"}
            description={filter === "pending" ? "Ya escaneaste todos los pallets esperados." : filter === "different" ? "Todos los pallets escaneados coinciden con lo registrado." : "Escaneá un pallet para empezar."} />
          : <ul className="count-list">{visibleRows.map(row => {
            const reason = rowReason(row);
            return <li key={`${row.state}-${row.pallet.id}`} className="count-item" data-state={row.state}>
              <div className="count-item-head">
                <span className="code count-item-code">{row.pallet.qrCode}</span>
                <span className="count-item-label">{row.state === "matched" ? <CheckCircle2 aria-hidden="true" /> : null}{rowLabel(row)}</span>
              </div>
              {reason ? <p className="count-item-reason">{reason}</p> : null}
              <p className="meta">{row.state === "pending" ? "Ubicación" : "Ubicación registrada"}: {row.pallet.currentLocation || "Sin ubicación"} · {row.pallet.status === "assigned" ? "Asignado" : "En depósito"}</p>
              <PalletContentList items={row.pallet.contents ?? []} />
            </li>;
          })}</ul>}
        <div className="panel-foot">
          <span>{totals.matched} de {totals.expected} coinciden · {totals.pending} pendientes · {totals.scanned} escaneados</span>
          <span>Consulta iniciada: {startedAt ? formatCountDate(startedAt) : "—"} · Carga finalizada: {finishedAt ? formatCountDate(finishedAt) : "—"}</span>
        </div>
      </section>

      <p className="meta count-note">El conteo compara los pallets con lo registrado al iniciarlo. Los movimientos hechos durante el conteo pueden generar diferencias que requieren revisión. El conteo no modifica ubicaciones ni stock.</p>

      {!closed ? <div className="count-actions">
        <span className="meta">{totals.pending ? `Quedan ${totals.pending} ${totals.pending === 1 ? "pallet pendiente" : "pallets pendientes"}.` : "Ya escaneaste todos los pallets esperados."}</span>
        <button type="button" className="button-primary" disabled={busy} onClick={() => setClosing(true)}><Lock aria-hidden="true" />Cerrar conteo</button>
      </div> : <div className="count-actions">
        <span className="meta">Este conteo está cerrado y queda guardado en la lista.</span>
        <button type="button" className="button-secondary" onClick={() => leaveSession(false)}>Volver a la lista</button>
      </div>}
    </>}

    <ConfirmationDialog open={closing} onClose={() => setClosing(false)} onConfirm={() => void closeCount()} busy={busy} title="Cerrar conteo" confirmLabel="Cerrar conteo"
      description={<>
        <p>{totals.pending ? `Todavía hay ${totals.pending} ${totals.pending === 1 ? "pallet sin escanear: va a quedar" : "pallets sin escanear: van a quedar"} como faltantes.` : "Escaneaste todos los pallets esperados."} Después de cerrar no se pueden agregar escaneos.</p>
        <p>{totals.matched} de {totals.expected} coinciden · {totals.different} con diferencia · {reviewCount} requieren revisión.</p>
      </>} />
    {camera && <QrScanner palletFormats disabled={busy} onCancel={() => { setCamera(false); focus(); }} onScan={scan} />}
  </div>;
}
