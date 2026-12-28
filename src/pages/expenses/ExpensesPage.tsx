import PageFilter, { PageFilterField, PageFilterSelect } from "../../components/common/PageFilter";
import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import RowActions from "../../components/common/RowActions";
import { Fragment, useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import StatCard from "../../components/common/StatCard";
import Badge from "../../components/common/Badge";
import DatePicker from "../../components/common/DatePicker";
import type { BadgeVariant } from "../../components/common/Badge";
import Modal from "../../components/common/Modal";
import { DetailModal } from "../../components/shared/ui-kit";
import { useToast } from "../../components/common/useToast";
import { ApiError, getBackendBranchId, getBackendStaff } from "../../utils/backend-auth";
import { useInventoryQuery } from "../inventory/inventory-ui";
import { canOperate, operationPageSize } from "../shared/operations-api";
import { formatCurrency, formatNumber } from "../shared/formatters";
import { queryString, reportError, vietnamToday } from "../reports/report-api";
import { reportBranches, ReportStatus, useCsvExport } from "../reports/report-ui";
import { actions, categories, listExpenses, processExpense, saveExpense, statuses, type Action, type Expense } from "./expense-api";
import { AttachmentDownload, AttachmentInput } from "../../components/shared/PrivateAttachment";
import { privateFileError, withPrivateUpload } from "../shared/private-files-api";

const variants: Record<Expense["status"], BadgeVariant> = {
  APPROVED: "success", PENDING: "warning", REJECTED: "danger", VOIDED: "danger",
};

function inferExpenseCategory(reason: string, fallback: Expense["category"] = "SUPPLIES"): Expense["category"] {
  const normalized = reason.trim().toLocaleLowerCase("vi-VN");
  if (/mặt bằng|thuê nhà|thuê quán|phí dịch vụ tòa nhà|\brent\b/.test(normalized)) return "RENT";
  if (/lương|thưởng|phụ cấp|payroll/.test(normalized)) return "PAYROLL";
  if (/tiền điện|tiền nước|nước làm đá|điện nước|internet|wifi|utilities/.test(normalized)) return "UTILITIES";
  if (/bảo trì|sửa chữa|sửa máy|tủ đông|tủ lạnh|máy ép|máy pha|maintenance/.test(normalized)) return "MAINTENANCE";
  if (/hủy|cận date|hết hạn|hỏng|waste/.test(normalized)) return "WASTE";
  if (/mua |ly |nắp|ống hút|túi |bao bì|rửa chén|vật tư|văn phòng phẩm|supplies/.test(normalized)) return "SUPPLIES";
  return fallback;
}

function splitExpenseReason(exp: Pick<Expense, "category" | "description">) {
  const idx = exp.description.indexOf(" — ");
  if (idx > 0) {
    return {
      reason: exp.description.slice(0, idx).trim(),
      detail: exp.description.slice(idx + 3).trim(),
      explicit: true,
    };
  }
  return {
    reason: categories[exp.category],
    detail: exp.description,
    explicit: false,
  };
}

function expensePages(page: number, last: number) {
  if (last <= 5) return Array.from({ length: last }, (_, i) => i + 1);
  const middle = Math.max(3, Math.min(page, last - 2));
  return [1, middle - 1, middle, middle + 1, last];
}

const menuItem = "w-full rounded-lg px-2.5 py-2 text-left hover:bg-[var(--background)]";

export default function ExpensesPage() {
  const toast = useToast();
  const scope = getBackendBranchId();
  const staffId = getBackendStaff()?.id;
  const canApprove = canOperate("expenses.approve");
  const canCreate = canOperate("expenses.create");
  const canUseFiles = canOperate("files.use");
  const { exporting, exportCsv } = useCsvExport();
  const branches = useInventoryQuery(reportBranches);
  const branchList = branches.data ?? [];
  const [search, setSearch] = useState("");
  const [q, setQuery] = useState("");
  const [filters, setFilters] = useState({ branchId: scope ?? "", category: "", status: "", from: "", to: "" });
  const [page, setPage] = useState(1);
  function filter(change: Partial<typeof filters>) {
    setFilters(prev => ({ ...prev, ...change }));
    setPage(1);
  }
  useEffect(() => {
    if (search.trim() === q) return;
    const timer = window.setTimeout(() => { setQuery(search.trim()); setPage(1); }, 300);
    return () => window.clearTimeout(timer);
  }, [search, q]);
  const invalidPeriod = !!filters.to && filters.from > filters.to;
  const query = queryString({ ...filters, q });
  const load = useCallback(async () => invalidPeriod ? null : listExpenses(query, page), [invalidPeriod, query, page]);
  const expenses = useInventoryQuery(load, reportError);
  const filteredExpenses = expenses.data?.data ?? [];
  const summary = expenses.data?.meta?.summary;
  const total = summary?.totalVnd ?? 0;
  const rent = summary?.byCategory.RENT ?? 0;
  const offset = (page - 1) * operationPageSize;
  const totalPages = Math.ceil((summary?.count ?? 0) / operationPageSize);
  useEffect(() => {
    if (summary && page > 1 && page > totalPages) setPage(Math.max(1, totalPages));
  }, [summary, page, totalPages]);

  const [editor, setEditor] = useState<Expense | "new" | null>(null);
  const editing = editor === "new" ? null : editor;
  const [attachment, setAttachment] = useState<File | null>(null);
  const [removeAttachment, setRemoveAttachment] = useState(false);
  const [review, setReview] = useState<{ item: Expense; action: Action } | null>(null);
  const [detail, setDetail] = useState<Expense | null>(null);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);

  function rowActions(exp: Expense) {
    const pending = exp.status === "PENDING";
    const canReview = pending && canApprove;
    const canEdit = pending && canCreate && (getBackendStaff()?.role === "ADMIN" || exp.createdBy?.id === staffId);
    const canVoid = exp.status === "APPROVED" && canApprove;
    return (
      <RowActions label={`Thao tác ${exp.code}`}
        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent hover:border-[var(--border)] hover:bg-[var(--background)] text-[var(--muted)] font-bold">
        <button type="button" className={menuItem} onClick={() => setDetail(exp)}>Xem chi tiết</button>
        {canReview && <>
          <button type="button" className={`${menuItem} text-[var(--primary)]`} onClick={() => setReview({ item: exp, action: "approve" })}>Duyệt chi</button>
          <button type="button" className={menuItem} onClick={() => setReview({ item: exp, action: "reject" })}>Từ chối</button>
        </>}
        {canEdit && <>
          <button type="button" className={menuItem} onClick={() => setEditor(exp)}>Sửa</button>
          <button type="button" className={`${menuItem} text-[var(--danger)]`} onClick={() => setReview({ item: exp, action: "delete" })}>Xóa</button>
        </>}
        {canVoid && <button type="button" className={`${menuItem} text-[var(--danger)]`} onClick={() => setReview({ item: exp, action: "void" })}>Hủy phiếu</button>}
      </RowActions>
    );
  }

  function close() {
    if (saving.current) return;
    setEditor(null);
    setReview(null);
    setAttachment(null);
    setRemoveAttachment(false);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current) return;
    const fields = new FormData(event.currentTarget);
    const value = (key: string) => String(fields.get(key) ?? "").trim();
    if (editor && value("reason").length < 3) return toast.warning("Nhập lý do chi ít nhất 3 ký tự.");
    if (review && ["void", "reject"].includes(review.action) && value("comment").length < 3) {
      return toast.warning("Nhập lý do ít nhất 3 ký tự.");
    }
    saving.current = true;
    setBusy(true);
    let writingExpense = !!review;
    try {
      if (review) {
        await processExpense(review.item, review.action, value("comment"));
        toast.success(`${actions[review.action]} thành công · ${review.item.code}`);
      } else if (editor) {
        const reasonText = value("reason");
        const detailText = value("description");
        const editingSplit = editing ? splitExpenseReason(editing) : null;
        const combinedDescription =
          editing && editingSplit && !editingSplit.explicit && reasonText === editingSplit.reason && detailText === editing.description
            ? editing.description
            : (detailText ? `${reasonText} — ${detailText}` : reasonText).slice(0, 500);
        const inferredCategory =
          editing && editingSplit && reasonText === editingSplit.reason
            ? editing.category
            : inferExpenseCategory(reasonText, editing?.category ?? "SUPPLIES");
        const saved = await withPrivateUpload(canUseFiles ? attachment : null, "EXPENSE", id => {
          writingExpense = true;
          return saveExpense(scope || value("branchId"), {
            category: inferredCategory, amountVnd: Number(value("amount")),
            expenseDate: value("date"), description: combinedDescription,
            attachmentFileId: id ?? (canUseFiles && removeAttachment ? null : undefined),
            attachmentName: id || editing?.attachmentFileId ? undefined : value("attachment") || null,
          }, editing);
        });
        toast.success(`${saved.code} · ${statuses[saved.status]}`);
        if (!editing) setPage(1);
      }
    } catch (error) {
      // POST /expenses has no idempotency key. Reconcile before the user tries again.
      const fileMessage = privateFileError(error);
      if (!writingExpense || fileMessage) {
        toast.warning(fileMessage ?? "Chưa tải lên được chứng từ. Vui lòng thử lại.");
        return;
      }
      const uncertain = !(error instanceof ApiError) || error.status === 408 || error.status >= 500;
      toast.warning(uncertain
        ? "Chưa xác nhận được kết quả. Hãy kiểm tra lại sổ chi phí trước khi thực hiện lại."
        : reportError(error));
      if (error instanceof ApiError && [400, 422].includes(error.status)) return;
    } finally {
      saving.current = false;
      setBusy(false);
    }
    close();
    expenses.reload();
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="page-header">
        <div>
          <ManagementBreadcrumb />
          <h1 className="page-title">Sổ Theo Dõi Chi Phí Vận Hành</h1>
          <p className="page-subtitle">
            Theo dõi và kiểm soát chi phí vận hành, mặt bằng và chi phí định kỳ toàn hệ thống.
          </p>
        </div>
        <div className="page-header-actions">
          <button
            type="button"
            className="btn btn-secondary"
            disabled={exporting || !expenses.data || q !== search.trim()}
            onClick={() => exportCsv("expenses", { ...filters, q })}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="17 8 12 3 7 8" />
              <line x1="12" y1="3" x2="12" y2="15" />
            </svg>
            Xuất CSV
          </button>
          {canCreate && <button type="button" className="btn btn-primary" disabled={!branchList.length} onClick={() => setEditor("new")}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            Lập Phiếu Chi
          </button>}
        </div>
      </div>

      {/* Stats Grid */}
      <section aria-label="Thống kê chi phí">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
          <StatCard
            label="Tổng Chi Đã Duyệt"
              value={summary ? formatCurrency(total) : "—"}
              subLabel={summary ? [
                `${summary.count} phiếu trong bộ lọc`,
                summary.pendingTotalVnd != null && `Chờ duyệt ${formatCurrency(summary.pendingTotalVnd)}`,
              ].filter(Boolean).join(" · ") : "—"}
            tone="danger"
            icon={
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="1" y="4" width="22" height="16" rx="2" ry="2" />
                <line x1="1" y1="10" x2="23" y2="10" />
              </svg>
            }
          />
          <StatCard
            label="Tiền Thuê Mặt Bằng"
              value={summary ? formatCurrency(rent) : "—"}
              subLabel={summary ? `Chiếm ${total ? formatNumber(rent * 100 / total, 1) : 0}% tổng chi` : "—"}
            tone="info"
            icon={
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
                <polyline points="9 22 9 12 15 12 15 22" />
              </svg>
            }
          />
          <StatCard
            label="Lương Nhân Sự Ca"
              value={summary ? formatCurrency(summary.byCategory.PAYROLL) : "—"}
            subLabel="Thu ngân, Barista & Quản lý"
            tone="primary"
            icon={
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <path d="M23 21v-2a4 4 0 00-3-3.87" />
                <path d="M16 3.13a4 4 0 010 7.75" />
              </svg>
            }
          />
          <StatCard
            label="Điện Nước & Hủy Hàng"
              value={summary ? formatCurrency(summary.byCategory.UTILITIES + summary.byCategory.WASTE) : "—"}
            subLabel="Máy đá, tủ đông & hủy cận date"
            tone="warning"
            icon={
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <line x1="12" y1="1" x2="12" y2="23" />
                <path d="M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6" />
              </svg>
            }
          />
        </div>
      </section>

      {/* Filter Bar */}
      <PageFilter className="expense-filters">
        <PageFilterField label="Tìm kiếm" htmlFor="expense-search">
          <input id="expense-search"
            type="text"
            className="form-input"
            placeholder="Tìm kiếm mã phiếu chi, nội dung chi..."
            maxLength={100}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </PageFilterField>
        <PageFilterField label="Chi nhánh" htmlFor="expense-filter-branch">
          <PageFilterSelect
            id="expense-filter-branch"
            aria-label="Lọc theo chi nhánh"
            value={filters.branchId}
            disabled={!!scope}
            onChange={(e) => filter({ branchId: e.target.value })}
          >
            {!scope && <option value="">Tất cả Chi Nhánh</option>}
            {branchList.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code} — {b.name}
              </option>
            ))}
          </PageFilterSelect>
        </PageFilterField>
        <PageFilterField label="Danh mục chi" htmlFor="expense-category">
          <PageFilterSelect id="expense-category"
            aria-label="Lọc danh mục chi"
            value={filters.category}
            onChange={(e) => filter({ category: e.target.value })}
          >
            <option value="">Tất cả danh mục chi</option>
            <option value="RENT">Tiền thuê mặt bằng</option>
            <option value="PAYROLL">Lương &amp; Thưởng ca Barista</option>
            <option value="UTILITIES">Tiền điện &amp; Nước làm đá</option>
            <option value="MAINTENANCE">Bảo trì máy dập nắp &amp; tủ lạnh</option>
            <option value="WASTE">Hủy nguyên liệu cận date</option>
            <option value="SUPPLIES">Vật tư quầy &amp; Bao bì</option>
          </PageFilterSelect>
        </PageFilterField>
        <PageFilterField label="Trạng thái" htmlFor="expense-status">
          <PageFilterSelect id="expense-status" aria-label="Trạng thái phiếu chi"
            value={filters.status} onChange={e => filter({ status: e.target.value })}>
            <option value="">Tất cả trạng thái</option>
            {Object.entries(statuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </PageFilterSelect>
        </PageFilterField>
        <PageFilterField label="Từ ngày" htmlFor="expense-from">
          <DatePicker id="expense-from" wrapperClassName="w-auto" aria-label="Từ ngày" min="2026-01-01" max={filters.to || vietnamToday()}
            value={filters.from} onChange={e => filter({ from: e.target.value })} />
        </PageFilterField>
        <PageFilterField label="Đến ngày" htmlFor="expense-to">
          <DatePicker id="expense-to" wrapperClassName="w-auto" aria-label="Đến ngày" min={filters.from || "2026-01-01"} max={vietnamToday()}
            value={filters.to} onChange={e => filter({ to: e.target.value })} />
        </PageFilterField>
      </PageFilter>
      {invalidPeriod && <p role="alert">Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.</p>}
      <ReportStatus queries={[branches, expenses]} />

      {/* Expense Table */}
      <section aria-label="Bảng sổ chi phí">
        <div className="card p-0 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Mã phiếu &amp; Ngày</th>
                  <th>Chi nhánh</th>
                  <th>Lý do chi</th>
                  <th className="text-right">Số tiền chi</th>
                  <th>Trạng thái</th>
                  <th className="!text-center whitespace-nowrap">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {filteredExpenses.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-8 text-[var(--muted)]">
                      {expenses.data && "Không tìm thấy khoản chi phù hợp."}
                    </td>
                  </tr>
                ) : (
                  filteredExpenses.map((exp) => {
                    const parsed = splitExpenseReason(exp);
                    return (
                    <tr key={exp.id}>
                      <td>
                        <button
                          type="button"
                          className="font-mono font-bold text-[var(--primary)] hover:underline"
                          onClick={() => setDetail(exp)}
                        >
                          {exp.code}
                        </button>
                        <div className="text-xs text-[var(--muted)]">{exp.expenseDate.split("-").reverse().join("/")}</div>
                      </td>
                      <td>
                        <div className="font-medium text-[var(--text)]">{exp.branch.code} — {exp.branch.name}</div>
                        <div className="text-xs text-[var(--muted)]">{exp.createdBy?.name || "—"}</div>
                      </td>
                      <td className="max-w-xs">
                        <div className="font-medium text-[var(--text)] truncate">{parsed.reason}</div>
                        <div className="text-xs text-[var(--muted)] truncate">{categories[exp.category]}</div>
                      </td>
                      <td className="text-right font-bold text-[var(--danger)] tabular-nums">
                        {exp.amountVnd.toLocaleString("vi-VN")} ₫
                      </td>
                      <td>
                        <Badge variant={variants[exp.status]}>{statuses[exp.status]}</Badge>
                      </td>
                      <td className="text-center">{rowActions(exp)}</td>
                    </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <div className="table-footer">
            <div className="table-footer-info">
              {summary && (summary.count === 0 ? "Không có khoản chi nào phù hợp"
                : `Hiển thị ${offset + 1}–${offset + filteredExpenses.length} / ${summary.count} khoản chi`)}
            </div>
            {totalPages > 1 && <nav className="pagination max-sm:gap-1" aria-label="Phân trang chi phí">
              <button type="button" className="page-btn" aria-label="Trang trước" disabled={page === 1} onClick={() => setPage(page - 1)}>‹</button>
              {expensePages(page, totalPages).map((number, index, pages) => (
                <Fragment key={number}>
                  {index > 0 && number > pages[index - 1] + 1 && <span aria-hidden="true">…</span>}
                  <button type="button" className={`page-btn ${page === number ? "active" : ""}`}
                    aria-label={`Trang ${number}`} aria-current={page === number ? "page" : undefined}
                    onClick={() => setPage(number)}>{number}</button>
                </Fragment>
              ))}
              <button type="button" className="page-btn" aria-label="Trang sau" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>›</button>
            </nav>}
          </div>
        </div>
      </section>

      {/* Modal Lập Phiếu Chi Mới */}
      <Modal
        open={!!editor}
        onClose={close}
        title={editing ? "Sửa phiếu chi " + editing.code : "Lập Phiếu Chi Vận Hành Mới"}
        footer={
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={close}>
              Hủy
            </button>
            <button type="submit" form="expense-form" className="btn btn-primary" disabled={busy}>
              {editing ? "Lưu thay đổi" : "Xác Nhận Lập Phiếu"}
            </button>
          </div>
        }
      >
        <form id="expense-form" key={editing?.id ?? String(editor)} onSubmit={submit} className="space-y-4">
          <div>
            <label className="form-label" htmlFor="expense-branch">
              Chi Nhánh Áp Dụng <span className="text-red-500">*</span>
            </label>
            <select
              id="expense-branch"
              className="form-input form-select"
              name="branchId" required disabled={!!editing || !!scope}
              defaultValue={editing?.branch.id || filters.branchId || branchList[0]?.id}
            >
              {branchList.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code} — {b.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="form-label" htmlFor="expense-reason">
              Lý Do Chi <span className="text-red-500">*</span>
            </label>
            <input
              id="expense-reason"
              type="text"
              className="form-input"
              name="reason"
              required
              minLength={3}
              maxLength={160}
              placeholder="Ví dụ: Tiền điện nước, Sửa máy pha, Mua ly nắp..."
              defaultValue={editing ? splitExpenseReason(editing).reason : ""}
            />
          </div>
          <div>
            <label className="form-label" htmlFor="expense-amount">
              Số Tiền Chi (VNĐ) <span className="text-red-500">*</span>
            </label>
            <input
              id="expense-amount"
              type="number"
              className="form-input"
              placeholder="Ví dụ: 1500000"
              name="amount" min={1000} max={10000000000} step={1}
              defaultValue={editing?.amountVnd}
              required
            />
          </div>
          <div>
            <label className="form-label" htmlFor="expense-date">Ngày Chi *</label>
            <DatePicker id="expense-date" name="date" required
              min="2026-01-01" max={vietnamToday()} defaultValue={editing?.expenseDate || vietnamToday()} />
          </div>
          <div>
            <label className="form-label" htmlFor="expense-desc">
              Diễn Giải Chi Tiết
            </label>
            <textarea
              id="expense-desc"
              className="form-input"
              rows={3}
              placeholder="Nhập ghi chú, chi tiết nội dung chi (không bắt buộc nếu lý do đã rõ)..."
              name="description" maxLength={330}
              defaultValue={editing ? (splitExpenseReason(editing).explicit ? splitExpenseReason(editing).detail : editing.description) : ""}
            />
          </div>
          <div>
            {editing?.attachmentFileId ? <div className="mb-2 space-y-1">
              <p className="text-sm break-all">
                {attachment ? "Sẽ thay chứng từ khi lưu." : removeAttachment ? "Sẽ gỡ chứng từ khi lưu." : editing.attachmentName || editing.attachment?.name}
              </p>
              {canUseFiles && <div className="flex flex-wrap gap-2">
                <AttachmentDownload id={editing.attachmentFileId} label="Tải chứng từ hiện tại" name={editing.code} />
                {!attachment && <button type="button" className="btn btn-secondary btn-sm" disabled={busy}
                  onClick={() => setRemoveAttachment(!removeAttachment)}>
                  {removeAttachment ? "Giữ chứng từ" : "Gỡ chứng từ"}
                </button>}
              </div>}
            </div> : !attachment && <>
              <label className="form-label" htmlFor="expense-attachment">Tên chứng từ</label>
              <input id="expense-attachment" name="attachment" className="form-input" maxLength={200}
                placeholder="Chỉ lưu tên tệp" defaultValue={editing?.attachmentName ?? ""} />
            </>}
            {canUseFiles && <AttachmentInput label={editing?.attachmentFileId ? "Thay chứng từ" : "Tệp chứng từ"}
              file={attachment} disabled={busy} onChange={file => {
                setAttachment(file);
                if (file) setRemoveAttachment(false);
              }} />}
          </div>
        </form>
      </Modal>
      {detail && (() => {
        const parsed = splitExpenseReason(detail);
        return (
          <DetailModal
            isOpen
            onClose={() => setDetail(null)}
            title={`Chi tiết phiếu chi · ${detail.code}`}
            subtitle={`${detail.branch.code} — ${detail.branch.name} · ${detail.expenseDate.split("-").reverse().join("/")}`}
            badge={<Badge variant={variants[detail.status]}>{statuses[detail.status]}</Badge>}
            size="md"
            footer={<div className="flex justify-end gap-2">
              <button type="button" className="btn btn-secondary" onClick={() => setDetail(null)}>Đóng</button>
            </div>}
          >
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-xs text-[var(--muted)]">Danh mục</dt>
                <dd className="font-medium">{categories[detail.category]}</dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--muted)]">Số tiền chi</dt>
                <dd className="font-bold text-[var(--danger)] tabular-nums">{formatCurrency(detail.amountVnd)}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-[var(--muted)]">Lý do chi</dt>
                <dd className="font-medium">{parsed.reason}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-[var(--muted)]">Diễn giải nội dung</dt>
                <dd className="whitespace-pre-wrap">{parsed.detail || "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--muted)]">Người lập</dt>
                <dd className="font-medium">{detail.createdBy?.name || "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--muted)]">Người phê duyệt</dt>
                <dd className="font-medium">{detail.reviewedBy?.name || "—"}</dd>
              </div>
              {detail.reviewNote && (
                <div className="sm:col-span-2">
                  <dt className="text-xs text-[var(--muted)]">Ghi chú phê duyệt</dt>
                  <dd>{detail.reviewNote}</dd>
                </div>
              )}
              {detail.voidReason && (
                <div className="sm:col-span-2">
                  <dt className="text-xs text-[var(--muted)]">Hủy phiếu</dt>
                  <dd>{detail.voidedBy?.name ? `${detail.voidedBy.name} · ` : ""}{detail.voidReason}</dd>
                </div>
              )}
              <div className="sm:col-span-2">
                <dt className="text-xs text-[var(--muted)]">Chứng từ đính kèm</dt>
                <dd className="space-y-1.5">
                  <div>{detail.attachmentName || detail.attachment?.name || "Chưa có chứng từ"}</div>
                  {canUseFiles && detail.attachmentFileId && (
                    <AttachmentDownload id={detail.attachmentFileId} label="Tải chứng từ" name={detail.code} />
                  )}
                </dd>
              </div>
            </dl>
          </DetailModal>
        );
      })()}
      {review && <Modal open onClose={close} title={actions[review.action] + " · " + review.item.code}
        footer={<div className="flex justify-end gap-2">
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={close}>Quay lại</button>
          <button type="submit" form="expense-review" className="btn btn-primary" disabled={busy}>Xác nhận</button>
        </div>}>
        <form id="expense-review" onSubmit={submit} className="space-y-4">
          <p>{review.item.branch.code} · {review.item.description} · {formatCurrency(review.item.amountVnd)}</p>
          {review.action !== "delete" && <div>
            <label className="form-label" htmlFor="expense-comment">{review.action === "approve" ? "Ghi chú" : "Lý do *"}</label>
            <textarea className="form-input" name="comment" id="expense-comment" maxLength={500}
              required={review.action !== "approve"} minLength={review.action === "approve" ? 0 : 3} />
          </div>}
        </form>
      </Modal>}
    </div>
  );
}

