import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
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
    createInventoryItem, getInventoryItem, inventoryItemChanges, listInventoryUnits, listManagedInventoryItems, updateInventoryItem,
    type InventoryGroup, type InventoryItem, type InventoryUnit,
} from "./inventory-api";
import { InventoryError, useInventoryQuery, useInventorySave } from "./inventory-ui";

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
    const items = useInventoryQuery(listManagedInventoryItems);
    const [search, setSearch] = useState("");
    const [group, setGroup] = useState("all");
    const [applied, setApplied] = useState({ search: "", group: "all" });
    const [selectedId, setSelectedId] = useState<string>();
    const [adding, setAdding] = useState(false);

    const normalized = applied.search.trim().normalize("NFC").toLocaleLowerCase("vi-VN");
    const filtered = items.data?.filter((item) =>
        (!normalized || `${item.code} ${item.name}`.normalize("NFC").toLocaleLowerCase("vi-VN").includes(normalized))
        && (applied.group === "all" || item.group === applied.group),
    ) ?? [];

    function clearFilters() {
        setSearch("");
        setGroup("all");
        setApplied({ search: "", group: "all" });
    }

    return (
        <div>
            <div className="page-header"><div><ManagementBreadcrumb groupTo="/inventory/products" /><h1 className="page-title">Quản lý nguyên liệu</h1><p className="page-subtitle">Danh mục nguyên liệu tách biệt với các lô nhập và lô chế biến.</p></div><span className="text-xs text-[var(--muted)]">Kho tổng &amp; khu chế biến</span></div>

            <section className="mb-6"><div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <StatCard label="Danh mục nguyên liệu" value={items.data ? String(items.data.length) : "—"} subLabel="Nguyên liệu và vật tư" tone="primary" icon={<KpiIcon kind="box" />} />
                <StatCard label="Dưới tồn an toàn" value="—" subLabel="Chưa có dữ liệu tồn khả dụng" tone="warning" icon={<KpiIcon kind="warning" />} />
                <StatCard label="Lô cận hạn 7 ngày" value="—" subLabel="Ưu tiên xuất FEFO" tone="warning" icon={<KpiIcon kind="clock" />} />
                <StatCard label="Có lô cách ly" value="—" subLabel="Chưa có dữ liệu lô" tone="danger" icon={<KpiIcon kind="warning" />} />
            </div></section>

            <section className="card mb-6 border-l-4 border-[var(--warning)]"><h2 className="text-sm font-bold mb-1">Tồn khả dụng theo lô</h2><p className="text-sm text-[var(--muted)]">Tồn khả dụng là tổng số lượng các lô còn hạn, đạt chất lượng và chưa bị khóa tại vị trí đang xem. Lô cách ly/hết hạn không được tính vào khả dụng.</p></section>

            <section className="card mb-6"><div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-end">
                <div><label className="form-label" htmlFor="ingredient-search">Tìm kiếm</label><input id="ingredient-search" className="form-input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Mã hoặc tên nguyên liệu..." /></div>
                <div><label className="form-label" htmlFor="ingredient-group">Nhóm</label><select id="ingredient-group" className="form-input form-select" value={group} onChange={(event) => setGroup(event.target.value)}><option value="all">Tất cả nhóm</option>{Object.entries(GROUP_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
                <div><label className="form-label" htmlFor="ingredient-status">Trạng thái lô/tồn</label><select id="ingredient-status" className="form-input form-select" disabled><option>Chưa có dữ liệu lô/tồn</option></select></div>
                <div className="flex gap-2"><button type="button" className="btn btn-secondary" onClick={clearFilters}>Xóa lọc</button><button type="button" className="btn btn-primary" onClick={() => setApplied({ search, group })}>Áp dụng</button></div>
            </div></section>

            <section className="card p-0 overflow-hidden"><div className="p-4 md:p-5 border-b border-[var(--border)] flex flex-wrap justify-between gap-3"><div><h2 className="font-bold">Danh mục nguyên liệu</h2><p className="text-sm text-[var(--muted)] mt-1">Một nguyên liệu có thể có nhiều lô với hạn dùng và chất lượng khác nhau.</p></div>{canManage && <button className="btn btn-primary" onClick={() => setAdding(true)}>Thêm nguyên liệu</button>}</div>
                {items.error && <div className="p-4"><InventoryError message={items.error} retry={items.reload} /></div>}
                <DataTable><table className="w-full text-sm text-left"><thead className="bg-[var(--background)] text-[var(--muted)]"><tr>{["Mã", "Tên nguyên liệu", "Nhóm", "Đơn vị chuẩn", "Lô đang quản lý", "Khả dụng kho tổng", "Tồn an toàn", "Trạng thái"].map((label) => <th key={label} className="px-4 py-3 font-semibold">{label}</th>)}</tr></thead><tbody>
                    {items.loading ? <tr><td colSpan={8} className="px-4 py-8 text-center" role="status">Đang tải danh mục nguyên liệu…</td></tr>
                        : items.data && (filtered.length === 0 ? <tr><td colSpan={8} className="px-4 py-8 text-center text-[var(--muted)]">Không tìm thấy nguyên liệu phù hợp.</td></tr>
                        : filtered.map((item) => <tr key={item.id} className="border-t border-[var(--border)] hover:bg-[var(--background)]">
                            <td className="px-4 py-3 font-semibold">{item.code}</td>
                            <td className="px-4 py-3"><button className="text-left font-medium text-[var(--primary)]" onClick={() => setSelectedId(item.id)}>{item.name}</button></td>
                            <td className="px-4 py-3">{item.group ? GROUP_LABEL[item.group] : "—"}</td>
                            <td className="px-4 py-3">{item.baseUnit} · {DIMENSION_LABEL[item.dimension].toLocaleLowerCase("vi-VN")}</td>
                            <td className="px-4 py-3">—</td><td className="px-4 py-3">—</td>
                            <td className="px-4 py-3">{Number(item.minimum).toLocaleString("vi-VN")} {item.baseUnit}</td>
                            <td className="px-4 py-3"><Badge variant={item.isActive ? "success" : "gray"}>{item.isActive ? "Đang dùng" : "Ngừng dùng"}</Badge></td>
                        </tr>))}
                </tbody></table></DataTable>
            </section>

            {selectedId && <IngredientDetails key={selectedId} id={selectedId} canManage={canManage}
                onClose={() => setSelectedId(undefined)} onUpdated={items.reload} />}
            {adding && canManage && <AddIngredient onClose={() => setAdding(false)} onSaved={(item) => {
                setAdding(false);
                items.reload();
                toast.success(`Đã thêm nguyên liệu ${item.code}.`);
            }} />}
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
            <DataTable><table className="w-full text-sm"><thead><tr>{["Lô/mẻ", "Ngày SX", "Hạn dùng", "SL", "Vị trí", "Chất lượng"].map((label) => <th key={label} className="px-2 py-2 text-left">{label}</th>)}</tr></thead>
                <tbody><tr><td colSpan={6} className="px-2 py-2 text-[var(--muted)]">Chưa có thông tin lô cho nguyên liệu này.</td></tr></tbody>
            </table></DataTable>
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
