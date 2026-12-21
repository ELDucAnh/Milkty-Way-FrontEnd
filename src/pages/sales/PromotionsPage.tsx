import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import "./promotions.css";
import PromotionActions, { ActionDialog } from "./PromotionActions";
import ProgressBar from "../../components/common/ProgressBar";
import { scopedBranch } from "../../utils/auth";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, InputHTMLAttributes } from "react";
import Badge from "../../components/common/Badge";
import type { BadgeVariant } from "../../components/common/Badge";
import DataTable from "../../components/common/DataTable";
import Modal from "../../components/common/Modal";
import { useToast } from "../../components/common/useToast";
import {
    channelLabels,
    formatCurrency,
    formatDate,
    parseVietnameseDate,
    shiftLabels,
} from "./sales-support";
import { ApiError, getBackendStaff } from "../../utils/backend-auth";
import { listCategories } from "../inventory/inventory-api";
import { usePromotionData } from "./usePromotionData";
import { canOperate } from "../shared/operations-api";
import {
    activatePromotion, channelText, conflictCodesFor, deletePromotionDraft, needsProductLookup, loadPromotionProducts, promotionDetail,
    promotionError, ruleText, savePromotion, usageCapacity, type Promotion, type PromotionFields,
} from "./promotions-api";

type PromotionStatus = Lowercase<Promotion["effectiveStatus"]>;
type PromotionDiscountType = Lowercase<PromotionFields["discountType"]> | "none";
type PromotionShift = "all" | "morning" | "afternoon" | "evening";
const shiftHours = {
    all: ["00:00", "23:59"], morning: ["00:00", "12:00"],
    afternoon: ["12:00", "18:00"], evening: ["18:00", "23:59"],
} as const;

function shiftFor(from: string, to: string): PromotionShift | "custom" {
    return (Object.keys(shiftHours) as PromotionShift[]).find(key =>
        shiftHours[key][0] === from && shiftHours[key][1] === to) ?? "custom";
}

// Free-form labels have no fields in the API. Keep them separate from the
// public description and never use them in pricing or eligibility checks.
function noteKey(row: Promotion) {
    return `milktyway.promotion.notes:${getBackendStaff()?.id}:${row.id}`;
}

function promotionNotes(row: Promotion) {
    try {
        const notes = JSON.parse(localStorage.getItem(noteKey(row)) ?? "null");
        if (typeof notes?.benefit === "string" && typeof notes?.naturalRuleText === "string") return {
            benefit: String(notes.benefit), naturalRuleText: String(notes.naturalRuleText) || null,
        };
    } catch { /* Storage can be unavailable. Use the API configuration. */ }
    return { benefit: "", naturalRuleText: null };
}
const channels = {
    all: ["COUNTER", "TAKEAWAY", "ONLINE"],
    counter: ["COUNTER"], takeaway: ["TAKEAWAY"], online: ["ONLINE"],
    counterTakeaway: ["COUNTER", "TAKEAWAY"], counterOnline: ["COUNTER", "ONLINE"],
    takeawayOnline: ["TAKEAWAY", "ONLINE"],
} satisfies Record<string, PromotionFields["channels"]>;
type PromotionChannel = keyof typeof channels;

const dateText = (date: string) => date.split("-").reverse().join("/");

function formFor(row: Promotion): PromotionForm {
    const channel = (Object.keys(channels) as PromotionChannel[]).find(key =>
        channels[key].length === row.channels.length && channels[key].every(item => row.channels.includes(item)));
    return {
        name: row.name, code: row.code, description: row.description,
        startDate: dateText(row.startsOn), endDate: dateText(row.endsOn),
        hourFrom: row.hourFrom, hourTo: row.hourTo, channel: channel ?? "all",
        ...promotionNotes(row), giftProductId: "",
        branchMode: row.branchMode.toLowerCase() as PromotionForm["branchMode"],
        branchIds: row.branches.map(branch => branch.id),
        productId: row.product?.id ?? "", productCategory: row.category?.id ?? "",
        minQuantity: String(row.minQuantity), budget: String(row.budgetVnd), usageLimit: String(row.usageLimit),
        stackable: row.stacking === "STACKABLE", stackWithMemberTier: row.stackWithMemberTier,
        priority: String(row.priority), discountType: row.discountType.toLowerCase() as PromotionDiscountType,
        discountValue: String(row.discountValue), buyQuantity: String(row.buyQuantity ?? 2),
        giftQuantity: String(row.giftQuantity ?? 1), usageScope: row.usageScope.toLowerCase() as PromotionForm["usageScope"],
        oncePerMember: row.oncePerMember,
    };
}

function fieldsFor(form: PromotionForm, editing: Promotion | null): PromotionFields {
    const startsOn = parseVietnameseDate(form.startDate);
    const endsOn = parseVietnameseDate(form.endDate);
    const validTime = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
    if (!startsOn || !endsOn || startsOn > endsOn || !validTime.test(form.hourFrom) ||
        !validTime.test(form.hourTo) || form.hourFrom >= form.hourTo) {
        throw new Error("Kiểm tra ngày áp dụng. Giờ bắt đầu phải trước giờ kết thúc trong ngày.");
    }
    const priority = Number(form.priority);
    if (!Number.isInteger(priority) || priority < 1 || priority > 5) throw new Error("Nhập ưu tiên từ 1 đến 5.");
    if (form.giftProductId.trim()) throw new Error("Chưa hỗ trợ SKU quà riêng. Hãy xóa SKU và cấu hình ưu đãi trước khi lưu.");
    const code = form.code.trim().toUpperCase() || editing?.code || `KM-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    if (!form.name.trim() || !/^[A-Z0-9-]{3,30}$/.test(code)) {
        throw new Error("Nhập tên và mã từ 3 đến 30 ký tự gồm chữ A–Z, số hoặc dấu gạch ngang.");
    }
    if (form.discountType === "none") throw new Error("Chọn loại ưu đãi.");
    const gift = form.discountType === "buy_x_get_y";
    const discountValue = gift ? 0 : Number(form.discountValue);
    if ((form.discountType === "percent" && (discountValue < 1 || discountValue > 100)) ||
        (form.discountType === "fixed" && (discountValue < 1000 || discountValue > 10000000))) {
        throw new Error("Mức giảm phải từ 1–100% hoặc 1.000–10.000.000 ₫.");
    }
    const branchMode = form.branchMode.toUpperCase() as PromotionFields["branchMode"];
    if (branchMode !== "ALL" && !form.branchIds.length && !(editing?.branchMode === branchMode && !editing.branches.length)) {
        throw new Error("Chọn ít nhất một chi nhánh.");
    }
    return {
        code, name: form.name.trim(), description: form.description.trim(), startsOn, endsOn,
        hourFrom: form.hourFrom, hourTo: form.hourTo, channels: channels[form.channel],
        branchMode, branchIds: branchMode === "ALL" ? [] : form.branchIds,
        productId: form.productId || null, categoryId: form.productCategory || null,
        discountType: form.discountType.toUpperCase() as PromotionFields["discountType"], discountValue,
        buyQuantity: gift ? Number(form.buyQuantity) : null, giftQuantity: gift ? Number(form.giftQuantity) : null,
        minQuantity: Number(form.minQuantity), budgetVnd: Number(form.budget), usageLimit: Number(form.usageLimit),
        usageScope: form.usageScope.toUpperCase() as PromotionFields["usageScope"],
        oncePerMember: form.oncePerMember, stackWithMemberTier: form.stackWithMemberTier,
        stacking: form.stackable ? "STACKABLE" : "EXCLUSIVE", priority,
    };
}

interface PromotionForm {
    name: string;
    code: string;
    description: string;
    startDate: string;
    endDate: string;
    hourFrom: string;
    hourTo: string;
    channel: PromotionChannel;
    benefit: string;
    naturalRuleText: string | null;
    giftProductId: string;
    branchMode: "all" | "include" | "exclude";
    stackWithMemberTier: boolean;
    priority: string;
    discountType: PromotionDiscountType;
    discountValue: string;
    buyQuantity: string;
    giftQuantity: string;
    usageScope: Lowercase<Promotion["usageScope"]>;
    oncePerMember: boolean;
    productCategory: string;

    branchIds: string[];
    productId: string;
    minQuantity: string;
    budget: string;
    usageLimit: string;
    stackable: boolean;
}

interface PromotionFilters {
    search: string;
    status: string;
    channel: string;
}

interface PromotionInputProps extends InputHTMLAttributes<HTMLInputElement> {
    id: string;
    label: string;
    wrapperClassName?: string;
}

function PromotionInput({
    id,
    label,
    wrapperClassName = "",
    ...props
}: PromotionInputProps) {
    return (
        <div className={wrapperClassName}>
            <label className="form-label" htmlFor={id}>{label}</label>
            <input id={id} className="form-input w-full h-11" {...props} />
        </div>
    );
}

const statusLabels: Record<PromotionStatus, string> = {
    draft: "Nháp",
    scheduled: "Sắp diễn ra",
    active: "Đang áp dụng",
    ended: "Đã kết thúc",
};

const statusVariants: Record<PromotionStatus, BadgeVariant> = {
    draft: "gray",
    scheduled: "info",
    active: "success",
    ended: "gray",
};

const emptyFilters: PromotionFilters = {
    search: "",
    status: "",
    channel: "",
};

function createForm(): PromotionForm {
    return {
        name: "",
        code: "",
        description: "",
        startDate: "",
        endDate: "",
        hourFrom: "08:00",
        hourTo: "22:00",
        channel: "all",
        benefit: "",
        naturalRuleText: null,
        giftProductId: "",
        branchMode: "include",
        branchIds: [],
        productId: "",
        minQuantity: "",
        budget: "",
        usageLimit: "",
        stackable: false,
        stackWithMemberTier: false,
        priority: "1",
        discountType: "percent",
        discountValue: "10",
        buyQuantity: "2",
        giftQuantity: "1",
        usageScope: "chain",
        oncePerMember: false,
        productCategory: "",

    };
}

type PromotionIconName = "edit" | "pause" | "play" | "clock" | "alert";

function PromotionIcon({ name }: { name: PromotionIconName }) {
    return (
        <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.65"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            {name === "edit" && (
                <>
                    <path d="m15 5 4 4" />
                    <path d="m4 20 4-1L20 7a2.8 2.8 0 0 0-4-4L4 15Z" />
                </>
            )}

            {name === "pause" && <path d="M9 6v12M15 6v12" />}

            {name === "play" && <path d="m8 5 11 7-11 7Z" />}

            {name === "clock" && (
                <>
                    <circle cx="12" cy="12" r="9" />
                    <path d="M12 7v5l3 2" />
                </>
            )}

            {name === "alert" && (
                <>
                    <path d="m12 3 10 18H2Z" />
                    <path d="M12 9v4m0 4h.01" />
                </>
            )}
        </svg>
    );
}

function promotionEnd(row: Promotion) {
    return Date.parse(`${row.endsOn}T${row.hourTo}:00+07:00`);
}

function remainingTime(status: PromotionStatus, endsAt: number, now: number) {
    if (status === "draft") return "Chưa kích hoạt";
    if (status === "ended" || endsAt <= now) return "Đã kết thúc";
    const minutes = Math.ceil((endsAt - now) / 60000);
    const days = Math.floor(minutes / 1440);
    const hours = Math.floor(minutes % 1440 / 60);
    const parts = [days && `${days} ngày`, hours && `${hours} giờ`, minutes % 60 && `${minutes % 60} phút`];
    return `Còn ${parts.filter(Boolean).join(" ")}`;
}

export default function PromotionsPage() {
    const toast = useToast();
    const isChainAdmin = canOperate("promotions.manage");
    const userBranch = scopedBranch();
    const { campaigns, locations, branches, branchIds, dataError, retryFailed } = usePromotionData();
    const [notesRevision, setNotesRevision] = useState(0);
    const rows = useMemo(() => (campaigns.data ?? []).map(row => ({
        ...row, ...promotionNotes(row),
    })), [campaigns.data, notesRevision]);
    const [isCreateOpen, setIsCreateOpen] = useState(false);
    const [editing, setEditing] = useState<Promotion | null>(null);
    const [readOnly, setReadOnly] = useState(false);
    const [ending, setEnding] = useState("");
    const [confirmDelete, setConfirmDelete] = useState(false);
    const canDelete = isChainAdmin && !readOnly && editing?.status === "DRAFT";
    const [saving, setSaving] = useState(false);
    const busy = saving || campaigns.loading || locations.loading || !!dataError;
    const [form, setForm] = useState<PromotionForm>(createForm);
    const [draftFilters, setDraftFilters] = useState<PromotionFilters>(emptyFilters);
    const [filters, setFilters] = useState<PromotionFilters>(emptyFilters);
    const [categories, setCategories] = useState<Awaited<ReturnType<typeof listCategories>>>();
    const [promotionProducts, setProducts] = useState<Awaited<ReturnType<typeof loadPromotionProducts>>>([]);
    const productRequest = useRef<ReturnType<typeof loadPromotionProducts> | null>(null);
    const ensureProducts = useCallback(() => {
        if (!productRequest.current) {
            productRequest.current = loadPromotionProducts().then(products => {
                setProducts(products);
                return products;
            }).catch(error => {
                productRequest.current = null;
                throw error;
            });
        }
        return productRequest.current;
    }, []);
    const notifyError = toast.error;
    // Only mixed product/category scopes need the catalog before the editor opens.
    useEffect(() => {
        if (!needsProductLookup(campaigns.data ?? [], branchIds)) return;
        let active = true;
        void ensureProducts().catch(() => {
            if (active) notifyError("Chưa tải được danh mục món để kiểm tra trùng khuyến mãi.");
        });
        return () => { active = false; };
    }, [campaigns.data, branchIds, ensureProducts, notifyError]);
    const relatedById = useMemo(() => {
        const all = campaigns.data ?? [];
        return new Map(all.map(row => [row.id, conflictCodesFor(row, all, branchIds, promotionProducts)]));
    }, [campaigns.data, branchIds, promotionProducts]);
    const locked = !!editing?.hasRedemptions;
    const reload = campaigns.reload;
    const [now, setNow] = useState(Date.now);
    useEffect(() => {
        const deadlines = (campaigns.data ?? [])
            .filter(row => row.effectiveStatus === "ACTIVE" || row.effectiveStatus === "SCHEDULED")
            .map(promotionEnd);
        let previous = Date.now();
        const timer = window.setInterval(() => {
            const current = Date.now();
            setNow(current);
            // Refresh the server status only when a countdown reaches its deadline.
            if (deadlines.some(end => previous < end && end <= current)) reload();
            previous = current;
        }, 30000);
        return () => window.clearInterval(timer);
    }, [campaigns.data, reload]);

    const appliedCount = branchIds.filter(id => form.branchMode === "all" ||
        form.branchIds.includes(id) === (form.branchMode === "include")).length;

    async function openForm(row?: Promotion, view = false) {
        if (busy || (!view && !isChainAdmin)) return;
        setSaving(true);
        try {
            const [detail, groups] = await Promise.all([
                row ? promotionDetail(row.id) : null,
                view || categories ? categories : listCategories(),
                view ? null : ensureProducts(),
            ]);
            setCategories(groups);
            setEditing(detail);
            setConfirmDelete(false);
            setReadOnly(view || detail?.status === "ENDED");
            setForm(detail ? formFor(detail) : createForm());
            setIsCreateOpen(true);
        } catch (error) {
            toast.error(promotionError(error));
            if (error instanceof ApiError && error.status === 404) reload();
        } finally {
            setSaving(false);
        }
    }

    function updateForm<K extends keyof PromotionForm>(key: K, value: PromotionForm[K]) {
        setForm(current => ({
            ...current, [key]: value,
            ...(key === "productId" && value ? { productCategory: "" } : {}),
            ...(key === "productCategory" && value ? { productId: "" } : {}),
        }));
    }

    function updateDateTime(boundary: "start" | "end", value: string) {
        // The API takes local calendar dates and daily hours in Vietnam, without UTC conversion.
        const [date, time] = value.split("T");
        setForm(current => boundary === "start"
            ? { ...current, startDate: dateText(date), hourFrom: time || current.hourFrom }
            : { ...current, endDate: dateText(date), hourTo: time || current.hourTo });
    }

    function toggleBranch(id: string) {
        updateForm("branchIds", form.branchIds.includes(id)
            ? form.branchIds.filter(branch => branch !== id) : [...form.branchIds, id]);
    }

    const query = filters.search.trim().toLocaleLowerCase("vi-VN");
    const visibleRows = rows.filter(row =>
        `${row.code} ${row.name} ${row.description} ${row.benefit} ${row.naturalRuleText ?? ""} ${ruleText(row.usageLimit, row.usageScope, row.oncePerMember)}`
            .toLocaleLowerCase("vi-VN").includes(query) &&
        (!filters.status || row.effectiveStatus === filters.status.toUpperCase()) &&
        (!filters.channel || row.channels.some(channel => channel.toLowerCase() === filters.channel))
    );

    async function saveDraft(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (readOnly || !isChainAdmin || busy || confirmDelete) return;
        setSaving(true);
        try {
            const saved = await savePromotion(fieldsFor(form, editing), editing);
            setIsCreateOpen(false);
            const notes = { benefit: form.benefit.trim(), naturalRuleText: form.naturalRuleText?.trim() ?? "" };
            const previous = editing && promotionNotes(editing);
            if ((previous?.benefit ?? "") !== notes.benefit || (previous?.naturalRuleText ?? "") !== notes.naturalRuleText) {
                try {
                    if (notes.benefit || notes.naturalRuleText) localStorage.setItem(noteKey(saved), JSON.stringify(notes));
                    else localStorage.removeItem(noteKey(saved));
                    setNotesRevision(revision => revision + 1);
                    toast.info("Nội dung ưu đãi và quy định viết tay chỉ lưu trên trình duyệt này.");
                } catch {
                    toast.error("Trình duyệt không lưu được phần ghi chú khuyến mãi.");
                }
            }
            if (saved === editing) return;
            reload();
            toast.success("Đã lưu chương trình khuyến mãi.");
        } catch (error) {
            toast.error(promotionError(error));
            if (error instanceof ApiError && (error.status === 404 || error.code === "PM_VERSION_CONFLICT" || error.code === "PM_INVALID_STATE")) {
                setIsCreateOpen(false);
                reload();
            }
        } finally {
            setSaving(false);
        }
    }

    async function removeDraft() {
        if (!editing || !canDelete || !confirmDelete || busy) return;
        setSaving(true);
        try {
            await deletePromotionDraft(editing);
            try { localStorage.removeItem(noteKey(editing)); } catch { /* Notes are local only. */ }
            toast.success(`Đã xóa bản nháp ${editing.code}.`);
        } catch (error) {
            toast.error(promotionError(error));
        } finally {
            setSaving(false);
            setConfirmDelete(false);
            setIsCreateOpen(false);
            reload();
        }
    }

    async function activate(row: Promotion) {
        if (!isChainAdmin || busy || row.status !== "DRAFT") return;
        setSaving(true);
        try {
            await activatePromotion(row);
            toast.success("Đã kích hoạt chương trình.");
            reload();
        } catch (error) {
            toast.error(promotionError(error));
            if (error instanceof ApiError && [404, 409].includes(error.status)) reload();
        } finally {
            setSaving(false);
        }
    }

    const candidateStart = parseVietnameseDate(form.startDate);
    const candidateEnd = parseVietnameseDate(form.endDate);
    const conflictCodes = isCreateOpen && !readOnly && candidateStart && candidateEnd ? conflictCodesFor({
        id: editing?.id ?? "", startsOn: candidateStart, endsOn: candidateEnd,
        hourFrom: form.hourFrom, hourTo: form.hourTo, channels: channels[form.channel],
        branchMode: form.branchMode.toUpperCase() as PromotionFields["branchMode"],
        branches: form.branchIds.map(id => ({ id })),
        product: form.productId ? { id: form.productId } : null,
        category: form.productCategory ? { id: form.productCategory } : null,
    }, rows, branchIds, promotionProducts) : [];

    const runningCount = rows.filter(row => row.effectiveStatus === "ACTIVE").length;
    const totalBudgetUsed = rows.reduce((total, row) => total + (row.usage.budgetUsedVnd ?? 0), 0);
    const totalUsage = rows.reduce((total, row) => total + row.usage.count, 0);
    return (
        <div className="promotions-page">
            <div className="page-header mb-6">
                <div>
                    <ManagementBreadcrumb />
                    <h1 className="page-title">Khuyến mãi & Voucher</h1>
                    <p className="page-subtitle">
                        {isChainAdmin ? "Quản lý chương trình, hạn mức và phân bổ khuyến mãi toàn chuỗi." : `Tra cứu thể lệ và ưu đãi áp dụng${userBranch ? ` tại ${userBranch}` : ""}.`}
                    </p>
                </div>

                {isChainAdmin && (
                    <div className="flex flex-wrap items-center gap-2">
                        <PromotionActions programs={rows} branches={branches} reload={reload} disabled={busy} />
                        <button
                            type="button"
                            className="btn btn-primary"
                            disabled={busy}
                            onClick={() => void openForm()}
                        >
                            + Tạo chương trình
                        </button>
                    </div>
                )}
            </div>

            {ending && <ActionDialog action="end" initialId={ending} programs={rows} reload={reload} close={() => setEnding("")} />}

            {dataError && (
                <div role="alert" className="card mb-3 text-rose-700">
                    {dataError} Nhấn Lọc để thử lại.
                </div>
            )}

            {!isChainAdmin && (
                <p className="mb-3 text-xs text-[var(--muted)]">
                    Chỉ xem chương trình khuyến mãi
                    {userBranch ? ` · ${userBranch}` : ""}.
                </p>
            )}

            <section
                aria-label="Danh sách khuyến mãi"
                className="card data-list-card"
            >
                <form
                    className="data-list-toolbar"
                    onSubmit={event => {
                        event.preventDefault();
                        if (dataError) retryFailed();
                        setFilters({ ...draftFilters });
                    }}
                >
                    <div className="data-list-summary">
                        <span>
                            Tổng <strong>{rows.length}</strong>
                        </span>

                        <span>
                            <span className="status-dot text-success" aria-hidden="true" />
                            Đang chạy <strong>{runningCount}</strong>
                        </span>

                        <span>
                            Đã dùng{" "}
                            <strong className="numeric">
                                {isChainAdmin ? formatCurrency(totalBudgetUsed) : "—"}
                            </strong>
                        </span>

                        <span>
                            Lượt{" "}
                            <strong className="numeric">
                                {totalUsage.toLocaleString("vi-VN")}
                            </strong>
                        </span>
                    </div>

                    <div className="search-box data-list-search">
                        <svg
                            className="search-icon"
                            width="15"
                            height="15"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.65"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                        >
                            <circle cx="10.5" cy="10.5" r="6.5" />
                            <path d="m16 16 4 4" />
                        </svg>

                        <input
                            aria-label="Tìm khuyến mãi"
                            type="search"
                            className="form-input"
                            placeholder="Mã, tên, quy định..."
                            value={draftFilters.search}
                            onChange={event => setDraftFilters(current => ({
                                ...current,
                                search: event.target.value,
                            }))}
                        />
                    </div>

                    <select
                        aria-label="Lọc trạng thái"
                        className="form-input form-select data-list-status-filter"
                        value={draftFilters.status}
                        onChange={event => setDraftFilters(current => ({
                            ...current,
                            status: event.target.value,
                        }))}
                    >
                        <option value="">Mọi trạng thái</option>
                        {Object.entries(statusLabels).map(([value, label]) => (
                            <option key={value} value={value}>
                                {label}
                            </option>
                        ))}
                    </select>

                    <select
                        aria-label="Lọc kênh bán"
                        className="form-input form-select data-list-channel-filter"
                        value={draftFilters.channel}
                        onChange={event => setDraftFilters(current => ({
                            ...current,
                            channel: event.target.value,
                        }))}
                    >
                        <option value="">Mọi kênh</option>
                        {Object.entries(channelLabels).map(([value, label]) => (
                            <option key={value} value={value}>
                                {label}
                            </option>
                        ))}
                    </select>

                    <button type="submit" className="btn btn-primary btn-sm">
                        Lọc
                    </button>

                    <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => {
                            setFilters(emptyFilters);
                            setDraftFilters(emptyFilters);
                        }}
                    >
                        Xóa lọc
                    </button>
                </form>

                <DataTable>
                    <table className="data-table data-table--detail w-full table-fixed min-w-[1100px]">
                        <caption className="sr-only">
                            Danh sách chương trình khuyến mãi
                        </caption>

                        <colgroup>
                            <col style={{ width: isChainAdmin ? "26%" : "29%" }} />
                            <col style={{ width: "14%" }} />
                            <col style={{ width: isChainAdmin ? "28%" : "31%" }} />
                            <col style={{ width: "16%" }} />
                            <col style={{ width: "10%" }} />
                            {isChainAdmin && <col style={{ width: "6%" }} />}
                        </colgroup>

                        <thead>
                            <tr>
                                <th scope="col">Chương trình & Quy định</th>
                                <th scope="col">Mức ưu đãi</th>
                                <th scope="col">Tổng / Số lượng / Tiền</th>
                                <th scope="col">Ràng buộc & Kết thúc</th>
                                <th scope="col">Thời gian & CN</th>
                                {isChainAdmin && (
                                    <th scope="col" className="table-actions-heading">
                                        Thao tác
                                    </th>
                                )}
                            </tr>
                        </thead>

                        <tbody>
                            {!visibleRows.length && (
                                <tr>
                                    <td
                                        colSpan={isChainAdmin ? 6 : 5}
                                        className="table-empty"
                                    >
                                        {campaigns.loading ? "Đang tải…" : "Không có chương trình phù hợp."}
                                    </td>
                                </tr>
                            )}

                            {visibleRows.map(row => {
                                const status = row.effectiveStatus.toLowerCase() as PromotionStatus;
                                const capacity = usageCapacity(row, branchIds);
                                const relatedCodes = relatedById.get(row.id) ?? [];
                                const startsAt = Date.parse(`${row.startsOn}T${row.hourFrom}:00+07:00`);
                                const endsAt = promotionEnd(row);
                                const timePercent = endsAt > startsAt
                                    ? Math.max(0, Math.min(100, (now - startsAt) / (endsAt - startsAt) * 100))
                                    : 0;

                                const usagePercent = capacity
                                    ? Math.min(100, row.usage.count / capacity * 100)
                                    : 0;

                                const budgetPercent = row.budgetVnd
                                    ? Math.min(100, (row.usage.budgetUsedVnd ?? 0) / row.budgetVnd * 100)
                                    : 100;

                                const shift = shiftFor(row.hourFrom, row.hourTo);

                                const isEnabled =
                                    status === "active" ||
                                    status === "scheduled";

                                return (
                                    <tr key={row.id}>
                                        <td tabIndex={busy ? -1 : 0} onClick={() => void openForm(row, true)}
                                            onKeyDown={event => {
                                                if (event.key === "Enter" || event.key === " ") {
                                                    event.preventDefault();
                                                    void openForm(row, true);
                                                }
                                            }}>
                                            <div className="table-item-title">
                                                {row.name}
                                            </div>

                                            <div className="table-item-meta">
                                                <span className="reference-code">
                                                    {row.code}
                                                </span>

                                                <Badge
                                                    variant={statusVariants[status]}
                                                    className="badge-subtle badge-with-dot"
                                                >
                                                    {statusLabels[status]}
                                                </Badge>
                                            </div>

                                            <p className="table-item-rule">
                                                {row.naturalRuleText ?? ruleText(row.usageLimit, row.usageScope, row.oncePerMember)}
                                            </p>

                                            {row.description && (
                                                <p className="table-item-description">
                                                    {row.description}
                                                </p>
                                            )}
                                        </td>

                                        <td>
                                            <span
                                                className={
                                                    row.discountType === "BUY_X_GET_Y"
                                                        ? "benefit-value benefit-value--text"
                                                        : "benefit-value"
                                                }
                                            >
                                                {row.discountType === "PERCENT"
                                                    ? `−${row.discountValue}%`
                                                    : row.discountType === "FIXED"
                                                        ? `−${formatCurrency(row.discountValue)}`
                                                        : row.discountType === "BUY_X_GET_Y"
                                                            ? `Mua ${row.buyQuantity} tặng ${row.giftQuantity}`
                                                            : "Chưa cấu hình"}
                                            </span>

                                            <p className="table-item-line">
                                                {row.product?.code
                                                    ? `Mã món ${row.product?.code}`
                                                    : row.category?.name
                                                        ? `Nhóm ${row.category?.name}`
                                                        : "Tất cả món"}
                                            </p>

                                            <p className="table-item-description">
                                                Tối thiểu {row.discountType === "BUY_X_GET_Y"
                                                    ? Math.max(row.minQuantity, (row.buyQuantity ?? 0) + (row.giftQuantity ?? 0))
                                                    : row.minQuantity} ly
                                            </p>
                                            {row.benefit && <p className="table-item-description">{row.benefit}</p>}

                                        </td>

                                        <td>
                                            <div className="table-total">
                                                <span>Tổng đã dùng</span>

                                                <strong className="numeric">
                                                    {row.usage.count.toLocaleString("vi-VN")} lượt
                                                </strong>

                                                <span aria-hidden="true">·</span>

                                                <strong className="numeric">
                                                    {row.usage.budgetUsedVnd == null ? "—" : formatCurrency(row.usage.budgetUsedVnd)}
                                                </strong>
                                            </div>

                                            <div className="table-metric">
                                                <div className="table-metric-heading">
                                                    <span>Số lượng</span>

                                                    <strong className="numeric">
                                                        {row.usage.count.toLocaleString("vi-VN")}
                                                        <span className="table-metric-limit">
                                                            {" / "}
                                                            {capacity.toLocaleString("vi-VN")} lượt
                                                        </span>
                                                    </strong>
                                                </div>

                                                <ProgressBar
                                                    label={`Tiến độ lượt ${row.code}`}
                                                    value={usagePercent}
                                                    variant="info"
                                                    valueText={
                                                        `${row.usage.count.toLocaleString("vi-VN")}` +
                                                        ` trên ${capacity.toLocaleString("vi-VN")} lượt`
                                                    }
                                                />

                                                {row.usageScope === "BRANCH" && (
                                                    <p className="table-item-description">
                                                        Trần {row.usageLimit} lượt / chi nhánh
                                                    </p>
                                                )}
                                            </div>

                                            <div className="table-metric">
                                                <div className="table-metric-heading">
                                                    <span>Ngân sách</span>

                                                    <strong className="numeric">
                                                        {row.usage.budgetUsedVnd == null ? "—" : formatCurrency(row.usage.budgetUsedVnd)}
                                                        <span className="table-metric-limit">
                                                            {" / "}
                                                            {formatCurrency(row.budgetVnd)}
                                                        </span>
                                                    </strong>
                                                </div>

                                                <ProgressBar
                                                    label={`Tiến độ ngân sách ${row.code}`}
                                                    value={budgetPercent}
                                                    variant="success"
                                                    valueText={
                                                        `${row.usage.budgetUsedVnd == null ? "—" : formatCurrency(row.usage.budgetUsedVnd)}` +
                                                        ` trên ${formatCurrency(row.budgetVnd)}`
                                                    }
                                                />
                                            </div>

                                            <div className="table-notice table-notice--warning">
                                                <PromotionIcon name="clock" />
                                                <div><strong>{remainingTime(status, endsAt, now)}</strong></div>
                                            </div>
                                        </td>

                                        <td>
                                            <p className="table-item-emphasis">
                                                {row.stacking === "EXCLUSIVE"
                                                    ? "Độc quyền một mã"
                                                    : "Cho phép gộp mã"}
                                            </p>

                                            <p className="table-item-description">
                                                {row.stackWithMemberTier
                                                    ? "Cộng dồn hạng thành viên"
                                                    : "Không cộng dồn hạng thành viên"}
                                            </p>

                                            <p className="table-item-description mt-2">
                                                Ưu tiên:{" "}
                                                <strong className="table-item-emphasis numeric">
                                                    {row.priority}/5
                                                </strong>
                                            </p>

                                            {relatedCodes.length > 0 && <p className="table-item-description mt-2">
                                                Trùng phạm vi áp dụng với: <strong>{relatedCodes.join(", ")}</strong>.
                                                Kiểm tra quy tắc cộng dồn và thứ tự ưu tiên khi áp dụng.
                                            </p>}
                                            {row.oncePerMember && <p className="table-item-description">Tối đa 1 lượt / SĐT hội viên.</p>}
                                            {row.usageScope === "DAILY" && <p className="table-item-description">Giới hạn {row.usageLimit} lượt mỗi ngày.</p>}

                                            <p className="table-end-rule">
                                                Dừng ngay khi hết thời gian, đủ lượt
                                                hoặc hết ngân sách.
                                            </p>
                                        </td>

                                        <td>
                                            <div className="table-date-range">
                                                <p>{formatDate(row.startsOn)}</p>
                                                <p className="text-muted">
                                                    → {formatDate(row.endsOn)}
                                                </p>
                                            </div>

                                            <p className="table-item-description numeric">
                                                {row.hourFrom}–{row.hourTo}
                                            </p>

                                            <ProgressBar label={`Thời gian chương trình ${row.code}`} value={timePercent}
                                                valueText={`Đã qua ${Math.round(timePercent)}% thời gian chương trình`} />

                                            <div className="table-scope">
                                                <p className="table-item-emphasis">
                                                    {row.branchMode === "ALL" || (row.branchMode === "EXCLUDE" && !row.branches.length)
                                                        ? "Toàn chuỗi"
                                                        : `${row.branchMode === "EXCLUDE" ? "Trừ " : ""}${row.branches.map(branch => branch.code).join(", ") || "Không có CN"}`}
                                                </p>

                                                <p>
                                                    {channelText(row.channels)}
                                                </p>

                                                <p>
                                                    {shift === "all" ? "Mọi ca" : shift === "custom" ? "Theo khung giờ" : shiftLabels[shift]}
                                                </p>
                                            </div>
                                        </td>

                                        {isChainAdmin && (
                                            <td>
                                                <div className="table-row-actions">
                                                    <button
                                                        type="button"
                                                        className="btn btn-secondary btn-icon table-action-button"
                                                        title={`Sửa ${row.code}`}
                                                        aria-label={`Sửa ${row.code}`}
                                                        disabled={busy || row.status === "ENDED"}
                                                        onClick={() => void openForm(row)}
                                                    >
                                                        <PromotionIcon name="edit" />
                                                    </button>

                                                    <button
                                                        type="button"
                                                        className="btn btn-secondary btn-icon table-action-button"
                                                        title={isEnabled ? "Kết thúc vĩnh viễn" : status === "draft" ? "Kích hoạt chương trình" : "Đã kết thúc"}
                                                        aria-label={`${isEnabled ? "Kết thúc vĩnh viễn" : status === "draft" ? "Kích hoạt" : "Đã kết thúc"} chương trình ${row.code}`}
                                                        disabled={busy || status === "ended"}
                                                        onClick={() => isEnabled ? setEnding(row.id) : void activate(row)}
                                                    >
                                                        <PromotionIcon
                                                            name={isEnabled ? "pause" : "play"}
                                                        />
                                                    </button>
                                                </div>
                                            </td>
                                        )}
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </DataTable>
            </section>

            {/* Modal Tạo chương trình khuyến mãi mới */}
            <Modal
                open={isCreateOpen}
                onClose={() => { if (!saving) setIsCreateOpen(false); }}
                title={readOnly ? "Chi tiết chương trình khuyến mãi" : editing ? "Sửa chương trình khuyến mãi" : "Tạo chương trình khuyến mãi mới"}
                size="2xl"
                footer={readOnly ? undefined : confirmDelete && canDelete ?
                    <div className="flex items-center justify-between w-full flex-wrap gap-2">
                        <span role="alert">Xóa vĩnh viễn bản nháp <strong>{editing.code}</strong>?</span>
                        <div className="flex items-center gap-2">
                            <button type="button" className="btn btn-secondary" disabled={saving}
                                onClick={() => setConfirmDelete(false)}>Quay lại</button>
                            <button type="button" className="btn btn-danger" disabled={busy}
                                onClick={() => void removeDraft()}>{saving ? "Đang xóa…" : "Xác nhận xóa"}</button>
                        </div>
                    </div> :
                    <div className="flex items-center justify-between w-full flex-wrap gap-2">
                        <button
                            type="button"
                            className="btn btn-secondary h-10 text-xs"
                            disabled={saving}
                            onClick={() => setForm(editing ? formFor(editing) : createForm())}
                        >
                            Nhập lại dữ liệu
                        </button>
                        {canDelete && <button type="button" className="btn btn-ghost h-10 text-xs text-[var(--danger)]"
                            disabled={busy} onClick={() => setConfirmDelete(true)}>Xóa nháp</button>}
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                className="btn btn-ghost h-10 text-xs"
                                disabled={saving}
                                onClick={() => setIsCreateOpen(false)}
                            >
                                Hủy bỏ
                            </button>
                            <button
                                type="submit"
                                disabled={busy || !isChainAdmin}
                                form="promotion-create-form"
                                className="btn btn-primary h-10 text-xs"
                            >
                                Lưu chương trình
                            </button>
                        </div>
                    </div>
                }
            >
                <form id="promotion-create-form" onSubmit={saveDraft} className="promotion-form">
                    <fieldset className="space-y-4 min-w-0" disabled={readOnly || saving || confirmDelete}>
                    {/* Phần 1: Thông tin & Thời gian */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="form-panel">
                            <h3 className="font-bold text-sm mb-3 text-[var(--heading-color)]">1. Thông tin chương trình</h3>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <PromotionInput
                                    id="promo-name"
                                    label="Tên chương trình *"
                                    wrapperClassName="sm:col-span-2"
                                    maxLength={120}
                                    required
                                    placeholder="Ví dụ: Mua 2 ly tặng trân châu hoàng kim"
                                    value={form.name}
                                    onChange={(event) => updateForm("name", event.target.value)}
                                />
                                <PromotionInput
                                    id="promo-code"
                                    wrapperClassName={readOnly ? "" : "sm:col-span-2"}
                                    readOnly={locked} maxLength={30}
                                    label="Mã chương trình"
                                    placeholder="Ví dụ: KM-004"
                                    value={form.code}
                                    onChange={(event) => updateForm("code", event.target.value)}
                                />
                                {readOnly && <PromotionInput id="promo-version" label="Phiên bản" value={String(editing?.lockVersion ?? 0)} readOnly />}
                                <div className="sm:col-span-2">
                                    <label className="form-label" htmlFor="promo-description">
                                        Mô tả và điều kiện áp dụng
                                    </label>
                                    <textarea
                                        id="promo-description"
                                        className="form-input form-textarea w-full text-xs"
                                        rows={2} maxLength={1000}
                                        placeholder="Điều kiện chi tiết, ghi chú phục vụ cho thu ngân và pha chế..."
                                        value={form.description}
                                        onChange={(event) => updateForm("description", event.target.value)}
                                    />
                                </div>
                            </div>
                        </div>

                        <div className="form-panel">
                            <div className="flex items-center justify-between mb-3">
                                <h3 className="font-bold text-sm text-[var(--heading-color)]">2. Thời gian áp dụng</h3>
                                <span className="text-xs text-[var(--muted)]">Giờ Việt Nam (UTC+7)</span>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                {readOnly ? <>
                                    <PromotionInput id="promo-start" label="Ngày bắt đầu *" value={form.startDate} readOnly />
                                    <PromotionInput id="promo-end" label="Ngày kết thúc *" value={form.endDate} readOnly />
                                    <PromotionInput id="promo-hour-from" label="Từ giờ *" value={form.hourFrom} readOnly />
                                    <PromotionInput id="promo-hour-to" label="Đến giờ *" value={form.hourTo} readOnly />
                                </> : <>
                                    <PromotionInput
                                        id="promo-start"
                                        label="Ngày giờ bắt đầu *"
                                        wrapperClassName="sm:col-span-2"
                                        type="datetime-local"
                                        required
                                        value={candidateStart ? `${candidateStart}T${form.hourFrom}` : ""}
                                        onChange={event => updateDateTime("start", event.target.value)}
                                    />
                                    <PromotionInput
                                        id="promo-end"
                                        label="Ngày giờ kết thúc *"
                                        wrapperClassName="sm:col-span-2"
                                        type="datetime-local"
                                        required
                                        value={candidateEnd ? `${candidateEnd}T${form.hourTo}` : ""}
                                        onChange={event => updateDateTime("end", event.target.value)}
                                    />
                                </>}
                            </div>
                        </div>
                    </div>

                    {/* Phần 2: Phạm vi áp dụng (Kênh, ca & chi nhánh) */}
                    <div className="form-panel">
                        <h3 className="font-bold text-sm mb-3 text-[var(--heading-color)]">3. Phạm vi & Kênh bán</h3>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
                            <div>
                                <label className="form-label" htmlFor="promo-channel">Kênh bán</label>
                                <select
                                    id="promo-channel"
                                    className="form-input form-select w-full h-10 text-xs"
                                    value={form.channel}
                                    onChange={(event) => {
                                        updateForm("channel", event.target.value as PromotionChannel);
                                    }}
                                >
                                    {(Object.keys(channels) as PromotionChannel[]).map(value => (
                                        <option key={value} value={value}>{value === "all" ? "Tất cả kênh" : channelText(channels[value])}</option>
                                    ))}
                                </select>
                            </div>

                            <div>
                                <label className="form-label" htmlFor="promo-shift">Ca áp dụng</label>
                                <select
                                    id="promo-shift"
                                    className="form-input form-select w-full h-10 text-xs"
                                    value={shiftFor(form.hourFrom, form.hourTo)}
                                    onChange={event => {
                                        if (event.target.value === "custom") return;
                                        const [hourFrom, hourTo] = shiftHours[event.target.value as PromotionShift];
                                        setForm(current => ({ ...current, hourFrom, hourTo }));
                                    }}
                                >
                                    <option value="all">Tất cả ca</option>
                                    {shiftFor(form.hourFrom, form.hourTo) === "custom" &&
                                        <option value="custom" disabled>Theo khung giờ</option>}
                                    {Object.entries(shiftLabels).map(([value, label]) => (
                                        <option key={value} value={value}>{label}</option>
                                    ))}
                                </select>
                            </div>

                            <div>
                                <label className="form-label" htmlFor="promo-branch-mode">Phương thức phân bổ</label>
                                <select
                                    id="promo-branch-mode"
                                    className="form-input form-select w-full h-10 text-xs"
                                    value={form.branchMode}
                                    onChange={(event) => {
                                        const value = event.target.value;
                                        if (value === "all" || value === "include" || value === "exclude") {
                                            updateForm("branchMode", value);
                                        }
                                    }}
                                >
                                    <option value="all">Toàn chuỗi</option>
                                    <option value="include">Áp dụng tại các chi nhánh chọn</option>
                                    <option value="exclude">Loại trừ các chi nhánh chọn</option>
                                </select>
                            </div>
                        </div>

                        <div>
                            <div className="flex items-center justify-between flex-wrap gap-2 mb-2">
                                <span className="text-xs font-semibold text-[var(--text)]">
                                    Chi nhánh áp dụng ({appliedCount}/{branches.length})
                                </span>
                                <div className="flex items-center gap-1.5">
                                    <button
                                        type="button"
                                        disabled={form.branchMode === "all"}
                                        className="btn btn-secondary btn-sm text-[11px] h-7 px-2 disabled:opacity-50"
                                        onClick={() => updateForm("branchIds", branches.map((branch) => branch.id))}
                                    >
                                        Chọn tất cả
                                    </button>
                                    <button
                                        type="button"
                                        disabled={form.branchMode === "all"}
                                        className="btn btn-ghost btn-sm text-[11px] h-7 px-2 disabled:opacity-50"
                                        onClick={() => updateForm("branchIds", [])}
                                    >
                                        Bỏ chọn
                                    </button>
                                </div>
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 max-h-36 overflow-y-auto p-1 border border-[var(--border)] rounded-lg bg-[var(--surface)]">
                                {branches.map((branch) => (
                                    <label
                                        key={branch.id}
                                        className={`flex items-center gap-2 p-1.5 text-xs rounded ${form.branchMode === "all" ? "opacity-50 cursor-not-allowed" : "hover:bg-[var(--background)] cursor-pointer"}`}
                                    >
                                        <input
                                            type="checkbox"
                                            disabled={form.branchMode === "all"}
                                            className="w-3.5 h-3.5 accent-[var(--primary)]"
                                            checked={form.branchMode === "all" || form.branchIds.includes(branch.id)}
                                            onChange={() => toggleBranch(branch.id)}
                                        />
                                        <span className="truncate">{branch.code} · {branch.name}</span>
                                    </label>
                                ))}
                            </div>
                        </div>
                    </div>

                    {/* Phần 3: Món & Ngân sách */}
                    <div className="form-panel">
                        <h3 className="font-bold text-sm mb-3 text-[var(--heading-color)]">4. Món áp dụng, Ngân sách & Giới hạn</h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                            <div>
                                <label className="form-label" htmlFor="promo-product">Món áp dụng</label>
                                <select
                                    id="promo-product"
                                    className="form-input form-select w-full h-10 text-xs"
                                    value={form.productId}
                                    onChange={(event) => updateForm("productId", event.target.value)}
                                >
                                    <option value="">Tất cả món trong phạm vi nhóm đã chọn</option>
                                    {editing?.product && !promotionProducts.some(item => item.id === editing.product?.id) &&
                                        <option value={editing.product.id}>{editing.product.name}</option>}
                                    {promotionProducts.map((product) => (
                                        <option key={product.id} value={product.id}>{product.code} · {product.name}</option>
                                    ))}
                                </select>
                            </div>

                            <PromotionInput
                                id="promo-min-quantity" max={99}
                                label="Số ly tối thiểu *"
                                type="number"
                                min="1"
                                step="1"
                                required
                                value={form.minQuantity}
                                onChange={(event) => updateForm("minQuantity", event.target.value)}
                            />

                            <PromotionInput
                                id="promo-benefit"
                                label="Nội dung ưu đãi"
                                placeholder="Ví dụ: Tặng 1 phần trân châu hoàng kim"
                                value={form.benefit}
                                onChange={event => updateForm("benefit", event.target.value)}
                            />

                            <PromotionInput
                                id="promo-gift-code"
                                label="SKU quà cũ (xóa để kích hoạt ưu đãi có cấu trúc)"
                                placeholder="Mã topping hoặc món phụ"
                                value={form.giftProductId}
                                onChange={event => updateForm("giftProductId", event.target.value)}
                            />

                            <PromotionInput
                                id="promo-budget"
                                label="Ngân sách tối đa (đ) *"
                                type="number"
                                min="1" max="1000000000"
                                step="1"
                                required
                                value={form.budget}
                                onChange={(event) => updateForm("budget", event.target.value)}
                            />

                            <PromotionInput
                                id="promo-limit" max={1000000}
                                label="Giới hạn lượt sử dụng *"
                                type="number"
                                min="1"
                                step="1"
                                required
                                value={form.usageLimit}
                                onChange={(event) => updateForm("usageLimit", event.target.value)}
                            />
                        </div>

                        <div className="form-panel">
                            <h3 className="font-bold text-sm mb-3">
                                Quy định, mức ưu đãi & Ràng buộc
                            </h3>

                            <div className="flex flex-wrap gap-2 mb-3">
                                <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    disabled={locked} onClick={() => {
                                        updateForm("usageLimit", "100");
                                        updateForm("usageScope", "daily");
                                        updateForm("naturalRuleText", "Áp dụng cho 100 lượt đến trước mỗi ngày");
                                    }}
                                >
                                    100 lượt đến trước mỗi ngày
                                </button>

                                <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    disabled={locked} onClick={() => {
                                        updateForm("usageLimit", "50");
                                        updateForm("usageScope", "branch");
                                        updateForm("naturalRuleText", "50 lượt đầu tiên tại mỗi chi nhánh");
                                    }}
                                >
                                    50 lượt mỗi chi nhánh
                                </button>

                                <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    disabled={locked} onClick={() => {
                                        updateForm("usageLimit", "200");
                                        updateForm("usageScope", "chain");
                                        updateForm("naturalRuleText", "Giới hạn 200 lượt trong khung giờ vàng của chương trình");
                                    }}
                                >
                                    200 lượt giờ vàng
                                </button>
                                <button type="button" className="btn btn-secondary btn-sm" disabled={locked} onClick={() => {
                                    updateForm("oncePerMember", true);
                                    updateForm("naturalRuleText", "Tối đa một lượt mỗi SĐT hội viên");
                                }}>1 lượt mỗi SĐT hội viên</button>
                                <button type="button" className="btn btn-secondary btn-sm" disabled={locked} onClick={() => {
                                    updateForm("budget", "10000000");
                                    updateForm("naturalRuleText", "Dừng khi hết 10.000.000 ₫ hoặc đủ 200 lượt");
                                    updateForm("usageLimit", "200");
                                    updateForm("usageScope", "chain");
                                }}>10 triệu ₫ hoặc 200 lượt</button>
                            </div>

                            <PromotionInput
                                id="promo-natural-rule"
                                label="Quy định dễ hiểu *"
                                required
                                value={form.naturalRuleText ?? (form.usageLimit ? ruleText(Number(form.usageLimit), form.usageScope.toUpperCase() as PromotionFields["usageScope"], form.oncePerMember) : "")}
                                onChange={event => updateForm("naturalRuleText", event.target.value)}
                            />

                            <p className="text-xs text-[var(--muted)] mt-2 mb-3">
                                Trần tính theo lượt checkout, không xác minh số người duy nhất.
                                Lượt theo ngày được tính theo giờ Việt Nam.
                            </p>

                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                                <label className="form-label">
                                    Loại ưu đãi
                                    <select
                                        className="form-input form-select w-full"
                                        value={form.discountType} disabled={locked}
                                        onChange={event => {
                                            const value = event.target.value;
                                            if (
                                                value === "none" ||
                                                value === "percent" ||
                                                value === "fixed" ||
                                                value === "buy_x_get_y"
                                            ) updateForm("discountType", value);
                                        }}
                                    >
                                        <option value="none">Chưa cấu hình</option>
                                        <option value="percent">Giảm phần trăm</option>
                                        <option value="fixed">Giảm số tiền / đơn</option>
                                        <option value="buy_x_get_y">Mua X tặng Y trong giỏ</option>
                                    </select>
                                </label>

                                <PromotionInput
                                    id="promo-discount-value"
                                    label={form.discountType === "percent" ? "Mức giảm (%)" : "Mức giảm (₫ / đơn)"}
                                    type="number"
                                    min="0"
                                    max={form.discountType === "percent" ? "100" : undefined}
                                    step="1"
                                    disabled={form.discountType === "buy_x_get_y"}
                                    value={form.discountType === "buy_x_get_y" ? "0" : form.discountValue}
                                    onChange={event => updateForm("discountValue", event.target.value)}
                                />

                                <label className="form-label">
                                    Nhóm món
                                    <select
                                        className="form-input form-select w-full"
                                        value={form.productCategory}
                                        onChange={event => updateForm("productCategory", event.target.value)}
                                    >
                                        <option value="">Tất cả nhóm</option>
                                        {editing?.category && !categories?.some(item => item.id === editing.category?.id) &&
                                            <option value={editing.category.id}>{editing.category.name}</option>}
                                        {categories?.map(category => (
                                            <option key={category.id} value={category.id}>{category.name}</option>
                                        ))}
                                    </select>
                                </label>

                                {form.discountType === "buy_x_get_y" && (
                                    <>
                                        <PromotionInput
                                            id="promo-buy-quantity"
                                            label="Số ly mua X"
                                            type="number"
                                            min="1"
                                            step="1"
                                            value={form.buyQuantity} max={20} required
                                            onChange={event => updateForm("buyQuantity", event.target.value)}
                                        />
                                        <PromotionInput
                                            id="promo-gift-quantity"
                                            label="Số ly tặng Y"
                                            type="number"
                                            min="1"
                                            step="1"
                                            value={form.giftQuantity} max={20} required
                                            onChange={event => updateForm("giftQuantity", event.target.value)}
                                        />
                                    </>
                                )}

                                <label className="form-label">
                                    Phạm vi trần lượt
                                    <select
                                        className="form-input form-select w-full"
                                        value={form.usageScope} disabled={locked}
                                        onChange={event => {
                                            const value = event.target.value;
                                            if (value === "chain" || value === "branch" || value === "daily") {
                                                updateForm("usageScope", value);
                                            }
                                        }}
                                    >
                                        <option value="chain">Tổng toàn chương trình</option>
                                        <option value="branch">Riêng tại mỗi chi nhánh</option>
                                        <option value="daily">Mỗi ngày (giờ Việt Nam)</option>
                                    </select>
                                </label>

                                <label className="form-label">
                                    <input type="checkbox" checked={form.oncePerMember} disabled={locked}
                                        onChange={event => updateForm("oncePerMember", event.target.checked)} />
                                    {" "}Tối đa một lượt mỗi SĐT hội viên
                                </label>
                                <PromotionInput
                                    id="promo-priority"
                                    label="Ưu tiên (1–5, số lớn ưu tiên trước)"
                                    type="number"
                                    min="1"
                                    max="5"
                                    step="1"
                                    required
                                    value={form.priority}
                                    onChange={event => updateForm("priority", event.target.value)}
                                />
                            </div>

                            <label className="flex items-center gap-2 mt-3 text-sm">
                                <input
                                    type="checkbox"
                                    checked={form.stackWithMemberTier}
                                    onChange={event => updateForm("stackWithMemberTier", event.target.checked)}
                                />
                                Cộng dồn với giảm hạng thành viên
                            </label>

                            <p className="mt-3 text-xs font-semibold">
                                Tự động dừng khi hết thời gian HOẶC đủ lượt HOẶC hết ngân sách.
                            </p>

                            {conflictCodes.length > 0 && (
                                <div role="status" className="mt-3 p-3 rounded-lg bg-amber-50 text-amber-900 text-sm">
                                    Có phạm vi món, thời gian, kênh và chi nhánh giao nhau với:
                                    {" "}<strong>{conflictCodes.join(", ")}</strong>.
                                    Kiểm tra quy tắc cộng dồn và ưu tiên trước khi kích hoạt.
                                </div>
                            )}
                        </div>
                        <label className="flex items-center gap-2.5 mt-3 text-xs font-medium cursor-pointer">
                            <input
                                type="checkbox"
                                className="w-4 h-4 accent-[var(--primary)]"
                                checked={form.stackable}
                                onChange={(event) => updateForm("stackable", event.target.checked)}
                            />
                            <span>Cho phép áp dụng cộng dồn với mã giảm giá/voucher khác</span>
                        </label>
                    </div>
                    </fieldset>
                </form>
            </Modal>
        </div>
    );
}
