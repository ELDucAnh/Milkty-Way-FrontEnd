import { useEffect, useId, useRef, useState } from "react";
import { normalizeVi } from "../shared/ui-kit";

type Option = { value: string; label: string };

export default function IngredientSearch({ options, value, onChange }: {
  options: Option[];
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const selected = options.find(option => option.value === value);
  const term = normalizeVi(query.trim());
  const matches = options.filter(option => normalizeVi(option.label).includes(term));

  useEffect(() => {
    if (open) list.current?.children[index]?.scrollIntoView({ block: "nearest" });
  }, [open, index, term]);

  function close() {
    setOpen(false);
    setQuery("");
    setIndex(0);
  }

  function choose(option: Option) {
    onChange(option.value);
    close();
  }

  return (
    <div className="relative min-w-0 w-full max-w-full">
      <input
        className="form-input"
        role="combobox"
        aria-label="Tìm nguyên liệu"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-activedescendant={open && matches[index] ? id + "-" + index : undefined}
        autoComplete="off"
        placeholder="Gõ mã hoặc tên nguyên liệu"
        value={open ? query : selected?.label ?? ""}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onBlur={close}
        onChange={event => {
          setQuery(event.target.value);
          setIndex(0);
          setOpen(true);
        }}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Escape" && open) {
            event.preventDefault();
            close();
          } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            setOpen(true);
            const next = open ? index + (event.key === "ArrowDown" ? 1 : -1) : 0;
            setIndex(Math.max(0, Math.min(next, matches.length - 1)));
          } else if (event.key === "Enter" && open) {
            event.preventDefault();
            if (matches[index]) choose(matches[index]);
          }
        }}
      />
      {open && (
        <div
          id={id} ref={list} role="listbox" aria-label="Nguyên liệu trong kế hoạch"
          className="absolute left-0 top-full mt-1 z-40 w-full max-h-60 overflow-auto rounded-lg border border-[var(--border)] bg-[var(--surface)] shadow-lg p-1"
        >
          {matches.map((option, i) => (
            <button
              key={option.value} id={id + "-" + i} role="option" type="button" tabIndex={-1}
              aria-selected={option.value === value}
              className={`block w-full text-left px-3 py-2 rounded text-xs hover:bg-[var(--background)] ${i === index ? "bg-[var(--background)]" : ""}`}
              onMouseDown={event => event.preventDefault()}
              onClick={() => choose(option)}
            >
              {option.label}
            </button>
          ))}
          {!matches.length && <p role="status" className="text-xs p-3 text-[var(--muted)]">Không tìm thấy nguyên liệu</p>}
        </div>
      )}
    </div>
  );
}
