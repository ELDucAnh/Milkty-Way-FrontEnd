import { useCallback, useState } from "react";
import DatePicker from "../../components/common/DatePicker";
import { listManagedBranches, listScopedBranches } from "../inventory/inventory-api";
import { InventoryError, useInventoryQuery } from "../inventory/inventory-ui";
import { getReceivingWindow, listWarehouses, stockError, type ReceivingSchedule as Schedule, type ReceivingWindow } from "../inventory/stock-api";
import { vietnamToday } from "../reports/report-api";
import { canOperate } from "../shared/operations-api";
import { receivingShifts } from "./receiving-schedule";

export function ReceivingWindowHint({ warehouseId, date, shift }: { warehouseId: string; date: string; shift: string }) {
  const load = useCallback(() => warehouseId && date && shift
    ? getReceivingWindow(warehouseId, date, shift) : Promise.resolve(null), [warehouseId, date, shift]);
  const query = useInventoryQuery(load, stockError);
  if (!warehouseId || !date || !shift) return null;
  if (query.error) return <InventoryError message={query.error} retry={query.reload} />;
  if (query.loading) return <p className="text-sm" role="status">Đang tải lịch nhận hàng…</p>;
  const slot = query.data;
  return <p className="text-sm text-[var(--muted)]">
    {slot?.receivingException ? "Lịch ngoại lệ · " : "Lịch nhận · "}
    {slot?.receivingWindow ? `${slot.receivingWindow.opensAt}–${slot.receivingWindow.closesAt}`
      : slot?.receivingException ? "Đóng cửa" : "Chưa có khung giờ cho kho và ca đã chọn"}
  </p>;
}

const defaultWindow = { opensAt: "08:00", closesAt: "12:00" };

export function ReceivingSchedule({ value, onChange, readOnly }: {
  value: Schedule; onChange: (value: Schedule) => void; readOnly: boolean;
}) {
  const canReadWarehouses = canOperate("inventory.read");
  const loadWarehouses = useCallback(() => (canReadWarehouses ? listWarehouses() : Promise.resolve([])), [canReadWarehouses]);
  const branches = useInventoryQuery(!readOnly && canOperate("branches.manage") ? listManagedBranches : listScopedBranches);
  const warehouses = useInventoryQuery(loadWarehouses, stockError);
  const [warehouseId, setWarehouseId] = useState("");
  const [date, setDate] = useState(vietnamToday);
  const [shift, setShift] = useState(receivingShifts[0]);
  const activeBranches = branches.data?.filter(branch => branch.isActive) ?? [];
  const branchField = (id: string, change: (id: string) => void) => <label className="form-label">Chi nhánh
    <select className="form-input form-select" value={id} onChange={event => change(event.target.value)}>
      <option value="">Chọn chi nhánh</option>
      {id && !activeBranches.some(b => b.id === id) && <option value={id}>Chi nhánh ngoài danh sách hiện hành</option>}
      {activeBranches.map(b => <option key={b.id} value={b.id}>{b.code} · {b.name}</option>)}
    </select>
  </label>;
  const shiftField = (id: string, change: (id: string) => void) => <label className="form-label">Ca nhận
    <select className="form-input form-select" value={id} onChange={event => change(event.target.value)}>
      {[...new Set([...receivingShifts, id])].map(s => <option key={s}>{s}</option>)}
    </select>
  </label>;
  const windowFields = (window: ReceivingWindow, change: (window: ReceivingWindow) => void) => <>
    <label className="form-label">Giờ mở<input type="time" className="form-input" value={window.opensAt}
      onChange={e => change({ ...window, opensAt: e.target.value })} /></label>
    <label className="form-label">Giờ đóng<input type="time" className="form-input" value={window.closesAt}
      onChange={e => change({ ...window, closesAt: e.target.value })} /></label>
  </>;
  return <details className="space-y-3 mt-4">
    <summary className="font-semibold cursor-pointer">Lịch nhận hàng theo ca</summary>
    <InventoryError message={branches.error || warehouses.error} />
    <fieldset disabled={readOnly} className="min-w-0 space-y-3">
    <h4 className="font-semibold text-sm">Lịch hằng tuần</h4>
    {value.weekly.map((row, index) => {
      const update = (patch: Partial<typeof row>) => onChange({
        ...value, weekly: value.weekly.map((entry, i) => i === index ? { ...entry, ...patch } : entry),
      });
      return <div key={index} className="grid grid-cols-1 sm:grid-cols-3 gap-2 border rounded-lg p-3 border-[var(--border)]">
        {branchField(row.branchId, branchId => update({ branchId }))}
        {shiftField(row.shift, shift => update({ shift }))}
        <label className="form-label">Thứ
          <select className="form-input form-select" value={row.weekday} onChange={e => update({ weekday: Number(e.target.value) })}>
            {["Thứ hai", "Thứ ba", "Thứ tư", "Thứ năm", "Thứ sáu", "Thứ bảy", "Chủ nhật"]
              .map((label, i) => <option key={label} value={i + 1}>{label}</option>)}
          </select>
        </label>
        {windowFields(row.window, window => update({ window }))}
        <button type="button" className="btn btn-secondary btn-sm self-end" onClick={() => onChange({
          ...value, weekly: value.weekly.filter((_, i) => i !== index),
        })}>Bỏ dòng lịch</button>
      </div>;
    })}
    <button type="button" className="btn btn-secondary btn-sm" disabled={!activeBranches.length || value.weekly.length >= 500}
      onClick={() => onChange({ ...value, weekly: [...value.weekly, {
        branchId: activeBranches[0].id, shift: receivingShifts[0], weekday: 1, window: defaultWindow,
      }] })}>Thêm lịch tuần</button>

    <h4 className="font-semibold text-sm">Ngoại lệ theo ngày</h4>
    {value.exceptions.map((row, index) => {
      const update = (patch: Partial<typeof row>) => onChange({
        ...value, exceptions: value.exceptions.map((entry, i) => i === index ? { ...entry, ...patch } : entry),
      });
      return <div key={index} className="grid grid-cols-1 sm:grid-cols-3 gap-2 border rounded-lg p-3 border-[var(--border)]">
        {branchField(row.branchId, branchId => update({ branchId }))}
        {shiftField(row.shift, shift => update({ shift }))}
        <label className="form-label">Ngày ngoại lệ<DatePicker value={row.date}
          onChange={e => update({ date: e.target.value })} /></label>
        <label className="form-label">
          <input type="checkbox" checked={row.window === null} onChange={e => update({ window: e.target.checked ? null : defaultWindow })} /> Đóng cửa
        </label>
        {row.window && windowFields(row.window, window => update({ window }))}
        <button type="button" className="btn btn-secondary btn-sm self-end" onClick={() => onChange({
          ...value, exceptions: value.exceptions.filter((_, i) => i !== index),
        })}>Bỏ ngoại lệ</button>
      </div>;
    })}
    <button type="button" className="btn btn-secondary btn-sm" disabled={!activeBranches.length || value.exceptions.length >= 500}
      onClick={() => onChange({ ...value, exceptions: [...value.exceptions, {
        branchId: activeBranches[0].id, shift: receivingShifts[0], date: vietnamToday(), window: null,
      }] })}>Thêm ngoại lệ</button>

    </fieldset>
    <h4 className="font-semibold text-sm">Tra khung giờ đang áp dụng</h4>
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
      <label className="form-label">Kho nhận
        <select className="form-input form-select" value={warehouseId} onChange={e => setWarehouseId(e.target.value)}>
          <option value="">Chọn kho</option>
          {warehouses.data?.filter(w => w.isActive && w.branchId).map(w => <option key={w.id} value={w.id}>{w.code} · {w.name}</option>)}
        </select>
      </label>
      <label className="form-label">Ngày tra lịch<DatePicker value={date} onChange={e => setDate(e.target.value)} /></label>
      {shiftField(shift, setShift)}
    </div>
    <ReceivingWindowHint warehouseId={warehouseId} date={date} shift={shift} />
  </details>;
}
