"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, X } from "lucide-react";

import { monthCells } from "@/lib/dashboard/home";
import {
  basisLabel, cycleLabel, dayLabel, overdueLabel, productFrequencyLabel, quantityLabel, rangeLabel, shortDate,
} from "@/lib/order-forecast/calendar";
import type { CustomerForecast } from "@/lib/order-forecast/forecast";

const WEEK = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
/** Debajo de este ancho de pantalla el detalle del día se abre como hoja desde abajo. */
const SHEET_QUERY = "(max-width: 639px)";
const GAP = 12;

type Open = { date: string; mode: "popover" | "sheet" };

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`;
}

/**
 * Calendario mensual de pedidos estimados. Tocá un día para ver sus clientes: en pantallas anchas, un panel al
 * costado del día; en el celular, una hoja desde abajo. Al pasar el mouse o enfocar un día se resalta el rango
 * orientativo de sus clientes.
 */
export function ForecastCalendar({ year, month, today, forecasts }: {
  year: number;
  /** 1 a 12. */
  month: number;
  today: string;
  /** Solo los clientes con fecha estimada en este mes. */
  forecasts: CustomerForecast[];
}) {
  const cells = useMemo(() => monthCells(year, month), [year, month]);
  const byDate = useMemo(() => {
    const map = new Map<string, CustomerForecast[]>();
    for (const forecast of forecasts) {
      const date = forecast.estimatedDate!;
      map.set(date, (map.get(date) ?? []).concat(forecast));
    }
    return map;
  }, [forecasts]);

  const [open, setOpen] = useState<Open | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  const wrapper = useRef<HTMLDivElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);

  function close(restoreFocus: boolean) {
    setOpen(null);
    setPosition(null);
    if (restoreFocus) trigger.current?.focus();
  }

  // Panel al costado del día (derecha, si no entra a la izquierda; si tampoco, debajo), sin salirse del calendario.
  useLayoutEffect(() => {
    if (open?.mode !== "popover" || !wrapper.current || !trigger.current || !popover.current) return;
    const box = wrapper.current.getBoundingClientRect();
    const cell = trigger.current.getBoundingClientRect();
    const width = popover.current.offsetWidth;
    const height = popover.current.offsetHeight;
    const right = cell.right - box.left + GAP;
    const left = cell.left - box.left - GAP - width;
    const besideTop = Math.max(0, Math.min(cell.top - box.top, box.height - height));
    if (right + width <= box.width) setPosition({ left: right, top: besideTop });
    else if (left >= 0) setPosition({ left, top: besideTop });
    else setPosition({
      left: Math.min(Math.max(0, cell.left - box.left), Math.max(0, box.width - width)),
      top: cell.bottom - box.top + 6,
    });
    popover.current.focus();
  }, [open]);

  useEffect(() => {
    if (open?.mode !== "popover") return;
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

  // La hoja del celular es un <dialog> modal: encierra el foco y deja inerte el resto.
  useEffect(() => {
    if (open?.mode !== "sheet" || !sheet.current) return;
    const dialog = sheet.current;
    const previousOverflow = document.body.style.overflow;
    dialog.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      dialog.close();
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  const highlightDate = open?.date ?? hovered;
  const highlighted = highlightDate ? byDate.get(highlightDate) ?? [] : [];
  const openForecasts = open ? byDate.get(open.date) ?? [] : [];

  const detail = open ? (
    <DayDetail date={open.date} forecasts={openForecasts} titleId={`upcoming-pop-title-${open.mode}`} onClose={() => close(true)} />
  ) : null;

  return (
    <div className="upcoming-cal" ref={wrapper}>
      <div className="upcoming-grid">
        {WEEK.map((label) => <div key={label} className="upcoming-weekday" aria-hidden="true">{label}</div>)}
        {cells.map((cell) => {
          const items = cell.outside ? [] : byDate.get(cell.date) ?? [];
          const overdue = items.filter((item) => item.overdueDays > 0).length;
          const inRange = !cell.outside && highlighted.some((item) =>
            Boolean(item.rangeStart && item.rangeEnd && cell.date >= item.rangeStart && cell.date <= item.rangeEnd));
          const common = {
            className: "upcoming-cell",
            "data-out": cell.outside,
            "data-today": cell.date === today,
            "data-range": inRange,
            "data-overdue": overdue > 0,
          };
          const content = (
            <>
              <span className="upcoming-day">{cell.day}</span>
              <span className="upcoming-chips" aria-hidden="true">
                {items.slice(0, 2).map((item) => (
                  <span key={item.customerId} className="upcoming-chip" data-overdue={item.overdueDays > 0}>
                    <CalendarDays aria-hidden="true" />
                    <span className="upcoming-chip-name">~ {item.customerName}</span>
                    {item.overdueDays > 0 ? <em>{overdueLabel(item.overdueDays, true)}</em> : null}
                  </span>
                ))}
                {items.length > 2 ? <span className="upcoming-more">+{items.length - 2}</span> : null}
              </span>
              <span className="upcoming-dots" aria-hidden="true">
                {items.slice(0, 3).map((item) => (
                  <i key={item.customerId} data-overdue={item.overdueDays > 0}><CalendarDays /></i>
                ))}
                {items.length > 3 ? <i data-overdue="false">+{items.length - 3}</i> : null}
              </span>
            </>
          );
          if (items.length === 0) return <div key={cell.date} {...common} aria-hidden="true">{content}</div>;
          const expanded = open?.date === cell.date;
          const label = `${dayLabel(cell.date)}: ${plural(items.length, "pedido estimado", "pedidos estimados")}`
            + (overdue ? `, ${plural(overdue, "atrasado", "atrasados")}` : "")
            + (cell.date === today ? " (hoy)" : "");
          return (
            <button
              key={cell.date}
              type="button"
              {...common}
              aria-haspopup="dialog"
              aria-expanded={expanded}
              aria-label={label}
              onMouseEnter={() => setHovered(cell.date)}
              onMouseLeave={() => setHovered(null)}
              onFocus={() => setHovered(cell.date)}
              onBlur={() => setHovered(null)}
              onClick={(event) => {
                if (expanded) { close(false); return; }
                trigger.current = event.currentTarget;
                setPosition(null);
                setOpen({ date: cell.date, mode: window.matchMedia(SHEET_QUERY).matches ? "sheet" : "popover" });
              }}
            >
              {content}
            </button>
          );
        })}
      </div>

      {open?.mode === "popover" ? (
        <div
          ref={popover}
          role="dialog"
          aria-labelledby="upcoming-pop-title-popover"
          tabIndex={-1}
          className="upcoming-pop"
          style={position ? { left: position.left, top: position.top } : { visibility: "hidden", left: 0, top: 0 }}
        >
          {detail}
        </div>
      ) : null}

      <dialog
        ref={sheet}
        aria-modal="true"
        aria-labelledby="upcoming-pop-title-sheet"
        className="upcoming-sheet"
        onCancel={(event) => { event.preventDefault(); close(true); }}
        onClick={(event) => {
          if (event.target !== event.currentTarget) return;
          const bounds = event.currentTarget.getBoundingClientRect();
          if (event.clientY < bounds.top || event.clientY > bounds.bottom || event.clientX < bounds.left || event.clientX > bounds.right) close(true);
        }}
      >
        {open?.mode === "sheet" ? detail : null}
      </dialog>
    </div>
  );
}

function DayDetail({ date, forecasts, titleId, onClose }: {
  date: string;
  forecasts: CustomerForecast[];
  titleId: string;
  onClose: () => void;
}) {
  return (
    <>
      <header className="upcoming-pop-head">
        <div className="min-w-0">
          <p id={titleId} className="upcoming-pop-title">Pedidos del {dayLabel(date)}</p>
          <p className="upcoming-pop-sub">{plural(forecasts.length, "cliente", "clientes")}</p>
        </div>
        <button type="button" className="button-ghost button-icon" aria-label="Cerrar pedidos del día" onClick={onClose}>
          <X aria-hidden="true" />
        </button>
      </header>

      <div className="upcoming-pop-body">
        {forecasts.map((forecast) => (
          <article key={forecast.customerId} className="upcoming-client" aria-label={forecast.customerName}>
            <div className="upcoming-client-head">
              <h3>{forecast.customerName}</h3>
              {forecast.overdueDays > 0 ? <span className="upcoming-overdue">{overdueLabel(forecast.overdueDays)}</span> : null}
            </div>

            <dl className="upcoming-facts">
              <div><dt>Fecha estimada</dt><dd>{shortDate(forecast.estimatedDate!)}</dd></div>
              <div><dt>Rango</dt><dd>{rangeLabel(forecast)}</dd></div>
              <div><dt>Último pedido</dt><dd>{forecast.lastDispatchDate ? shortDate(forecast.lastDispatchDate) : "—"}</dd></div>
              <div><dt>Ciclo</dt><dd>{cycleLabel(forecast)}</dd></div>
              <div className="is-wide"><dt>Base del cálculo</dt><dd>{basisLabel(forecast)}</dd></div>
            </dl>

            <p className="upcoming-products-label">Productos frecuentes</p>
            {forecast.products.length ? (
              <ul className="upcoming-products">
                {forecast.products.slice(0, 3).map((product) => (
                  <li key={product.id} className="upcoming-product">
                    <span className="min-w-0">
                      <b>{product.name}</b>
                      <span className="code">{product.sku}</span>
                      <span className="upcoming-product-meta">{productFrequencyLabel(product, forecast.dispatchCount)}</span>
                    </span>
                    <span className={`upcoming-product-qty${product.averageQuantity === null ? " is-muted" : ""}`}>{quantityLabel(product)}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="upcoming-product-meta">Sin productos despachados registrados.</p>}
          </article>
        ))}
      </div>

      <footer className="upcoming-pop-foot">
        <p>Es una estimación: no garantiza la fecha ni crea órdenes automáticamente.</p>
        <button type="button" className="button-secondary button-sm" onClick={onClose}>Cerrar</button>
      </footer>
    </>
  );
}
