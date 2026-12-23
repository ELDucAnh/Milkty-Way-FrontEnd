import { useId, useLayoutEffect, useRef, useState, type FocusEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";

const controls = "button:enabled, a[href], input:enabled, select:enabled, [tabindex='0']";

export default function HoverInfo({
  label,
  summary,
  title,
  details,
  footerAction,
  align = "right",
  children,
}: {
  label?: string;
  summary: string;
  title?: string;
  details?: readonly { label: string; value: string }[];
  footerAction?: { label: string; onClick: () => void };
  align?: "left" | "right";
  children?: ReactNode;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const pinned = useRef(false);

  const cancelHide = () => window.clearTimeout(timer.current);
  function show() {
    cancelHide();
    setOpen(true);
  }
  function close() {
    cancelHide();
    pinned.current = false;
    setOpen(false);
  }
  function hideSoon() {
    cancelHide();
    if (!pinned.current) timer.current = window.setTimeout(close, 200);
  }
  function leave(event: FocusEvent<HTMLElement>) {
    if (event.relatedTarget instanceof Node &&
      (panel.current?.contains(event.relatedTarget) || trigger.current?.contains(event.relatedTarget))) return;
    pinned.current = false;
    hideSoon();
  }

  useLayoutEffect(() => {
    if (!open) return;
    const button = trigger.current;
    const box = panel.current;
    if (!button || !box) return;
    const margin = 8;
    function place() {
      if (!button || !box) return;
      const rect = button.getBoundingClientRect();
      const width = box.offsetWidth;
      const height = box.offsetHeight;
      const left = align === "right" ? rect.right - width : rect.left;
      const below = window.innerHeight - rect.bottom - margin;
      const above = rect.top - margin;
      const top = height + margin > below && above > below
        ? rect.top - margin - height : rect.bottom + margin;
      box.style.left = Math.max(margin, Math.min(left, innerWidth - margin - width)) + "px";
      box.style.top = Math.max(margin, Math.min(top, innerHeight - margin - height)) + "px";
    }
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !button?.contains(event.target) && !box?.contains(event.target)) close();
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      if (box?.contains(document.activeElement)) button?.focus();
      close();
    }
    place();
    const observer = new ResizeObserver(place);
    observer.observe(box);
    window.addEventListener("resize", place);
    document.addEventListener("scroll", place, true);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape, true);
    return () => {
      cancelHide();
      observer.disconnect();
      window.removeEventListener("resize", place);
      document.removeEventListener("scroll", place, true);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape, true);
    };
  }, [open, align]);

  const owner = trigger.current?.closest("[data-mw-dialog]")?.getAttribute("aria-labelledby");
  const interactive = !!(title || footerAction || children);
  return (
    <div className="relative inline-flex items-center">
      <button
        ref={trigger}
        type="button"
        aria-label={label ?? title ?? "Xem thuyết minh"}
        aria-expanded={open}
        aria-describedby={open ? id + "-summary" : undefined}
        aria-controls={open && interactive ? id : undefined}
        onPointerEnter={event => { if (event.pointerType !== "touch") show(); }}
        onPointerLeave={event => { if (event.pointerType !== "touch") hideSoon(); }}
        onFocus={show}
        onBlur={leave}
        onKeyDown={event => {
          if (event.key !== "Tab" || event.shiftKey || !open) return;
          const first = panel.current?.querySelector<HTMLElement>(controls);
          if (first) {
            event.preventDefault();
            first.focus();
          }
        }}
        onClick={event => {
          event.stopPropagation();
          if (pinned.current) close();
          else {
            pinned.current = true;
            show();
          }
        }}
        className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--background)] text-[10px] font-bold text-[var(--muted)] hover:border-[var(--primary)] hover:text-[var(--primary)] transition-colors"
      >
        i
      </button>
      {open && createPortal(
        <div
          id={id}
          ref={panel}
          role={interactive ? "group" : "tooltip"}
          aria-label={interactive ? title ?? label : undefined}
          data-tooltip-owner={owner}
          onClick={event => event.stopPropagation()}
          onKeyDown={event => {
            // Continue in the trigger's tab order instead of the portal's position at the end of body.
            if (event.key !== "Tab") return;
            const items = event.currentTarget.querySelectorAll<HTMLElement>(controls);
            const edge = event.shiftKey ? items[0] : items[items.length - 1];
            if (event.target !== edge) return;
            if (event.shiftKey) event.preventDefault();
            trigger.current?.focus({ preventScroll: true });
          }}
          onPointerEnter={cancelHide}
          onPointerLeave={hideSoon}
          onFocus={cancelHide}
          onBlur={leave}
          className="w-72 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-xl text-left text-[var(--text)]"
          style={{ position: "fixed", maxWidth: "calc(100vw - 16px)", maxHeight: "calc(100dvh - 16px)",
            overflowY: "auto", overflowWrap: "anywhere", zIndex: owner ? 110 : 75 }}
        >
          {title && (
            <div className="flex items-center justify-between gap-2 pb-1.5 mb-2 border-b border-[var(--border)]">
              <span className="text-xs font-semibold text-[var(--heading-color)]">
                {title}
              </span>
              <button
                type="button"
                onClick={() => {
                  trigger.current?.focus({ preventScroll: true });
                  close();
                }}
                className="text-xs text-[var(--muted)] hover:text-[var(--text)]"
                aria-label="Đóng"
              >
                ×
              </button>
            </div>
          )}
          <p id={id + "-summary"} className="text-xs text-[var(--muted)] leading-relaxed">{summary}</p>
          {details && details.length > 0 && (
            <dl className="mt-2.5 space-y-1.5 rounded-lg bg-[var(--background)] p-2 text-xs border border-[var(--border)]">
              {details.map((row) => (
                <div
                  key={row.label}
                  className="flex items-center justify-between gap-2"
                >
                  <dt className="text-[var(--muted)]">{row.label}</dt>
                  <dd className="font-semibold tabular-nums text-[var(--text)] text-right">
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          {children}
          {footerAction && (
            <button
              type="button"
              onClick={() => {
                trigger.current?.focus({ preventScroll: true });
                close();
                footerAction.onClick();
              }}
              className="mt-2.5 w-full text-center text-xs font-semibold text-[var(--primary)] hover:underline"
            >
              {footerAction.label} →
            </button>
          )}
        </div>,
        document.body,
      )}
    </div>
  );
}
