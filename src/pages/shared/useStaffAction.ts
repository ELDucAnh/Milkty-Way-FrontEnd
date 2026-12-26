import { useRef, useState } from "react";
import { ApiError } from "../../utils/backend-auth";
import { useToast } from "../../components/common/useToast";
import { inventoryError } from "../inventory/inventory-api";

export function staffError(error: unknown) {
  if (error instanceof ApiError) {
    if (error.code?.startsWith("FILE")) return inventoryError(error);
    if (error.status === 429) return "Quá nhiều lần thử. Vui lòng thử lại sau.";
    if (error.code?.startsWith("SO_") && error.message) return error.message;
    if (error.status === 409) return "Dữ liệu đã thay đổi. Vui lòng kiểm tra lại.";
  }
  return inventoryError(error);
}
export function useStaffAction(reload: () => void) {
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  async function run(task: () => Promise<unknown>, message = "", onConflict?: () => void) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await task();
      if (message) toast.success(message);
    } catch (error) {
      toast.error(staffError(error));
      if (error instanceof ApiError && [404, 409].includes(error.status)) {
        onConflict?.();
        reload();
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return { run, busy };
}
