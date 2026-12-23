import { useRef } from "react";
import { ApiError } from "../../utils/backend-auth";
import { listShortages, reportShortage, type ShortageInput } from "./stock-api";
import { useStockSave } from "./useStockSave";

export function useShortage() {
  const save = useStockSave();
  const pending = useRef(new Map<string, ShortageInput>());

  function send(branchId: string, target: { productId: string } | { inventoryItemId: string }, reason: string) {
    return save.run(async () => {
      const key = JSON.stringify([branchId, target, reason]);
      const input = pending.current.get(key) ?? {
        clientRequestId: crypto.randomUUID(), branchId, ...target, reason, priority: "NORMAL",
      };
      pending.current.set(key, input);
      try {
        await reportShortage(input);
      } catch (error) {
        if (error instanceof ApiError && [400, 403, 422].includes(error.status)) {
          pending.current.delete(key);
          throw error;
        }
        const reports = await listShortages({ branchId });
        if (!reports.some(row => row.clientRequestId === input.clientRequestId)) throw error;
      }
      pending.current.delete(key);
    });
  }

  return { send, busy: save.busy };
}
