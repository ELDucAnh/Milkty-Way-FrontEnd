import PageFilter, { PageFilterField, PageFilterSelect } from "../../components/common/PageFilter";
import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import { useMemo, useState, type FormEvent } from "react";
import DatePicker from "../../components/common/DatePicker";
import { useSearchParams } from "react-router-dom";
import Badge from "../../components/common/Badge";
import DataTable from "../../components/common/DataTable";
import Modal from "../../components/common/Modal";
import StatCard from "../../components/common/StatCard";
import KpiIcon from "../shared/KpiIcon";
import { SHIFTS } from "../shared/business-demo";
import type { StoreBranch, StoreStatus } from "../shared/business-demo";
import { useOriginalCatalog } from "./useOriginalCatalog";
import { inventoryError, saveBranch, saveDeliveryZones, type Branch, type DeliveryZone } from "./inventory-api";
import { useToast } from "../../components/common/useToast";

const STATUS_LABEL: Record<StoreStatus, string> = { active: "Hoạt động", suspended: "Tạm ngừng" };
const SCHEDULE_STORAGE_KEY = "mw_branch_receipt_schedule_v1";
const EMPTY_FORM = { code: "", name: "", area: "", address: "", manager: "", openingHours: "08:00–22:00", posCount: "0", status: "active" as StoreStatus, receiptSchedule: { "Ca sáng": "—", "Ca chiều": "—", "Ca tối": "—" } };

function parseTimeRange(value: string): [string, string] {
    const match = String(value || "").match(/(\d{1,2}:\d{2})\s*[–-]\s*(\d{1,2}:\d{2})/);
    if (!match) return ["", ""];
    return [match[1].padStart(5, "0"), match[2].padStart(5, "0")];
}
function formatTimeRange(from: string, to: string, fallback = "—") {
    if (!from && !to) return fallback;
    if (from && to) return `${from}–${to}`;
    return from || to;
}
function readSavedSchedules(): Record<string, Record<string, string>> {
    try {
        const raw = localStorage.getItem(SCHEDULE_STORAGE_KEY);
        return raw ? JSON.parse(raw) : {};
    } catch { return {}; }
}
function writeSavedSchedule(code: string, schedule: Record<string, string>) {
    try {
        const all = readSavedSchedules();
        all[code] = schedule;
        localStorage.setItem(SCHEDULE_STORAGE_KEY, JSON.stringify(all));
    } catch { /* ignore */ }
}

export default function BranchesPage() {
    const { data, records, reload } = useOriginalCatalog("branches");
    const toast = useToast();
    const [params, setParams] = useSearchParams();
    const zoneKey = params.get("zones");
    const zonesBranch = zoneKey ? records?.branches.find(({ id, code }) => id === zoneKey || code === zoneKey.toUpperCase()) : undefined;
    const closeZones = () => setParams({}, { replace: true });
    const [saving, setSaving] = useState(false);
    const [search, setSearch] = useState("");
    const [status, setStatus] = useState("all");
    const [applied, setApplied] = useState({ search: "", status: "all" });
    const [selected, setSelected] = useState<StoreBranch | null>(null);
    const [editing, setEditing] = useState<StoreBranch | null>(null);
    const [modalOpen, setModalOpen] = useState(false);
    const [form, setForm] = useState(EMPTY_FORM);
    const savedSchedules = useMemo(() => readSavedSchedules(), [data.stores, modalOpen]);
    const displayStores = useMemo(
        () => data.stores.map((store) => ({
            ...store,
            receiptSchedule: { ...store.receiptSchedule, ...(savedSchedules[store.code] ?? {}) },
        })),
        [data.stores, savedSchedules],
    );
    const filtered = useMemo(() => displayStores.filter((store) => (!applied.search || `${store.code} ${store.name} ${store.area}`.toLocaleLowerCase("vi-VN").includes(applied.search.trim().toLocaleLowerCase("vi-VN"))) && (applied.status === "all" || store.status === applied.status)), [displayStores, applied]);
    const activeCount = displayStores.filter((store) => store.status === "active").length;
    const posCount = displayStores.reduce((sum, store) => sum + store.posCount, 0);

    function openNew() { setEditing(null); setForm({ ...EMPTY_FORM, code: `CN${String(data.stores.length + 1).padStart(2, "0")}` }); setModalOpen(true); }
    function openEdit(store: StoreBranch) {
        const mergedSchedule = { ...store.receiptSchedule, ...(savedSchedules[store.code] ?? {}) };
        setEditing(store);
        setForm({ ...store, openingHours: store.openingHours || "08:00–22:00", posCount: String(store.posCount), receiptSchedule: mergedSchedule });
        setModalOpen(true);
    }
    async function saveStore(event: FormEvent) {
        event.preventDefault();
        if (saving) return;
        const original = records?.branches.find((row) => row.code === editing?.code);
        if (editing && !original) return;
        setSaving(true);
        try {
            await saveBranch(original?.id, {
                code: form.code.trim(), name: form.name.trim(), address: form.address.trim(),
                operatingHours: form.openingHours, isActive: form.status === "active",
                phone: original?.phone ?? null, acceptsOnline: original?.acceptsOnline ?? true,
                maxPendingOnline: original?.maxPendingOnline ?? 20,
            });
            writeSavedSchedule(form.code.trim(), form.receiptSchedule);
            setModalOpen(false);
            reload();
        } catch (error) { toast.error(inventoryError(error)); }
        finally { setSaving(false); }
    }

    return (
        <div>
            {zonesBranch && <BranchZonesDialog key={zonesBranch.id} branch={zonesBranch} onClose={closeZones}
                onSaved={() => { closeZones(); reload(); toast.success("Đã lưu vùng giao hàng."); }} />}
            <div className="page-header"><div><ManagementBreadcrumb groupTo="/inventory/products" /><h1 className="page-title">Quản lý cửa hàng</h1><p className="page-subtitle">Quản lý thông tin vận hành và lịch nhận nguyên liệu theo ca của các cửa hàng.</p></div><span className="text-xs text-[var(--muted)]">Tồn vận hành theo quầy; không có kho cửa hàng độc lập</span></div>
            <section className="mb-6"><div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"><StatCard label="Cửa hàng toàn chuỗi" value={String(data.stores.length)} subLabel="Chi nhánh trong danh sách" tone="primary" icon={<KpiIcon kind="branch" />} /><StatCard label="Đang hoạt động" value={String(activeCount)} subLabel="Có thể nhận cấp phát" tone="success" icon={<KpiIcon kind="document-check" />} /><StatCard label="Quầy POS" value={String(posCount)} subLabel="Quầy đã đăng ký" tone="info" icon={<KpiIcon kind="receipt" />} /><StatCard label="Lịch nhận theo ca" value="—" subLabel="Ca sáng / chiều / tối" tone="warning" icon={<KpiIcon kind="clock" />} /></div></section>

            <section className="card mb-6 border-l-4 border-[var(--info)]"><h2 className="text-sm font-bold mb-1">Mô hình tồn tại cửa hàng</h2><p className="text-sm text-[var(--muted)]">Cửa hàng không có kho độc lập và không chuyển nguyên liệu giữa cửa hàng. Chỉ lượng vận hành tại quầy, đã kiểm nhận theo ca, được theo dõi để phục vụ bán hàng.</p></section>
            <PageFilter onClear={() => { setSearch(""); setStatus("all"); setApplied({ search: "", status: "all" }); }} onApply={() => setApplied({ search, status })}>
                <PageFilterField label="Tìm cửa hàng" htmlFor="store-search">
                    <input id="store-search" className="form-input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Mã, tên hoặc khu vực..." />
                </PageFilterField>
                <PageFilterField label="Trạng thái" htmlFor="store-status">
                    <PageFilterSelect id="store-status" value={status} onChange={(event) => setStatus(event.target.value)}>
                        <option value="all">Tất cả</option>
                        <option value="active">Hoạt động</option>
                        <option value="suspended">Tạm ngừng</option>
                    </PageFilterSelect>
                </PageFilterField>
            </PageFilter>

            <section className="card p-0 overflow-hidden"><div className="p-4 md:p-5 border-b border-[var(--border)] flex flex-wrap justify-between gap-3"><div><h2 className="font-bold">Danh sách cửa hàng</h2><p className="text-sm text-[var(--muted)] mt-1">Lịch nhận chỉ xác nhận thời gian; phiếu cấp phát được quản lý riêng theo từng ca.</p></div><button className="btn btn-primary" onClick={openNew}>Thêm cửa hàng</button></div><DataTable><table className="w-full min-w-[1050px] text-sm text-left"><thead className="bg-[var(--background)] text-[var(--muted)]"><tr>{["Mã", "Cửa hàng", "Khu vực / địa chỉ", "Quản lý", "Giờ hoạt động", "Quầy POS", "Lịch nhận", "Trạng thái", "Thao tác"].map((label) => <th key={label} className="px-3 py-3 font-semibold whitespace-nowrap">{label}</th>)}</tr></thead><tbody>{filtered.map((store) => <tr key={store.id} className="border-t border-[var(--border)]"><td className="px-3 py-3 font-semibold">{store.code}</td><td className="px-3 py-3">{store.name}</td><td className="px-3 py-3">{store.area}<div className="text-xs text-[var(--muted)]">{store.address}</div></td><td className="px-3 py-3">{store.manager}</td><td className="px-3 py-3">{store.openingHours}</td><td className="px-3 py-3">{store.posCount}</td><td className="px-3 py-3">{SHIFTS.map((shift) => <div key={shift} className="whitespace-nowrap">{shift.replace("Ca ", "")} {store.receiptSchedule[shift]}</div>)}</td><td className="px-3 py-3"><Badge variant={store.status === "active" ? "success" : "warning"}>{STATUS_LABEL[store.status]}</Badge></td><td className="px-3 py-3"><div className="flex gap-2"><button className="btn btn-secondary" onClick={() => setSelected(store)}>Chi tiết</button><button className="btn btn-secondary" onClick={() => openEdit(store)}>Sửa</button></div></td></tr>)}</tbody></table></DataTable></section>

            <Modal isOpen={!!selected} title="Thông tin vận hành cửa hàng" onClose={() => setSelected(null)}>{selected && <div className="space-y-3 text-sm"><p className="font-semibold">{selected.code} · {selected.name}</p><p>Địa chỉ: {selected.address || "—"}{selected.area && ", " + selected.area}</p><p>Quản lý: {selected.manager}</p><p>Giờ hoạt động: {selected.openingHours} · {selected.posCount} quầy POS</p><div><p className="font-semibold">Lịch nhận theo ca</p>{SHIFTS.map((shift) => <p key={shift}>{shift}: {selected.receiptSchedule[shift]}</p>)}</div><Badge variant={selected.status === "active" ? "success" : "warning"}>{STATUS_LABEL[selected.status]}</Badge><p className="text-[var(--muted)]">Thông tin này không tạo kho riêng; tồn tại cửa hàng chỉ là lượng đã nhận tại quầy.</p></div>}</Modal>
            <Modal isOpen={modalOpen} title={editing ? "Cập nhật cửa hàng" : "Thêm cửa hàng"} size="lg" onClose={() => setModalOpen(false)}><form className="space-y-3" onSubmit={saveStore}><div className="grid grid-cols-2 gap-3"><div><label className="form-label" htmlFor="store-code">Mã cửa hàng *</label><input id="store-code" className="form-input" value={form.code} onChange={(event) => setForm((current) => ({ ...current, code: event.target.value }))} required /></div><div><label className="form-label" htmlFor="store-name">Tên cửa hàng *</label><input id="store-name" className="form-input" value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} required /></div></div><div><label className="form-label" htmlFor="store-area">Khu vực</label><input id="store-area" placeholder="Chưa có dữ liệu" readOnly className="form-input" value={form.area} onChange={(event) => setForm((current) => ({ ...current, area: event.target.value }))} /></div><div><label className="form-label" htmlFor="store-address">Địa chỉ *</label><input id="store-address" className="form-input" value={form.address} onChange={(event) => setForm((current) => ({ ...current, address: event.target.value }))} required /></div><div className="grid grid-cols-2 gap-3"><div><label className="form-label" htmlFor="store-manager">Quản lý</label><input id="store-manager" placeholder="Chưa phân công" readOnly className="form-input" value={form.manager} onChange={(event) => setForm((current) => ({ ...current, manager: event.target.value }))} /></div><div><label className="form-label" htmlFor="store-pos">Số quầy POS</label><input id="store-pos" readOnly type="number" min="0" step="1" className="form-input" value={form.posCount} onChange={(event) => setForm((current) => ({ ...current, posCount: event.target.value }))} /></div></div><div><label className="form-label" htmlFor="store-hours-from">Giờ hoạt động</label>{(() => { const [openFrom, openTo] = parseTimeRange(form.openingHours); return <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2"><DatePicker id="store-hours-from" type="time" aria-label="Giờ mở cửa" value={openFrom} onChange={(e) => setForm((current) => ({ ...current, openingHours: formatTimeRange(e.target.value, openTo || "22:00", "") }))} /><span className="text-xs text-[var(--muted)] text-center">đến</span><DatePicker id="store-hours-to" type="time" aria-label="Giờ đóng cửa" value={openTo} onChange={(e) => setForm((current) => ({ ...current, openingHours: formatTimeRange(openFrom || "08:00", e.target.value, "") }))} /></div>; })()}</div>{SHIFTS.map((shift, index) => { const [from, to] = parseTimeRange(form.receiptSchedule[shift]); return <div key={shift}><label className="form-label" htmlFor={`store-shift-${index}-from`}>Lịch nhận nguyên liệu · {shift}</label><div className="grid grid-cols-[1fr_auto_1fr_auto] items-center gap-2"><DatePicker id={`store-shift-${index}-from`} type="time" aria-label={`${shift} từ giờ`} value={from} onChange={(e) => setForm((current) => ({ ...current, receiptSchedule: { ...current.receiptSchedule, [shift]: formatTimeRange(e.target.value, to) } }))} /><span className="text-xs text-[var(--muted)] text-center">–</span><DatePicker id={`store-shift-${index}-to`} type="time" aria-label={`${shift} đến giờ`} value={to} onChange={(e) => setForm((current) => ({ ...current, receiptSchedule: { ...current.receiptSchedule, [shift]: formatTimeRange(from, e.target.value) } }))} /><button type="button" className="btn btn-secondary btn-sm" onClick={() => setForm((current) => ({ ...current, receiptSchedule: { ...current.receiptSchedule, [shift]: "—" } }))} title="Xóa khung giờ">Xóa</button></div></div>; })}<div><label className="form-label" htmlFor="store-status-edit">Trạng thái</label><select id="store-status-edit" className="form-input form-select" value={form.status} onChange={(event) => setForm((current) => ({ ...current, status: event.target.value as StoreStatus }))}><option value="active">Hoạt động</option><option value="suspended">Tạm ngừng</option></select></div><div className="flex justify-end gap-2"><button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Hủy</button><button type="submit" className="btn btn-primary">Lưu cửa hàng</button></div></form></Modal>
        </div>
    );
}

function BranchZonesDialog({ branch, onSaved, onClose }: { branch: Branch; onSaved: () => void; onClose: () => void }) {
    const [rows, setRows] = useState(() => branch.deliveryZones.map(({ id, name, areaCode, feeVnd, isActive }) =>
        ({ key: id, name, areaCode, feeVnd, isActive })));
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const changeRow = (key: string, patch: Partial<DeliveryZone>) => setRows((current) =>
        current.map((row) => row.key === key ? { ...row, ...patch } : row));
    async function submit(event: FormEvent) {
        event.preventDefault();
        if (saving) return;
        setSaving(true);
        setError("");
        try {
            await saveDeliveryZones(branch.id, rows.map(({ name, areaCode, feeVnd, isActive }) =>
                ({ name: name.trim(), areaCode: areaCode.trim(), feeVnd, isActive })));
            onSaved();
        } catch (failure) { setError(inventoryError(failure)); }
        finally { setSaving(false); }
    }
    return <Modal isOpen title={`Vùng giao hàng · ${branch.code}`} size="lg" onClose={() => { if (!saving) onClose(); }}>
        <form className="space-y-3" onSubmit={(event) => void submit(event)}>
            <fieldset disabled={saving} className="space-y-3">
                {rows.map((row) => <div key={row.key} className="grid grid-cols-2 gap-2">
                    <label className="form-label">Mã vùng<input className="form-input" required maxLength={40} value={row.areaCode} onChange={(event) => changeRow(row.key, { areaCode: event.target.value })} /></label>
                    <label className="form-label">Tên vùng<input className="form-input" required maxLength={120} value={row.name} onChange={(event) => changeRow(row.key, { name: event.target.value })} /></label>
                    <label className="form-label">Phí giao (đ)<input className="form-input" type="number" required min={0} value={row.feeVnd} onChange={(event) => changeRow(row.key, { feeVnd: Number(event.target.value) })} /></label>
                    <div className="flex items-center gap-2"><label><input type="checkbox" checked={row.isActive} onChange={(event) => changeRow(row.key, { isActive: event.target.checked })} /> Hoạt động</label>
                        <button type="button" className="btn btn-secondary" onClick={() => setRows((current) => current.filter(({ key }) => key !== row.key))}>Bỏ vùng</button></div>
                </div>)}
                <button type="button" className="btn btn-secondary" disabled={rows.length >= 100} onClick={() => setRows((current) =>
                    [...current, { key: crypto.randomUUID(), name: "", areaCode: "", feeVnd: 0, isActive: true }])}>Thêm vùng</button>
            </fieldset>
            {error && <p role="alert" className="text-sm text-[var(--danger)]">{error}</p>}
            <div className="flex justify-end gap-2"><button type="button" className="btn btn-secondary" disabled={saving} onClick={onClose}>Hủy</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>Lưu vùng giao hàng</button></div>
        </form>
    </Modal>;
}
