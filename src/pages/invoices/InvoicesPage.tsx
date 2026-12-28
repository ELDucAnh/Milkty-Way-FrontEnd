import PageFilter, { PageFilterField, PageFilterSelect } from "../../components/common/PageFilter";
import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import DatePicker from "../../components/common/DatePicker";
import RowActions from "../../components/common/RowActions";
import { DetailModal } from "../../components/shared/ui-kit";
import { isBranchScoped, isCashier, scopedBranch } from "../../utils/auth";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { listInvoices } from "./invoice-api";
import { listManagedBranches, listScopedBranches } from "../inventory/inventory-api";
import { canOperate } from "../shared/operations-api";
import { InventoryError, useInventoryQuery } from "../inventory/inventory-ui";
import { reportError } from "../reports/report-api";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import Badge from "../../components/common/Badge";
import OrderLookup from "../sales/OrderLookup";
import StatCard from "../../components/common/StatCard";
import { formatCurrency } from "../shared/formatters";

const menuItem = "w-full rounded-lg px-2.5 py-2 text-left hover:bg-[var(--background)] disabled:opacity-50";

export default function InvoicesPage() {
  const [params] = useSearchParams();
  if (params.get("issued") === "1") return <InvoiceHistory />;
  return <OrderLookup />;
}

function InvoiceHistory() {
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [selectedBranch, setSelectedBranch] = useState(scopedBranch() ?? "");
  const [selectedStatus, setSelectedStatus] = useState("");
  const [page, setPage] = useState(1);
  const [params, setParams] = useSearchParams();
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  const [q, setQ] = useState("");

  function updateDateParam(key: "from" | "to", value: string) {
    const next = new URLSearchParams(params);
    next.set("issued", "1");
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  }

  useEffect(() => {
    const timer = setTimeout(() => setQ(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);
  useEffect(() => setPage(1), [search, from, to, selectedBranch, selectedStatus]);

  const canManageBranches = canOperate("branches.manage");
  const loadBranches = useCallback(() => canManageBranches ? listManagedBranches() : listScopedBranches(), [canManageBranches]);
  const branches = useInventoryQuery(loadBranches);
  const branchId = branches.data?.find(b => b.code === selectedBranch)?.id;
  const invalidRange = !!from && !!to && from > to;
  const ready = !invalidRange && (!selectedBranch || !!branchId);
  const query = useInventoryQuery(useCallback(async () => ready
    ? listInvoices({ branchId: branchId ?? "", q, from, to }) : [],
  [ready, branchId, q, from, to]), reportError);
  const reload = query.reload;
  const loading = query.loading || q !== search.trim() || (!!selectedBranch && branches.loading);
  const branchOptions = branches.data ?? [];

  const scopedInvoices = useMemo(() => (loading ? [] : query.data ?? []), [loading, query.data]);
  const [detailInvoice, setDetailInvoice] = useState<(typeof scopedInvoices)[number] | null>(null);

  const invoiceStats = useMemo(() => {
    const totalVal = scopedInvoices.reduce((s, i) => s + i.total, 0);
    const paidVal = scopedInvoices.reduce((s, i) => s + i.paid, 0);
    const refundedVal = scopedInvoices.reduce((s, i) => s + (i.refundedAmount ?? 0), 0);
    return { totalVal, paidVal, refundedVal };
  }, [scopedInvoices]);

  const filteredInvoices = useMemo(() => (
    scopedInvoices.filter((item) => !selectedStatus || item.status === selectedStatus)
  ), [scopedInvoices, selectedStatus]);
  const invoiceUrl = (id: string) => `/invoices/${encodeURIComponent(id)}`;
  const pageSize = 10;
  const totalPages = Math.max(1, Math.ceil(filteredInvoices.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pagedInvoices = useMemo(
    () => filteredInvoices.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    [filteredInvoices, currentPage],
  );

  return (
    <div className="space-y-6">
      <div className="page-header">
        <div>
          <ManagementBreadcrumb />
          <h1 className="page-title">Hóa Đơn Đã Phát Hành</h1>
          <p className="page-subtitle">Danh sách hóa đơn chứng từ đã phát hành trên hệ thống.</p>
        </div>
        <div className="page-header-actions">
          <Link className="btn btn-secondary" to="/invoices">Tra cứu đơn hàng</Link>
        </div>
      </div>

      {!isCashier() && ready && !loading && !!query.data && <section aria-label="Thống kê hóa đơn">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 mb-6">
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
            label="Thực Thu Sau Hoàn"
            value={formatCurrency(invoiceStats.paidVal)}
            subLabel="Đã trừ các khoản hoàn tiền"
            tone="primary"
            icon={
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M22 11.08V12a10 10 0 11-5.93-9.14" />
                <polyline points="22 4 12 14.01 9 11.01" />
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

      <InventoryError message={branches.error || query.error} retry={() => { branches.reload(); reload(); }} />
      {invalidRange && <p role="alert">Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.</p>}
      {selectedBranch && branches.data && !branchId && <p role="alert">Chi nhánh ngoài phạm vi truy cập.</p>}
      <PageFilter
        onClear={() => {
          setSearch("");
          setSelectedBranch(scopedBranch() ?? "");
          setSelectedStatus("");
          const next = new URLSearchParams();
          next.set("issued", "1");
          setParams(next, { replace: true });
        }}
      >
        <PageFilterField label="Tìm kiếm" htmlFor="invoice-search">
          <input id="invoice-search"
            type="text"
            className="form-input"
            maxLength={60}
            placeholder="Tìm mã hóa đơn, mã đơn, người mua, SĐT..."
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
        <PageFilterField label="Trạng thái" htmlFor="invoice-status">
          <PageFilterSelect
            id="invoice-status"
            aria-label="Lọc theo trạng thái"
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
          >
            <option value="">Tất Cả Trạng Thái</option>
            <option value="Đã Thanh Toán">Đã Thanh Toán</option>
            <option value="Hoàn Một Phần / Đã Điều Chỉnh">Hoàn Một Phần / Đã Điều Chỉnh</option>
            <option value="Đã Hoàn Tiền">Đã Hoàn Tiền</option>
            <option value="Đã hủy">Đã hủy</option>
          </PageFilterSelect>
        </PageFilterField>
        <PageFilterField label="Từ ngày" htmlFor="invoice-from">
          <DatePicker id="invoice-from" value={from} max={to || undefined} onChange={(e) => updateDateParam("from", e.target.value)} />
        </PageFilterField>
        <PageFilterField label="Đến ngày" htmlFor="invoice-to">
          <DatePicker id="invoice-to" value={to} min={from || undefined} onChange={(e) => updateDateParam("to", e.target.value)} />
        </PageFilterField>
      </PageFilter>

      <section aria-label="Bảng danh sách hóa đơn">
        <div className="card p-0 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Mã Hóa Đơn</th>
                  <th>Khách Hàng</th>
                  <th>Chi Nhánh</th>
                  <th className="text-right">Tổng / Thực Thu</th>
                  <th>Trạng Thái</th>
                  <th className="text-center w-20">Thao Tác</th>
                </tr>
              </thead>
              <tbody>
                {pagedInvoices.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-8 text-[var(--muted)]">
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
                        <div className="text-[11px] text-[var(--muted)]">{inv.orderId} · {inv.date}</div>
                      </td>
                      <td>
                        <div className="font-semibold text-[13px] text-[var(--text)]">{inv.customerName}</div>
                        <div className="text-[11px] text-[var(--muted)]">{inv.customerPhone}</div>
                      </td>
                      <td className="text-[13px] text-[var(--text)]">{inv.branch}</td>
                      <td className="text-right text-[13px]">
                        <div className="font-bold text-[var(--text)]">{inv.total.toLocaleString("vi-VN")} đ</div>
                        <div className="text-[11px] font-semibold text-[var(--primary)]">
                          Thực thu: {inv.paid.toLocaleString("vi-VN")} đ
                        </div>
                      </td>
                      <td>
                        <Badge variant={inv.statusVariant}>{inv.status}</Badge>
                      </td>
                      <td className="text-center">
                        <RowActions
                          label={`Thao tác ${inv.id}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent hover:border-[var(--border)] hover:bg-[var(--background)] text-[var(--muted)] font-bold"
                        >
                          <button type="button" className={menuItem} onClick={() => setDetailInvoice(inv)}>Xem tóm tắt</button>
                          <button type="button" className={`${menuItem} text-[var(--primary)]`} onClick={() => navigate(invoiceUrl(inv.id))}>
                            Mở hóa đơn / In
                          </button>
                        </RowActions>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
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
              {(() => {
                const nums = totalPages <= 5
                  ? Array.from({ length: totalPages }, (_, i) => i + 1)
                  : [1, Math.max(2, Math.min(currentPage - 1, totalPages - 3)), Math.max(3, Math.min(currentPage, totalPages - 2)), Math.max(4, Math.min(currentPage + 1, totalPages - 1)), totalPages].filter((v, i, arr) => arr.indexOf(v) === i).sort((a, b) => a - b);
                return nums.map((pNum, idx) => (
                  <Fragment key={pNum}>
                    {idx > 0 && pNum > nums[idx - 1] + 1 && <span className="px-1 text-[var(--muted)]" aria-hidden="true">…</span>}
                    <button
                      type="button"
                      className={`btn btn-sm ${pNum === currentPage ? "btn-primary" : "btn-secondary"}`}
                      onClick={() => setPage(pNum)}
                    >
                      {pNum}
                    </button>
                  </Fragment>
                ));
              })()}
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

      {detailInvoice && (
        <DetailModal
          isOpen
          title={`Tóm tắt hóa đơn ${detailInvoice.id}`}
          subtitle={`Mã đơn gốc: ${detailInvoice.orderId} · ${detailInvoice.branch}`}
          onClose={() => setDetailInvoice(null)}
          footer={
            <div className="flex justify-end gap-2">
              <button type="button" className="btn btn-secondary" onClick={() => setDetailInvoice(null)}>Đóng</button>
              <button type="button" className="btn btn-primary" onClick={() => { const id = detailInvoice.id; setDetailInvoice(null); navigate(invoiceUrl(id)); }}>
                Mở hóa đơn / In
              </button>
            </div>
          }
        >
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <div><dt className="text-xs text-[var(--muted)]">Khách hàng</dt><dd className="font-semibold">{detailInvoice.customerName}</dd></div>
            <div><dt className="text-xs text-[var(--muted)]">Số điện thoại / Hạng</dt><dd>{detailInvoice.customerPhone} · Hạng {detailInvoice.tier}</dd></div>
            <div><dt className="text-xs text-[var(--muted)]">Ngày xuất</dt><dd>{detailInvoice.date}</dd></div>
            <div><dt className="text-xs text-[var(--muted)]">Trạng thái</dt><dd><Badge variant={detailInvoice.statusVariant}>{detailInvoice.status}</Badge></dd></div>
            <div><dt className="text-xs text-[var(--muted)]">Tổng tiền hóa đơn</dt><dd className="font-semibold">{formatCurrency(detailInvoice.total)}</dd></div>
            <div><dt className="text-xs text-[var(--muted)]">Đã hoàn</dt><dd className="text-[var(--danger)]">{formatCurrency(detailInvoice.refundedAmount ?? 0)}</dd></div>
            <div className="sm:col-span-2"><dt className="text-xs text-[var(--muted)]">Thực thu sau hoàn</dt><dd className="text-base font-bold text-[var(--primary)]">{formatCurrency(detailInvoice.paid)}</dd></div>
          </dl>
        </DetailModal>
      )}
    </div>
  );
}
