import PageFilter, { PageFilterField, PageFilterSelect } from "../../components/common/PageFilter";
import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import RowActions from "../../components/common/RowActions";
import { ItemStock } from "./StockForms";
import { getSummary, listBalances, stockError, type Balance } from "./stock-api";
import { useCallback, useState, type FormEvent } from "react";
import { can } from "../../utils/auth";
import { ApiError, getBackendStaff } from "../../utils/backend-auth";
import Badge from "../../components/common/Badge";
import DataTable from "../../components/common/DataTable";
import Modal from "../../components/common/Modal";
import StatCard from "../../components/common/StatCard";
import { useToast } from "../../components/common/useToast";
import KpiIcon from "../shared/KpiIcon";
import {
    createInventoryItem, getInventoryItem, inventoryItemChanges, listInventoryUnits, listManagedInventoryItems, listScopedBranches, updateInventoryItem,
    type InventoryGroup, type InventoryItem, type InventoryUnit,
} from "./inventory-api";
import { InventoryError, useInventoryQuery, useInventorySave } from "./inventory-ui";
import { useShortage } from "./useShortage";

const GROUP_LABEL: Record<InventoryGroup, string> = {
    TEA: "Trà", DAIRY: "Sữa & bột kem", SYRUP: "Đường & syrup", TOPPING: "Topping",
    PACKAGING: "Bao bì", PREPARED: "Bán thành phẩm",
};
const DIMENSION_LABEL: Record<InventoryUnit["dimension"], string> = {
    MASS: "Khối lượng", VOLUME: "Thể tích", COUNT: "Đếm",
};

const minimumPattern = /^(?:0|[1-9]\d{0,8})(?:\.\d{1,3})?$/;

export default function IngredientsPage() {
    const toast = useToast();
    const canManage = getBackendStaff()?.role === "ADMIN" && can("ingredient.manage");
    const canReportShortage = can("order.reportShortage");
    const shortage = useShortage();
    const items = useInventoryQuery(listManagedInventoryItems);
    const scopedBranches = useInventoryQuery(listScopedBranches);
    const [status,setStatus] = useState("");
  const balances = useInventoryQuery(listBalances, stockError);
  const summary = useInventoryQuery(getSummary, stockError);
    const refresh = () => { items.reload(); balances.reload(); summary.reload(); };
    const quantities = new Map<string,Balance[]>();
    for (const row of balances.data ?? []) {
        const group = quantities.get(row.inventoryItemId) ?? [];
        group.push(row);
        quantities.set(row.inventoryItemId,group);
    }
    function stockFor(id:string,field:"available"|"lotCount"|"minimum") {
        const rows = quantities.get(id);
        if (!rows) return "—";
        return rows.reduce((sum,row)=>sum+Number(row[field]),0).toLocaleString("vi-VN");
    }
    const [search, setSearch] = useState("");
    const [group, setGroup] = useState("all");
    const [applied, setApplied] = useState({ search: "", group: "all", status:"" });
    const [selectedId, setSelectedId] = useState<string>();
    const [adding, setAdding] = useState(false);
    const [shortageItem, setShortageItem] = useState<InventoryItem | null>(null);
    const [shortageBranchId, setShortageBranchId] = useState("");
    const [shortageReason, setShortageReason] = useState("");

    function openShortage(item?: InventoryItem) {
        const target = item ?? items.data?.[0];
        if (!target) return;
        setShortageItem(target);
        setShortageBranchId(scopedBranches.data?.[0]?.id ?? "");
        setShortageReason(`Nguyên liệu ${target.name} (${target.code}) đang thiếu hoặc dưới tồn an toàn, cần bổ sung.`);
    }

    async function submitShortage(event: FormEvent) {
        event.preventDefault();
        if (!shortageItem || !shortageBranchId || !shortageReason.trim()) return;
        const ok = await shortage.send(shortageBranchId, { inventoryItemId: shortageItem.id }, shortageReason.trim());
        if (ok) setShortageItem(null);
    }

    const normalized = applied.search.trim().normalize("NFC").toLocaleLowerCase("vi-VN");
    const filtered = items.data?.filter((item) =>
        (!normalized || `${item.code} ${item.name}`.normalize("NFC").toLocaleLowerCase("vi-VN").includes(normalized))
        && (applied.group === "all" || item.group === applied.group)
        && (!applied.status || quantities.get(item.id)?.some(row=>applied.status==="low" ? row.low :
            applied.status==="expiring" ? row.expiringLots > 0 : row.quarantineLots > 0)),
    ) ?? [];

    function clearFilters() {
        setSearch("");
        setGroup("all");
        setStatus("");
        setApplied({ search:"", group:"all", status:"" });
    }

    return (
        <div>
            <div className="page-header"><div><ManagementBreadcrumb groupTo="/inventory/products" /><h1 className="page-title">Quản lý nguyên liệu</h1><p className="page-subtitle">Danh mục nguyên liệu tách biệt với các lô nhập và lô chế biến.</p></div><span className="text-xs text-[var(--muted)]">Kho tổng &amp; khu chế biến</span></div>
      <InventoryError message={balances.error || summary.error} retry={refresh}/>

            <section className="mb-6"><div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <StatCard label="Danh mục nguyên liệu" value={items.data ? String(items.data.length) : "—"} subLabel="Nguyên liệu và vật tư" tone="primary" icon={<KpiIcon kind="box" />} />
                <StatCard label="Dưới tồn an toàn" value={summary.data?.lowStockItems ?? "—"} subLabel="Theo tồn khả dụng" tone="warning" icon={<KpiIcon kind="warning" />} />
                <StatCard label="Lô cận hạn" value={summary.data?.expiringLots ?? "—"} subLabel="Ưu tiên xuất FEFO" tone="warning" icon={<KpiIcon kind="clock" />} />
                <StatCard label="Lô cách ly" value={summary.data?.quarantineLots ?? "—"} subLabel={summary.data ? `Hết hạn ${summary.data.expiredLots} lô` : "—"} tone="danger" icon={<KpiIcon kind="warning" />} />
            </div></section>

            <section className="card mb-6 border-l-4 border-[var(--warning)]"><h2 className="text-sm font-bold mb-1">Tồn khả dụng theo lô</h2><p className="text-sm text-[var(--muted)]">Tồn khả dụng là tổng số lượng các lô còn hạn, đạt chất lượng và chưa bị khóa tại vị trí đang xem. Lô cách ly/hết hạn không được tính vào khả dụng.</p></section>

            <PageFilter className="apply-filters" onClear={clearFilters} onApply={() => setApplied({ search, group, status })}>
                <PageFilterField label="Tìm kiếm" htmlFor="ingredient-search">
                    <input id="ingredient-search" className="form-input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Mã hoặc tên nguyên liệu..." />
                </PageFilterField>
                <PageFilterField label="Nhóm" htmlFor="ingredient-group">
                    <PageFilterSelect id="ingredient-group" value={group} onChange={(event) => setGroup(event.target.value)}>
                        <option value="all">Tất cả nhóm</option>
                        {Object.entries(GROUP_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </PageFilterSelect>
                </PageFilterField>
                <PageFilterField label="Trạng thái lô/tồn" htmlFor="ingredient-status">
                    <PageFilterSelect id="ingredient-status" value={status} onChange={e => setStatus(e.target.value)}>
                    <option value="">Tất cả</option>
                    <option value="low">Dưới ngưỡng</option>
                    <option value="expiring">Cận hạn</option>
                    <option value="quarantine">Cách ly</option>
                    </PageFilterSelect>
                </PageFilterField>
            </PageFilter>

            <section className="card p-0 overflow-hidden"><div className="p-4 md:p-5 border-b border-[var(--border)] flex flex-wrap justify-between gap-3"><div><h2 className="font-bold">Danh mục nguyên liệu</h2><p className="text-sm text-[var(--muted)] mt-1">Một nguyên liệu có thể có nhiều lô với hạn dùng và chất lượng khác nhau.</p></div><div className="flex flex-wrap gap-2">{canReportShortage && <button type="button" className="btn btn-secondary" disabled={!items.data?.length || !scopedBranches.data?.length} onClick={() => openShortage()}>+ Báo thiếu nguyên liệu</button>}{canManage && <button className="btn btn-primary" onClick={() => setAdding(true)}>Thêm nguyên liệu</button>}</div></div>
                {items.error && <div className="p-4"><InventoryError message={items.error} retry={items.reload} /></div>}
                <DataTable><table className="w-full text-sm text-left"><thead className="bg-[var(--background)] text-[var(--muted)]"><tr>{["Mã & Nguyên liệu", "Nhóm", "Khả dụng / Tồn an toàn", "Lô quản lý", "Trạng thái", "Thao tác"].map((label) => <th key={label} className={`px-4 py-3 font-semibold whitespace-nowrap${label === "Thao tác" ? " text-center w-20" : ""}`}>{label}</th>)}</tr></thead><tbody>
                    {items.loading ? <tr><td colSpan={6} className="px-4 py-8 text-center" role="status">Đang tải danh mục nguyên liệu…</td></tr>
                        : items.data && (filtered.length === 0 ? <tr><td colSpan={6} className="px-4 py-8 text-center text-[var(--muted)]">Không tìm thấy nguyên liệu phù hợp.</td></tr>
                        : filtered.map((item) => <tr key={item.id} className="border-t border-[var(--border)] hover:bg-[var(--background)]">
                            <td className="px-4 py-3">
                                <button type="button" className="text-left font-medium text-[var(--primary)] hover:underline" onClick={() => setSelectedId(item.id)}>{item.name}</button>
                                <div className="text-xs text-[var(--muted)] font-mono">{item.code} · {item.baseUnit} ({DIMENSION_LABEL[item.dimension].toLocaleLowerCase("vi-VN")})</div>
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">{item.group ? GROUP_LABEL[item.group] : "—"}</td>
                            <td className="px-4 py-3 whitespace-nowrap">
                                <div className="font-semibold">{stockFor(item.id, "available")} {item.baseUnit}</div>
                                <div className="text-xs text-[var(--muted)]">Ngưỡng: {Number(item.minimum).toLocaleString("vi-VN")} {item.baseUnit}</div>
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">{stockFor(item.id, "lotCount")}</td>
                            <td className="px-4 py-3 whitespace-nowrap"><Badge variant={item.isActive ? "success" : "gray"}>{item.isActive ? "Đang dùng" : "Ngừng dùng"}</Badge></td>
                            <td className="px-4 py-3 text-center">
                                <RowActions
                                    label={`Thao tác ${item.code}`}
                                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent hover:border-[var(--border)] hover:bg-[var(--background)] text-[var(--muted)] font-bold"
                                >
                                    <button type="button" className="w-full rounded-lg px-2.5 py-2 text-left hover:bg-[var(--background)] text-[var(--primary)]" onClick={() => setSelectedId(item.id)}>Chi tiết lô &amp; Sửa</button>
                                    {canReportShortage && (
                                        <button type="button" className="w-full rounded-lg px-2.5 py-2 text-left hover:bg-[var(--background)]" onClick={() => openShortage(item)}>Báo thiếu nguyên liệu</button>
                                    )}
                                </RowActions>
                            </td>
                        </tr>))}
                </tbody></table></DataTable>
            </section>

            {selectedId && <IngredientDetails key={selectedId} id={selectedId} canManage={canManage}
                onClose={() => setSelectedId(undefined)} onUpdated={refresh} />}
            {adding && canManage && <AddIngredient onClose={() => setAdding(false)} onSaved={(item) => {
                setAdding(false);
                refresh();
                toast.success(`Đã thêm nguyên liệu ${item.code}.`);
            }} />}
            {shortageItem && <Modal isOpen title="Báo thiếu nguyên liệu" onClose={() => !shortage.busy && setShortageItem(null)}>
                <form className="space-y-3" onSubmit={submitShortage}>
                    <fieldset className="space-y-3" disabled={shortage.busy}>
                        <div><label className="form-label" htmlFor="ing-shortage-item">Nguyên liệu</label><select id="ing-shortage-item" className="form-input form-select" value={shortageItem.id} onChange={(e) => { const next = items.data?.find((x) => x.id === e.target.value); if (next) setShortageItem(next); }}>{items.data?.map((it) => <option key={it.id} value={it.id}>{it.code} · {it.name} ({it.baseUnit})</option>)}</select></div>
                        <div><label className="form-label" htmlFor="ing-shortage-branch">Chi nhánh báo thiếu *</label><select id="ing-shortage-branch" className="form-input form-select" value={shortageBranchId} onChange={(e) => setShortageBranchId(e.target.value)} required>{(scopedBranches.data ?? []).map((b) => <option key={b.id} value={b.id}>{b.code} · {b.name}</option>)}</select></div>
                        <div><label className="form-label" htmlFor="ing-shortage-reason">Lý do / ghi chú thiếu hụt *</label><textarea id="ing-shortage-reason" className="form-input" rows={3} maxLength={500} value={shortageReason} onChange={(e) => setShortageReason(e.target.value)} required /></div>
                    </fieldset>
                    <div className="flex justify-end gap-2"><button type="button" className="btn btn-secondary" disabled={shortage.busy} onClick={() => setShortageItem(null)}>Hủy</button><button type="submit" className="btn btn-primary" disabled={shortage.busy || !shortageReason.trim()}>{shortage.busy ? "Đang gửi..." : "Gửi báo thiếu"}</button></div>
                </form>
            </Modal>}
        </div>
    );
}

function IngredientDetails({ id, canManage, onClose, onUpdated }: {
    id: string; canManage: boolean; onClose: () => void; onUpdated: () => void;
}) {
    const load = useCallback(() => getInventoryItem(id), [id]);
    const detail = useInventoryQuery(load);
    const [saved, setSaved] = useState<InventoryItem>();
    const toast = useToast();
    const item = saved ?? detail.data;
    const reload = () => {
        setSaved(undefined);
        detail.reload();
        onUpdated();
    };

    return <Modal isOpen title="Các lô & ngưỡng tồn an toàn của nguyên liệu" size="lg" onClose={onClose}>
        <InventoryError message={detail.error} retry={reload} />
        {detail.loading && <p role="status">Đang tải chi tiết nguyên liệu…</p>}
        {item && <div className="space-y-3">
            <p className="font-semibold">{item.code} · {item.name}</p>
            <p className="text-sm text-[var(--muted)]">Nhóm {item.group ? GROUP_LABEL[item.group] : "—"} · Đơn vị chuẩn {item.baseUnit}</p>
            {!canManage && <p className="text-sm text-[var(--muted)]">Bảo quản {item.storage || "—"} · Hạn dùng {item.shelfLifeDays ? item.shelfLifeDays + " ngày" : "—"}</p>}
            {canManage && <IngredientEditor key={item.lockVersion} item={item} onReload={reload} onSaved={(updated) => {
                setSaved(updated);
                onUpdated();
                toast.success(`Đã cập nhật nguyên liệu ${updated.name}.`);
            }} />}
        <ItemStock inventoryItemId={id} onUpdated={onUpdated} />
        </div>}
    </Modal>;
}

function IngredientEditor({ item, onSaved, onReload }: {
    item: InventoryItem; onSaved: (updated: InventoryItem) => void; onReload: () => void;
}) {
    const { saving, error, run } = useInventorySave();
    const [conflict, setConflict] = useState(false);
    const [name, setName] = useState(item.name);
    const [storage, setStorage] = useState(item.storage);
    const [shelfLife, setShelfLife] = useState(String(item.shelfLifeDays ?? ""));
    const [minimum, setMinimum] = useState(item.minimum);
    const changes = inventoryItemChanges(item, {
        name, storage, shelfLifeDays: shelfLife === "" ? null : Number(shelfLife), minimum: String(Number(minimum)),
    });
    const canSave = !conflict && !saving && !!name.trim() && minimum !== "" &&
        minimumPattern.test(String(Number(minimum))) && Object.keys(changes).length > 0;

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!canSave) return;
        void run(async () => onSaved(await updateInventoryItem(item, changes)), (failure) => {
            if (failure instanceof ApiError && failure.code === "IN_VERSION_CONFLICT") setConflict(true);
        });
    }

    return <form className="space-y-2 p-3 rounded-lg bg-[var(--background)] border border-[var(--border)]" onSubmit={submit}>
        <fieldset className="grid grid-cols-1 sm:grid-cols-2 gap-2 min-w-0" disabled={saving || conflict}>
            <div>
                <label className="form-label" htmlFor="ingredient-edit-name">Tên nguyên liệu</label>
                <input id="ingredient-edit-name" name="name" className="form-input" required maxLength={160}
                    value={name} onChange={event => setName(event.target.value)} />
            </div>
            <div>
                <label className="form-label" htmlFor="ingredient-edit-days">Hạn dùng (ngày)</label>
                <input id="ingredient-edit-days" name="shelfLifeDays" className="form-input" type="number" min="1" max="36500" step="1"
                    value={shelfLife} onChange={event => setShelfLife(event.target.value)} />
            </div>
            <div className="sm:col-span-2">
                <label className="form-label" htmlFor="ingredient-edit-storage">Bảo quản</label>
                <textarea id="ingredient-edit-storage" name="storage" className="form-input" rows={2} maxLength={1000}
                    value={storage} onChange={event => setStorage(event.target.value)} />
            </div>
        </fieldset>
        <div className="flex flex-wrap items-end gap-2">
            <div className="flex-1 min-w-[180px]"><label className="form-label" htmlFor="ingredient-edit-min">Thiết lập ngưỡng tồn an toàn ({item.baseUnit})</label><input id="ingredient-edit-min" name="minimum" type="number" min="0" max="999999999.999" step="0.001" className="form-input" value={minimum} onChange={event => setMinimum(event.target.value)} disabled={saving || conflict} required /></div>
            {conflict ? <button type="button" className="btn btn-primary" onClick={onReload}>Tải dữ liệu mới</button>
                : <button type="submit" className="btn btn-primary" disabled={!canSave}>{saving ? "Đang cập nhật…" : "Cập nhật nguyên liệu"}</button>}
        </div>
        <InventoryError message={error} />
    </form>;
}

function AddIngredient({ onClose, onSaved }: { onClose: () => void; onSaved: (item: InventoryItem) => void }) {
    const units = useInventoryQuery(listInventoryUnits);
    const { saving, error, run } = useInventorySave();
    const [dimension, setDimension] = useState<InventoryUnit["dimension"]>("MASS");
    const available = units.data?.filter((unit) => unit.dimension === dimension) ?? [];
    const close = () => { if (!saving) onClose(); };
    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const baseUnitId = String(form.get("baseUnitId"));
        const input = form.get("minimum");
        const minimum = input ? String(Number(input)) : "";
        const shelfLife = String(form.get("shelfLifeDays")).trim();
        if (!available.some((unit) => unit.id === baseUnitId) || !minimumPattern.test(minimum)) return;
        void run(async () => onSaved(await createInventoryItem({
            code: String(form.get("code")).trim().toUpperCase(),
            name: String(form.get("name")).trim(),
            group: String(form.get("group")) as InventoryGroup,
            baseUnitId,
            minimum,
            storage: String(form.get("storage")).trim(),
            shelfLifeDays: shelfLife ? Number(shelfLife) : null,
        })));
    }

    return <Modal isOpen title="Thêm nguyên liệu" size="lg" onClose={close}>
        <InventoryError message={units.error} retry={units.reload} />
        <form className="space-y-3" onSubmit={submit}>
            <fieldset className="space-y-3" disabled={saving}>
                <div><label className="form-label" htmlFor="ingredient-code">Mã nguyên liệu *</label><input id="ingredient-code" name="code" className="form-input" maxLength={40} pattern="[A-Za-z0-9_\-]+" required /></div>
                <div><label className="form-label" htmlFor="ingredient-name">Tên nguyên liệu *</label><input id="ingredient-name" name="name" className="form-input" maxLength={160} pattern=".*\S.*" required /></div>
                <div className="grid grid-cols-2 gap-3">
                    <div><label className="form-label" htmlFor="ingredient-new-group">Nhóm</label><select id="ingredient-new-group" name="group" className="form-input form-select">{Object.entries(GROUP_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
                    <div><label className="form-label" htmlFor="ingredient-new-dimension">Loại đại lượng</label><select id="ingredient-new-dimension" className="form-input form-select" value={dimension} onChange={(event) => setDimension(event.target.value as InventoryUnit["dimension"])}>{Object.entries(DIMENSION_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                    <div><label className="form-label" htmlFor="ingredient-base">Đơn vị chuẩn</label><select key={dimension} id="ingredient-base" name="baseUnitId" className="form-input form-select" disabled={!available.length} required>{available.length ? available.map((unit) => <option key={unit.id} value={unit.id}>{unit.code} · {unit.name}</option>) : <option value="">{units.loading ? "Đang tải…" : "Chưa có đơn vị"}</option>}</select></div>
                    <div><label className="form-label" htmlFor="ingredient-min">Tồn an toàn</label><input id="ingredient-min" name="minimum" type="number" min="0" max="999999999.999" step="0.001" className="form-input" required /></div>
                </div>
                <div><label className="form-label" htmlFor="ingredient-storage">Bảo quản</label><input id="ingredient-storage" name="storage" className="form-input" maxLength={1000} defaultValue="Khô, thoáng" /></div>
                <div><label className="form-label" htmlFor="ingredient-shelf-life">Hạn dùng tham chiếu (ngày; bỏ trống nếu không áp dụng)</label><input id="ingredient-shelf-life" name="shelfLifeDays" type="number" min="1" max="36500" className="form-input" defaultValue={365} /></div>
            </fieldset>
            <InventoryError message={error} />
            <div className="flex justify-end gap-2"><button type="button" className="btn btn-secondary" disabled={saving} onClick={close}>Hủy</button><button type="submit" className="btn btn-primary" disabled={saving || !available.length}>{saving ? "Đang lưu…" : "Lưu nguyên liệu"}</button></div>
        </form>
    </Modal>;
}
