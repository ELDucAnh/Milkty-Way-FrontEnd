import PageFilter, { PageFilterField } from "../../components/common/PageFilter";
import { useCallback, useState } from "react";
import Modal from "../../components/common/Modal";
import { useToast } from "../../components/common/useToast";
import { ApiError } from "../../utils/backend-auth";
import { promotionError, type Promotion } from "./promotions-api";
import { InventoryError, SaveButtons, useInventoryQuery, useInventorySave } from "../inventory/inventory-ui";
import { formatCurrency } from "../shared/formatters";
import { allOperationRows, operationPage, operationPageSize, writeOperation } from "../shared/operations-api";
import { fieldText, operationDate, OperationsPager, submitForm } from "../shared/operations-ui";

const actions = {
  history: { label: "Lịch sử lượt dùng", filter: "" },
  end: { label: "Kết thúc vĩnh viễn", filter: "ACTIVE,SCHEDULED" },
};
type Action = keyof typeof actions;
type Redemption = {
  id: string;
  status: "APPLIED" | "RELEASED";
  order: { code: string };
  branch: { code: string };
  discountVnd: number;
  createdAt: string;
  releasedAt: string | null;
};

type Branch = { id: string; code: string; name: string };
type ActionsProps = { programs: Promotion[]; branches: Branch[]; reload: () => void; disabled: boolean };

export default function PromotionActions({ programs, branches, reload, disabled }: ActionsProps) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="btn btn-secondary btn-sm" disabled={disabled} onClick={() => setOpen(true)}>
      {actions.history.label}
    </button>
    {open && <ActionDialog action="history" close={() => setOpen(false)} programs={programs} branches={branches} reload={reload} />}
  </>;
}

export function ActionDialog({ action, close, programs, branches = [], reload, initialId = "" }: {
  action: Action; close: () => void; programs: Promotion[]; branches?: Branch[]; reload: () => void; initialId?: string;
}) {
  const { label, filter } = actions[action];
  const options = programs.filter(row => !filter || filter.split(",").includes(row.effectiveStatus));
  const [id, setId] = useState(initialId);
  const [reason, setReason] = useState("");
  const { saving, run } = useInventorySave();
  const toast = useToast();
  const selected = options.find(item => item.id === id);
  const valid = selected && reason.trim().length >= 3;

  function select(value: string) {
    setId(value);
    setReason("");
  }

  function confirm() {
    if (!selected || !valid || action === "history") return;
    const { id, lockVersion, code } = selected;
    void run(async () => {
      await writeOperation(`/promotions/${id}/end`, "POST", { lockVersion, reason: reason.trim() });
      toast.success(`Đã kết thúc ${code}.`);
      reload();
      close();
    }, failure => {
      if (failure instanceof ApiError && (failure.status === 409 || failure.status === 404)) {
        select("");
        reload();
        toast.error("Chương trình đã thay đổi hoặc bị xóa. Vui lòng kiểm tra và chọn lại.");
      } else {
        toast.error(promotionError(failure));
      }
    });
  }

  return <Modal isOpen title={label} onClose={() => { if (!saving) close(); }} size={action === "history" ? "lg" : "md"}>
    <div className="space-y-4">
      <label className="form-label">Chương trình
        <select className="form-input form-select" value={id} onChange={event => select(event.target.value)}
          disabled={saving || !options.length}>
          <option value="">{options.length === 0
            ? "Không có chương trình phù hợp" : "Chọn chương trình"}</option>
          {options.map(item => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}
        </select>
      </label>
      {action === "history" ? selected && <History key={id} id={id} branches={branches} /> :
        <form className="space-y-4" onSubmit={submitForm(confirm)}>
          {selected && <>
            <p className="text-sm">Chương trình {selected.code} sẽ kết thúc ngay và không thể kích hoạt lại.</p>
            <label className="form-label">Lý do kết thúc
              <textarea className="form-input" required minLength={3} maxLength={500} disabled={saving}
                value={reason} onChange={event => setReason(event.target.value)} />
            </label>
          </>}
          <SaveButtons busy={saving} disabled={!valid} label="Xác nhận kết thúc" onCancel={close} />
        </form>}
    </div>
  </Modal>;
}

const emptyFilters = { code: "", status: "", branchId: "", from: "", to: "" };

function History({ id, branches }: { id: string; branches: Branch[] }) {
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState(emptyFilters);
  const [fromDate, setFromDate] = useState("");
  const remotePage = filters.code ? 1 : page;
  const load = useCallback(async () => {
    const path = `/promotions/${id}/redemptions`;
    const { code, ...params } = filters;
    if (!code) {
      const { data, meta } = await operationPage<Redemption>(path, remotePage, params);
      return { rows: data, total: meta?.total ?? data.length };
    }
    // The API only filters by branch, status and business date. Search the entire filtered set.
    const rows = await allOperationRows<Redemption>((index, size) => operationPage(path, index, params, size));
    const matches = rows.filter(item => item.order.code.toUpperCase().includes(code));
    return { rows: matches, total: matches.length };
  }, [id, filters, remotePage]);
  const query = useInventoryQuery(load);
  const offset = (page - 1) * operationPageSize;
  const rows = filters.code ? query.data?.rows.slice(offset, offset + operationPageSize) : query.data?.rows;

  function apply(next: typeof emptyFilters) {
    setPage(1);
    setFilters(next);
  }

  return <>
    <PageFilter label="Bộ lọc lịch sử sử dụng" onReset={() => { setFromDate(""); apply(emptyFilters); }}
      onSubmit={submitForm(form => apply({
        code: fieldText(form, "code").toUpperCase(), status: fieldText(form, "status"),
        branchId: fieldText(form, "branchId"), from: fieldText(form, "from"), to: fieldText(form, "to"),
      }))}>
      <PageFilterField label="Mã đơn" htmlFor="redemption-code">
        <input className="form-input" id="redemption-code" name="code" type="search" placeholder="Tìm theo mã đơn" />
      </PageFilterField>
      <PageFilterField label="Chi nhánh" htmlFor="redemption-branchId">
        <select className="form-input form-select" id="redemption-branchId" name="branchId">
          <option value="">Tất cả chi nhánh</option>
          {branches.map(branch => <option key={branch.id} value={branch.id}>{branch.code} · {branch.name}</option>)}
        </select>
      </PageFilterField>
      <PageFilterField label="Trạng thái" htmlFor="redemption-status">
        <select className="form-input form-select" id="redemption-status" name="status">
          <option value="">Tất cả trạng thái</option>
          <option value="APPLIED">Đã áp dụng</option>
          <option value="RELEASED">Đã hoàn lượt</option>
        </select>
      </PageFilterField>
      <PageFilterField label="Từ ngày" htmlFor="redemption-from">
        <input className="form-input" id="redemption-from" name="from" type="date" onChange={event => setFromDate(event.target.value)} />
      </PageFilterField>
      <PageFilterField label="Đến ngày" htmlFor="redemption-to">
        <input className="form-input" id="redemption-to" name="to" type="date" min={fromDate} />
      </PageFilterField>
    </PageFilter>
    {query.loading ? <p role="status">Đang tải lịch sử…</p> :
      !query.data ? <InventoryError message={query.error} retry={query.reload} /> : <>
        {!rows?.length && <p>{Object.values(filters).some(Boolean) ? "Không có lượt dùng phù hợp." : "Chưa có lượt dùng."}</p>}
        <ul className="space-y-3 text-sm">
          {rows?.map(item => <li key={item.id}>
            <strong>Mã đơn: {item.order.code}</strong> · {item.branch.code} · {formatCurrency(item.discountVnd)}
            <p>Đã áp dụng · {operationDate(item.createdAt)}</p>
            {item.status === "RELEASED" && <p>Đã hoàn lượt{item.releasedAt && ` · ${operationDate(item.releasedAt)}`}</p>}
          </li>)}
        </ul>
        <OperationsPager page={page} total={query.data.total} onChange={setPage} />
      </>}
  </>;
}
