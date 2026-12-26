import { useCallback, useState } from "react";
import { getBackendStaff } from "../../utils/backend-auth";
import { InventoryError, useInventoryQuery } from "../inventory/inventory-ui";
import { readOperation, writeOperation } from "../shared/operations-api";
import { staffError, useStaffAction } from "../shared/useStaffAction";
interface GeneralSettingsState {
  logoFileId?: string | null;
  companyName: string;
  taxVat: string;
  supportEmail: string;
  businessPhone: string;
  hqAddress: string;
  baseCurrency: string;
  dateFormat: string;
  timezone: string;
  roundingRule: string;
  paperSize: string;
  printMode: string;
  billFooter: string;
}
type Settings = {
  general: GeneralSettingsState;
  sales: {
    confirmationTimeoutMinutes: number;
    onlineAcceptance: string;
    defaultSugarIcePercent: number;
    requireCashDeclaration: boolean;
    loyaltySpendPerPointVnd: number;
    loyaltyRetention: string;
  };
  notifications: {
    expiringLots: boolean;
    lowStock: boolean;
    cookedBatch: boolean;
    belowBreakEven: boolean;
    pendingOnlineOrders: boolean;
  };
};
type RecordOf<K extends keyof Settings> = { value: Settings[K]; lockVersion: number | null };
export const getSales = () => readOperation<RecordOf<"sales">>("/settings/sales");
export const getGeneral = () => readOperation<RecordOf<"general">>("/settings/general");
export function openingAmount(raw: string, required: boolean) {
  if (!raw.trim() && !required) return {};
  if (!raw.trim() || !Number.isInteger(Number(raw)) || Number(raw) < 0 || Number(raw) > 2000000000)
    throw new Error("Tiền đầu ca không hợp lệ.");
  return { openingCashVnd: Number(raw) };
}
export function useSettings<K extends keyof Settings>(
  group: K,
  persist?: (input: RecordOf<K> & { reason: string }, previous: Settings[K]) => Promise<unknown>,
) {
  const admin = getBackendStaff()?.role === "ADMIN";
  const load = useCallback(
    () => (admin ? readOperation<RecordOf<K>>("/settings/" + group) : Promise.resolve(null)),
    [admin, group],
  );
  const query = useInventoryQuery(load, staffError);
  const { busy, run } = useStaffAction(query.reload);
  const [draft, setDraft] = useState<Settings[K] | null>(null);
  const form = admin ? (draft ?? query.data?.value) : undefined;
  function reset() {
    setDraft(null);
  }
  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!admin || !query.data || !form) return;
    const previous = query.data.value;
    const changed = (Object.keys(form) as Array<keyof typeof form>).filter(key => form[key] !== previous[key]);
    const reason = `Cập nhật cấu hình ${group} ${changed.join(", ")}`.trim();
    const lockVersion = query.data.lockVersion;
    void run(
      async () => {
        const input = { value: form, lockVersion, reason };
        if (persist) await persist(input, previous);
        else await writeOperation("/settings/" + group, "PUT", input);
        reset();
        query.reload();
      },
      "Đã lưu cấu hình.",
      reset,
    );
  }
  const fallback = !admin ? (
    <p>Chỉ quản trị viên có quyền cấu hình.</p>
  ) : query.loading ? (
    <p role="status">Đang tải cấu hình…</p>
  ) : (
    <InventoryError message={query.error} retry={query.reload} />
  );
  return { form, setDraft, busy, handleSubmit, reset, fallback };
}
