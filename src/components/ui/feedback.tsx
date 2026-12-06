"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { CheckCircle2, X } from "lucide-react";
import { InlineAlert } from "@/components/ui/design-system";

/** Acción opcional del aviso, por ejemplo "Deshacer". Al tocarla, el aviso se cierra. */
export type NoticeAction = { label: string; onClick: () => void };

const FeedbackContext = createContext<((message: string, action?: NoticeAction) => void) | null>(null);

type Notice = { id: number; message: string; action?: NoticeAction };

function SuccessNotice({ notice, onDismiss }: { notice: Notice; onDismiss: (id: number) => void }) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const paused = hovered || focused;
  useEffect(() => {
    if (paused) return;
    const timer = window.setTimeout(() => onDismiss(notice.id), 8000);
    return () => window.clearTimeout(timer);
  }, [notice.id, onDismiss, paused]);

  return (
    <div onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}>
      <div className="toast toast-success">
        <p className="toast-message"><CheckCircle2 aria-hidden="true" /><span>{notice.message}</span>
          {notice.action ? <button type="button" className="toast-action" onClick={() => { onDismiss(notice.id); notice.action!.onClick(); }}>{notice.action.label}</button> : null}
        </p>
        <button type="button" aria-label="Cerrar notificación" onClick={() => onDismiss(notice.id)} className="button-ghost button-icon toast-close">
          <X aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

/** Lives in the shared dashboard layout, so deleting a row cannot remove its feedback. */
export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [notices, setNotices] = useState<Notice[]>([]);
  const [announcement, setAnnouncement] = useState<Notice | null>(null);
  const nextId = useRef(0);
  const notify = useCallback((message: string, action?: NoticeAction) => {
    const id = nextId.current++;
    setNotices((current) => [...current.slice(-2), { id, message, action }]);
    setAnnouncement({ id, message });
  }, []);
  const dismiss = useCallback((id: number) => setNotices((current) => current.filter((notice) => notice.id !== id)), []);
  return (
    <FeedbackContext.Provider value={notify}>
      {children}
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{announcement ? <span key={announcement.id}>{announcement.message}</span> : null}</div>
      <section aria-label="Notificaciones de acciones" className="action-notices pointer-events-none fixed right-4 bottom-4 left-4 z-40 grid justify-items-stretch gap-2 sm:left-auto sm:w-[22rem]">
        {notices.map((notice) => <div key={notice.id} className="pointer-events-auto"><SuccessNotice notice={notice} onDismiss={dismiss} /></div>)}
      </section>
    </FeedbackContext.Provider>
  );
}

export function useFeedback() {
  const notify = useContext(FeedbackContext);
  if (!notify) throw new Error("useFeedback requires FeedbackProvider");
  return notify;
}

export function CreatedOrderNotice() {
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;
  return <InlineAlert variant="success" className="flex flex-wrap items-center justify-between gap-3">
    <p>Orden de despacho creada correctamente.</p>
    <button type="button" onClick={() => setDismissed(true)} className="button-ghost" aria-label="Cerrar confirmación de creación">Cerrar</button>
  </InlineAlert>;
}
