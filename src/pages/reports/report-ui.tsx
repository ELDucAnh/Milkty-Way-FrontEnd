import { useCallback, useRef, useState } from "react";
import { useToast } from "../../components/common/useToast";
import { listManagedBranches, listScopedBranches } from "../inventory/inventory-api";
import { InventoryError, useInventoryQuery } from "../inventory/inventory-ui";
import { canOperate, inBranchScope, readOperation } from "../shared/operations-api";
import { downloadCsv, queryString, reportError, type ExportKind, type Filters } from "./report-api";

export async function reportBranches() {
  const rows = await (canOperate("branches.manage") ? listManagedBranches() : listScopedBranches());
  return rows.filter(branch => inBranchScope(branch.id));
}

export function useReport<T>(name: string, filters: Filters, enabled = true) {
  const path = enabled ? `/reports/${name}?${queryString(filters)}` : "";
  const load = useCallback(() => path ? readOperation<T>(path) : Promise.resolve(null), [path]);
  return useInventoryQuery(load, reportError);
}

type Query = { error: string; loading: boolean; reload: () => void };
export function ReportStatus({ queries }: { queries: Query[] }) {
  const failed = queries.filter(query => query.error);
  if (failed.length) return <InventoryError message={failed[0].error} retry={() => failed.forEach(query => query.reload())} />;
  return queries.some(query => query.loading) ? <p role="status" className="text-sm text-[var(--muted)]">Đang tải dữ liệu…</p> : null;
}

export function useCsvExport() {
  const toast = useToast();
  const lock = useRef(false);
  const [exporting, setExporting] = useState(false);
  async function exportCsv(report: ExportKind, filters: Filters) {
    if (lock.current || !canOperate("reports.read")) return;
    lock.current = true;
    setExporting(true);
    try {
      await downloadCsv(report, filters);
      toast.success("Đã tạo tệp CSV.");
    } catch (error) {
      toast.warning(reportError(error));
    } finally {
      lock.current = false;
      setExporting(false);
    }
  }
  return { exportCsv, exporting };
}
