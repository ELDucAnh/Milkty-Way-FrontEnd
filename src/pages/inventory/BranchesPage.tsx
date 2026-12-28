import PageFilter, { PageFilterField, PageFilterSelect } from "../../components/common/PageFilter";
import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import RowActions from "../../components/common/RowActions";
import { useCallback, useMemo, useState, type FormEvent } from "react";
import DatePicker from "../../components/common/DatePicker";
import { Link, useSearchParams } from "react-router-dom";
import Badge from "../../components/common/Badge";
import DataTable from "../../components/common/DataTable";
import Modal from "../../components/common/Modal";
import StatCard from "../../components/common/StatCard";
import KpiIcon from "../shared/KpiIcon";
import { SHIFTS } from "../shared/business-demo";
import type { Shift, StoreBranch, StoreStatus } from "../shared/business-demo";
import { canVisit } from "../../utils/auth";
import { canOperate } from "../shared/operations-api";
import { useOriginalCatalog } from "./useOriginalCatalog";
import { useInventoryQuery } from "./inventory-ui";
import { getSettings } from "./stock-api";
import { inventoryError, saveBranch, saveDeliveryZones, type Branch, type DeliveryZone } from "./inventory-api";
import { useToast } from "../../components/common/useToast";

const STATUS_LABEL: Record<StoreStatus, string> = { active: "Hoạt động", suspended: "Tạm ngừng" };
const menuItem = "w-full rounded-lg px-2.5 py-2 text-left hover:bg-[var(--background)] disabled:opacity-50";
const EMPTY_SCHEDULE: Record<Shift, string> = { "Ca sáng": "—", "Ca chiều": "—", "Ca tối": "—" };
const EMPTY_FORM = {
    code: "",
    name: "",
    address: "",
    phone: "",
    manager: "",
    openingHours: "08:00–22:00",
    posCount: "0",
    acceptsOnline: true,
    maxPendingOnline: "20",
    status: "active" as StoreStatus,
};

function parseTimeRange(value: string): [string, string] {
    const match = String(value || "").match(/(\d{1,2}:\d{2})\s*[–-]\s*(\d{1,2}:\d{2})/);
    if (!match) return ["", ""];
    return [match[1].padStart(5, "0"), match[2].padStart(5, "0")];
}

function formatTimeRange(from: string, to: string, fallback = "") {
    if (!from && !to) return fallback;
    if (from && to) return `${from}–${to}`;
    return from || to;
}

export default function BranchesPage() {
    const { data, records, reload } = useOriginalCatalog("branches");
    const toast = useToast();
    const canManageBranches = canOperate("branches.manage");
    const canReadSettings = canOperate("settings.read") || canOperate("inventory.read");
    const loadSettings = useCallback(
        () => (canReadSettings ? getSettings().catch(() => null) : Promise.resolve(null)),
        [canReadSettings],
    );
    const settingsQuery = useInventoryQuery(loadSettings);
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

    const branchByCode = useMemo(
        () => new Map((records?.branches ?? []).map((b) => [b.code, b])),
        [records?.branches],
    );

    const scheduleByBranchId = useMemo(() => {
        const weekly = settingsQuery.data?.value.receivingSchedule?.weekly ?? [];
        const map = new Map<string, Record<Shift, Set<string>>>();
        for (const row of weekly) {
            let byShift = map.get(row.branchId);
            if (!byShift) {
                byShift = { "Ca sáng": new Set(), "Ca chiều": new Set(), "Ca tối": new Set() };
                map.set(row.branchId, byShift);
            }
            if (row.shift in byShift) {
                byShift[row.shift as Shift].add(`${row.window.opensAt}–${row.window.closesAt}`);
            }
        }
        return map;
    }, [settingsQuery.data]);

    const displayStores = useMemo(
        () => data.stores.map((store) => {
            const raw = branchByCode.get(store.code);
            const scheduleSets = raw ? scheduleByBranchId.get(raw.id) : undefined;
            const receiptSchedule: Record<Shift, string> = scheduleSets
                ? {
                    "Ca sáng": [...scheduleSets["Ca sáng"]].join(", ") || "—",
                    "Ca chiều": [...scheduleSets["Ca chiều"]].join(", ") || "—",
                    "Ca tối": [...scheduleSets["Ca tối"]].join(", ") || "—",
                }
                : { ...EMPTY_SCHEDULE };
            return { ...store, receiptSchedule };
        }),
        [data.stores, branchByCode, scheduleByBranchId],
    );

    const scheduledBranchCount = useMemo(
        () => displayStores.filter((store) => SHIFTS.some((shift) => store.receiptSchedule[shift] !== "—")).length,
        [displayStores],
    );

    const filtered = useMemo(() => displayStores.filter((store) => {
        const raw = branchByCode.get(store.code);
        const q = applied.search.trim().toLocaleLowerCase("vi-VN");
        const hit = !q || `${store.code} ${store.name} ${store.address} ${raw?.phone ?? ""}`.toLocaleLowerCase("vi-VN").includes(q);
        return hit && (applied.status === "all" || store.status === applied.status);
    }), [displayStores, branchByCode, applied]);

    const activeCount = displayStores.filter((store) => store.status === "active").length;
    const posCount = displayStores.reduce((sum, store) => sum + store.posCount, 0);

    function openNew() {
        setEditing(null);
        setForm({ ...EMPTY_FORM, code: `CN${String(data.stores.length + 1).padStart(2, "0")}` });
        setModalOpen(true);
    }

    function openEdit(store: StoreBranch) {
        const original = branchByCode.get(store.code);
        setEditing(store);
        setForm({
            code: store.code,
            name: store.name,
            address: store.address,
            phone: original?.phone ?? "",
            manager: store.manager,
            openingHours: store.openingHours || "08:00–22:00",
            posCount: String(store.posCount),
            acceptsOnline: original?.acceptsOnline ?? true,
            maxPendingOnline: String(original?.maxPendingOnline ?? 20),
            status: store.status,
        });
        setModalOpen(true);
    }

    async function saveStore(event: FormEvent) {
        event.preventDefault();
        if (saving || !canManageBranches) return;
        const original = editing ? branchByCode.get(editing.code) : undefined;
        if (editing && !original) return;
        const phone = form.phone.trim();
        if (phone && !/^0[0-9]{9}$/.test(phone)) {
            toast.error("Số điện thoại phải gồm đúng 10 chữ số bắt đầu bằng 0.");
            return;
        }
        const maxPending = Number(form.maxPendingOnline);
        if (!Number.isInteger(maxPending) || maxPending < 1 || maxPending > 10000) {
            toast.error("Giới hạn đơn online chờ phải là số nguyên từ 1 đến 10.000.");
            return;
        }
        setSaving(true);
        try {
            await saveBranch(original?.id, {
                code: form.code.trim().toUpperCase(),
                name: form.name.trim(),
                address: form.address.trim(),
                operatingHours: form.openingHours,
                isActive: form.status === "active",
                phone: phone || null,
                acceptsOnline: form.acceptsOnline,
                maxPendingOnline: maxPending,
            });
            setModalOpen(false);
            reload();
            toast.success(editing ? "Đã cập nhật cửa hàng." : "Đã thêm cửa hàng.");
        } catch (error) {
            toast.error(inventoryError(error));
        } finally {
            setSaving(false);
        }
    }

    const selectedRaw = selected ? branchByCode.get(selected.code) : undefined;

    return (
        <div>
            {zonesBranch && <BranchZonesDialog key={zonesBranch.id} branch={zonesBranch} onClose={closeZones}
                onSaved={() => { closeZones(); reload(); toast.success("Đã lưu vùng giao hàng."); }} />}
            <div className="page-header">
                <div>
                    <ManagementBreadcrumb groupTo="/inventory/products" />
                    <h1 className="page-title">Quản lý cửa hàng</h1>
                    <p className="page-subtitle">Quản lý thông tin vận hành, vùng giao hàng và lịch nhận nguyên liệu theo ca của các cửa hàng.</p>
                </div>
                <span className="text-xs text-[var(--muted)]">Tồn vận hành theo quầy; không có kho cửa hàng độc lập</span>
            </div>

            <section className="mb-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                    <StatCard label="Cửa hàng toàn chuỗi" value={String(data.stores.length)} subLabel="Chi nhánh trong danh sách" tone="primary" icon={<KpiIcon kind="branch" />} />
                    <StatCard label="Đang hoạt động" value={String(activeCount)} subLabel="Có thể nhận cấp phát" tone="success" icon={<KpiIcon kind="document-check" />} />
                    <StatCard label="Quầy POS" value={String(posCount)} subLabel="Quầy đã đăng ký" tone="info" icon={<KpiIcon kind="receipt" />} />
                    <StatCard
                        label="Lịch nhận theo ca"
                        value={canReadSettings && settingsQuery.data ? `${scheduledBranchCount} / ${displayStores.length} CN` : "—"}
                        subLabel="Cấu hình tại Cài đặt nhập hàng"
                        tone="warning"
                        icon={<KpiIcon kind="clock" />}
                    />
                </div>
            </section>

            <section className="card mb-6 border-l-4 border-[var(--info)]">
                <h2 className="text-sm font-bold mb-1">Mô hình tồn tại cửa hàng</h2>
                <p className="text-sm text-[var(--muted)]">Cửa hàng không có kho độc lập và không chuyển nguyên liệu giữa cửa hàng. Chỉ lượng vận hành tại quầy, đã kiểm nhận theo ca, được theo dõi để phục vụ bán hàng.</p>
            </section>

            <PageFilter onClear={() => { setSearch(""); setStatus("all"); setApplied({ search: "", status: "all" }); }} onApply={() => setApplied({ search, status })}>
                <PageFilterField label="Tìm cửa hàng" htmlFor="store-search">
                    <input id="store-search" className="form-input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Mã, tên, địa chỉ hoặc SĐT..." />
                </PageFilterField>
                <PageFilterField label="Trạng thái" htmlFor="store-status">
                    <PageFilterSelect id="store-status" value={status} onChange={(event) => setStatus(event.target.value)}>
                        <option value="all">Tất cả</option>
                        <option value="active">Hoạt động</option>
                        <option value="suspended">Tạm ngừng</option>
                    </PageFilterSelect>
                </PageFilterField>
            </PageFilter>

            <section className="card p-0 overflow-hidden">
                <div className="p-4 md:p-5 border-b border-[var(--border)] flex flex-wrap justify-between gap-3">
                    <div>
                        <h2 className="font-bold">Danh sách cửa hàng</h2>
                        <p className="text-sm text-[var(--muted)] mt-1">Bấm dấu ba chấm (⋯) để xem chi tiết, lịch nhận theo ca, chỉnh sửa hoặc cấu hình vùng giao hàng.</p>
                    </div>
                    {canManageBranches && (
                        <button type="button" className="btn btn-primary" onClick={openNew}>Thêm cửa hàng</button>
                    )}
                </div>
                <DataTable>
                    <table className="w-full text-sm text-left">
                        <thead className="bg-[var(--background)] text-[var(--muted)]">
                            <tr>
                                {["Mã & Cửa hàng", "Địa chỉ & SĐT", "Giờ hoạt động", "Quầy POS", "Trạng thái", "Thao tác"].map((label) => (
                                    <th key={label} className={`px-3 py-3 font-semibold whitespace-nowrap${label === "Thao tác" ? " text-center w-20" : ""}`}>{label}</th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {filtered.length === 0 ? (
                                <tr>
                                    <td colSpan={6} className="px-4 py-8 text-center text-[var(--muted)]">Không tìm thấy cửa hàng phù hợp.</td>
                                </tr>
                            ) : filtered.map((store) => {
                                const raw = branchByCode.get(store.code);
                                return (
                                    <tr key={store.id} className="border-t border-[var(--border)]">
                                        <td className="px-3 py-3">
                                            <div className="font-semibold text-[var(--text)]">{store.code}</div>
                                            <div className="text-xs text-[var(--muted)]">{store.name}</div>
                                        </td>
                                        <td className="px-3 py-3 max-w-[300px]">
                                            <div className="truncate" title={store.address || undefined}>{store.address || "—"}</div>
                                            {raw?.phone && <div className="text-xs font-mono text-[var(--muted)]">{raw.phone}</div>}
                                        </td>
                                        <td className="px-3 py-3 whitespace-nowrap">{store.openingHours || "—"}</td>
                                        <td className="px-3 py-3 whitespace-nowrap">{store.posCount}</td>
                                        <td className="px-3 py-3 whitespace-nowrap">
                                            <Badge variant={store.status === "active" ? "success" : "warning"}>{STATUS_LABEL[store.status]}</Badge>
                                        </td>
                                        <td className="px-3 py-3 text-center">
                                            <RowActions
                                                label={`Thao tác ${store.code}`}
                                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent hover:border-[var(--border)] hover:bg-[var(--background)] text-[var(--muted)] font-bold"
                                            >
                                                <button type="button" className={menuItem} onClick={() => setSelected(store)}>Xem chi tiết</button>
                                                {canManageBranches && (
                                                    <>
                                                        <button type="button" className={menuItem} onClick={() => openEdit(store)}>Chỉnh sửa</button>
                                                        <button type="button" className={`${menuItem} text-[var(--primary)]`} onClick={() => setParams({ zones: store.code })}>Vùng giao hàng</button>
                                                    </>
                                                )}
                                            </RowActions>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </DataTable>
            </section>

            <Modal isOpen={!!selected} title="Thông tin vận hành cửa hàng" onClose={() => setSelected(null)}>
                {selected && (
                    <div className="space-y-3 text-sm">
                        <div className="flex items-center justify-between gap-2">
                            <p className="font-semibold">{selected.code} · {selected.name}</p>
                            <Badge variant={selected.status === "active" ? "success" : "warning"}>{STATUS_LABEL[selected.status]}</Badge>
                        </div>
                        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-sm">
                            <div className="sm:col-span-2"><dt className="text-xs text-[var(--muted)]">Địa chỉ</dt><dd className="font-medium">{selected.address || "—"}</dd></div>
                            <div><dt className="text-xs text-[var(--muted)]">Số điện thoại</dt><dd className="font-mono">{selectedRaw?.phone || "—"}</dd></div>
                            <div><dt className="text-xs text-[var(--muted)]">Quản lý</dt><dd>{selected.manager || "Chưa phân công"}</dd></div>
                            <div><dt className="text-xs text-[var(--muted)]">Giờ hoạt động</dt><dd>{selected.openingHours || "—"}</dd></div>
                            <div><dt className="text-xs text-[var(--muted)]">Số quầy POS</dt><dd>{selected.posCount}</dd></div>
                            <div><dt className="text-xs text-[var(--muted)]">Nhận đơn trực tuyến</dt><dd>{selectedRaw ? (selectedRaw.acceptsOnline ? `Có · tối đa ${selectedRaw.maxPendingOnline} đơn chờ` : "Đang tắt") : "—"}</dd></div>
                            <div><dt className="text-xs text-[var(--muted)]">Số vùng giao hàng</dt><dd>{selectedRaw ? selectedRaw.deliveryZones.length : "—"}</dd></div>
                        </dl>
                        <div className="pt-2 border-t border-[var(--border)]">
                            <div className="flex items-center justify-between gap-2 mb-1">
                                <p className="font-semibold">Lịch nhận nguyên liệu theo ca</p>
                                {canVisit("/settings/purchases") && (
                                    <Link className="text-xs text-[var(--primary)] hover:underline" to="/settings/purchases" onClick={() => setSelected(null)}>
                                        Cấu hình ở Cài đặt nhập hàng
                                    </Link>
                                )}
                            </div>
                            <div className="space-y-1 text-xs text-[var(--muted)]">
                                {SHIFTS.map((shift) => <p key={shift}>{shift}: <strong className="text-[var(--text)]">{selected.receiptSchedule[shift]}</strong></p>)}
                            </div>
                        </div>
                        <p className="text-xs text-[var(--muted)]">Thông tin này không tạo kho riêng; tồn tại cửa hàng chỉ là lượng đã nhận tại quầy.</p>
                    </div>
                )}
            </Modal>

            <Modal isOpen={modalOpen} title={editing ? "Cập nhật cửa hàng" : "Thêm cửa hàng"} size="lg" onClose={() => !saving && setModalOpen(false)}>
                <form className="space-y-3" onSubmit={saveStore}>
                    <fieldset className="space-y-3" disabled={saving}>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label className="form-label" htmlFor="store-code">Mã cửa hàng *</label>
                                <input id="store-code" className="form-input" maxLength={40} value={form.code} onChange={(event) => setForm((current) => ({ ...current, code: event.target.value }))} required />
                            </div>
                            <div>
                                <label className="form-label" htmlFor="store-name">Tên cửa hàng *</label>
                                <input id="store-name" className="form-input" maxLength={120} value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} required />
                            </div>
                        </div>
                        <div>
                            <label className="form-label" htmlFor="store-address">Địa chỉ *</label>
                            <input id="store-address" className="form-input" maxLength={500} value={form.address} onChange={(event) => setForm((current) => ({ ...current, address: event.target.value }))} required />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label className="form-label" htmlFor="store-phone">Số điện thoại</label>
                                <input id="store-phone" type="tel" className="form-input" maxLength={10} placeholder="09xxxxxxxx" value={form.phone} onChange={(event) => setForm((current) => ({ ...current, phone: event.target.value }))} />
                            </div>
                            <div>
                                <label className="form-label" htmlFor="store-status-edit">Trạng thái</label>
                                <select id="store-status-edit" className="form-input form-select" value={form.status} onChange={(event) => setForm((current) => ({ ...current, status: event.target.value as StoreStatus }))}>
                                    <option value="active">Hoạt động</option>
                                    <option value="suspended">Tạm ngừng</option>
                                </select>
                            </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label className="form-label" htmlFor="store-manager">Quản lý</label>
                                <input id="store-manager" placeholder="Chưa phân công" readOnly className="form-input" value={form.manager} />
                            </div>
                            <div>
                                <label className="form-label" htmlFor="store-pos">Số quầy POS</label>
                                <input id="store-pos" readOnly type="number" min="0" step="1" className="form-input" value={form.posCount} />
                            </div>
                        </div>
                        <div>
                            <label className="form-label" htmlFor="store-hours-from">Giờ hoạt động</label>
                            {(() => {
                                const [openFrom, openTo] = parseTimeRange(form.openingHours);
                                return (
                                    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                                        <DatePicker id="store-hours-from" type="time" aria-label="Giờ mở cửa" value={openFrom} onChange={(e) => setForm((current) => ({ ...current, openingHours: formatTimeRange(e.target.value, openTo || "22:00") }))} />
                                        <span className="text-xs text-[var(--muted)] text-center">đến</span>
                                        <DatePicker id="store-hours-to" type="time" aria-label="Giờ đóng cửa" value={openTo} onChange={(e) => setForm((current) => ({ ...current, openingHours: formatTimeRange(openFrom || "08:00", e.target.value) }))} />
                                    </div>
                                );
                            })()}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                            <label className="flex items-center gap-2 text-sm pb-2">
                                <input type="checkbox" className="accent-[#22B573]" checked={form.acceptsOnline} onChange={(event) => setForm((current) => ({ ...current, acceptsOnline: event.target.checked }))} />
                                Nhận đơn trực tuyến
                            </label>
                            <div>
                                <label className="form-label" htmlFor="store-max-pending">Giới hạn đơn online chờ *</label>
                                <input id="store-max-pending" type="number" min={1} max={10000} step={1} className="form-input" value={form.maxPendingOnline} onChange={(event) => setForm((current) => ({ ...current, maxPendingOnline: event.target.value }))} required />
                            </div>
                        </div>
                        {canVisit("/settings/purchases") && (
                            <p className="text-xs text-[var(--muted)]">
                                Lịch nhận nguyên liệu theo ca được quản lý tập trung trên máy chủ tại{" "}
                                <Link className="text-[var(--primary)] hover:underline" to="/settings/purchases" onClick={() => setModalOpen(false)}>Cài đặt nhập hàng</Link>.
                            </p>
                        )}
                    </fieldset>
                    <div className="flex justify-end gap-2">
                        <button type="button" className="btn btn-secondary" disabled={saving} onClick={() => setModalOpen(false)}>Hủy</button>
                        <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? "Đang lưu…" : "Lưu cửa hàng"}</button>
                    </div>
                </form>
            </Modal>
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
    return (
        <Modal isOpen title={`Vùng giao hàng · ${branch.code}`} size="lg" onClose={() => { if (!saving) onClose(); }}>
            <form className="space-y-3" onSubmit={(event) => void submit(event)}>
                <fieldset disabled={saving} className="space-y-3">
                    {rows.map((row) => (
                        <div key={row.key} className="grid grid-cols-2 gap-2">
                            <label className="form-label">Mã vùng<input className="form-input" required maxLength={40} pattern="[A-Za-z0-9_-]+" value={row.areaCode} onChange={(event) => changeRow(row.key, { areaCode: event.target.value.toUpperCase() })} /></label>
                            <label className="form-label">Tên vùng<input className="form-input" required maxLength={120} pattern=".*\S.*" value={row.name} onChange={(event) => changeRow(row.key, { name: event.target.value })} /></label>
                            <label className="form-label">Phí giao (đ)<input className="form-input" type="number" required min={0} max={2000000000} step={1} value={row.feeVnd} onChange={(event) => changeRow(row.key, { feeVnd: Number(event.target.value) })} /></label>
                            <div className="flex items-center gap-2">
                                <label><input type="checkbox" checked={row.isActive} onChange={(event) => changeRow(row.key, { isActive: event.target.checked })} /> Hoạt động</label>
                                <button type="button" className="btn btn-secondary" onClick={() => setRows((current) => current.filter(({ key }) => key !== row.key))}>Bỏ vùng</button>
                            </div>
                        </div>
                    ))}
                    <button type="button" className="btn btn-secondary" disabled={rows.length >= 100} onClick={() => setRows((current) =>
                        [...current, { key: crypto.randomUUID(), name: "", areaCode: "", feeVnd: 0, isActive: true }])}>Thêm vùng</button>
                </fieldset>
                {error && <p role="alert" className="text-sm text-[var(--danger)]">{error}</p>}
                <div className="flex justify-end gap-2">
                    <button type="button" className="btn btn-secondary" disabled={saving} onClick={onClose}>Hủy</button>
                    <button type="submit" className="btn btn-primary" disabled={saving}>Lưu vùng giao hàng</button>
                </div>
            </form>
        </Modal>
    );
}
