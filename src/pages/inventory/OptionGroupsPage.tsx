import { useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import Badge from "../../components/common/Badge";
import Modal from "../../components/common/Modal";
import { useToast } from "../../components/common/useToast";
import { can } from "../../utils/auth";
import {
  createOptionGroup, createOptionValue, listOptionGroups, updateOptionGroup, updateOptionValue,
  type OptionGroup, type OptionValue,
} from "./inventory-api";
import { InventoryError, InventoryHeader, SaveButtons, useInventoryQuery, useInventorySave } from "./inventory-ui";

const groupKinds: Record<OptionGroup["kind"], string> = {
  SUGAR_LEVEL: "Đường",
  ICE_LEVEL: "Đá",
  TOPPING: "Topping",
  OTHER: "Khác",
};

type Editor =
  | { type: "group"; group?: OptionGroup }
  | { type: "value"; group: OptionGroup; value?: OptionValue };

function OptionEditor({ editor, onClose, onSaved }: { editor: Editor; onClose: () => void; onSaved: () => void }) {
  const { saving, error, run } = useInventorySave();
  const editingGroup = editor.type === "group";
  const record = editingGroup ? editor.group : editor.value;
  const [kind, setKind] = useState<OptionGroup["kind"]>(editor.group?.kind ?? "TOPPING");
  const [selectionMode, setSelectionMode] = useState<OptionGroup["selectionMode"]>(editor.group?.selectionMode ?? "MULTIPLE");
  const usesFactor = kind === "SUGAR_LEVEL" || kind === "ICE_LEVEL";
  const title = `${record ? "Sửa" : "Thêm"} ${editingGroup ? "nhóm tùy chọn" : "giá trị tùy chọn"}`;
  const close = () => { if (!saving) onClose(); };

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const code = String(form.get("code")).toUpperCase();
    const fields = { name: String(form.get("name")).trim(), sortOrder: Number(form.get("sortOrder")) };
    const factorInput = String(form.get("recipeFactor") ?? "").replace(",", ".");
    const recipeFactor = usesFactor && factorInput ? factorInput : null;
    const save = (action: () => Promise<OptionGroup>) => run(async () => {
      await action();
      onSaved();
    });

    if (!record) {
      if (editor.type === "group") {
        void save(() => createOptionGroup({ ...fields, code, kind, selectionMode: usesFactor ? "SINGLE" : selectionMode }));
      } else {
        void save(() => createOptionValue(editor.group.id, { ...fields, code, ...(recipeFactor === null ? {} : { recipeFactor }) }));
      }
      return;
    }

    const isActive = form.has("isActive");
    const changes = {
      ...(fields.name !== record.name ? { name: fields.name } : {}),
      ...(fields.sortOrder !== record.sortOrder ? { sortOrder: fields.sortOrder } : {}),
      ...(isActive !== record.isActive ? { isActive } : {}),
      ...(editor.type === "value" && usesFactor && recipeFactor !== editor.value?.recipeFactor ? { recipeFactor } : {}),
    };
    if (!Object.keys(changes).length) {
      onClose();
      return;
    }
    void save(() => editor.type === "group" ? updateOptionGroup(record.id, changes) : updateOptionValue(record.id, changes));
  }

  return (
    <Modal isOpen title={title} onClose={close}>
      <form className="space-y-4" onSubmit={submit}>
        <fieldset className="space-y-4" disabled={saving}>
          {editor.type === "value" && <p className="text-sm">Nhóm <strong>{editor.group.name}</strong></p>}
          <label className="form-label block">
            Mã
            <input className="form-input" name="code" required maxLength={40} readOnly={!!record}
              defaultValue={record?.code} pattern={editingGroup ? "[A-Za-z][A-Za-z0-9_]*" : "[A-Za-z0-9_]+"}
              title={editingGroup ? "Bắt đầu bằng chữ cái, dùng chữ cái, số và dấu gạch dưới." : "Dùng chữ cái, số và dấu gạch dưới."} />
          </label>
          <label className="form-label block">
            Tên
            <input className="form-input" name="name" required maxLength={120} pattern=".*\S.*" defaultValue={record?.name} />
          </label>
          {editingGroup && (
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="form-label">
                Loại nhóm
                <select className="form-input" value={kind} disabled={!!record}
                  onChange={(event) => setKind(event.target.value as OptionGroup["kind"])}>
                  {Object.entries(groupKinds).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </label>
              <label className="form-label">
                Kiểu chọn
                <select className="form-input" value={usesFactor ? "SINGLE" : selectionMode} disabled={!!record || usesFactor}
                  onChange={(event) => setSelectionMode(event.target.value as OptionGroup["selectionMode"])}>
                  <option value="SINGLE">Chọn một</option>
                  <option value="MULTIPLE">Chọn nhiều</option>
                </select>
              </label>
            </div>
          )}
          <label className="form-label block">
            Thứ tự hiển thị
            <input className="form-input" name="sortOrder" type="number" min={0} max={100000} step={1}
              required defaultValue={record?.sortOrder ?? 0} />
          </label>
          {editor.type === "value" && usesFactor && (
            <label className="form-label block">
              Hệ số định lượng
              <input className="form-input" name="recipeFactor" inputMode="decimal" pattern="[0-9]([.,][0-9]{1,3})?"
                title="Nhập một chữ số và tối đa ba chữ số thập phân." placeholder="1.000"
                defaultValue={editor.value?.recipeFactor ?? ""} />
            </label>
          )}
          {record && <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="isActive" defaultChecked={record.isActive} /> Đang dùng
          </label>}
        </fieldset>
        <InventoryError message={error} />
        <SaveButtons busy={saving} label="Lưu" onCancel={close} />
      </form>
    </Modal>
  );
}

function OptionGroups() {
  const { data: groups, loading, error, reload } = useInventoryQuery(listOptionGroups);
  const [editor, setEditor] = useState<Editor>();
  const toast = useToast();

  return (
    <div>
      <InventoryHeader title="Quản lý nhóm tùy chọn" parent>
        <div className="page-header-actions">
          <button type="button" className="btn btn-primary" onClick={() => setEditor({ type: "group" })}>Thêm nhóm</button>
        </div>
      </InventoryHeader>
      <InventoryError message={error} retry={reload} />
      {loading && <p role="status">Đang tải nhóm tùy chọn…</p>}
      {groups?.length === 0 && <p className="card">Chưa có nhóm tùy chọn.</p>}
      <div className="space-y-4">
        {groups?.map((group) => (
          <section className="card" key={group.id} aria-label={group.name}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-bold break-words">{group.name}</h2>
                  <Badge variant={group.isActive ? "success" : "gray"}>{group.isActive ? "Đang dùng" : "Ngừng dùng"}</Badge>
                </div>
                <p className="text-sm text-[var(--muted)] mt-1">
                  {group.code} · {groupKinds[group.kind]} · {group.selectionMode === "SINGLE" ? "Chọn một" : "Chọn nhiều"}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditor({ type: "group", group })}>Sửa nhóm</button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditor({ type: "value", group })}>Thêm giá trị</button>
              </div>
            </div>
            {group.values.length ? (
              <ul className="mt-3 divide-y divide-[var(--border)] border-t border-[var(--border)]">
                {group.values.map((value) => (
                  <li key={value.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <div className="min-w-0">
                      <p className="font-semibold break-words">{value.name}</p>
                      <p className="text-sm text-[var(--muted)]">
                        {value.code} · {value.isActive ? "Đang dùng" : "Ngừng dùng"}
                        {value.recipeFactor !== null && ` · Hệ số ${value.recipeFactor}`}
                      </p>
                    </div>
                    <button type="button" className="btn btn-secondary btn-sm" aria-label={`Sửa giá trị ${value.name}`}
                      onClick={() => setEditor({ type: "value", group, value })}>Sửa giá trị</button>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-3 text-sm text-[var(--muted)]">Chưa có giá trị tùy chọn.</p>}
          </section>
        ))}
      </div>
      {editor && <OptionEditor editor={editor} onClose={() => setEditor(undefined)} onSaved={() => {
        setEditor(undefined);
        reload();
        toast.success("Đã lưu tùy chọn.");
      }} />}
    </div>
  );
}

export default function OptionGroupsPage() {
  return can("product.manage") ? <OptionGroups /> : <Navigate to="/profile" replace />;
}
