import PageFilter, { PageFilterField, PageFilterSelect } from "../../components/common/PageFilter";
import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import { useMemo, useRef, useState, type FormEvent } from "react";
import Badge from "../../components/common/Badge";
import DataTable from "../../components/common/DataTable";
import Modal from "../../components/common/Modal";
import type { DemoCategory } from "../shared/business-demo";
import { useOriginalCatalog } from "./useOriginalCatalog";
import { inventoryError, saveCategory } from "./inventory-api";
import { canOperate } from "../shared/operations-api";
import { ApiError } from "../../utils/backend-auth";
import { useToast } from "../../components/common/useToast";

export default function CategoriesPage() {
    const { data, records, reload } = useOriginalCatalog("categories");
    const toast = useToast();
    const canEdit = canOperate("catalog.manage");
    const [search, setSearch] = useState("");
    const [status, setStatus] = useState("all");
    const [applied, setApplied] = useState({ search: "", status: "all" });
    const [modalOpen, setModalOpen] = useState(false);
    const [saving, setSaving] = useState(false);
    const savingRef = useRef(false);
    const [editing, setEditing] = useState<DemoCategory | null>(null);
    const [form, setForm] = useState({ code: "", name: "", description: "", active: true });

    const rows = useMemo(() => data.categories.filter((category) =>
        (!applied.search || `${category.code} ${category.name}`.toLocaleLowerCase("vi-VN").includes(applied.search.trim().toLocaleLowerCase("vi-VN")))
        && (applied.status === "all" || (applied.status === "active" ? category.active : !category.active))), [data.categories, applied]);
    const productsIn = (category: DemoCategory) => data.products.filter((product) => product.category === category.key).length;
    const openNew = () => { setEditing(null); setForm({ code: `cat-${String(data.categories.length + 1).padStart(2, "0")}`, name: "", description: "", active: true }); setModalOpen(true); };
    const openEdit = (category: DemoCategory) => { setEditing(category); setForm({ code: category.code, name: category.name, description: category.description, active: category.active }); setModalOpen(true); };

    async function submit(event: FormEvent) {
        event.preventDefault();
        if (!canEdit || savingRef.current) return;
        const code = form.code.trim().toLowerCase();
        const name = form.name.trim();
        if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(code) || code.length > 60) {
            toast.error("Mã nhóm chỉ gồm chữ thường a-z, số 0-9 và dấu gạch nối (tối đa 60 ký tự).");
            return;
        }
        if (!name || name.length > 120) {
            toast.error("Tên nhóm không được để trống và tối đa 120 ký tự.");
            return;
        }
        savingRef.current = true;
        setSaving(true);
        try {
            await saveCategory(editing?.id, {
                code, name, description: form.description.trim() || null,
                sortOrder: records?.categories.find((row) => row.id === editing?.id)?.sortOrder ?? 0, isActive: form.active,
            });
            toast.success(editing ? "Đã cập nhật nhóm món." : "Đã thêm nhóm món mới.");
            setModalOpen(false);
            reload();
        } catch (error) {
            if (editing && error instanceof ApiError && error.code === "CA_CATEGORY_IN_USE") {
                setForm(current => ({ ...current, active: editing.active }));
            }
            toast.error(inventoryError(error));
        } finally {
            savingRef.current = false;
            setSaving(false);
        }
    }

    return (
        <div>
            <div className="page-header"><div><ManagementBreadcrumb groupTo="/inventory/products" /><h1 className="page-title">Nhóm món đồ uống</h1><p className="page-subtitle">Nhóm dùng để phân loại menu; số món được tính trực tiếp từ danh mục sản phẩm.</p></div></div>

            <PageFilter onClear={() => { setSearch(""); setStatus("all"); setApplied({ search: "", status: "all" }); }} onApply={() => setApplied({ search, status })}>
                <PageFilterField label="Tìm kiếm" htmlFor="category-search">
                    <input id="category-search" className="form-input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Mã hoặc tên nhóm..." />
                </PageFilterField>
                <PageFilterField label="Trạng thái" htmlFor="category-status">
                    <PageFilterSelect id="category-status" value={status} onChange={(event) => setStatus(event.target.value)}>
                        <option value="all">Tất cả trạng thái</option>
                        <option value="active">Đang dùng</option>
                        <option value="inactive">Ngừng dùng</option>
                    </PageFilterSelect>
                </PageFilterField>
            </PageFilter>

            <section className="card p-0 overflow-hidden"><div className="p-4 md:p-5 border-b border-[var(--border)] flex flex-wrap justify-between gap-3"><div><h2 className="font-bold">Danh mục nhóm món</h2><p className="text-sm text-[var(--muted)] mt-1">Số món lấy từ menu hiện hành, không lưu số đếm tĩnh.</p></div><button className="btn btn-primary" disabled={!canEdit} onClick={openNew}>+ Thêm nhóm món</button></div><DataTable><table className="w-full text-sm text-left"><thead className="bg-[var(--background)] text-[var(--muted)]"><tr>{["Mã nhóm", "Tên nhóm", "Số món", "Mô tả", "Trạng thái", "Thao tác"].map((label) => <th key={label} className="px-4 py-3 font-semibold">{label}</th>)}</tr></thead><tbody>{rows.length === 0 ? <tr><td colSpan={6} className="px-4 py-8 text-center text-[var(--muted)]">Không có nhóm phù hợp.</td></tr> : rows.map((category) => <tr key={category.id} className="border-t border-[var(--border)]"><td className="px-4 py-3 font-semibold">{category.code}</td><td className="px-4 py-3">{category.name}</td><td className="px-4 py-3">{productsIn(category)}</td><td className="px-4 py-3">{category.description || "—"}</td><td className="px-4 py-3"><Badge variant={category.active ? "success" : "danger"}>{category.active ? "Đang dùng" : "Ngừng dùng"}</Badge></td><td className="px-4 py-3"><button className="btn btn-secondary" disabled={!canEdit} onClick={() => openEdit(category)}>Chỉnh sửa</button></td></tr>)}</tbody></table></DataTable></section>

            <Modal isOpen={modalOpen} title={editing ? "Cập nhật nhóm món" : "Thêm nhóm món"} onClose={() => !saving && setModalOpen(false)}><form onSubmit={submit} className="space-y-4"><div><label className="form-label" htmlFor="cat-code">Mã nhóm *</label><input id="cat-code" readOnly={!!editing} maxLength={60} pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="vd: tra-sua" className="form-input" value={form.code} onChange={(event) => setForm((current) => ({ ...current, code: event.target.value.toLowerCase() }))} required /></div><div><label className="form-label" htmlFor="cat-name">Tên nhóm *</label><input id="cat-name" maxLength={120} pattern=".*\S.*" className="form-input" value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} required /></div><div><label className="form-label" htmlFor="cat-desc">Mô tả</label><textarea id="cat-desc" maxLength={1000} className="form-input form-textarea" rows={3} value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} /></div><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.active} onChange={(event) => setForm((current) => ({ ...current, active: event.target.checked }))} /> Đang sử dụng</label><div className="flex justify-end gap-2"><button type="button" className="btn btn-secondary" disabled={saving} onClick={() => setModalOpen(false)}>Hủy</button><button type="submit" className="btn btn-primary" disabled={saving}>{saving ? "Đang lưu…" : "Lưu nhóm"}</button></div></form></Modal>
        </div>
    );
}
