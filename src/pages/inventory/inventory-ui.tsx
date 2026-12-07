import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import Badge from "../../components/common/Badge";
import { inventoryError, productStatuses, type ProductStatus } from "./inventory-api";

export function useInventoryQuery<T>(load: () => Promise<T>, formatError = inventoryError, keepPreviousData = false) {
  const [revision, setRevision] = useState(0);
  const inFlight = useRef<{ load: typeof load; revision: number; promise: Promise<T> } | undefined>(undefined);
  const [result, setResult] = useState<{
    load: typeof load;
    revision: number;
    data: T | null;
    error: string;
  }>();
  useEffect(() => {
    let active = true;
    if (inFlight.current?.load !== load || inFlight.current.revision !== revision) {
      inFlight.current = { load, revision, promise: Promise.resolve().then(load) };
    }
    void inFlight.current.promise.then(
      (data) => { if (active) setResult({ load, revision, data, error: "" }); },
      (error: unknown) => {
        if (active) setResult({ load, revision, data: null, error: formatError(error) });
      },
    );
    return () => { active = false; };
  }, [load, revision, formatError]);
  const current = result?.load === load && result.revision === revision ? result : undefined;
  const reload = useCallback(() => setRevision((value) => value + 1), []);
  return {
    data: current ? current.data : (keepPreviousData && result?.load === load ? result.data : null),
    error: current?.error ?? "",
    loading: !current,
    reload,
  };
}

export function useInventorySave() {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function run(action: () => Promise<unknown>, onError?: (error: unknown) => void) {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      await action();
    } catch (error) {
      setError(inventoryError(error));
      onError?.(error);
    } finally {
      setSaving(false);
    }
  }
  return { saving, error, run };
}

export function SaveButtons({ busy, disabled = false, label, onCancel }: {
  busy: boolean;
  disabled?: boolean;
  label: string;
  onCancel: () => void;
}) {
  return (
    <div className="flex flex-wrap justify-end gap-2">
      <button type="button" className="btn btn-secondary" disabled={busy} onClick={onCancel}>Hủy</button>
      <button type="submit" className="btn btn-primary" disabled={busy || disabled}>{busy ? "Đang lưu…" : label}</button>
    </div>
  );
}

export function InventoryHeader({ title, subtitle, children, parent }: {
  title: string;
  subtitle?: string;
  children?: ReactNode;
  parent?: boolean;
}) {
  return (
    <header className="page-header">
      <div>
        <nav className="breadcrumb" aria-label="Đường dẫn trang">
          <Link to="/profile">Trang chủ</Link>
          <span className="sep">/</span>
          {parent && <><Link to="/inventory/products">Sản phẩm</Link><span className="sep">/</span></>}
          <span className="current">{title}</span>
        </nav>
        <h1 className="page-title">{title}</h1>
        {subtitle && <p className="page-subtitle">{subtitle}</p>}
      </div>
      {children}
    </header>
  );
}

export function InventoryError({ message, retry }: { message: string; retry?: () => void }) {
  if (!message) return null;
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-red-500/40 p-3 text-sm">
      <span>{message}</span>
      {retry && <button type="button" className="btn btn-secondary btn-sm" onClick={retry}>Thử lại</button>}
    </div>
  );
}

export function ProductStatusBadge({ status }: { status: ProductStatus }) {
  return <Badge variant={status === "ACTIVE" ? "success" : status === "DRAFT" ? "warning" : "gray"}>{productStatuses[status]}</Badge>;
}
