import { useState } from "react";
import Badge from "../../components/common/Badge";
import Modal from "../../components/common/Modal";
import { useToast } from "../../components/common/useToast";
import { ApiError } from "../../utils/backend-auth";
import { canOperate, writeOperation } from "../shared/operations-api";
import { fieldText, submitForm } from "../shared/operations-ui";
import { workflowStatuses, type WorkflowRecord, type WorkflowStatus } from "./catalog-workflow-api";
import { InventoryError, SaveButtons, useInventorySave } from "./inventory-ui";

export function WorkflowBadge({ status }: { status: WorkflowStatus }) {
  const variant = status === "APPROVED" ? "success" : status === "PENDING_APPROVAL" ? "warning" : status === "REJECTED" ? "danger" : "gray";
  return <Badge variant={variant}>{workflowStatuses[status]}</Badge>;
}

const actionLabels = {
  submit: "Gửi duyệt", withdraw: "Rút yêu cầu", approve: "Duyệt", reject: "Từ chối", apply: "Áp dụng", delete: "Xóa bản nháp",
} as const;
type Action = keyof typeof actionLabels;

export default function CatalogWorkflow({ base, record, removeRejected = false, onChanged }: {
  base: string; record: WorkflowRecord; removeRejected?: boolean; onChanged: (deleted: boolean) => void;
}) {
  const manage = canOperate("catalog.manage");
  const approve = canOperate("catalog.approve");
  const [action, setAction] = useState<Action>();
  const [stale, setStale] = useState(false);
  const { saving, error, run } = useInventorySave();
  const toast = useToast();
  const available: Action[] = [];
  if (manage && record.status === "DRAFT") available.push("submit", "delete");
  if (manage && approve && record.status === "DRAFT") available.push("apply");
  if (manage && record.status === "PENDING_APPROVAL") available.push("withdraw");
  if (approve && record.status === "PENDING_APPROVAL") available.push("approve", "reject");
  if (manage && removeRejected && record.status === "REJECTED") available.push("delete");
  const label = action === "delete" && record.status === "REJECTED" ? "Xóa bản bị từ chối" : action ? actionLabels[action] : "";

  const closeModal = () => {
    setAction(undefined);
    setStale(false);
  };
  return <>
    <div className="flex flex-wrap gap-2">{available.map((value) => (
      <button key={value} type="button" className="btn btn-secondary btn-sm" onClick={() => { setStale(false); setAction(value); }}>
        {value === "delete" && record.status === "REJECTED" ? "Xóa bản bị từ chối" : actionLabels[value]}
      </button>
    ))}</div>
    {action && <Modal isOpen title={label} onClose={() => { if (!saving) closeModal(); }}>
      <form className="space-y-4" onSubmit={submitForm((form) => {
        if (stale) return;
        void run(async () => {
          const path = `${base}/${record.id}`;
          if (action === "delete") await writeOperation(path, "DELETE");
          else {
            const note = fieldText(form, "note");
            const body = action === "approve" || action === "reject" ? { note } :
              action === "apply" ? { lockVersion: record.lockVersion, note } : { lockVersion: record.lockVersion };
            await writeOperation(`${path}/${action}`, "POST", body);
          }
          toast.success("Đã cập nhật trạng thái.");
          setAction(undefined);
          onChanged(action === "delete");
        }, (failure) => {
          if (failure instanceof ApiError && failure.status === 409) setStale(true);
        });
      })}>
        <p className="text-sm">Bản ghi <strong>{record.code}</strong></p>
        {(["approve", "reject", "apply"] as Action[]).includes(action) && <label className="form-label">
          {action === "reject" ? "Lý do từ chối" : "Ghi chú"}
          <input className="form-input" name="note" required={action === "reject"} pattern={action === "reject" ? ".*\\S.*" : undefined} maxLength={1000} disabled={saving || stale} />
        </label>}
        <InventoryError message={error} />
        {stale
          ? <button className="btn btn-secondary" type="button" onClick={() => { closeModal(); onChanged(false); }}>Tải bản mới nhất</button>
          : <SaveButtons busy={saving} label={label} onCancel={closeModal} />}
      </form>
    </Modal>}
  </>;
}
