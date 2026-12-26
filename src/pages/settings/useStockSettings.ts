import { useRef, useState, type FormEvent } from "react";
import { useToast } from "../../components/common/useToast";
import { getBackendStaff } from "../../utils/backend-auth";
import { getSettings, saveSettings, stockError, type Settings } from "../inventory/stock-api";
import { useInventoryQuery } from "../inventory/inventory-ui";

export function useStockSettings() {
  const query = useInventoryQuery(getSettings, stockError);
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const readOnly = getBackendStaff()?.role !== "ADMIN";
  async function submit(event: FormEvent<HTMLFormElement>, extra?: Partial<Settings["value"]>) {
    event.preventDefault();
    if (!query.data || readOnly || pending.current) return;
    const changes: Partial<Settings["value"]> = {};
    const fields = new FormData(event.currentTarget);
    for (const key of Object.keys(query.data.value) as (keyof Settings["value"])[]) {
      if (!fields.has(key)) continue;
      const raw = fields.get(key);
      const type = typeof query.data.value[key];
      Object.assign(changes, {
        [key]: type === "number" ? Number(raw) : type === "boolean" ? raw === "on" : raw,
      });
    }
    pending.current = true;
    setSaving(true);
    try {
      await saveSettings(query.data, { ...changes, ...extra });
      toast.success("Đã lưu cấu hình.");
      query.reload();
    } catch (error) {
      toast.error(stockError(error));
      query.reload();
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }
  return { ...query, value: query.data?.value, submit, saving, readOnly };
}
