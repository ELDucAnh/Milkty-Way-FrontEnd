import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

export default function RowActions({ label, className, children }: {
  label: string;
  className: string;
  children: ReactNode;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const anchor = button.current;
    const panel = menu.current;
    if (!open || !anchor || !panel) return;

    const position = () => {
      const box = anchor.getBoundingClientRect();
      const below = window.innerHeight - box.bottom - 12;
      const above = box.top - 12;
      const up = below < panel.scrollHeight && above > below;
      panel.style.maxHeight = `${Math.max(0, up ? above : below)}px`;
      panel.style.top = `${up ? box.top - panel.offsetHeight - 4 : box.bottom + 4}px`;
      panel.style.left = `${Math.max(8, Math.min(box.right, window.innerWidth - 8) - panel.offsetWidth)}px`;
    };
    const dismiss = (event: Event) => {
      if (event.target instanceof Node && !panel.contains(event.target) && !anchor.contains(event.target)) {
        setOpen(false);
      }
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        anchor.focus({ preventScroll: true });
      }
    };
    position();
    panel.querySelector<HTMLButtonElement>("button:enabled")?.focus({ preventScroll: true });
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", escape);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("keydown", escape);
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
    };
  }, [open]);

  return <>
    <button type="button" ref={button} className={className} aria-label={label}
      aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>⋯</button>
    {open && createPortal(
      <div ref={menu} id={id} role="group" aria-label={label}
        className="fixed z-[200] w-48 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1 shadow-xl text-left text-xs overflow-y-auto"
        onClick={event => {
          event.stopPropagation();
          if (event.target instanceof Element && event.target.closest("button")) {
            button.current?.focus({ preventScroll: true });
            setOpen(false);
          }
        }}>
        {children}
      </div>, document.body)}
  </>;
}
