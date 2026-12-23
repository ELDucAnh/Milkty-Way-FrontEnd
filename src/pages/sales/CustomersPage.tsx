import PageFilter, { PageFilterField, PageFilterSelect } from "../../components/common/PageFilter";
import { Link } from "react-router-dom";
import { useMemo, useState } from "react";
import Badge from "../../components/common/Badge";
import type { BadgeVariant } from "../../components/common/Badge";
import DataTable from "../../components/common/DataTable";
import type { DataTableColumn } from "../../components/common/DataTable";
import StatCard from "../../components/common/StatCard";
import { formatCurrency, SalesPageHeader } from "./sales-support";
import { loadInvoices } from "../shared/sales-orders-store";
import { canOperate } from "../shared/operations-api";

type MemberTier = "member" | "silver" | "gold" | "vip";

interface PointTransaction {
    id: string;
    invoiceId: string;
    createdAt: string;
    action: string;
    amount: number;
    points: number;
    balance: number;
}

interface Customer {
    id: string;
    name: string;
    phone: string;
    email: string;
    tier: MemberTier;
    spending12Months: number;
    points: number;
    lastPurchase: string;
    history: readonly PointTransaction[];
}

export interface TierRule {
    tier: MemberTier;
    label: string;
    variant: BadgeVariant;
    minPoints: number;
    maxPoints: number;
    discountText: string;
    discountPercent: number;
    spendingRequired: string;
    benefits: string;
    nextTier: string | null;
}

export const TIER_RULES: Record<MemberTier, TierRule> = {
    member: {
        tier: "member",
        label: "Hạng Thành Viên",
        variant: "gray",
        minPoints: 0,
        maxPoints: 199,
        discountText: "Giảm 2.000 ₫ / đơn",
        discountPercent: 0,
        spendingRequired: "Dưới 2.000.000 ₫",
        benefits: "Giảm 2.000 ₫ trực tiếp mỗi đơn, tích lũy 1 điểm cho mỗi 10.000 ₫ chi tiêu, voucher chào mừng thành viên mới.",
        nextTier: "Hạng Bạc (Cần 200 điểm)",
    },
    silver: {
        tier: "silver",
        label: "Hạng Bạc",
        variant: "info",
        minPoints: 200,
        maxPoints: 499,
        discountText: "Giảm 5.000 ₫ / đơn",
        discountPercent: 0,
        spendingRequired: "Từ 2.000.000 ₫ (200 điểm)",
        benefits: "Giảm 5.000 ₫ trực tiếp trên mọi đơn hàng toàn chuỗi, tặng voucher 50.000 ₫ ngày sinh nhật.",
        nextTier: "Hạng Vàng (Cần 500 điểm)",
    },
    gold: {
        tier: "gold",
        label: "Hạng Vàng",
        variant: "warning",
        minPoints: 500,
        maxPoints: 999,
        discountText: "Giảm 5% mỗi đơn",
        discountPercent: 5,
        spendingRequired: "Từ 5.000.000 ₫ (500 điểm)",
        benefits: "Giảm 5% trực tiếp mỗi đơn, miễn phí 1 topping / ly, ưu tiên nhận đồ uống giờ cao điểm.",
        nextTier: "Hạng VIP (Cần 1.000 điểm)",
    },
    vip: {
        tier: "vip",
        label: "Hạng VIP",
        variant: "purple",
        minPoints: 1000,
        maxPoints: Infinity,
        discountText: "Giảm 10% mỗi đơn",
        discountPercent: 10,
        spendingRequired: "Từ 10.000.000 ₫ (1.000 điểm)",
        benefits: "Giảm 10% mọi đơn hàng, nhân đôi điểm tích lũy vào thứ 4, hộp quà sinh nhật độc quyền.",
        nextTier: null,
    },
};

export function calculateTierProgression(points: number) {
    if (points >= 1000) {
        return {
            tier: "vip" as MemberTier,
            currentTierLabel: "Hạng VIP",
            nextTierLabel: "Đã đạt hạng cao nhất",
            neededPoints: 0,
            percent: 100,
            summary: "Đã đạt hạng VIP cao nhất (Giảm 10% mỗi đơn)",
        };
    }
    if (points >= 500) {
        const needed = 1000 - points;
        const percent = Math.min(100, Math.round(((points - 500) / 500) * 100));
        return {
            tier: "gold" as MemberTier,
            currentTierLabel: "Hạng Vàng",
            nextTierLabel: "Hạng VIP (Mốc 1.000 điểm)",
            neededPoints: needed,
            percent,
            summary: `Cần thêm ${needed} điểm để lên Hạng VIP`,
        };
    }
    if (points >= 200) {
        const needed = 500 - points;
        const percent = Math.min(100, Math.round(((points - 200) / 300) * 100));
        return {
            tier: "silver" as MemberTier,
            currentTierLabel: "Hạng Bạc",
            nextTierLabel: "Hạng Vàng (Mốc 500 điểm)",
            neededPoints: needed,
            percent,
            summary: `Cần thêm ${needed} điểm để lên Hạng Vàng`,
        };
    }
    const needed = 200 - points;
    const percent = Math.min(100, Math.round((points / 200) * 100));
    return {
        tier: "member" as MemberTier,
        currentTierLabel: "Hạng Thành Viên",
        nextTierLabel: "Hạng Bạc (Mốc 200 điểm)",
        neededPoints: needed,
        percent,
        summary: `Cần thêm ${needed} điểm để lên Hạng Bạc`,
    };
}

const tierLabels: Record<MemberTier, string> = {
    member: "Hạng Thành Viên",
    silver: "Hạng Bạc",
    gold: "Hạng Vàng",
    vip: "Hạng VIP",
};

// Member data is not available to the internal client.
const customers: readonly Customer[] = [];

export default function CustomersPage() {
    const [search, setSearch] = useState("");
    const [tier, setTier] = useState("");
    const [selectedCustomer, setSelectedCustomer] = useState<Customer>();
    const [applied, setApplied] = useState({ search: "", tier: "" });
    const [historySearchInput, setHistorySearchInput] = useState("");
    const [appliedHistorySearch, setAppliedHistorySearch] = useState("");
    const query = applied.search.trim().toLocaleLowerCase("vi-VN");
    const knownInvoiceIds = useMemo(() => {
        try {
            return new Set(loadInvoices().flatMap((inv) => [inv.id, inv.orderId]));
        } catch {
            return new Set<string>();
        }
    }, [customers.length]);
    const visibleCustomers = customers.filter(
        (customer) =>
            (!applied.tier || customer.tier === applied.tier) &&
            (
                `${customer.id} ${customer.name}`.toLocaleLowerCase("vi-VN").includes(query) ||
                customer.phone.replace(/\s/g, "").includes(query.replace(/\s/g, ""))
            ),
    );

    const columns: readonly DataTableColumn<Customer>[] = [
        {
            id: "id",
            header: "Mã hội viên",
            className: "font-mono font-bold text-[var(--primary)] whitespace-nowrap",
            render: (customer) => customer.id
        },
        {
            id: "name",
            header: "Họ tên",
            render: (customer) => (
                <div>
                    <div className="font-semibold text-sm">{customer.name}</div>
                    <div className="text-xs text-[var(--muted)]">{customer.email}</div>
                </div>
            ),
        },
        {
            id: "phone",
            header: "Số điện thoại",
            className: "font-mono text-sm",
            render: (customer) => customer.phone
        },
        {
            id: "tier",
            header: "Hạng thành viên",
            render: (customer) => {
                const rule = TIER_RULES[customer.tier];
                return (
                    <div>
                        <Badge variant={rule.variant}>{rule.label}</Badge>
                        <div className="text-[11px] text-[var(--muted)] mt-0.5">{rule.discountText}</div>
                    </div>
                );
            },
        },
        {
            id: "spending",
            header: "Chi tiêu 12 tháng",
            className: "font-bold text-sm",
            render: (customer) => formatCurrency(customer.spending12Months),
        },
        {
            id: "points",
            header: "Điểm & Tiến độ lên hạng",
            render: (customer) => {
                const prog = calculateTierProgression(customer.points);
                return (
                    <div className="min-w-[170px]">
                        <div className="flex justify-between items-baseline mb-1">
                            <span className="font-bold text-sm text-[var(--primary)]">{customer.points.toLocaleString("vi-VN")} điểm</span>
                            {customer.tier !== "vip" && (
                                <span className="text-[10px] text-[var(--muted)] font-medium">Cần +{prog.neededPoints} điểm</span>
                            )}
                        </div>
                        <div className="w-full h-1.5 bg-gray-100 dark:bg-zinc-700 rounded-full overflow-hidden mb-1">
                            <div
                                className={`h-full rounded-full transition-all ${customer.tier === "vip"
                                    ? "bg-purple-500"
                                    : customer.tier === "gold"
                                        ? "bg-amber-500"
                                        : customer.tier === "silver"
                                            ? "bg-blue-500"
                                            : "bg-emerald-500"
                                    }`}
                                style={{ width: `${prog.percent}%` }}
                            />
                        </div>
                        <div className="text-[11px] text-[var(--muted)] leading-tight">
                            {customer.tier === "vip" ? "Đã đạt hạng cao nhất" : `Lên ${prog.nextTierLabel.replace(" (Mốc ", " (")}`}
                        </div>
                    </div>
                );
            },
        },
        {
            id: "lastPurchase",
            header: "Lần mua gần nhất",
            className: "text-xs text-[var(--muted)] whitespace-nowrap",
            render: (customer) => customer.lastPurchase,
        },
        {
            id: "history",
            header: "Thao tác",
            render: (customer) => (
                <button
                    type="button"
                    className={`btn btn-sm ${selectedCustomer?.id === customer.id ? "btn-primary" : "btn-secondary"}`}
                    onClick={() => {
                        setSelectedCustomer(customer);
                        setHistorySearchInput("");
                        setAppliedHistorySearch("");
                        document.getElementById("customer-history-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
                    }}
                >
                    {selectedCustomer?.id === customer.id ? "Đang chọn" : "Xem lịch sử"}
                </button>
            ),
        },
    ];

    return (
        <div className="space-y-6">
            <SalesPageHeader
                title="Khách hàng và hội viên"
                breadcrumb="Khách hàng"
                parent={{ label: "", to: "" }}
                description="Chưa kết nối danh bạ hội viên. Xem số liệu tổng hợp trong báo cáo hội viên."
                actions={
                    <>
            {canOperate("reports.read") && <Link className="btn btn-secondary" to="/reports/customer-report">
              Báo cáo hội viên
            </Link>}
                        <button
                            type="button"
                            className="btn btn-primary"
                            disabled title="Chưa hỗ trợ tạo hội viên"
                        >
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                <line x1="12" y1="5" x2="12" y2="19" />
                                <line x1="5" y1="12" x2="19" y2="12" />
                            </svg>
                            Thêm khách hàng
                        </button>
                    </>
                }
            />

            <section className="page-section" aria-label="Thống kê khách hàng">
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
                    <StatCard
                        label="Tổng hội viên trong danh bạ"
                        value="—"
                        subLabel="Hội viên hạng Vàng & VIP"
                        tone="info"
                        icon={
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" />
                                <circle cx="9" cy="7" r="4" />
                                <path d="M23 21v-2a4 4 0 00-3-3.87" />
                                <path d="M16 3.13a4 4 0 010 7.75" />
                            </svg>
                        }
                    />
                    <StatCard
                        label="Hội viên đang tích điểm"
                        value="—"
                        subLabel="Có giao dịch tích lũy điểm"
                        tone="primary"
                        icon={
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M16 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" />
                                <circle cx="8.5" cy="7" r="4" />
                                <polyline points="17 11 19 13 23 9" />
                            </svg>
                        }
                    />
                    <StatCard
                        label="Chi tiêu 12 tháng"
                        value="—"
                        subLabel="Tổng chi tiêu từ hội viên"
                        tone="warning"
                        icon={
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <line x1="12" y1="1" x2="12" y2="23" />
                                <path d="M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6" />
                            </svg>
                        }
                    />
                    <StatCard
                        label="Chi tiêu trung bình / KH"
                        value="—"
                        subLabel="Bình quân 12 tháng"
                        tone="success"
                        icon={
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <polyline points="23 6 13.5 15.5 8.5 10.5 1 18" />
                                <polyline points="17 6 23 6 23 12" />
                            </svg>
                        }
                    />
                </div>
            </section>

            {/* Chính Sách Phân Cấp Hạng Thành Viên & Điểm Thăng Hạng */}
            <section className="card mb-6" aria-label="Chính sách hạng thành viên">
                <div className="flex items-center justify-between flex-wrap gap-2 mb-4 pb-3 border-b border-[var(--border)]">
                    <div>
                        <h2 className="card-title text-base">Chính Sách 4 Cấp Độ Hạng Thành Viên Chuỗi MilktyWay</h2>
                        <p className="card-subtitle text-xs">
                            Hệ thống tự động nâng hạng ngay khi khách hàng đạt đủ mốc điểm tích lũy hoặc chi tiêu 12 tháng.
                        </p>
                    </div>
                    <span className="text-xs font-semibold px-2.5 py-1 bg-emerald-50 text-emerald-700 rounded-full border border-emerald-200">
                        Quy chế tích 1 điểm / 10.000 ₫
                    </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                    {/* Hạng Thành viên */}
                    <div className="p-4 rounded-xl border border-gray-200 bg-gray-50/50 dark:bg-zinc-800/40 space-y-2">
                        <div className="flex justify-between items-center">
                            <span className="font-bold text-sm text-[var(--text)]">1. Thành Viên Mới</span>
                            <Badge variant="gray">0 – 199 Điểm</Badge>
                        </div>
                        <div className="text-xs font-semibold text-[var(--primary)]">Giảm 2.000 ₫ mỗi đơn</div>
                        <div className="text-xs text-[var(--muted)] leading-relaxed">
                            {TIER_RULES.member.benefits}
                        </div>
                        <div className="pt-2 border-t border-[var(--border)] text-[11px] font-medium text-blue-600">
                            Cần đạt <strong>200 điểm</strong> để thăng Hạng Bạc
                        </div>
                    </div>

                    {/* Hạng Bạc */}
                    <div className="p-4 rounded-xl border border-blue-200 bg-blue-50/30 dark:bg-zinc-800/40 space-y-2">
                        <div className="flex justify-between items-center">
                            <span className="font-bold text-sm text-[var(--text)]">2. Hạng Bạc (Silver)</span>
                            <Badge variant="info">200 – 499 Điểm</Badge>
                        </div>
                        <div className="text-xs font-semibold text-blue-600">Giảm 5.000 ₫ mỗi đơn</div>
                        <div className="text-xs text-[var(--muted)] leading-relaxed">
                            {TIER_RULES.silver.benefits}
                        </div>
                        <div className="pt-2 border-t border-[var(--border)] text-[11px] font-medium text-amber-600">
                            Cần đạt <strong>500 điểm</strong> để thăng Hạng Vàng
                        </div>
                    </div>

                    {/* Hạng Vàng */}
                    <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/30 dark:bg-zinc-800/40 space-y-2">
                        <div className="flex justify-between items-center">
                            <span className="font-bold text-sm text-[var(--text)]">3. Hạng Vàng (Gold)</span>
                            <Badge variant="warning">500 – 999 Điểm</Badge>
                        </div>
                        <div className="text-xs font-semibold text-amber-600">Giảm 5% mỗi đơn</div>
                        <div className="text-xs text-[var(--muted)] leading-relaxed">
                            {TIER_RULES.gold.benefits}
                        </div>
                        <div className="pt-2 border-t border-[var(--border)] text-[11px] font-medium text-purple-600">
                            Cần đạt <strong>1.000 điểm</strong> để thăng Hạng VIP
                        </div>
                    </div>

                    {/* Hạng VIP */}
                    <div className="p-4 rounded-xl border border-purple-200 bg-purple-50/30 dark:bg-zinc-800/40 space-y-2">
                        <div className="flex justify-between items-center">
                            <span className="font-bold text-sm text-[var(--text)]">4. Hạng VIP (Diamond)</span>
                            <Badge variant="purple">Từ 1.000 Điểm</Badge>
                        </div>
                        <div className="text-xs font-semibold text-purple-600">Giảm 10% mỗi đơn</div>
                        <div className="text-xs text-[var(--muted)] leading-relaxed">
                            {TIER_RULES.vip.benefits}
                        </div>
                        <div className="pt-2 border-t border-[var(--border)] text-[11px] font-bold text-emerald-600">
                            Hạng hội viên cao cấp nhất toàn hệ thống
                        </div>
                    </div>
                </div>
            </section>

            <PageFilter label="Bộ lọc hội viên"
                header={<h2 className="card-title mb-4">Bộ lọc hội viên</h2>}
                onClear={() => { setSearch(""); setTier(""); setApplied({ search: "", tier: "" }); }}
                onApply={() => setApplied({ search, tier })}
            >
                    <div className="min-w-0">
                        <label className="form-label" htmlFor="customer-search">
                            Tìm kiếm hội viên
                        </label>
                        <input
                            id="customer-search"
                            type="search"
                            className="form-input"
                            placeholder="Nhập mã hội viên, họ tên hoặc số điện thoại..."
                            value={search}
                            onChange={(event) => setSearch(event.target.value)}
                        />
                    </div>
                    <div>
                        <label className="form-label" htmlFor="customer-tier">
                            Hạng thẻ hội viên
                        </label>
                        <PageFilterSelect
                            id="customer-tier"
                            value={tier}
                            onChange={(event) => setTier(event.target.value)}
                        >
                            <option value="">Tất cả hạng thẻ</option>
                            {Object.entries(tierLabels).map(([value, label]) => (
                                <option key={value} value={value}>{label}</option>
                            ))}
                        </PageFilterSelect>
                    </div>
            </PageFilter>

            <section className="card p-0 overflow-hidden mb-6" aria-label="Bảng danh sách khách hàng">
                <DataTable<Customer>
                    pagination
                    pageSize={10}
                    key={JSON.stringify([applied.search, applied.tier, customers.length])}
                    columns={columns}
                    data={visibleCustomers}
                    rowKey={(customer) => customer.id}
                    caption="Danh sách khách hàng và hội viên chuỗi MilktyWay"
                />
            </section>

            {/* Bảng Lịch sử & Tiến trình thăng hạng của khách hàng được chọn */}
            {selectedCustomer && <section id="customer-history-section" className="card scroll-mt-24" aria-labelledby="history-title">
                <div className="card-header pb-3 mb-4 border-b border-[var(--border)] flex justify-between items-center flex-wrap gap-3">
                    <div>
                        <h2 id="history-title" className="card-title text-base">
                            Hồ Sơ Hạng Thành Viên &amp; Tiến Độ Thăng Cấp: <span className="text-[var(--primary)]">{selectedCustomer.name}</span> ({selectedCustomer.id})
                        </h2>
                        <p className="card-subtitle text-xs">
                            SĐT: <strong>{selectedCustomer.phone}</strong> · Hạng hiện tại: <strong>{TIER_RULES[selectedCustomer.tier].label}</strong> · Điểm tích lũy: <strong className="text-[var(--primary)]">{selectedCustomer.points.toLocaleString("vi-VN")} điểm</strong>
                        </p>
                    </div>
                    <Badge variant={TIER_RULES[selectedCustomer.tier].variant}>
                        {TIER_RULES[selectedCustomer.tier].label} · {TIER_RULES[selectedCustomer.tier].discountText}
                    </Badge>
                </div>

                {/* Thanh tiến trình thăng hạng trực quan */}
                {(() => {
                    const prog = calculateTierProgression(selectedCustomer.points);
                    return (
                        <div className="p-4 rounded-xl bg-[var(--background)] border border-[var(--border)] mb-5">
                            <div className="flex justify-between items-center mb-2 flex-wrap gap-2">
                                <span className="text-xs font-bold text-[var(--text)]">
                                    Tiến trình thăng hạng của {selectedCustomer.name}:
                                </span>
                                <span className="text-xs font-semibold text-[var(--primary)]">
                                    {prog.summary}
                                </span>
                            </div>
                            <div className="w-full h-3 bg-gray-200 dark:bg-zinc-700 rounded-full overflow-hidden mb-2 relative">
                                <div
                                    className={`h-full rounded-full transition-all duration-500 ${selectedCustomer.tier === "vip"
                                        ? "bg-purple-600"
                                        : selectedCustomer.tier === "gold"
                                            ? "bg-amber-500"
                                            : selectedCustomer.tier === "silver"
                                                ? "bg-blue-500"
                                                : "bg-emerald-500"
                                        }`}
                                    style={{ width: `${selectedCustomer.tier === "vip" ? 100 : Math.min(100, Math.round((selectedCustomer.points / 1000) * 100))}%` }}
                                />
                            </div>
                            <div className="flex justify-between text-[11px] text-[var(--muted)] font-mono">
                                <span className={selectedCustomer.points >= 0 ? "font-bold text-[var(--text)]" : ""}>Thành Viên (0 điểm)</span>
                                <span className={selectedCustomer.points >= 200 ? "font-bold text-blue-600" : ""}>Hạng Bạc (200 điểm)</span>
                                <span className={selectedCustomer.points >= 500 ? "font-bold text-amber-600" : ""}>Hạng Vàng (500 điểm)</span>
                                <span className={selectedCustomer.points >= 1000 ? "font-bold text-purple-600" : ""}>Hạng VIP (1.000 điểm)</span>
                            </div>
                        </div>
                    );
                })()}

                <PageFilter label="Lọc lịch sử hóa đơn và giao dịch"
                    header={<h3 className="text-sm font-bold mb-4">Lịch sử hóa đơn &amp; giao dịch tích điểm</h3>}
                    onClear={() => { setHistorySearchInput(""); setAppliedHistorySearch(""); }}
                    onApply={() => setAppliedHistorySearch(historySearchInput.trim())}
                >
                    <PageFilterField label="Tìm giao dịch" htmlFor="customer-history-search">
                        <input
                            id="customer-history-search"
                            type="search"
                            className="form-input"
                            placeholder="Nhập mã hóa đơn, nội dung, ngày..."
                            value={historySearchInput}
                            onChange={(e) => setHistorySearchInput(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                    e.preventDefault();
                                    setAppliedHistorySearch(historySearchInput.trim());
                                }
                            }}
                        />
                    </PageFilterField>
                </PageFilter>

                <div className="overflow-x-auto">
                    <table className="data-table w-full">
                        <thead>
                            <tr>
                                <th>Thời Gian</th>
                                <th>Hóa Đơn Tham Chiếu</th>
                                <th>Nội Dung Giao Dịch</th>
                                <th className="text-right">Giá Trị Đơn</th>
                                <th className="text-center">Biến Động Điểm</th>
                                <th className="text-right">Số Dư Sau GD</th>
                            </tr>
                        </thead>
                        <tbody>
                            {(() => {
                                const hQuery = appliedHistorySearch.toLocaleLowerCase("vi-VN");
                                const filteredHistory = selectedCustomer.history.filter(
                                    (tx) =>
                                        !hQuery ||
                                        `${tx.invoiceId} ${tx.action} ${tx.createdAt}`
                                            .toLocaleLowerCase("vi-VN")
                                            .includes(hQuery),
                                );
                                if (filteredHistory.length === 0) {
                                    return (
                                        <tr>
                                            <td colSpan={6} className="text-center py-6 text-[var(--muted)]">
                                                {appliedHistorySearch
                                                    ? `Không tìm thấy hóa đơn / giao dịch nào khớp với "${appliedHistorySearch}".`
                                                    : "Chưa có giao dịch tích điểm nào cho hội viên này."}
                                            </td>
                                        </tr>
                                    );
                                }
                                return filteredHistory.map((tx) => (
                                    <tr key={tx.id}>
                                        <td className="text-xs text-[var(--muted)] whitespace-nowrap">{tx.createdAt}</td>
                                        <td>
                                            {knownInvoiceIds.has(tx.invoiceId) ? (
                                                <Link
                                                    to={`/invoices/invoice-details?orderId=${encodeURIComponent(tx.invoiceId)}`}
                                                    className="font-mono font-bold text-[var(--primary)] hover:underline"
                                                >
                                                    {tx.invoiceId}
                                                </Link>
                                            ) : (
                                                <span className="font-mono text-xs text-[var(--muted)]">
                                                    {tx.invoiceId}
                                                </span>
                                            )}
                                        </td>
                                        <td className="text-sm font-medium">{tx.action}</td>
                                        <td className="text-right font-semibold text-xs">
                                            {tx.amount > 0 ? formatCurrency(tx.amount) : "—"}
                                        </td>
                                        <td className="text-center font-bold">
                                            <span className={tx.points >= 0 ? "text-emerald-600" : "text-red-500"}>
                                                {tx.points > 0 ? `+${tx.points}` : tx.points}
                                            </span>
                                        </td>
                                        <td className="text-right font-bold text-[var(--primary)]">
                                            {tx.balance.toLocaleString("vi-VN")} điểm
                                        </td>
                                    </tr>
                                ));
                            })()}
                        </tbody>
                    </table>
                </div>
            </section>}
        </div>
    );
}
