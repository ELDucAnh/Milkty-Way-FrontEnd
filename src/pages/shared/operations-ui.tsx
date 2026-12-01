import type { FormEvent } from "react";
import { operationPageSize } from "./operations-api";

export function OperationsPager({ page, total, onChange }: { page: number; total: number; onChange: (page: number) => void }) {
  const last = Math.max(1, Math.ceil(total / operationPageSize));
  if (!total && page <= 1) return null;
  return <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] p-4">
    <span className="text-sm">Trang {page}/{last} · {total} bản ghi</span>
    <div className="flex gap-2">
      <button className="btn btn-secondary btn-sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>Trang trước</button>
      <button className="btn btn-secondary btn-sm" disabled={page >= last} onClick={() => onChange(page + 1)}>Trang sau</button>
    </div>
  </div>;
}

export function submitForm(handler: (form: FormData) => void) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    handler(new FormData(event.currentTarget));
  };
}

export function fieldText(form: FormData, name: string) {
  return String(form.get(name) ?? "").trim();
}

export const uuidPattern = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";
export const operationDate = (value: string) => new Date(value).toLocaleString("vi-VN");
