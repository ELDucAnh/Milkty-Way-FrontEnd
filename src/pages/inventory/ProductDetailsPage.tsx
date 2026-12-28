import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import { useState } from "react";
import {
    can,
    canVisit,
    scopedBranch,
} from "../../utils/auth";
import { productStatusAtStore } from "../shared/product-branch-status";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import Badge from "../../components/common/Badge";
import DataTable from "../../components/common/DataTable";
import Modal from "../../components/common/Modal";
import { useToast } from "../../components/common/useToast";
import { formatCurrency, formatDate } from "../shared/formatters";
import { getIngredient, getStore } from "../shared/business-demo";
import { workflowStatuses } from "./catalog-workflow-api";
import { useOriginalCatalog } from "./useOriginalCatalog";
import { ComboEditor, OptionsEditor, ProductStatusEditor, VariantEditor } from "./ProductConfiguration";
import ProductBranchAvailability from "./ProductBranchAvailability";
import { deleteProduct, deleteProductImage, type ProductDetail, type ProductLock } from "./inventory-api";
import { InventoryError, useInventorySave } from "./inventory-ui";
import { canOperate } from "../shared/operations-api";

const STATUS_LABEL = { active: "Đang bán", "branch-locked": "Khóa tại cửa hàng", inactive: "Ngừng bán", "pending-recipe": "Chờ duyệt công thức" } as const;
const STATUS_VARIANT = { active: "success", "branch-locked": "warning", inactive: "danger", "pending-recipe": "warning" } as const;

function DeleteProductDialog({ product, image, onClose, onDeleted }: {
    product: ProductDetail;
    image: boolean;
    onClose: () => void;
    onDeleted: () => void;
}) {
    const { saving, error, run } = useInventorySave();
    const action = image ? "Xóa ảnh món" : "Xóa món";
    const close = () => { if (!saving) onClose(); };
    return (
        <Modal open title={action} onClose={close} size="sm" closeOnBackdrop={false}>
            <form className="space-y-4" onSubmit={(event) => {
                event.preventDefault();
                void run(async () => {
                    await (image ? deleteProductImage(product.id) : deleteProduct(product.id));
                    onDeleted();
                });
            }}>
                <p className="text-sm">
                    {image
                        ? <>Bạn muốn xóa ảnh đã lưu của <strong>{product.name}</strong>?</>
                        : <>Bạn muốn xóa bản nháp <strong>{product.name}</strong> ({product.code})? Thao tác này không thể hoàn tác.</>}
                </p>
                <InventoryError message={error} />
                <div className="flex flex-wrap justify-end gap-2">
                    <button type="button" className="btn btn-secondary" disabled={saving} onClick={close}>Hủy</button>
                    <button type="submit" className="btn btn-danger" disabled={saving}>{saving ? "Đang xóa…" : "Xác nhận xóa"}</button>
                </div>
            </form>
        </Modal>
    );
}

export default function ProductDetailsPage() {
    const navigate = useNavigate();
    const toast = useToast();
    const { id } = useParams<{ id: string }>();
    const [params, setParams] = useSearchParams();
    const { data, records, loading, reload } = useOriginalCatalog("detail", id);
    const original = data.products[0];
    const config = params.get("config");
    const detail = records?.detail;
    const canManage = can("product.manage");
    const canManageLocks = canOperate("catalog.branchAvailability");
    const [lockEdits, setLockEdits] = useState<{ productId: string; locks: Map<string, ProductLock | null> }>();
    const editedLocks = lockEdits && lockEdits.productId === detail?.id ? lockEdits.locks : undefined;
    const lockedStoreIds = original && editedLocks ? original.lockedStoreIds.filter((code) => !editedLocks.has(code))
        .concat([...editedLocks].flatMap(([code, lock]) => lock ? [code] : [])) : original?.lockedStoreIds ?? [];
    const product = original ? {
        ...original,
        lockedStoreIds,
        status: detail?.status === "ACTIVE" ? (lockedStoreIds.length ? "branch-locked" as const : "active" as const) : original.status,
    } : original;
    const closeConfig = () => setParams({}, { replace: true });
    const configSaved = () => { closeConfig(); reload(); toast.success("Đã lưu cấu hình món."); };
    const toppings = detail?.optionGroups.filter(({ kind }) => kind === "TOPPING").flatMap(({ values }) => values) ?? [];

    const branchId = scopedBranch();

    const store = branchId
        ? data.stores.find(item => item.code === branchId)
        : undefined;

    const status = product
        ? productStatusAtStore(product, store?.id ?? null)
        : null;

    const statusLabel =
        branchId && !store
            ? `Chưa tìm thấy cửa hàng của ${branchId}`
            : status
                ? (
                    branchId && status === "branch-locked"
                        ? `${branchId} tạm khóa`
                        : STATUS_LABEL[status]
                )
                : "";

    const statusVariant =
        branchId && !store
            ? "warning"
            : status
                ? STATUS_VARIANT[status]
                : "gray";

    const canApprove = canOperate("catalog.approve");
    const cogsBySize = new Map<string, number>();
    for (const detailRow of records?.recipeDetails ?? []) {
        if (detailRow.targetType === "VARIANT" && detailRow.status === "APPROVED" && detailRow.variantId) {
            const costVnd = detailRow.cost?.totalVnd ?? detailRow.estimatedCostVnd ?? null;
            if (costVnd != null) {
                const matchVariant = detail?.variants.find((v) => v.id === detailRow.variantId);
                if (matchVariant) cogsBySize.set(matchVariant.sizeCode, Number(costVnd));
            }
        }
    }
    return (
        <div>
            {detail && canManage && config === "options" && <OptionsEditor key={`opt-${detail.lockVersion}`} product={detail} onClose={closeConfig} onSaved={configSaved} onReload={reload} />}
            {detail && canApprove && config === "status" && <ProductStatusEditor key={`st-${detail.lockVersion}`} product={detail} onClose={closeConfig} onSaved={configSaved} onReload={reload} />}
            {detail && canManage && config === "variant" && <VariantEditor key={`var-${detail.lockVersion}-${params.get("variantId") ?? "new"}`} product={detail} variantId={params.get("variantId") ?? undefined}
                onClose={closeConfig} onSaved={configSaved} onReload={reload} />}
            {detail?.type === "COMBO" && canManage && config === "combo" && <ComboEditor key={`cmb-${detail.lockVersion}`} product={detail}
                onClose={closeConfig} onSaved={configSaved} onReload={reload} />}
            {records && detail && config === "locks" && canManageLocks && <ProductBranchAvailability key={detail.id}
                productId={detail.id} isActive={detail.status === "ACTIVE"} branches={records.branches}
                branchLocks={records.locks} editedLocks={editedLocks} onChanged={(code, lock) => setLockEdits((previous) => {
                    const locks = new Map(previous?.productId === detail.id ? previous.locks : []);
                    locks.set(code, lock);
                    return { productId: detail.id, locks };
                })} />}
            {detail?.imageUrl && canManage && config === "delete-image" && (
                <DeleteProductDialog key="image" product={detail} image onClose={closeConfig} onDeleted={() => {
                    closeConfig();
                    reload();
                    toast.success("Đã xóa ảnh món.");
                }} />
            )}
            {detail?.status === "DRAFT" && canManage && config === "delete-product" && (
                <DeleteProductDialog key="product" product={detail} image={false} onClose={closeConfig} onDeleted={() => {
                    navigate("/inventory/products", { replace: true });
                    toast.success("Đã xóa món.");
                }} />
            )}
            <div className="page-header"><div>
                <ManagementBreadcrumb label="Chi tiết sản phẩm" />
                <h1 className="page-title">{product ? "Chi tiết món & công thức" : "Không tìm thấy sản phẩm"}</h1>
                <p className="page-subtitle">{product ? "Giá chuẩn, giá vốn định mức, topping và lịch sử phiên bản công thức." : "Không tìm thấy sản phẩm theo mã này."}</p>
            </div></div>

            {loading ? <p role="status">Đang tải sản phẩm…</p> : !product ? <section className="card"><h2 className="font-bold mb-2">Sản phẩm không tồn tại</h2><p className="text-sm text-[var(--muted)] mb-4">Không có sản phẩm khớp với mã “{id ?? ""}”. Không thay thế bằng một sản phẩm mặc định.</p><button className="btn btn-primary" onClick={() => navigate("/inventory/products")}>Quay lại danh mục</button></section> : <>
                <section className="card mb-6 border-l-4 border-[var(--info)]"><h2 className="text-sm font-bold mb-1">Lịch sử bất biến</h2><p className="text-sm text-[var(--muted)]">Đơn hàng đã chốt giữ giá và phiên bản công thức tại thời điểm bán. Sửa công thức tạo phiên bản mới, không ghi đè phiên bản cũ.</p></section>

                <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 mb-6">
                    <section className="card xl:col-span-2"><div className="flex flex-wrap justify-between gap-4"><div className="flex items-start gap-4">{detail?.imageUrl && <img src={detail.imageUrl} alt={product.name} className="w-20 h-20 rounded-xl object-cover border border-[var(--border)] shrink-0" />}<div><p className="text-xs text-[var(--muted)]">MÃ MÓN · {product.code}</p><h2 className="text-xl font-bold mt-1">{product.name}</h2><p className="text-sm text-[var(--muted)] mt-2">Nhóm {data.categories.find((item) => item.key === product.category)?.name ?? product.category} · Menu lõi toàn chuỗi</p></div></div><Badge variant={statusVariant}>{statusLabel}</Badge></div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-6">{product.variants.map((variant) => {
                            const cogs = cogsBySize.get(variant.size) ?? product.cogsBySize[variant.size] ?? null;
                            return <div key={variant.size} className="rounded-xl border border-[var(--border)] p-4"><p className="text-sm text-[var(--muted)]">Giá size {variant.size}</p><p className="text-lg font-bold mt-1">{Number.isFinite(variant.price) ? formatCurrency(variant.price) : "—"}</p><p className="text-xs text-[var(--muted)]">COGS: {cogs == null ? "Chưa xác định" : formatCurrency(cogs)}</p></div>;
                        })}</div>
                        <div className="flex flex-wrap justify-end gap-2 mt-5">
                            {canApprove && detail && <button type="button" className="btn btn-secondary" onClick={() => setParams({ config: "status" })}>{detail.status === "ACTIVE" ? "Ngừng bán / Trạng thái" : "Mở bán / Trạng thái"}</button>}
                            {canManage && detail && <>
                                <button type="button" className="btn btn-secondary" onClick={() => setParams({ config: "variant" })}>Cấu hình Size</button>
                                {detail.type !== "FOOD" && <button type="button" className="btn btn-secondary" onClick={() => setParams({ config: "options" })}>Tùy chọn &amp; Topping</button>}
                                {detail.type === "COMBO" && <button type="button" className="btn btn-secondary" onClick={() => setParams({ config: "combo" })}>Thành phần Combo</button>}
                            </>}
                            {canManageLocks && detail && <button type="button" className="btn btn-secondary" onClick={() => setParams({ config: "locks" })}>Khóa bán theo CN</button>}
                            {canManage && detail?.imageUrl && <button type="button" className="btn btn-secondary" onClick={() => setParams({ config: "delete-image" })}>Xóa ảnh món</button>}
                            {canManage && detail?.status === "DRAFT" && <button type="button" className="btn btn-danger" onClick={() => setParams({ config: "delete-product" })}>Xóa món</button>}
                            {canManage && (
                                <button
                                    className="btn btn-primary"
                                    onClick={() => {
                                        if (!can("product.manage")) return;
                                        navigate("/inventory/products/new");
                                    }}
                                >
                                    Khai báo món mới
                                </button>
                            )}
                        </div>
                    </section>

                    <aside className="card"><h2 className="font-bold mb-3">Thông tin quản lý</h2><dl className="space-y-3 text-sm"><div className="flex justify-between gap-3"><dt className="text-[var(--muted)]">Size hỗ trợ</dt><dd>{product.variants.map((variant) => variant.size).join(", ")}</dd></div><div className="flex justify-between gap-3"><dt className="text-[var(--muted)]">Trạng thái</dt><dd>{statusLabel}</dd></div><div className="flex justify-between gap-3"><dt className="text-[var(--muted)]">Cửa hàng khóa món</dt><dd>{product.lockedStoreIds.length ? product.lockedStoreIds.map((storeId) => getStore(data, storeId)?.code ?? storeId).join(", ") : "Không có"}</dd></div></dl><h3 className="font-semibold mt-5 mb-2">Topping</h3>{toppings.length ? toppings.map((topping) => <p key={topping.optionValueId} className="text-sm">{topping.name} · {topping.isDefault ? "Mặc định" : "Tùy chọn"} · {topping.currentPriceVnd == null ? "—" : formatCurrency(topping.currentPriceVnd)}</p>) : <p className="text-sm text-[var(--muted)]">Chưa khai báo topping.</p>}{canVisit("/production/recipes") && (
                        <button
                            className="btn btn-secondary w-full mt-5"
                            onClick={() => {
                                if (!canVisit("/production/recipes")) return;
                                navigate("/production/recipes");
                            }}
                        >
                            Mở biểu mẫu công thức
                        </button>
                    )}</aside>
                </div>

                <section className="card p-0 overflow-hidden mb-6"><div className="p-4 md:p-5 border-b border-[var(--border)]"><h2 className="font-bold">Định mức công thức theo size</h2><p className="text-sm text-[var(--muted)] mt-1">Các dòng được lấy từ công thức và phiên bản đã lưu.</p></div><DataTable><table className="w-full text-sm text-left"><thead className="bg-[var(--background)] text-[var(--muted)]"><tr>{["Công thức", "Size / PB", "Nguyên liệu", "Định lượng", "Loại sử dụng", "Ghi chú"].map((label) => <th key={label} className="px-4 py-3 font-semibold">{label}</th>)}</tr></thead><tbody>{data.recipes.filter((recipe) => recipe.productId === product.id).flatMap((recipe) => recipe.ingredients.map((line) => <tr key={`${recipe.id}-${line.id}`} className="border-t border-[var(--border)]"><td className="px-4 py-3 font-mono text-xs">{recipe.code}</td><td className="px-4 py-3">{recipe.size} · v{recipe.version}</td><td className="px-4 py-3">{getIngredient(data, line.ingredientId)?.name ?? "Nguyên liệu không còn trong danh mục"}</td><td className="px-4 py-3 tabular-nums">{line.quantity} {line.unit}</td><td className="px-4 py-3">{line.useType === "required" ? "Bắt buộc" : line.useType === "default-topping" ? "Topping mặc định" : "Topping tùy chọn"}</td><td className="px-4 py-3">{line.optionRule || line.note || "—"}</td></tr>))}</tbody></table></DataTable></section>

                <section className="card p-0 overflow-hidden"><div className="p-4 md:p-5 border-b border-[var(--border)]"><h2 className="font-bold">Lịch sử phiên bản công thức</h2><p className="text-sm text-[var(--muted)] mt-1">Không xóa phiên bản đã được sử dụng trong đơn hàng.</p></div><DataTable><table className="w-full text-sm text-left"><thead className="bg-[var(--background)] text-[var(--muted)]"><tr>{["Mã công thức", "Size / PB", "Ngày hiệu lực", "Thay đổi", "Người duyệt", "Trạng thái"].map((label) => <th key={label} className="px-4 py-3 font-semibold">{label}</th>)}</tr></thead><tbody>{records?.recipeHistory.map((recipe) => <tr key={recipe.id} className="border-t border-[var(--border)]"><td className="px-4 py-3 font-mono text-xs">{recipe.code}</td><td className="px-4 py-3">{recipe.size} · v{recipe.version}</td><td className="px-4 py-3">{formatDate(recipe.effectiveDate)}</td><td className="px-4 py-3">{recipe.changeReason || "—"}</td><td className="px-4 py-3">{recipe.approver || "Chưa phân công"}</td><td className="px-4 py-3"><Badge variant={recipe.status === "APPROVED" ? "success" : recipe.status === "PENDING_APPROVAL" ? "warning" : "info"}>{workflowStatuses[recipe.status]}</Badge></td></tr>)}</tbody></table></DataTable></section>
            </>}
        </div>
    );
}
