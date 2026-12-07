"use client";

import { useActionState, useState } from "react";
import { Send } from "lucide-react";

import { InlineAlert } from "@/components/ui/design-system";
import { Modal } from "@/components/ui/modal";
import { requestErpStockEntry, type ErpStockEntryState } from "@/lib/erp-stock/actions";
import type { ErpStockRow } from "@/lib/erp-stock/types";

const INITIAL: ErpStockEntryState = { error: null, success: null };

/**
 * TRZ-62: alta (recepción) o baja (ajuste) de un lote, que se informa al ERP como borrador. Rediseño: es un botón
 * que abre el formulario en un modal (vive en Lotes, junto al saldo del ERP).
 */
export function ErpStockEntryButton({ rows }: { rows: ErpStockRow[] }) {
  const [open, setOpen] = useState(false);
  if (rows.length === 0) return null;
  return <>
    <button type="button" className="button-secondary" onClick={() => setOpen(true)}>
      <Send aria-hidden="true" />Informar movimiento al ERP
    </button>
    {open ? <ErpStockEntryDialog rows={rows} onClose={() => setOpen(false)} /> : null}
  </>;
}

/** Se monta al abrirlo, así cada vez arranca sin el mensaje del envío anterior. */
function ErpStockEntryDialog({ rows, onClose }: { rows: ErpStockRow[]; onClose: () => void }) {
  const [state, action, pending] = useActionState(requestErpStockEntry, INITIAL);

  return <Modal open onClose={() => { if (!pending) onClose(); }} busy={pending} title="Informar movimiento al ERP"
    description="Recepción o ajuste de un lote. Llega al ERP en borrador y el stock cambia cuando lo confirman ahí.">
    <form action={action} className="space-y-4">
      {state.error && <InlineAlert variant="danger">{state.error}</InlineAlert>}
      {state.success && <InlineAlert variant="success">{state.success}</InlineAlert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Lote y depósito">
          <select name="lot" required disabled={pending} className="form-control">
            {rows.map((row) => <option key={`${row.batchId}|${row.warehouseCode}`} value={`${row.batchId}|${row.warehouseCode}`}>
              {row.productName} · lote {row.batchNumber} · {row.warehouseCode}
            </option>)}
          </select>
        </Field>
        <Field label="Tipo">
          <select name="entryType" required disabled={pending} className="form-control">
            <option value="receipt">Alta (recepción)</option>
            <option value="issue">Baja (ajuste)</option>
          </select>
        </Field>
        <Field label="Cantidad">
          <input name="quantity" type="number" min="0.01" step="0.01" required disabled={pending} className="form-control" />
        </Field>
        <Field label="Motivo">
          <input name="reason" maxLength={200} required disabled={pending} placeholder="Ej. llegó el camión del proveedor" className="form-control" />
        </Field>
      </div>
      <button type="submit" disabled={pending} aria-busy={pending} className="button-primary">Enviar al ERP</button>
    </form>
  </Modal>;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="space-y-1.5"><span className="form-label">{label}</span>{children}</label>;
}
