import { useCallback, useState } from "react";
import Modal from "../../components/common/Modal";
import { useToast } from "../../components/common/useToast";
import { ApiError } from "../../utils/backend-auth";
import { promotionError, type Promotion } from "./promotions-api";
import { InventoryError, SaveButtons, useInventoryQuery, useInventorySave } from "../inventory/inventory-ui";
import { formatCurrency } from "../shared/formatters";
import { operationPage, writeOperation } from "../shared/operations-api";
import { operationDate, OperationsPager, submitForm } from "../shared/operations-ui";

const actions = {
  history: { label: "Lịch sử lượt dùng", filter: "" },
  delete: { label: "Xóa nháp", filter: "DRAFT" },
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

type ActionsProps = { programs: Promotion[]; reload: () => void; disabled: boolean };

export default function PromotionActions({ programs, reload, disabled }: ActionsProps) {
  const [action, setAction] = useState<Action>();
  return <>
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Khuyến mãi">
      {(Object.keys(actions) as Action[]).map(key =>
        <button key={key} type="button" className="btn btn-secondary btn-sm" disabled={disabled} onClick={() => setAction(key)}>
          {actions[key].label}
        </button>)}
    </div>
    {action && <ActionDialog action={action} close={() => setAction(undefined)} programs={programs} reload={reload} />}
  </>;
}

export function ActionDialog({ action, close, programs, reload, initialId = "" }: {
  action: Action; close: () => void; programs: Promotion[]; reload: () => void; initialId?: string;
}) {
  const { label, filter } = actions[action];
  const options = programs.filter(row => !filter || filter.split(",").includes(row.effectiveStatus));
  const [id, setId] = useState(initialId);
  const [reason, setReason] = useState("");
  const { saving, run } = useInventorySave();
  const toast = useToast();
  const selected = options.find(item => item.id === id);
  const ending = action === "end";
  const valid = selected && (!ending || reason.trim().length >= 3);

  function select(value: string) {
    setId(value);
    setReason("");
  }

  function confirm() {
    if (!selected || !valid || action === "history") return;
    const { id, lockVersion, code } = selected;
    void run(async () => {
      if (ending) {
        await writeOperation(`/promotions/${id}/end`, "POST", { lockVersion, reason: reason.trim() });
      } else {
        await writeOperation(`/promotions/${id}?lockVersion=${lockVersion}`, "DELETE");
      }
      toast.success(ending ? `Đã kết thúc ${code}.` : `Đã xóa bản nháp ${code}.`);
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
      {action === "history" ? selected && <History key={id} id={id} /> :
        <form className="space-y-4" onSubmit={submitForm(confirm)}>
          {selected && <>
            <p className="text-sm">{ending
              ? `Chương trình ${selected.code} sẽ kết thúc ngay và không thể kích hoạt lại.`
              : `Bản nháp ${selected.code} sẽ bị xóa và không thể khôi phục.`}</p>
            {ending && <label className="form-label">Lý do kết thúc
              <textarea className="form-input" required minLength={3} maxLength={500} disabled={saving}
                value={reason} onChange={event => setReason(event.target.value)} />
            </label>}
          </>}
          <SaveButtons busy={saving} disabled={!valid} label={ending ? "Xác nhận kết thúc" : "Xác nhận xóa"} onCancel={close} />
        </form>}
    </div>
  </Modal>;
}

function History({ id }: { id: string }) {
  const [page, setPage] = useState(1);
  const load = useCallback(() => operationPage<Redemption>(`/promotions/${id}/redemptions`, page), [id, page]);
  const query = useInventoryQuery(load);
  if (query.loading) return <p role="status">Đang tải lịch sử…</p>;
  if (!query.data) return <InventoryError message={query.error} retry={query.reload} />;
  return <>
    {!query.data.data.length && <p>Chưa có lượt dùng.</p>}
    <ul className="space-y-3 text-sm">
      {query.data.data.map(item => <li key={item.id}>
        <strong>{item.order.code}</strong> · {item.branch.code} · {formatCurrency(item.discountVnd)}
        <p>Đã áp dụng · {operationDate(item.createdAt)}</p>
        {item.status === "RELEASED" && <p>Đã hoàn lượt{item.releasedAt && ` · ${operationDate(item.releasedAt)}`}</p>}
      </li>)}
    </ul>
    {query.data.meta && <OperationsPager page={page} total={query.data.meta.total} onChange={setPage} />}
  </>;
}
