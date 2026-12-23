import PageFilter, { PageFilterField, PageFilterSelect } from "../../components/common/PageFilter";
import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import { RETURNS_CHANGED } from "../shared/sales-returns-store";
import { isBranchScoped, isCashier, scopedBranch } from "../../utils/auth";
import { useCallback, useEffect, useMemo, useState } from "react";
import { listInvoices } from "./invoice-api";
import { listScopedBranches } from "../inventory/inventory-api";
import { InventoryError, useInventoryQuery } from "../inventory/inventory-ui";
import { reportError } from "../reports/report-api";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import Badge from "../../components/common/Badge";
import OrderLookup from "../sales/OrderLookup";
import StatCard from "../../components/common/StatCard";
import { formatCurrency } from "../shared/formatters";
import { loadInvoices, type InvoiceRecord } from "../shared/sales-orders-store";

export default function InvoicesPage() {
  const [params] = useSearchParams();
  if (params.get("issued") === "1") return <InvoiceHistory key="issued" issued />;
  return params.get("history") === "1" ? <InvoiceHistory key="local" issued={false} /> : <OrderLookup />;
}

function InvoiceHistory({ issued }: { issued: boolean }) {
  const navigate = useNavigate();

  const [invoiceLoadError, setInvoiceLoadError] = useState("");
  const [localInvoices, setInvoices] = useState<InvoiceRecord[]>([]);

  useEffect(() => {
    if (issued) return;
    function refreshInvoices() {
      try {
        setInvoices(loadInvoices());
        setInvoiceLoadError("");
      } catch (error) {
        setInvoiceLoadError(
          error instanceof Error ? error.message : "Không đọc được hóa đơn.",
        );
      }
    }

    refreshInvoices();
    window.addEventListener("focus", refreshInvoices);
    window.addEventListener("storage", refreshInvoices);
    window.addEventListener(RETURNS_CHANGED, refreshInvoices);

    return () => {
      window.removeEventListener("focus", refreshInvoices);
      window.removeEventListener("storage", refreshInvoices);
      window.removeEventListener(RETURNS_CHANGED, refreshInvoices);
    };
  }, [issued]);
  const [search, setSearch] = useState("");
  const [selectedBranch, setSelectedBranch] = useState(scopedBranch() ?? "");
  const [selectedType, setSelectedType] = useState("");
  const [selectedStatus, setSelectedStatus] = useState("");
  const [page, setPage] = useState(1);
  const [params] = useSearchParams();
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  const [q, setQ] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setQ(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);
  useEffect(() => setPage(1), [search, from, to, selectedBranch, selectedStatus, selectedType]);

  const branches = useInventoryQuery(useCallback(async () => issued ? listScopedBranches() : [], [issued]));
  const branchId = branches.data?.find(b => b.code === selectedBranch)?.id;
  const invalidRange = !!from && !!to && from > to;
  const ready = issued && !invalidRange && (!selectedBranch || !!branchId);
  const query = useInventoryQuery(useCallback(async () => ready
    ? listInvoices({ branchId: branchId ?? "", q, from, to }) : [],
  [ready, branchId, q, from, to]), reportError);
  const reload = query.reload;
  useEffect(() => {
    if (!issued) return;
    window.addEventListener("focus", reload);
    return () => window.removeEventListener("focus", reload);
  }, [issued, reload]);
  const loading = issued && (query.loading || q !== search.trim() || (!!selectedBranch && branches.loading));
  const branchOptions = useMemo(() => {
    if (issued) return branches.data ?? [];
    const scope = scopedBranch();
    const names = new Map<string, string>();
    for (const row of localInvoices) {
      const [code, ...name] = row.branch.split(/\s+[-·]\s+/);
      if (code && (!scope || code === scope)) names.set(code, name.join(" - "));
    }
    return Array.from(names, ([code, name]) => ({ code, name }));
  }, [issued, branches.data, localInvoices]);

  const scopedInvoices = useMemo(() => {
    if (issued) return loading ? [] : query.data ?? [];
    const branchScope = scopedBranch();
    return localInvoices.filter((item) => !branchScope || item.branch.split(/\s+[-·]\s+/)[0] === branchScope);
  }, [issued, loading, query.data, localInvoices]);

  const invoiceStats = useMemo(() => {
    const totalVal = scopedInvoices.reduce((s, i) => s + i.total, 0);
    const paidInvoices = issued ? scopedInvoices : scopedInvoices.filter((i) => i.status === "Đã Thanh Toán");
    const paidVal = paidInvoices.reduce((s, i) => s + i.paid, 0);
    const pendingB2B = issued ? [] : scopedInvoices.filter((i) => i.status !== "Đã Thanh Toán" && i.status !== "Đã Hoàn Tiền");
    const pendingVal = pendingB2B.reduce((s, i) => s + Math.max(0, i.total - i.paid), 0);
    const refundedVal = scopedInvoices.reduce((s, i) => s + (i.refundedAmount ?? 0), 0);
    const paidRatio = scopedInvoices.length ? Math.round((paidInvoices.length / scopedInvoices.length) * 100) : 0;
    return { totalVal, paidVal, pendingCount: pendingB2B.length, pendingVal, refundedVal, paidRatio };
  }, [scopedInvoices, issued]);

  const filteredInvoices = useMemo(() => {
    return scopedInvoices.filter((item) => {
      if (issued) return !selectedStatus || item.status === selectedStatus;
      const q = search.toLowerCase();
      const matchSearch =
        !q ||
        item.id.toLowerCase().includes(q) ||
        item.customerName.toLowerCase().includes(q) ||
        item.customerPhone.includes(q);

      const matchBranch = !selectedBranch || item.branch.split(/\s+[-·]\s+/)[0] === selectedBranch;
      const matchType = !selectedType || ("type" in item && item.type === selectedType);
      const matchStatus = !selectedStatus || item.status === selectedStatus;

      return matchSearch && matchBranch && matchType && matchStatus;
    });
  }, [issued, scopedInvoices, search, selectedBranch, selectedType, selectedStatus]);
  const invoiceUrl = (id: string) => `/invoices/${encodeURIComponent(id)}${issued ? "" : "?local=1"}`;
  const pageSize = 10;
  const totalPages = Math.max(1, Math.ceil(filteredInvoices.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pagedInvoices = useMemo(
    () => filteredInvoices.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    [filteredInvoices, currentPage],
  );

  return (
    <div className="space-y-6">
      {/* Tiêu đề trang */}
      <div className="page-header">
        <div>
          <ManagementBreadcrumb />
          <h1 className="page-title">Hóa Đơn &amp; Chứng Từ</h1>
          <p className="page-subtitle">
            {issued ? "Hóa đơn trên hệ thống." : "Chứng từ cũ trên máy này · Chỉ xem, không phát hành hay đồng bộ."}
          </p>
        </div>
        <div className="page-header-actions">
          <Link className="btn btn-secondary" to="/invoices">Tra cứu đơn hàng</Link>
        </div>
      </div>

      {/* Thẻ thống kê */}
      {!isCashier() && (!issued || (ready && !loading && !!query.data)) && <section aria-label="Thống kê hóa đơn">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
          <StatCard
            label="Tổng Hóa Đơn"
            value={formatCurrency(invoiceStats.totalVal)}
            subLabel={`${scopedInvoices.length} hóa đơn trong phạm vi`}
            tone="info"
            icon={
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
                <polyline points="14 2 14 8 20 8" />
                <line x1="16" y1="13" x2="8" y2="13" />
                <line x1="16" y1="17" x2="8" y2="17" />
              </svg>
            }
          />
          <StatCard
            label="Đã Thanh Toán"
            value={formatCurrency(invoiceStats.paidVal)}
            subLabel={issued ? "Thực thu sau hoàn tiền" : `${invoiceStats.paidRatio}% số hóa đơn đã thu`}
            tone="primary"
            icon={
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M22 11.08V12a10 10 0 11-5.93-9.14" />
                <polyline points="22 4 12 14.01 9 11.01" />
              </svg>
            }
          />
          <StatCard
            label="Chờ Thu / Đặt Cọc"
            value={formatCurrency(invoiceStats.pendingVal)}
            subLabel={`${invoiceStats.pendingCount} hóa đơn chờ thu`}
            tone="warning"
            icon={
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="10" />
                <polyline points="12 6 12 12 16 14" />
              </svg>
            }
          />
          <StatCard
            label="Đã Hoàn Tiền"
            value={formatCurrency(invoiceStats.refundedVal)}
            subLabel="Tổng tiền đã hoàn trả"
            tone="danger"
            icon={
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                <line x1="12" y1="9" x2="12" y2="13" />
                <line x1="12" y1="17" x2="12.01" y2="17" />
              </svg>
            }
          />
        </div>
      </section>}

      {/* Bộ lọc */}
      {issued && <InventoryError message={branches.error || query.error} retry={() => { branches.reload(); reload(); }} />}
      {issued && invalidRange && <p role="alert">Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.</p>}
      {issued && selectedBranch && branches.data && !branchId && <p role="alert">Chi nhánh ngoài phạm vi truy cập.</p>}
      {invoiceLoadError && (
        <div role="alert" className="card text-red-600">
          {invoiceLoadError}
        </div>
      )}
      <PageFilter className={issued ? undefined : "directory-filters"}>
        <PageFilterField label="Tìm kiếm" htmlFor="invoice-search">
          <input id="invoice-search"
            type="text"
            className="form-input"
            maxLength={issued ? 60 : undefined}
            placeholder="Tìm mã hóa đơn, tên khách, số điện thoại..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </PageFilterField>
        <PageFilterField label="Chi nhánh" htmlFor="invoice-branch">
          <PageFilterSelect
          id="invoice-branch"
            aria-label="Lọc theo chi nhánh"
          disabled={isBranchScoped()} value={scopedBranch() ?? selectedBranch}
          onChange={(e) => setSelectedBranch(e.target.value)}
        >
          <option value="">Toàn Chuỗi</option>
          {branchOptions.map((b) => (
            <option key={b.code} value={b.code}>
                  {b.name ? `${b.code} - ${b.name}` : b.code}
            </option>
          ))}
          </PageFilterSelect>
        </PageFilterField>
        {!issued && <PageFilterField label="Loại hóa đơn" htmlFor="invoice-type">
          <PageFilterSelect
          id="invoice-type"
          aria-label="Lọc theo loại hóa đơn"
          value={selectedType}
          onChange={(e) => setSelectedType(e.target.value)}
        >
          <option value="">Tất Cả Loại</option>
          <option value="Bán Lẻ">Bán Lẻ Tại Quầy</option>
          <option value="Giao Hàng">Giao Hàng Online</option>
          <option value="Đơn Sỉ B2B">Đơn Bán Sỉ (B2B)</option>
          <option value="Hoàn Tiền">Biên Lai Hoàn Tiền</option>
          </PageFilterSelect>
        </PageFilterField>}
        <PageFilterField label="Trạng thái" htmlFor="invoice-status">
          <PageFilterSelect
          id="invoice-status"
          aria-label="Lọc theo trạng thái"
          value={selectedStatus}
          onChange={(e) => setSelectedStatus(e.target.value)}
        >
          <option value="">Tất Cả Trạng Thái</option>
          <option value="Đã Thanh Toán">Đã Thanh Toán</option>
          {!issued && <option value="Thanh Toán 50%">Thanh Toán 50%</option>}
          {!issued && <option value="Chờ Thanh Toán">Chờ Thanh Toán</option>}
          <option value="Hoàn Một Phần / Đã Điều Chỉnh">Hoàn Một Phần / Đã Điều Chỉnh</option>
          <option value="Đã Hoàn Tiền">Đã Hoàn Tiền</option>
          </PageFilterSelect>
        </PageFilterField>
        </PageFilter>
      {/* Bảng hóa đơn */}
      <section aria-label="Bảng danh sách hóa đơn">
        <div className="card p-0 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Mã Hóa Đơn</th>
                  <th>Khách Hàng</th>
                  <th>Chi Nhánh</th>
                  <th>{issued ? "Mã đơn" : "Loại"}</th>
                  <th>Ngày Xuất</th>
                  <th>Tổng Tiền</th>
                  <th>Đã Thu</th>
                  <th>Trạng Thái</th>
                  <th>Thao Tác</th>
                </tr>
              </thead>
              <tbody>
                {pagedInvoices.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="text-center py-8 text-[var(--muted)]">
                  {loading ? "Đang tải hóa đơn…" : "Không tìm thấy hóa đơn phù hợp."}
                    </td>
                  </tr>
                ) : (
                  pagedInvoices.map((inv) => (
                    <tr key={inv.id}>
                      <td>
                        <Link
                          to={invoiceUrl(inv.id)}
                          className="font-mono font-bold text-[var(--primary)] no-underline hover:underline"
                        >
                          {inv.id}
                        </Link>
                      </td>
                      <td>
                        <div className="flex items-center gap-2">
                          <div
                            className="avatar avatar-sm text-white font-bold flex items-center justify-center rounded-full w-8 h-8 text-xs shrink-0"
                            style={{ background: "avatarBg" in inv ? inv.avatarBg : "var(--primary)" }}
                          >
                            {inv.initials}
                          </div>
                          <div>
                            <span className="text-[13px] font-semibold text-[var(--text)]">
                              {inv.customerName}
                            </span>
                            <div className="text-[11px] text-[var(--muted)]">
                              {inv.customerPhone} · Hạng {inv.tier}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="text-[13px] text-[var(--text)]">{inv.branch}</td>
                      <td>
                        {"type" in inv ? <Badge variant={inv.typeVariant}>{inv.type}</Badge> : inv.orderId}
                      </td>
                      <td className="text-xs text-[var(--muted)]">{inv.date}</td>
                      <td className="text-[13px] font-bold text-[var(--text)]">
                        {inv.total.toLocaleString("vi-VN")} đ
                        {inv.netTotal !== undefined && (
                          <div className="text-xs font-normal text-[var(--muted)]">
                            Sau điều chỉnh: {formatCurrency(inv.netTotal)}
                          </div>
                        )}

                        {"parentOrderId" in inv && inv.parentOrderId && (
                          <div className="text-xs font-normal text-[var(--muted)]">
                            Chuyển tiếp từ {inv.parentOrderId}
                          </div>
                        )}

                      </td>
                      <td className="text-[13px] font-semibold text-[var(--primary)]">
                        {inv.paid.toLocaleString("vi-VN")} đ
                      </td>
                      <td>
                        <Badge variant={inv.statusVariant}>{inv.status}</Badge>
                      </td>
                      <td>
                        <div className="flex gap-1.5">
                          <Link to={invoiceUrl(inv.id)} className="btn btn-secondary btn-sm">
                            Xem
                          </Link>
                          {!isCashier() && <button
                            type="button"
                            className="btn btn-secondary btn-icon-sm"
                            aria-label="In biên lai"
                            title="In Biên Lai"
                            onClick={() => {
                              navigate(invoiceUrl(inv.id));
                            }}
                          >
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <polyline points="6 9 6 2 18 2 18 9" />
                              <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                              <rect x="6" y="14" width="12" height="8" />
                            </svg>
                          </button>}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {/* Phân trang */}
          <div className="px-5 py-4 border-t border-[var(--border)] flex items-center justify-between flex-wrap gap-3">
            <div className="text-[13px] text-[var(--muted)]">
              {filteredInvoices.length === 0
                ? "Hiển thị 0 hóa đơn"
                : `Hiển thị ${(currentPage - 1) * pageSize + 1}–${Math.min(currentPage * pageSize, filteredInvoices.length)} trong tổng ${filteredInvoices.length} hóa đơn`}
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={currentPage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                ‹ Trước
              </button>
              {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((pNum) => (
                <button
                  key={pNum}
                  type="button"
                  className={`btn btn-sm ${pNum === currentPage ? "btn-primary" : "btn-secondary"}`}
                  onClick={() => setPage(pNum)}
                >
                  {pNum}
                </button>
              ))}
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={currentPage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Sau ›
              </button>
            </div>
          </div>
        </div>
      </section>

    </div>
  );
}

