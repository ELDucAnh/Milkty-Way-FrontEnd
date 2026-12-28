import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import PageFilter, { PageFilterField, PageFilterSelect } from "../../components/common/PageFilter";
import RowActions from "../../components/common/RowActions";
import DataTable, { type DataTableColumn } from "../../components/common/DataTable";
import Badge, { type BadgeVariant } from "../../components/common/Badge";
import Modal from "../../components/common/Modal";
import StatCard from "../../components/common/StatCard";
import { useToast } from "../../components/common/useToast";
import { DetailModal, SegmentedControl } from "../../components/shared/ui-kit";
import { ApiError } from "../../utils/backend-auth";
import { InventoryError, useInventoryQuery } from "../inventory/inventory-ui";
import { inventoryError } from "../inventory/inventory-api";
import { reportBranches } from "../reports/report-ui";
import { canOperate, inBranchScope, operationPage, readOperation, writeOperation } from "../shared/operations-api";
import KpiIcon from "../shared/KpiIcon";
import {
  getOrder,
  listOrders,
  orderBillPath,
  orderChannels,
  orderPaymentStatuses,
  orderReadError,
  orderStatuses,
  type OrderSummary,
} from "./order-api";
import PaymentDialog from "./PaymentDialog";
import { formatCurrency, formatDateTime } from "./sales-support";
import { CreateSalesReturn, SalesReturnPanel } from "./SalesReturnPanel";
import "./sales-returns.css";

type ComplaintCategory =
  | "PRODUCT_QUALITY"
  | "WRONG_ITEM"
  | "MISSING_ITEM"
  | "DELIVERY"
  | "SERVICE"
  | "PAYMENT"
  | "OTHER";
type ComplaintStatus = "OPEN" | "RESOLVED" | "REJECTED";

interface ComplaintRow {
  id: string;
  order: { id: string; code: string; status?: string; totalVnd?: number };
  branch: { id: string; code: string; name: string };
  category: ComplaintCategory;
  content: string;
  status: ComplaintStatus;
  response: string | null;
  respondedAt: string | null;
  createdAt: string;
  customer: { name: string | null; phone: string | null };
  respondedBy: { id: string; fullName: string } | null;
  lockVersion: number;
}

const CATEGORY_LABEL: Record<ComplaintCategory, string> = {
  PRODUCT_QUALITY: "Chất lượng đồ uống",
  WRONG_ITEM: "Sai món / sai tùy chọn",
  MISSING_ITEM: "Thiếu món / thiếu topping",
  DELIVERY: "Giao hàng",
  SERVICE: "Thái độ phục vụ",
  PAYMENT: "Thanh toán",
  OTHER: "Khác",
};

const COMPLAINT_STATUS_META: Record<ComplaintStatus, { label: string; variant: BadgeVariant }> = {
  OPEN: { label: "Chờ xử lý", variant: "warning" },
  RESOLVED: { label: "Đã giải quyết", variant: "success" },
  REJECTED: { label: "Đã từ chối", variant: "danger" },
};

const PAGE_SIZE = 10;

function RefundDetails({ id, close, refresh }: { id: string; close: () => void; refresh: () => void }) {
  const load = useCallback(() => getOrder(id), [id]);
  const order = useInventoryQuery(load, orderReadError, true);
  if (!order.data) {
    return (
      <Modal isOpen title="Hoàn tiền & Giao dịch đơn hàng" onClose={close}>
        {order.loading && <p role="status">Đang tải thông tin đơn hàng…</p>}
        <InventoryError message={order.error} retry={order.reload} />
      </Modal>
    );
  }
  return (
    <PaymentDialog
      refundOnly
      order={order.data}
      onClose={close}
      onRefresh={() => {
        order.reload();
        refresh();
      }}
    />
  );
}

export default function SalesReturnsPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const canHandleComplaints = canOperate("complaints.handle");
  const canReadPayments = canOperate("payments.read");
  const [activeTab, setActiveTab] = useState<"complaints" | "refunds" | "returns">(
    canHandleComplaints ? "complaints" : "refunds",
  );

  // --- Shared Branch Catalog & Payment Modal ---
  const branches = useInventoryQuery(reportBranches);
  const [selectedOrderId, setSelectedOrderId] = useState("");
  const [detailRefundOrder, setDetailRefundOrder] = useState<OrderSummary | null>(null);
  const [returnOrder, setReturnOrder] = useState<OrderSummary>();
  const [returnId, setReturnId] = useState("");
  const [relatedOrderId, setRelatedOrderId] = useState("");

  // --- TAB 1: Complaints ---
  const [complaintPage, setComplaintPage] = useState(1);
  const [complaintFilters, setComplaintFilters] = useState({ branchId: "", status: "" });
  const [complaintSearch, setComplaintSearch] = useState("");
  const [responding, setResponding] = useState<ComplaintRow | null>(null);
  const [respondStatus, setRespondStatus] = useState<"RESOLVED" | "REJECTED">("RESOLVED");
  const [respondText, setRespondText] = useState("");
  const [respondError, setRespondError] = useState("");
  const [submittingRespond, setSubmittingRespond] = useState(false);
  const respondBusyRef = useRef(false);

  const loadComplaints = useCallback(() => {
    if (!canHandleComplaints) return Promise.resolve({ data: [] as ComplaintRow[], meta: { page: 1, pageSize: PAGE_SIZE, total: 0 } });
    return operationPage<ComplaintRow>("/complaints", complaintPage, complaintFilters, PAGE_SIZE);
  }, [canHandleComplaints, complaintPage, complaintFilters]);

  const complaints = useInventoryQuery(loadComplaints, orderReadError);
  const complaintTotal = complaints.data?.meta?.total ?? 0;

  useEffect(() => {
    if (complaintTotal > 0) {
      setComplaintPage((cur) => Math.min(cur, Math.max(1, Math.ceil(complaintTotal / PAGE_SIZE))));
    }
  }, [complaintTotal]);

  const complaintRows = (complaints.data?.data ?? []).filter((row) => {
    const q = complaintSearch.trim().toLocaleLowerCase("vi-VN");
    if (!q) return true;
    return `${row.order.code} ${row.branch.code} ${row.customer.name ?? ""} ${row.customer.phone ?? ""} ${row.content}`
      .toLocaleLowerCase("vi-VN")
      .includes(q);
  });

  const openComplaintCount = (complaints.data?.data ?? []).filter((c) => c.status === "OPEN").length;
  const resolvedComplaintCount = (complaints.data?.data ?? []).filter((c) => c.status === "RESOLVED").length;

  function openRespondModal(row: ComplaintRow) {
    setResponding(row);
    setRespondStatus(row.status === "REJECTED" ? "REJECTED" : "RESOLVED");
    setRespondText(row.response ?? "");
    setRespondError("");
    void readOperation<ComplaintRow>(`/complaints/${encodeURIComponent(row.id)}`)
      .then((fresh) => {
        setResponding((current) => (current?.id === fresh.id ? fresh : current));
      })
      .catch(() => { /* Keep row snapshot if detail reload fails temporarily. */ });
  }

  async function submitComplaintResponse(event: FormEvent) {
    event.preventDefault();
    if (!responding || submittingRespond || respondBusyRef.current || !respondText.trim()) return;
    respondBusyRef.current = true;
    setSubmittingRespond(true);
    setRespondError("");
    try {
      await writeOperation(`/complaints/${encodeURIComponent(responding.id)}/respond`, "POST", {
        status: respondStatus,
        response: respondText.trim(),
        lockVersion: responding.lockVersion,
      });
      toast.success(
        respondStatus === "RESOLVED"
          ? `Đã xử lý khiếu nại cho đơn ${responding.order.code}.`
          : `Đã từ chối khiếu nại cho đơn ${responding.order.code}.`,
      );
      setResponding(null);
      complaints.reload();
    } catch (error) {
      if (error instanceof ApiError && error.code === "OR_VERSION_CONFLICT") {
        setRespondError("Khiếu nại vừa được nhân sự khác cập nhật. Đang tải lại dữ liệu mới.");
        complaints.reload();
      } else {
        setRespondError(orderReadError(error));
        if (error instanceof ApiError && error.status === 409) complaints.reload();
      }
    } finally {
      respondBusyRef.current = false;
      setSubmittingRespond(false);
    }
  }

  // --- TAB 2: Refunds & Processing Returns ---
  const [refundStatus, setRefundStatus] = useState<"REFUNDED" | "PARTIALLY_REFUNDED">("REFUNDED");
  const [refundBranchId, setRefundBranchId] = useState("");
  const [refundPage, setRefundPage] = useState(1);
  const [lookupInput, setLookupInput] = useState("");
  const [lookupQuery, setLookupQuery] = useState("");

  const loadRefunds = useCallback(() => {
    if (activeTab !== "refunds") return Promise.resolve({ data: [] as OrderSummary[], meta: undefined });
    const activeFilter: Record<string, string> = lookupQuery
      ? { q: lookupQuery, branchId: refundBranchId }
      : { paymentStatus: refundStatus, branchId: refundBranchId };
    return listOrders(refundPage, activeFilter, PAGE_SIZE);
  }, [activeTab, refundPage, refundStatus, refundBranchId, lookupQuery]);

  const refundOrders = useInventoryQuery(loadRefunds, orderReadError);
  const refundTotal = refundOrders.data?.meta?.total ?? 0;

  useEffect(() => {
    if (refundTotal > 0) {
      setRefundPage((cur) => Math.min(cur, Math.max(1, Math.ceil(refundTotal / PAGE_SIZE))));
    }
  }, [refundTotal]);

  const refreshAll = () => {
    if (canHandleComplaints) complaints.reload();
    refundOrders.reload();
  };

  const menuItem = "w-full rounded-lg px-2.5 py-2 text-left hover:bg-[var(--background)] disabled:opacity-50";
  const paymentVariants = { UNPAID: "warning", PAID: "success", VOIDED: "danger", PARTIALLY_REFUNDED: "warning", REFUNDED: "info" } as const;
  const complaintColumns: DataTableColumn<ComplaintRow>[] = [
    {
      id: "order",
      header: "Đơn hàng & CN",
      render: (row) => (
        <div>
          <Link className="font-semibold text-[var(--primary)] hover:underline" to={orderBillPath(row.order.code)}>
            {row.order.code}
          </Link>
          <div className="text-[11px] text-[var(--muted)]">{row.branch.code} · {formatDateTime(row.createdAt)}</div>
        </div>
      ),
    },
    {
      id: "customer",
      header: "Khách hàng",
      render: (row) => (
        <div>
          <div className="font-medium text-sm">{row.customer.name || "Khách vãng lai"}</div>
          <div className="text-xs text-[var(--muted)] font-mono">{row.customer.phone || "—"}</div>
        </div>
      ),
    },
    {
      id: "category",
      header: "Phân loại",
      render: (row) => <Badge variant="info">{CATEGORY_LABEL[row.category] ?? row.category}</Badge>,
    },
    {
      id: "content",
      header: "Nội dung",
      render: (row) => (
        <div className="max-w-[260px]">
          <p className="text-sm line-clamp-2">{row.content}</p>
          {row.response && (
            <p className="text-xs text-[var(--muted)] mt-1 line-clamp-1">
              Phản hồi: {row.response}
            </p>
          )}
        </div>
      ),
    },
    {
      id: "status",
      header: "Trạng thái",
      render: (row) => {
        const meta = COMPLAINT_STATUS_META[row.status];
        return <Badge variant={meta.variant}>{meta.label}</Badge>;
      },
    },
    {
      id: "actions",
      header: "Thao tác",
      className: "text-center w-20 whitespace-nowrap",
      render: (row) => (
        <RowActions
          label={`Thao tác ${row.order.code}`}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent hover:border-[var(--border)] hover:bg-[var(--background)] text-[var(--muted)] font-bold"
        >
          <button
            type="button"
            className={`${menuItem} text-[var(--primary)]`}
            onClick={() => openRespondModal(row)}
          >
            {row.status === "OPEN" ? "Phản hồi khiếu nại" : "Xem chi tiết xử lý"}
          </button>
          {canReadPayments && (
            <button type="button" className={menuItem} onClick={() => setSelectedOrderId(row.order.id)}>
              Hoàn tiền / Giao dịch
            </button>
          )}
          <button type="button" className={menuItem} onClick={() => navigate(orderBillPath(row.order.code))}>
            Xem Bill
          </button>
        </RowActions>
      ),
    },
  ];

  const refundColumns: DataTableColumn<OrderSummary>[] = [
    {
      id: "code",
      header: "Mã đơn",
      className: "whitespace-nowrap",
      render: (row) => (
        <div>
          <span className="font-mono font-bold text-[var(--primary)]">{row.code}</span>
          <div className="text-xs text-[var(--muted)]">{orderStatuses[row.status]}</div>
        </div>
      ),
    },
    { id: "branch", header: "Chi nhánh", render: (row) => row.branch.code },
    {
      id: "customer",
      header: "Khách hàng",
      render: (row) => (
        <div>
          <div className="font-semibold text-sm">{row.customerName || row.recipientName || "Khách vãng lai"}</div>
          {row.customerPhone && <div className="text-xs text-[var(--muted)]">{row.customerPhone}</div>}
        </div>
      ),
    },
    { id: "total", header: "Tổng tiền", className: "whitespace-nowrap", render: (row) => <strong>{formatCurrency(row.totalVnd)}</strong> },
    {
      id: "payment",
      header: "Thanh toán",
      render: (row) => <Badge variant={paymentVariants[row.paymentStatus]}>{orderPaymentStatuses[row.paymentStatus]}</Badge>,
    },
    {
      id: "refund-action",
      header: "Thao tác",
      className: "text-center w-20 whitespace-nowrap",
      render: (row) => (
        <RowActions
          label={`Thao tác ${row.code}`}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent hover:border-[var(--border)] hover:bg-[var(--background)] text-[var(--muted)] font-bold"
        >
          <button type="button" className={menuItem} onClick={() => setDetailRefundOrder(row)}>Xem tóm tắt</button>
          <button type="button" className={menuItem} onClick={() => navigate(orderBillPath(row.code))}>Xem Bill</button>
          {canReadPayments && row.paymentStatus !== "UNPAID" && (
            <button type="button" className={`${menuItem} text-[var(--primary)]`} onClick={() => setSelectedOrderId(row.id)}>
              {row.paymentStatus === "REFUNDED"
                ? "Chi tiết hoàn"
                : canOperate("payments.refund")
                  ? "Hoàn tiền"
                  : "Xem giao dịch"}
            </button>
          )}
          {canOperate("returns.create") && inBranchScope(row.branch.id) && row.status === "COMPLETED" &&
            (row.paymentStatus === "PAID" || row.paymentStatus === "PARTIALLY_REFUNDED") && (
              <button type="button" className={menuItem} onClick={() => setReturnOrder(row)}>Lập phiếu đổi trả</button>
            )}
        </RowActions>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="page-header !mb-4">
        <div>
          <ManagementBreadcrumb groupTo="/sales" />
          <h1 className="page-title">Trả hàng bán &amp; Khiếu nại</h1>
          <p className="page-subtitle">
            Tiếp nhận khiếu nại khách hàng, kiểm tra đơn hoàn tiền và xử lý hoàn trả giao dịch thanh toán.
          </p>
        </div>
        <div className="page-header-actions">
            <SegmentedControl<"complaints" | "refunds" | "returns">
              className="sales-return-tabs flex-wrap"
              ariaLabel="Chế độ xem Trả hàng và Khiếu nại"
              value={activeTab}
              onChange={(next) => { setRelatedOrderId(""); setReturnId(""); setActiveTab(next); }}
              options={[
                ...(canHandleComplaints ? [{ value: "complaints" as const, label: "Khiếu nại khách hàng", badge: complaintTotal }] : []),
                { value: "refunds", label: "Đơn hoàn tiền & Hoàn trả" },
                { value: "returns", label: "Phiếu đổi trả" },
              ]}
            />
        </div>
      </div>

      <InventoryError message={branches.error} retry={branches.reload} />
      {activeTab === "returns" && <>
        {relatedOrderId && <button className="btn btn-secondary btn-sm" onClick={() => setRelatedOrderId("")}>Hiện tất cả phiếu</button>}
        <SalesReturnPanel key={relatedOrderId} branches={branches.data ?? []} selectedId={returnId}
          relatedOrderId={relatedOrderId} open={setReturnId} />
      </>}
      {returnOrder && <CreateSalesReturn order={returnOrder} close={() => setReturnOrder(undefined)} refreshOrders={refundOrders.reload}
        onCreated={row => {
          setReturnOrder(undefined);
          setRelatedOrderId("");
          setReturnId(row.id);
          setActiveTab("returns");
        }}
        onCheck={() => {
          setRelatedOrderId(returnOrder.id);
          setReturnId("");
          setReturnOrder(undefined);
          setActiveTab("returns");
        }} />}

      {activeTab === "complaints" && canHandleComplaints && (
        <>
          <section aria-label="Thống kê khiếu nại">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <StatCard
                label="Tổng khiếu nại"
                value={complaintTotal.toLocaleString("vi-VN")}
                subLabel="Theo phạm vi lọc hiện tại"
                tone="primary"
                icon={<KpiIcon kind="clipboard" />}
              />
              <StatCard
                label="Đang chờ xử lý"
                value={openComplaintCount.toLocaleString("vi-VN")}
                subLabel="Trên trang đang xem"
                tone="warning"
                icon={<KpiIcon kind="clock" />}
              />
              <StatCard
                label="Đã giải quyết"
                value={resolvedComplaintCount.toLocaleString("vi-VN")}
                subLabel="Trên trang đang xem"
                tone="success"
                icon={<KpiIcon kind="document-check" />}
              />
            </div>
          </section>

          <PageFilter
            label="Bộ lọc khiếu nại"
            onClear={() => {
              setComplaintSearch("");
              setComplaintFilters({ branchId: "", status: "" });
              setComplaintPage(1);
            }}
          >
            <PageFilterField label="Tìm nhanh" htmlFor="complaint-search">
              <input
                id="complaint-search"
                type="search"
                className="form-input"
                placeholder="Mã đơn, SĐT, tên khách hoặc nội dung..."
                value={complaintSearch}
                onChange={(e) => setComplaintSearch(e.target.value)}
              />
            </PageFilterField>
            <PageFilterField label="Chi nhánh" htmlFor="complaint-branch">
              <PageFilterSelect
                id="complaint-branch"
                disabled={!branches.data?.length || branches.data.length === 1}
                value={complaintFilters.branchId}
                onChange={(e) => {
                  setComplaintPage(1);
                  setComplaintFilters((cur) => ({ ...cur, branchId: e.target.value }));
                }}
              >
                <option value="">
                  {branches.data?.length === 1 ? branches.data[0].code : "Tất cả chi nhánh"}
                </option>
                {branches.data?.length !== 1 &&
                  branches.data?.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.code} · {b.name}
                    </option>
                  ))}
              </PageFilterSelect>
            </PageFilterField>
            <PageFilterField label="Trạng thái" htmlFor="complaint-status">
              <PageFilterSelect
                id="complaint-status"
                value={complaintFilters.status}
                onChange={(e) => {
                  setComplaintPage(1);
                  setComplaintFilters((cur) => ({ ...cur, status: e.target.value }));
                }}
              >
                <option value="">Tất cả trạng thái</option>
                <option value="OPEN">Chờ xử lý</option>
                <option value="RESOLVED">Đã giải quyết</option>
                <option value="REJECTED">Đã từ chối</option>
              </PageFilterSelect>
            </PageFilterField>
            <div className="page-filter-actions">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={complaints.loading}
                onClick={complaints.reload}
              >
                Tải lại
              </button>
            </div>
          </PageFilter>

          <section className="card p-0 overflow-hidden">
            <InventoryError message={complaints.error} retry={complaints.reload} />
            <DataTable
              loading={complaints.loading}
              pagination={!complaints.error}
              serverPagination={{ page: complaintPage, total: complaintTotal, onPageChange: setComplaintPage }}
              pageSize={PAGE_SIZE}
              columns={complaintColumns}
              data={complaintRows}
              rowKey={(row) => row.id}
              caption="Danh sách khiếu nại đơn hàng"
              emptyMessage={
                complaints.error
                  ? "Chưa tải được danh sách khiếu nại."
                  : "Chưa có khiếu nại nào trong phạm vi lọc."
              }
            />
          </section>
        </>
      )}

      {activeTab === "refunds" && (
        <>
          <section className="card p-4 border-l-4 border-[var(--info)]">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="flex-1 min-w-[260px]">
                <h2 className="text-sm font-bold text-[var(--heading-color)]">
                  Xử lý hoàn tiền cho đơn mới phát sinh sự cố
                </h2>
                <p className="text-xs text-[var(--muted)] mt-0.5">
                  Mặc định bảng bên dưới chỉ liệt kê các đơn đã hoàn tiền (tránh trùng lặp với mục Hóa đơn). Để tạo hoàn tiền mới cho 1 đơn cụ thể, hãy nhập đúng mã đơn hoặc SĐT khách để tra cứu nhanh.
                </p>
              </div>
              <form
                className="flex flex-wrap items-end gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  setRefundPage(1);
                  setLookupQuery(lookupInput.trim());
                }}
              >
                <div>
                  <label className="form-label" htmlFor="refund-order-lookup">
                    Tra cứu đơn để hoàn tiền
                  </label>
                  <input
                    id="refund-order-lookup"
                    type="search"
                    className="form-input min-w-[220px]"
                    placeholder="Nhập mã đơn (VD: MW-...) hoặc SĐT"
                    value={lookupInput}
                    onChange={(e) => setLookupInput(e.target.value)}
                  />
                </div>
                <button type="submit" className="btn btn-primary">
                  Tìm đơn hoàn trả
                </button>
                {lookupQuery && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      setLookupInput("");
                      setLookupQuery("");
                      setRefundPage(1);
                    }}
                  >
                    Quay về DS hoàn tiền
                  </button>
                )}
              </form>
            </div>
          </section>

          <PageFilter label="Lọc đơn hoàn tiền">
            <PageFilterField label="Loại hoàn tiền" htmlFor="refund-type-filter">
              <PageFilterSelect
                id="refund-type-filter"
                disabled={!!lookupQuery}
                value={refundStatus}
                onChange={(e) => {
                  setRefundPage(1);
                  setRefundStatus(e.target.value as "REFUNDED" | "PARTIALLY_REFUNDED");
                }}
              >
                <option value="REFUNDED">{orderPaymentStatuses.REFUNDED}</option>
                <option value="PARTIALLY_REFUNDED">{orderPaymentStatuses.PARTIALLY_REFUNDED}</option>
              </PageFilterSelect>
            </PageFilterField>
            <PageFilterField label="Chi nhánh" htmlFor="refund-branch-filter">
              <PageFilterSelect
                id="refund-branch-filter"
                disabled={!branches.data?.length || branches.data.length === 1}
                value={refundBranchId}
                onChange={(e) => {
                  setRefundPage(1);
                  setRefundBranchId(e.target.value);
                }}
              >
                <option value="">
                  {branches.data?.length === 1 ? branches.data[0].code : "Tất cả chi nhánh"}
                </option>
                {branches.data?.length !== 1 &&
                  branches.data?.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.code} · {b.name}
                    </option>
                  ))}
              </PageFilterSelect>
            </PageFilterField>
            <div className="page-filter-actions">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={refundOrders.loading}
                onClick={refundOrders.reload}
              >
                Tải lại
              </button>
            </div>
          </PageFilter>

          <section className="card sales-return-table p-0 overflow-hidden">
            <InventoryError message={refundOrders.error} retry={refundOrders.reload} />
            <DataTable
              stackOnMobile
              loading={refundOrders.loading}
              pagination={!refundOrders.error}
              serverPagination={{ page: refundPage, total: refundTotal, onPageChange: setRefundPage }}
              pageSize={PAGE_SIZE}
              columns={refundColumns}
              data={refundOrders.data?.data}
              rowKey={(row) => row.id}
              caption={
                lookupQuery
                  ? `Kết quả tra cứu đơn hoàn tiền cho "${lookupQuery}"`
                  : "Danh sách đơn hoàn tiền"
              }
              emptyMessage={
                refundOrders.error
                  ? "Chưa tải được danh sách hoàn tiền."
                  : lookupQuery
                    ? `Không tìm thấy đơn nào khớp "${lookupQuery}".`
                    : "Chưa có đơn hàng nào ở trạng thái hoàn tiền."
              }
            />
          </section>
        </>
      )}

      {responding && (
        <Modal
          isOpen
          title={`Xử lý khiếu nại · Đơn ${responding.order.code}`}
          onClose={() => !submittingRespond && setResponding(null)}
        >
          <form className="space-y-4" onSubmit={submitComplaintResponse}>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 text-xs space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[var(--heading-color)]">
                  {responding.customer.name || "Khách hàng"} · {responding.customer.phone || "—"}
                </span>
                <Badge variant={COMPLAINT_STATUS_META[responding.status].variant}>
                  {COMPLAINT_STATUS_META[responding.status].label}
                </Badge>
              </div>
              <div className="text-[var(--muted)]">
                Chi nhánh: {responding.branch.code} · {responding.branch.name} · Phân loại:{" "}
                {CATEGORY_LABEL[responding.category] ?? responding.category}
              </div>
              <p className="text-sm text-[var(--text)] pt-1">{responding.content}</p>
            </div>

            {responding.status === "OPEN" ? (
              <fieldset className="space-y-3" disabled={submittingRespond}>
                <div>
                  <label className="form-label" htmlFor="respond-status">
                    Kết quả xử lý *
                  </label>
                  <select
                    id="respond-status"
                    className="form-input form-select"
                    value={respondStatus}
                    onChange={(e) => setRespondStatus(e.target.value as "RESOLVED" | "REJECTED")}
                  >
                    <option value="RESOLVED">Đã giải quyết (chấp nhận hỗ trợ / bồi hoàn)</option>
                    <option value="REJECTED">Từ chối khiếu nại</option>
                  </select>
                </div>
                <div>
                  <label className="form-label" htmlFor="respond-text">
                    Nội dung phản hồi khách hàng *
                  </label>
                  <textarea
                    id="respond-text"
                    className="form-input"
                    rows={4}
                    maxLength={2000}
                    required
                    placeholder="Ghi rõ hướng xử lý (đã đổi món / hoàn tiền / liên hệ xin lỗi khách hàng...)"
                    value={respondText}
                    onChange={(e) => setRespondText(e.target.value)}
                  />
                </div>
                {respondError && (
                  <p role="alert" className="text-xs text-[var(--danger)]">
                    {respondError}
                  </p>
                )}
              </fieldset>
            ) : (
              <div className="rounded-xl border border-[var(--border)] p-3 text-xs space-y-1">
                <div className="font-semibold text-[var(--heading-color)]">Nội dung phản hồi đã gửi</div>
                <p className="text-sm text-[var(--text)]">{responding.response || "—"}</p>
                <div className="text-[var(--muted)] pt-1">
                  {responding.respondedBy ? `Người xử lý: ${responding.respondedBy.fullName}` : ""}
                  {responding.respondedAt ? ` · Lúc ${formatDateTime(responding.respondedAt)}` : ""}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              {canReadPayments && (
                <button
                  type="button"
                  className="btn btn-secondary mr-auto"
                  onClick={() => {
                    const orderId = responding.order.id;
                    setResponding(null);
                    setSelectedOrderId(orderId);
                  }}
                >
                  Kiểm tra &amp; hoàn tiền đơn
                </button>
              )}
              <button
                type="button"
                className="btn btn-secondary"
                disabled={submittingRespond}
                onClick={() => setResponding(null)}
              >
                Đóng
              </button>
              {responding.status === "OPEN" && (
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={submittingRespond || !respondText.trim()}
                >
                  {submittingRespond ? "Đang gửi..." : "Gửi phản hồi"}
                </button>
              )}
            </div>
          </form>
        </Modal>
      )}

      {selectedOrderId && canReadPayments && (
        <RefundDetails
          key={selectedOrderId}
          id={selectedOrderId}
          close={() => setSelectedOrderId("")}
          refresh={refreshAll}
        />
      )}
      {detailRefundOrder && (
        <DetailModal
          isOpen
          title={`Tóm tắt đơn ${detailRefundOrder.code}`}
          subtitle={`${detailRefundOrder.branch.code} · ${detailRefundOrder.branch.name}`}
          onClose={() => setDetailRefundOrder(null)}
          footer={
            <div className="flex justify-end gap-2">
              <button type="button" className="btn btn-secondary" onClick={() => setDetailRefundOrder(null)}>Đóng</button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const code = detailRefundOrder.code;
                  setDetailRefundOrder(null);
                  navigate(orderBillPath(code));
                }}
              >
                Xem Bill
              </button>
            </div>
          }
        >
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <div><dt className="text-xs text-[var(--muted)]">Khách hàng</dt><dd className="font-semibold">{detailRefundOrder.customerName || detailRefundOrder.recipientName || "Khách vãng lai"}</dd></div>
            <div><dt className="text-xs text-[var(--muted)]">Số điện thoại</dt><dd className="font-mono">{detailRefundOrder.customerPhone || "—"}</dd></div>
            <div><dt className="text-xs text-[var(--muted)]">Kênh bán</dt><dd>{orderChannels[detailRefundOrder.channel]}</dd></div>
            <div><dt className="text-xs text-[var(--muted)]">Thời gian tạo</dt><dd>{formatDateTime(detailRefundOrder.createdAt)}</dd></div>
            <div><dt className="text-xs text-[var(--muted)]">Trạng thái đơn</dt><dd>{orderStatuses[detailRefundOrder.status]}</dd></div>
            <div><dt className="text-xs text-[var(--muted)]">Thanh toán</dt><dd><Badge variant={paymentVariants[detailRefundOrder.paymentStatus]}>{orderPaymentStatuses[detailRefundOrder.paymentStatus]}</Badge></dd></div>
            <div className="sm:col-span-2"><dt className="text-xs text-[var(--muted)]">Tổng tiền</dt><dd className="text-base font-bold text-[var(--primary)]">{formatCurrency(detailRefundOrder.totalVnd)}</dd></div>
          </dl>
        </DetailModal>
      )}
    </div>
  );
}
