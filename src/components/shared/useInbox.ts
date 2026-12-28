import { useToast } from "../../components/common/useToast";
import { useCallback, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { canVisit } from "../../utils/auth";
import { staffRequest } from "../../utils/backend-auth";
import { formatDateTime } from "../../utils/format";
import { useInventoryQuery } from "../../pages/inventory/inventory-ui";
import { operationPageSize, writeOperation } from "../../pages/shared/operations-api";
import { staffError, useStaffAction } from "../../pages/shared/useStaffAction";
type Notice = {
  id: string;
  title: string;
  message: string;
  category: "inventory" | "sales" | "shifts" | "system";
  path: string;
  tone: string;
  createdAt: string;
  readAt: string | null;
};
export const categoryNames = {
  inventory: "Kho",
  sales: "Bán hàng",
  shifts: "Ca làm việc",
  system: "Hệ thống",
};
export function useInbox(staffId: string | null, expanded: boolean, close: () => void) {
  const navigate = useNavigate();
  const load = useCallback(async () => {
    if (!staffId) return null;
    const size = expanded ? 100 : operationPageSize;
    const fetchPage = (page: number) => staffRequest<Notice[]>(`/notifications?page=${page}&pageSize=${size}`);
    const response: Awaited<ReturnType<typeof fetchPage>> & { unreadCount?: number } = await fetchPage(1);
    const rows = [...response.data];
    const total = response.meta?.total ?? rows.length;
    if (expanded) {
      const pages = Math.ceil(total / (response.meta?.pageSize || size));
      for (let page = 2; page <= pages; page++) rows.push(...(await fetchPage(page)).data);
    }
    return { rows, total, unreadCount: response.unreadCount ?? 0 };
  }, [staffId, expanded]);
  const { data, error, loading, reload } = useInventoryQuery(load, staffError, true);
  const lastGoodRef = useRef<typeof data>(null);
  if (data) lastGoodRef.current = data;
  const stableData = data ?? (error ? lastGoodRef.current : null);
  const toast = useToast();
  const { run, busy } = useStaffAction(reload);
  useEffect(() => {
    const timer = setInterval(reload, 60000);
    window.addEventListener("milktyway:inbox", reload);
    return () => {
      clearInterval(timer);
      window.removeEventListener("milktyway:inbox", reload);
    };
  }, [reload]);
  const rows = (stableData?.rows ?? []).map((n) => ({
    ...n,
    time: formatDateTime(n.createdAt),
    unread: !n.readAt,
  }));
  function mark(n: Notice, read: boolean) {
    return writeOperation("/notifications/" + n.id, "PATCH", { read });
  }
  function toggle(n: Notice) {
    void run(async () => {
      await mark(n, !n.readAt);
      reload();
    });
  }
  function open(n: Notice) {
    if (
      ![
        "/profile",
        "/inventory/ingredients",
        "/production/batches",
        "/reports/profit-loss",
        "/sales",
        "/sales/shifts",
      ].includes(n.path) ||
      !canVisit(n.path)
    ) {
      if (!n.readAt) toggle(n);
      return;
    }
    void run(async () => {
      if (!n.readAt) await mark(n, true);
      reload();
      close();
      navigate(n.path, { state: n.path === "/sales/shifts" ? { fromShiftNotification: true } : undefined });
    });
  }
  function bulk(action: "READ" | "ARCHIVE_READ") {
    void run(async () => {
      const timestamps = (stableData?.rows ?? [])
        .map((n) => Date.parse(n.createdAt))
        .filter((t) => Number.isFinite(t));
      const before = timestamps.length
        ? new Date(Math.max(...timestamps)).toISOString()
        : new Date(Date.now() - 5000).toISOString();
      await writeOperation("/notifications/inbox", "POST", { action, before });
      reload();
      toast.success(action === "ARCHIVE_READ" ? "Đã xóa tin nhắn đã đọc." : "Đã đánh dấu tất cả đã đọc.");
    });
  }
  return {
    rows,
    error,
    loading,
    reload,
    unreadCount: stableData?.unreadCount ?? 0,
    total: stableData?.total ?? 0,
    busy,
    open,
    bulk,
  };
}
