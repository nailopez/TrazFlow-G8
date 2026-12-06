"use client";

import { useState, useTransition, type FormEvent } from "react";
import { Badge, EmptyState, InlineAlert, SectionHeader, TableShell } from "@/components/ui/design-system";
import { createWarehouse, deactivateWarehouse, reactivateWarehouse, renameWarehouse, type WarehouseActionState } from "@/lib/warehouses/actions";
import type { Warehouse } from "@/lib/warehouses/types";
import type { WarehouseLayout } from "@/lib/warehouses/layout";
import { LayoutEditor } from "./layout-editor";

const initial: WarehouseActionState = { error: null, success: null };
export function WarehousesPanel({ warehouses, counts, layouts, erpEnabled }: { warehouses: Warehouse[]; counts: Record<string, number>; layouts: Record<string, WarehouseLayout>; erpEnabled: boolean }) {
  const [state, setState] = useState(initial);
  const [pending, startTransition] = useTransition();
  const [editing, setEditing] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);

  function submit(event: FormEvent<HTMLFormElement>, action: typeof createWarehouse) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setState(initial);
    startTransition(async () => {
      try {
        const result = await action(initial, data);
        setState(result);
        if (result.success) { setEditing(null); setConfirming(null); if (form.isConnected) form.reset(); }
      } catch { setState({ error: "No se pudo confirmar el resultado. Actualizá la página antes de reintentar.", success: null }); }
    });
  }
  return <div className="space-y-6">
    {state.error && <InlineAlert variant="danger">{state.error}</InlineAlert>}
    {state.success && <InlineAlert variant="success">{state.success}</InlineAlert>}
    {!erpEnabled && <section className="surface space-y-4 p-5 sm:p-6"><SectionHeader title="Crear depósito" />
      <form onSubmit={(e) => submit(e, createWarehouse)} className="grid gap-4 sm:grid-cols-3" aria-busy={pending}>
        <label className="form-label">Código<input name="code" className="form-control mt-2" required maxLength={40} pattern="[A-Za-z0-9][A-Za-z0-9_-]{0,39}" disabled={pending} /></label>
        <label className="form-label">Nombre<input name="name" className="form-control mt-2" required maxLength={140} disabled={pending} /></label>
        <button className="button-primary self-end" disabled={pending}>Crear depósito</button>
      </form></section>}
    {erpEnabled && <InlineAlert>Los depósitos del ERP se incorporan mediante la sincronización.</InlineAlert>}
    <TableShell label="Depósitos" mobileLayout="rows"><table className="data-table"><thead><tr><th scope="col">Código</th><th scope="col">Nombre</th><th scope="col">Origen</th><th scope="col">Estado</th><th scope="col" className="num text-right">Ubicaciones</th><th scope="col">Acciones</th></tr></thead><tbody>
      {warehouses.map((w) => <tr key={w.code}><td data-label="Código" className="code mobile-primary">{w.code}</td><td data-label="Nombre" className="mobile-wide">{editing === w.code ? <form onSubmit={(e) => submit(e, renameWarehouse)} className="flex flex-wrap gap-2"><input type="hidden" name="code" value={w.code} /><label className="sr-only" htmlFor={`name-${w.code}`}>Nombre de {w.code}</label><input id={`name-${w.code}`} className="form-control" name="name" defaultValue={w.name} required maxLength={140} disabled={pending} /><button className="button-primary" disabled={pending}>Guardar</button><button type="button" className="button-secondary" disabled={pending} onClick={() => setEditing(null)}>Cancelar</button></form> : w.name}</td><td data-label="Origen"><Badge tone={w.sourceSystem === "erp" ? "info" : "neutral"}>{w.sourceSystem === "erp" ? "ERP · solo lectura" : "TrazFlow"}</Badge></td><td data-label="Estado"><Badge tone={w.active ? "success" : "neutral"}>{w.active ? "Activo" : "Inactivo"}</Badge></td><td data-label="Ubicaciones" className="num text-right">{counts[w.code] ?? 0}</td><td data-label="Acciones" className="mobile-actions">{w.sourceSystem === "trazflow" && <div className="flex flex-wrap items-center gap-2"><button type="button" className="button-secondary" disabled={pending} onClick={() => { setEditing(w.code); setState(initial); }}>Editar nombre</button>{w.active ? confirming === w.code ? <form onSubmit={(e) => submit(e, deactivateWarehouse)} className="flex flex-wrap items-center gap-2"><input type="hidden" name="code" value={w.code} /><span className="text-sm text-[var(--ink-2)]">¿Desactivar {w.code}? </span><button className="button-danger" disabled={pending}>Confirmar</button><button type="button" className="button-secondary" disabled={pending} onClick={() => setConfirming(null)}>Cancelar</button></form> : <button type="button" className="button-secondary" disabled={pending} onClick={() => { setConfirming(w.code); setState(initial); }}>Desactivar</button> : <form onSubmit={(e) => submit(e, reactivateWarehouse)}><input type="hidden" name="code" value={w.code} /><button className="button-secondary" disabled={pending}>Activar</button></form>}</div>}</td></tr>)}
    </tbody></table></TableShell>
    {warehouses.map((warehouse) => <section key={warehouse.code} className="surface space-y-3 p-5 sm:p-6"><SectionHeader title={`Distribución · ${warehouse.code}`} description={warehouse.sourceSystem === "erp" ? "La distribución física se configura aquí; los datos del depósito se administran en el ERP." : undefined} /><LayoutEditor key={`${warehouse.code}:${JSON.stringify(layouts[warehouse.code])}`} code={warehouse.code} layout={layouts[warehouse.code]} locationCount={counts[warehouse.code] ?? 0} /></section>)}
    {warehouses.length === 0 && <div className="surface"><EmptyState title="Todavía no hay depósitos." description={erpEnabled ? "Van a aparecer acá cuando lleguen con la sincronización del ERP." : "Creá el primero con el formulario de arriba."} /></div>}
  </div>;
}
