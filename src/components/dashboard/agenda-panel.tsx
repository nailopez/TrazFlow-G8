"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, Hourglass, Truck, X } from "lucide-react";

import { monthCells, type AgendaEvent } from "@/lib/dashboard/home";

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const WEEK = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const ICON = { dispatch: Truck, expiry: Hourglass, forecast: CalendarDays } as const;
const LABEL = { dispatch: "Despacho programado", expiry: "Vencimiento de lote", forecast: "Próximo pedido estimado" } as const;

function dayLabel(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return `${day} de ${MONTHS[month - 1]} de ${year}`;
}

function tone(event: AgendaEvent) {
  return event.overdue ? "overdue" : event.kind;
}

/** Calendario del mes con despachos, vencimientos y pedidos estimados. Tocá un día para ver el detalle. */
export function AgendaPanel({ year, month, today, events, notes }: {
  year: number;
  /** 1 a 12. */
  month: number;
  today: string;
  events: AgendaEvent[];
  /** Fuentes que no se pudieron leer, para avisarlo debajo del calendario. */
  notes: string[];
}) {
  const cells = useMemo(() => monthCells(year, month), [year, month]);
  const byDate = useMemo(() => {
    const map = new Map<string, AgendaEvent[]>();
    for (const event of events) map.set(event.date, [...(map.get(event.date) ?? []), event]);
    return map;
  }, [events]);
  const ranges = useMemo(() => events.filter((event) => event.rangeStart && event.rangeEnd), [events]);

  const [open, setOpen] = useState<string | null>(null);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  const wrapper = useRef<HTMLDivElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);

  function close(restoreFocus: boolean) {
    setOpen(null);
    setPosition(null);
    if (restoreFocus) trigger.current?.focus();
  }

  // Ubica el panel debajo del día, sin salirse del calendario (en 320 px ocupa todo el ancho).
  useLayoutEffect(() => {
    if (!open || !wrapper.current || !trigger.current || !popover.current) return;
    const box = wrapper.current.getBoundingClientRect();
    const cell = trigger.current.getBoundingClientRect();
    const width = popover.current.offsetWidth;
    const left = Math.min(Math.max(0, cell.left - box.left), Math.max(0, box.width - width));
    setPosition({ left, top: cell.bottom - box.top + 6 });
    popover.current.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") close(true); };
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (popover.current?.contains(target) || trigger.current?.contains(target)) return;
      close(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  const openEvents = open ? byDate.get(open) ?? [] : [];
  const monthName = MONTHS[month - 1];

  return (
    <section className="panel agenda-panel" aria-labelledby="agenda-title">
      <div className="panel-head">
        <div className="min-w-0">
          <h2 id="agenda-title" className="panel-title">Calendario — {monthName[0].toUpperCase() + monthName.slice(1)} {year}</h2>
          <p className="meta mt-0.5">Despachos, vencimientos y pedidos estimados del mes.</p>
        </div>
      </div>
      <div className="panel-body">
        <div className="agenda-legend" aria-label="Referencias del calendario" role="list">
          {(["dispatch", "expiry", "forecast"] as const).map((kind) => {
            const Icon = ICON[kind];
            return (
              <span key={kind} role="listitem" className={`agenda-chip is-${kind} is-static`}>
                <Icon aria-hidden="true" />
                {LABEL[kind]}
              </span>
            );
          })}
        </div>

        <div className="agenda" ref={wrapper}>
          <div className="agenda-grid">
            {WEEK.map((label) => <div key={label} className="agenda-weekday" aria-hidden="true">{label}</div>)}
            {cells.map((cell) => {
              const dayEvents = cell.outside ? [] : byDate.get(cell.date) ?? [];
              const inRange = !cell.outside && ranges.some((event) => cell.date >= event.rangeStart! && cell.date <= event.rangeEnd!);
              const common = {
                className: "agenda-cell",
                "data-out": cell.outside,
                "data-past": cell.date < today,
                "data-today": cell.date === today,
                "data-range": inRange,
              };
              const content = (
                <>
                  <span className="agenda-day">{cell.day}</span>
                  <span className="agenda-chips" aria-hidden="true">
                    {dayEvents.slice(0, 2).map((event) => {
                      const Icon = ICON[event.kind];
                      const text = event.kind === "forecast" ? `~ ${event.title}` : event.overdue ? `Atrasada · ${event.title}` : event.title;
                      return (
                        <span key={event.id} className={`agenda-chip is-${tone(event)}`}>
                          <Icon aria-hidden="true" />
                          <span>{text}</span>
                        </span>
                      );
                    })}
                  </span>
                  {dayEvents.length > 2 ? <span className="agenda-more" aria-hidden="true">+{dayEvents.length - 2}</span> : null}
                  <span className="agenda-dots" aria-hidden="true">
                    {dayEvents.slice(0, 3).map((event) => {
                      const Icon = ICON[event.kind];
                      return <i key={event.id} data-kind={tone(event)}><Icon /></i>;
                    })}
                    {dayEvents.length > 3 ? <i data-kind="more">+{dayEvents.length - 3}</i> : null}
                  </span>
                </>
              );
              if (dayEvents.length === 0) {
                return <div key={cell.date} {...common} aria-hidden="true">{content}</div>;
              }
              const expanded = open === cell.date;
              return (
                <button
                  key={cell.date}
                  type="button"
                  {...common}
                  aria-expanded={expanded}
                  aria-controls={expanded ? "agenda-pop" : undefined}
                  aria-label={`${dayLabel(cell.date)}: ${dayEvents.length} ${dayEvents.length === 1 ? "evento" : "eventos"}${cell.date === today ? " (hoy)" : ""}`}
                  onClick={(event) => {
                    if (expanded) { close(false); return; }
                    trigger.current = event.currentTarget;
                    setPosition(null);
                    setOpen(cell.date);
                  }}
                >
                  {content}
                </button>
              );
            })}
          </div>

          {open ? (
            <div
              id="agenda-pop"
              ref={popover}
              role="dialog"
              aria-labelledby="agenda-pop-title"
              tabIndex={-1}
              className="agenda-pop"
              style={position ? { left: position.left, top: position.top } : { visibility: "hidden", left: 0, top: 0 }}
            >
              <div className="agenda-pop-head">
                <div>
                  <p className="agenda-pop-kicker">Eventos del día</p>
                  <p id="agenda-pop-title" className="agenda-pop-title">{dayLabel(open)}</p>
                </div>
                <button type="button" className="agenda-pop-close" aria-label="Cerrar eventos del día" onClick={() => close(true)}>
                  <X aria-hidden="true" />
                </button>
              </div>
              <ul className="agenda-pop-list">
                {openEvents.map((event) => {
                  const Icon = ICON[event.kind];
                  return (
                    <li key={event.id} className="agenda-pop-item">
                      <span className={`agenda-pop-icon is-${tone(event)}`}><Icon aria-hidden="true" /></span>
                      <span className="agenda-pop-body">
                        <span className="agenda-pop-type">{LABEL[event.kind]}{event.overdue ? " · Atrasada" : ""}</span>
                        {event.href ? <Link href={event.href} className="agenda-pop-name">{event.title}</Link> : <span className="agenda-pop-name">{event.title}</span>}
                        <span className="agenda-pop-detail">{event.detail}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
        </div>

        {events.length === 0 ? <p className="agenda-notes" role="status">No hay despachos, vencimientos ni pedidos estimados este mes.</p> : null}
        {notes.length ? <div className="agenda-notes">{notes.map((note) => <p key={note}>{note}</p>)}</div> : null}
      </div>
    </section>
  );
}
