import { useRef, useState } from "react";
import { useToast } from "../../components/common/useToast";
import { ApiError } from "../../utils/backend-auth";
import { stockError } from "./stock-api";

export function useStockSave() {
  const toast = useToast();
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  async function run(action: () => Promise<unknown>, refresh?: () => void) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await action();
      toast.success("Đã lưu dữ liệu kho.");
      refresh?.();
      return true;
    } catch (error) {
      toast.error(stockError(error));
      if (error instanceof ApiError && error.status === 409) refresh?.();
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return { busy, run };
}
