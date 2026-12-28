import PageFilter, { PageFilterField, PageFilterSelect } from "../../components/common/PageFilter";
import { Link } from "react-router-dom";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import Badge, { type BadgeVariant } from "../../components/common/Badge";
import DataTable, { type DataTableColumn } from "../../components/common/DataTable";
import Modal from "../../components/common/Modal";
import RowActions from "../../components/common/RowActions";
import StatCard from "../../components/common/StatCard";
import { DetailModal } from "../../components/shared/ui-kit";
import { useToast } from "../../components/common/useToast";
import { InventoryError, useInventoryQuery } from "../inventory/inventory-ui";
import { inventoryError } from "../inventory/inventory-api";
import { canOperate, operationPage, readOperation, writeOperation } from "../shared/operations-api";
import { formatCurrency, formatDateTime, SalesPageHeader } from "./sales-support";
import LoyaltyHistoryTable from "./LoyaltyHistoryTable";

type MemberTier = "member" | "silver" | "gold" | "vip";
type BackendMemberTier = "BRONZE" | "SILVER" | "GOLD" | "VIP";

interface BackendMemberDto {
  id: string;
  phone: string;
  fullName: string | null;
  email: string | null;
  isMember: boolean;
  joinedAt: string | null;
  tier: BackendMemberTier | null;
  points: number;
  completedOrders: number;
  spending12MonthsVnd: number;
  lastOrderAt: string | null;
}

interface Customer {
  id: string;
  name: string;
  phone: string;
  email: string;
  tier: MemberTier;
  spending12Months: number;
  completedOrders: number;
  points: number;
  lastPurchase: string;
}

export interface TierRule {
  tier: MemberTier;
  backendTier: BackendMemberTier;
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
    backendTier: "BRONZE",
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
    backendTier: "SILVER",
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
    backendTier: "GOLD",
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
    backendTier: "VIP",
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

function mapTier(tier: BackendMemberTier | null): MemberTier {
  if (tier === "VIP") return "vip";
  if (tier === "GOLD") return "gold";
  if (tier === "SILVER") return "silver";
  return "member";
}

function toCustomer(dto: BackendMemberDto): Customer {
  return {
    id: dto.id,
    name: dto.fullName || dto.phone,
    phone: dto.phone,
    email: dto.email || "—",
    tier: mapTier(dto.tier),
    spending12Months: dto.spending12MonthsVnd ?? 0,
    completedOrders: dto.completedOrders ?? 0,
    points: dto.points ?? 0,
    lastPurchase: dto.lastOrderAt ? formatDateTime(dto.lastOrderAt) : "Chưa có đơn",
  };
}

const tierLabels: Record<MemberTier, string> = {
  member: "Hạng Thành Viên",
  silver: "Hạng Bạc",
  gold: "Hạng Vàng",
  vip: "Hạng VIP",
};

const PAGE_SIZE = 10;

export default function CustomersPage() {
  const toast = useToast();
  const canReadList = canOperate("members.read");
  const canLookup = canOperate("members.lookup");
  const canEnroll = canOperate("members.enroll");

  const [search, setSearch] = useState("");
  const [tier, setTier] = useState<"" | MemberTier>("");
  const [applied, setApplied] = useState<{ search: string; tier: "" | MemberTier }>({ search: "", tier: "" });
  const [page, setPage] = useState(1);

  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [detailCustomer, setDetailCustomer] = useState<Customer | null>(null);
  const [historySearchInput, setHistorySearchInput] = useState("");
  const [appliedHistorySearch, setAppliedHistorySearch] = useState("");

  // Quick phone lookup for Branch Manager / POS Staff without members.read
  const [lookupPhone, setLookupPhone] = useState("");
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupError, setLookupError] = useState("");
  const [lookupResult, setLookupResult] = useState<{
    id: string;
    phone: string;
    fullName: string | null;
    tier: BackendMemberTier;
    points: number;
    benefit: { flatDiscountVnd: number; discountPercent: number };
  } | null>(null);

  // Enroll modal state
  const [enrollOpen, setEnrollOpen] = useState(false);
  const [enrollPhone, setEnrollPhone] = useState("");
  const [enrollName, setEnrollName] = useState("");
  const [enrollEmail, setEnrollEmail] = useState("");
  const [enrollConsent, setEnrollConsent] = useState(false);
  const [enrollError, setEnrollError] = useState("");
  const [enrolling, setEnrolling] = useState(false);

  const loadMembers = useCallback(() => {
    if (!canReadList) {
      return Promise.resolve({ data: [] as BackendMemberDto[], meta: { page: 1, pageSize: PAGE_SIZE, total: 0 } });
    }
    const filters: Record<string, string> = {};
    if (applied.search.trim()) filters.q = applied.search.trim();
    if (applied.tier) filters.tier = TIER_RULES[applied.tier].backendTier;
    return operationPage<BackendMemberDto>("/customers", page, filters, PAGE_SIZE);
  }, [canReadList, page, applied]);

  const membersQuery = useInventoryQuery(loadMembers, inventoryError);
  const visibleCustomers: Customer[] = (membersQuery.data?.data ?? []).map(toCustomer);
  const totalMembers = membersQuery.data?.meta?.total ?? 0;

  useEffect(() => {
    if (totalMembers > 0) {
      setPage((cur) => Math.min(cur, Math.max(1, Math.ceil(totalMembers / PAGE_SIZE))));
    }
  }, [totalMembers]);

  const activePointCount = visibleCustomers.filter((c) => c.points > 0).length;
  const pageSpendTotal = visibleCustomers.reduce((sum, c) => sum + c.spending12Months, 0);
  const pageAvgSpend = visibleCustomers.length > 0 ? Math.round(pageSpendTotal / visibleCustomers.length) : 0;

  async function handlePhoneLookup(event: FormEvent) {
    event.preventDefault();
    if (!canLookup || lookupBusy) return;
    const cleanPhone = lookupPhone.trim();
    if (!/^0\d{9}$/.test(cleanPhone)) {
      setLookupError("Nhập số điện thoại đúng 10 chữ số bắt đầu bằng 0.");
      return;
    }
    setLookupBusy(true);
    setLookupError("");
    try {
      const data = await readOperation<NonNullable<typeof lookupResult>>(
        `/customers/lookup?phone=${encodeURIComponent(cleanPhone)}`,
      );
      setLookupResult(data);
    } catch (error) {
      setLookupResult(null);
      setLookupError(inventoryError(error));
    } finally {
      setLookupBusy(false);
    }
  }

  async function handleEnrollSubmit(event: FormEvent) {
    event.preventDefault();
    if (!canEnroll || enrolling) return;
    const phone = enrollPhone.trim();
    const fullName = enrollName.trim();
    const email = enrollEmail.trim() || null;
    if (!/^0\d{9}$/.test(phone)) {
      setEnrollError("Số điện thoại phải gồm đúng 10 chữ số và bắt đầu bằng số 0.");
      return;
    }
    if (!fullName) {
      setEnrollError("Vui lòng nhập họ tên khách hàng.");
      return;
    }
    if (!enrollConsent) {
      setEnrollError("Cần xác nhận khách hàng đồng ý đăng ký hội viên và tích điểm.");
      return;
    }
    setEnrolling(true);
    setEnrollError("");
    try {
      const member = await writeOperation<BackendMemberDto>("/customers", "POST", {
        phone,
        fullName,
        email,
        consent: true,
      });
      toast.success(`Đã đăng ký hội viên ${member.fullName || member.phone} thành công!`);
      setEnrollOpen(false);
      setEnrollPhone("");
      setEnrollName("");
      setEnrollEmail("");
      setEnrollConsent(false);
      if (canReadList) {
        membersQuery.reload();
        setSelectedCustomer(toCustomer(member));
      } else if (canLookup) {
        const mappedTier = mapTier(member.tier);
        setLookupPhone(member.phone);
        setLookupResult({
          id: member.id,
          phone: member.phone,
          fullName: member.fullName,
          tier: member.tier ?? "BRONZE",
          points: member.points,
          benefit: {
            flatDiscountVnd: mappedTier === "member" ? 2000 : mappedTier === "silver" ? 5000 : 0,
            discountPercent: TIER_RULES[mappedTier].discountPercent,
          },
        });
      }
    } catch (error) {
      setEnrollError(inventoryError(error));
    } finally {
      setEnrolling(false);
    }
  }

  const columns: readonly DataTableColumn<Customer>[] = [
    {
      id: "member",
      header: "Hội viên",
      render: (customer) => (
        <div>
          <button
            type="button"
            className="font-semibold text-sm text-[var(--primary)] hover:underline text-left"
            onClick={() => setDetailCustomer(customer)}
          >
            {customer.name}
          </button>
          <div className="text-xs text-[var(--muted)] font-mono">
            {customer.phone} · {customer.id.slice(0, 8).toUpperCase()}
          </div>
        </div>
      ),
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
      header: "Chi tiêu 12T",
      className: "font-bold text-sm tabular-nums",
      render: (customer) => (
        <div>
          <div>{formatCurrency(customer.spending12Months)}</div>
          <div className="text-[11px] font-normal text-[var(--muted)]">
            {customer.completedOrders.toLocaleString("vi-VN")} đơn hoàn tất
          </div>
        </div>
      ),
    },
    {
      id: "points",
      header: "Điểm & Tiến độ",
      render: (customer) => {
        const prog = calculateTierProgression(customer.points);
        return (
          <div className="min-w-[150px]">
            <div className="flex justify-between items-baseline mb-1">
              <span className="font-bold text-sm text-[var(--primary)]">
                {customer.points.toLocaleString("vi-VN")} điểm
              </span>
              {customer.tier !== "vip" && (
                <span className="text-[10px] text-[var(--muted)] font-medium">+{prog.neededPoints}</span>
              )}
            </div>
            <div className="w-full h-1.5 bg-gray-100 dark:bg-zinc-700 rounded-full overflow-hidden mb-1">
              <div
                className={`h-full rounded-full transition-all ${
                  customer.tier === "vip"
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
              {customer.tier === "vip" ? "Hạng cao nhất" : `Lên ${prog.nextTierLabel.replace(" (Mốc ", " (")}`}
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
      className: "text-center",
      render: (customer) => (
        <RowActions
          label={`Thao tác ${customer.name}`}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent hover:border-[var(--border)] hover:bg-[var(--background)] text-[var(--muted)] font-bold"
        >
          <button
            type="button"
            className="w-full rounded-lg px-2.5 py-2 text-left hover:bg-[var(--background)]"
            onClick={() => setDetailCustomer(customer)}
          >
            Xem hồ sơ chi tiết
          </button>
          <button
            type="button"
            className="w-full rounded-lg px-2.5 py-2 text-left font-medium text-[var(--primary)] hover:bg-[var(--background)]"
            onClick={() => {
              setSelectedCustomer(customer);
              setHistorySearchInput("");
              setAppliedHistorySearch("");
              setTimeout(() => {
                document.getElementById("customer-history-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
              }, 50);
            }}
          >
            Xem lịch sử tích điểm
          </button>
        </RowActions>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <SalesPageHeader
        title="Khách hàng và hội viên"
        breadcrumb="Khách hàng"
        parent={{ label: "", to: "" }}
        description={
          canReadList
            ? "Quản lý danh bạ hội viên, hạng thành viên, tích lũy điểm và lịch sử giao dịch toàn chuỗi."
            : "Tra cứu thông tin hội viên theo số điện thoại và đăng ký hội viên mới tại chi nhánh."
        }
        actions={
          <>
            {canOperate("reports.read") && (
              <Link className="btn btn-secondary" to="/reports/customer-report">
                Xem báo cáo về hội viên
              </Link>
            )}
            <button
              type="button"
              className="btn btn-primary"
              disabled={!canEnroll}
              title={!canEnroll ? "Bạn không có quyền đăng ký hội viên mới" : undefined}
              onClick={() => {
                setEnrollError("");
                setEnrollConsent(false);
                setEnrollOpen(true);
              }}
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

      {canReadList && (
        <section className="page-section" aria-label="Thống kê khách hàng">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
            <StatCard
              label="Tổng hội viên trong danh bạ"
              value={membersQuery.data ? totalMembers.toLocaleString("vi-VN") : "—"}
              subLabel="Theo bộ lọc hiện tại"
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
              value={membersQuery.data ? activePointCount.toLocaleString("vi-VN") : "—"}
              subLabel={`Trên ${visibleCustomers.length} HV trang hiện tại`}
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
              value={membersQuery.data ? formatCurrency(pageSpendTotal) : "—"}
              subLabel="Tổng chi tiêu (trang hiện tại)"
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
              value={membersQuery.data ? formatCurrency(pageAvgSpend) : "—"}
              subLabel="Bình quân 12 tháng (trang hiện tại)"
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
      )}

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
          <div className="p-4 rounded-xl border border-gray-200 bg-gray-50/50 dark:bg-zinc-800/40 space-y-2">
            <div className="flex justify-between items-center">
              <span className="font-bold text-sm text-[var(--text)]">1. Thành Viên Mới</span>
              <Badge variant="gray">0 – 199 Điểm</Badge>
            </div>
            <div className="text-xs font-semibold text-[var(--primary)]">Giảm 2.000 ₫ mỗi đơn</div>
            <div className="text-xs text-[var(--muted)] leading-relaxed">{TIER_RULES.member.benefits}</div>
            <div className="pt-2 border-t border-[var(--border)] text-[11px] font-medium text-blue-600">
              Cần đạt <strong>200 điểm</strong> để thăng Hạng Bạc
            </div>
          </div>

          <div className="p-4 rounded-xl border border-blue-200 bg-blue-50/30 dark:bg-zinc-800/40 space-y-2">
            <div className="flex justify-between items-center">
              <span className="font-bold text-sm text-[var(--text)]">2. Hạng Bạc (Silver)</span>
              <Badge variant="info">200 – 499 Điểm</Badge>
            </div>
            <div className="text-xs font-semibold text-blue-600">Giảm 5.000 ₫ mỗi đơn</div>
            <div className="text-xs text-[var(--muted)] leading-relaxed">{TIER_RULES.silver.benefits}</div>
            <div className="pt-2 border-t border-[var(--border)] text-[11px] font-medium text-amber-600">
              Cần đạt <strong>500 điểm</strong> để thăng Hạng Vàng
            </div>
          </div>

          <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/30 dark:bg-zinc-800/40 space-y-2">
            <div className="flex justify-between items-center">
              <span className="font-bold text-sm text-[var(--text)]">3. Hạng Vàng (Gold)</span>
              <Badge variant="warning">500 – 999 Điểm</Badge>
            </div>
            <div className="text-xs font-semibold text-amber-600">Giảm 5% mỗi đơn</div>
            <div className="text-xs text-[var(--muted)] leading-relaxed">{TIER_RULES.gold.benefits}</div>
            <div className="pt-2 border-t border-[var(--border)] text-[11px] font-medium text-purple-600">
              Cần đạt <strong>1.000 điểm</strong> để thăng Hạng VIP
            </div>
          </div>

          <div className="p-4 rounded-xl border border-purple-200 bg-purple-50/30 dark:bg-zinc-800/40 space-y-2">
            <div className="flex justify-between items-center">
              <span className="font-bold text-sm text-[var(--text)]">4. Hạng VIP (Diamond)</span>
              <Badge variant="purple">Từ 1.000 Điểm</Badge>
            </div>
            <div className="text-xs font-semibold text-purple-600">Giảm 10% mỗi đơn</div>
            <div className="text-xs text-[var(--muted)] leading-relaxed">{TIER_RULES.vip.benefits}</div>
            <div className="pt-2 border-t border-[var(--border)] text-[11px] font-bold text-emerald-600">
              Hạng hội viên cao cấp nhất toàn hệ thống
            </div>
          </div>
        </div>
      </section>

      {!canReadList && canLookup && (
        <section className="card p-5 space-y-4">
          <div>
            <h2 className="card-title text-base">Tra cứu nhanh hội viên theo SĐT</h2>
            <p className="text-xs text-[var(--muted)] mt-0.5">
              Tài khoản chi nhánh có thể tra cứu chính xác theo số điện thoại 10 chữ số hoặc bấm "Thêm khách hàng" ở góc trên để đăng ký hội viên mới.
            </p>
          </div>
          <form className="flex flex-wrap items-end gap-3" onSubmit={handlePhoneLookup}>
            <div className="min-w-[240px]">
              <label className="form-label" htmlFor="member-phone-lookup">
                Số điện thoại hội viên *
              </label>
              <input
                id="member-phone-lookup"
                type="tel"
                className="form-input"
                placeholder="Ví dụ: 0901234567"
                value={lookupPhone}
                onChange={(e) => setLookupPhone(e.target.value)}
              />
            </div>
            <button type="submit" className="btn btn-primary" disabled={lookupBusy}>
              {lookupBusy ? "Đang tìm..." : "Tra cứu hội viên"}
            </button>
          </form>
          {lookupError && <p className="text-xs text-[var(--danger)]">{lookupError}</p>}
          {lookupResult && (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-bold text-sm">{lookupResult.fullName || lookupResult.phone}</div>
                <div className="text-xs text-[var(--muted)] font-mono mt-0.5">SĐT: {lookupResult.phone}</div>
              </div>
              <div className="flex items-center gap-3">
                <Badge variant={TIER_RULES[mapTier(lookupResult.tier)].variant}>
                  {TIER_RULES[mapTier(lookupResult.tier)].label}
                </Badge>
                <span className="font-bold text-sm text-[var(--primary)]">
                  {lookupResult.points.toLocaleString("vi-VN")} điểm
                </span>
              </div>
            </div>
          )}
        </section>
      )}

      {canReadList && (
        <>
          <PageFilter
            label="Bộ lọc hội viên"
            header={<h2 className="card-title mb-4">Bộ lọc hội viên</h2>}
            onClear={() => {
              setSearch("");
              setTier("");
              setPage(1);
              setApplied({ search: "", tier: "" });
            }}
            onApply={() => {
              setPage(1);
              setApplied({ search, tier });
            }}
          >
            <div className="min-w-0">
              <label className="form-label" htmlFor="customer-search">
                Tìm kiếm hội viên
              </label>
              <input
                id="customer-search"
                type="search"
                className="form-input"
                placeholder="Nhập họ tên, email hoặc số điện thoại..."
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
                onChange={(event) => {
                  const nextTier = event.target.value as "" | MemberTier;
                  setTier(nextTier);
                  setPage(1);
                  setApplied((cur) => ({ ...cur, tier: nextTier }));
                }}
              >
                <option value="">Tất cả hạng thẻ</option>
                {Object.entries(tierLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </PageFilterSelect>
            </div>
          </PageFilter>

          <InventoryError message={membersQuery.error} retry={membersQuery.reload} />
          <section className="card p-0 overflow-hidden mb-6" aria-label="Bảng danh sách khách hàng">
            <DataTable<Customer>
              loading={membersQuery.loading}
              pagination={!membersQuery.error}
              serverPagination={{ page, total: totalMembers, onPageChange: setPage }}
              pageSize={PAGE_SIZE}
              columns={columns}
              data={visibleCustomers}
              rowKey={(customer) => customer.id}
              caption="Danh sách khách hàng và hội viên chuỗi MilktyWay"
              emptyMessage={
                membersQuery.error
                  ? "Chưa tải được danh sách hội viên."
                  : "Chưa có hội viên nào khớp điều kiện lọc."
              }
            />
          </section>
        </>
      )}

      {/* Bảng Lịch sử & Tiến trình thăng hạng của khách hàng được chọn */}
      {canReadList && selectedCustomer && (
        <section id="customer-history-section" className="card scroll-mt-24" aria-labelledby="history-title">
          <div className="card-header pb-3 mb-4 border-b border-[var(--border)] flex justify-between items-center flex-wrap gap-3">
            <div>
              <h2 id="history-title" className="card-title text-base">
                Hồ Sơ Hạng Thành Viên &amp; Tiến Độ Thăng Cấp:{" "}
                <span className="text-[var(--primary)]">{selectedCustomer.name}</span>
              </h2>
              <p className="card-subtitle text-xs">
                SĐT: <strong>{selectedCustomer.phone}</strong> · Hạng hiện tại:{" "}
                <strong>{TIER_RULES[selectedCustomer.tier].label}</strong> · Điểm tích lũy:{" "}
                <strong className="text-[var(--primary)]">{selectedCustomer.points.toLocaleString("vi-VN")} điểm</strong>
              </p>
            </div>
            <Badge variant={TIER_RULES[selectedCustomer.tier].variant}>
              {TIER_RULES[selectedCustomer.tier].label} · {TIER_RULES[selectedCustomer.tier].discountText}
            </Badge>
          </div>

          {(() => {
            const prog = calculateTierProgression(selectedCustomer.points);
            return (
              <div className="p-4 rounded-xl bg-[var(--background)] border border-[var(--border)] mb-5">
                <div className="flex justify-between items-center mb-2 flex-wrap gap-2">
                  <span className="text-xs font-bold text-[var(--text)]">
                    Tiến trình thăng hạng của {selectedCustomer.name}:
                  </span>
                  <span className="text-xs font-semibold text-[var(--primary)]">{prog.summary}</span>
                </div>
                <div className="w-full h-3 bg-gray-200 dark:bg-zinc-700 rounded-full overflow-hidden mb-2 relative">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      selectedCustomer.tier === "vip"
                        ? "bg-purple-600"
                        : selectedCustomer.tier === "gold"
                          ? "bg-amber-500"
                          : selectedCustomer.tier === "silver"
                            ? "bg-blue-500"
                            : "bg-emerald-500"
                    }`}
                    style={{
                      width: `${selectedCustomer.tier === "vip" ? 100 : Math.min(100, Math.round((selectedCustomer.points / 1000) * 100))}%`,
                    }}
                  />
                </div>
                <div className="flex justify-between text-[11px] text-[var(--muted)] font-mono">
                  <span className={selectedCustomer.points >= 0 ? "font-bold text-[var(--text)]" : ""}>
                    Thành Viên (0 điểm)
                  </span>
                  <span className={selectedCustomer.points >= 200 ? "font-bold text-blue-600" : ""}>
                    Hạng Bạc (200 điểm)
                  </span>
                  <span className={selectedCustomer.points >= 500 ? "font-bold text-amber-600" : ""}>
                    Hạng Vàng (500 điểm)
                  </span>
                  <span className={selectedCustomer.points >= 1000 ? "font-bold text-purple-600" : ""}>
                    Hạng VIP (1.000 điểm)
                  </span>
                </div>
              </div>
            );
          })()}

          <PageFilter
            label="Lọc lịch sử hóa đơn và giao dịch"
            header={<h3 className="text-sm font-bold mb-4">Lịch sử hóa đơn &amp; giao dịch tích điểm</h3>}
            onClear={() => {
              setHistorySearchInput("");
              setAppliedHistorySearch("");
            }}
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

          <LoyaltyHistoryTable customerId={selectedCustomer.id} search={appliedHistorySearch} />
        </section>
      )}

      {detailCustomer && (() => {
        const rule = TIER_RULES[detailCustomer.tier];
        const prog = calculateTierProgression(detailCustomer.points);
        return (
          <DetailModal
            isOpen
            onClose={() => setDetailCustomer(null)}
            title={`Hồ sơ hội viên · ${detailCustomer.name}`}
            subtitle={`Mã: ${detailCustomer.id.slice(0, 8).toUpperCase()} · ${detailCustomer.phone}`}
            badge={<Badge variant={rule.variant}>{rule.label}</Badge>}
            size="md"
            footer={
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    const target = detailCustomer;
                    setDetailCustomer(null);
                    setSelectedCustomer(target);
                    setHistorySearchInput("");
                    setAppliedHistorySearch("");
                    setTimeout(() => {
                      document.getElementById("customer-history-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
                    }, 50);
                  }}
                >
                  Xem lịch sử tích điểm
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => setDetailCustomer(null)}>
                  Đóng
                </button>
              </div>
            }
          >
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-xs text-[var(--muted)]">Số điện thoại</dt>
                <dd className="font-mono font-semibold">{detailCustomer.phone}</dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--muted)]">Email</dt>
                <dd className="font-medium break-all">{detailCustomer.email}</dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--muted)]">Chi tiêu 12 tháng</dt>
                <dd className="font-bold text-[var(--primary)] tabular-nums">{formatCurrency(detailCustomer.spending12Months)}</dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--muted)]">Số đơn hoàn tất</dt>
                <dd className="font-semibold">{detailCustomer.completedOrders.toLocaleString("vi-VN")} đơn</dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--muted)]">Điểm tích lũy</dt>
                <dd className="font-bold">{detailCustomer.points.toLocaleString("vi-VN")} điểm</dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--muted)]">Lần mua gần nhất</dt>
                <dd>{detailCustomer.lastPurchase}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-[var(--muted)]">Tiến độ thăng hạng</dt>
                <dd className="font-medium">{prog.summary}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-[var(--muted)]">Quyền lợi hạng {rule.label}</dt>
                <dd className="text-xs text-[var(--muted)]">{rule.benefits}</dd>
              </div>
            </dl>
          </DetailModal>
        );
      })()}
      {/* Modal Đăng ký Hội viên mới */}
      <Modal
        isOpen={enrollOpen}
        title="Đăng ký hội viên mới"
        onClose={() => !enrolling && setEnrollOpen(false)}
      >
        <form className="space-y-3" onSubmit={handleEnrollSubmit}>
          <fieldset className="space-y-3" disabled={enrolling}>
            <div>
              <label className="form-label" htmlFor="enroll-name">
                Họ và tên khách hàng *
              </label>
              <input
                id="enroll-name"
                className="form-input"
                maxLength={120}
                placeholder="Ví dụ: Nguyễn Minh Anh"
                value={enrollName}
                onChange={(e) => setEnrollName(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="form-label" htmlFor="enroll-phone">
                Số điện thoại *
              </label>
              <input
                id="enroll-phone"
                type="tel"
                className="form-input"
                maxLength={10}
                placeholder="10 chữ số (VD: 0901234567)"
                value={enrollPhone}
                onChange={(e) => setEnrollPhone(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="form-label" htmlFor="enroll-email">
                Email (tùy chọn)
              </label>
              <input
                id="enroll-email"
                type="email"
                className="form-input"
                maxLength={254}
                placeholder="customer@example.com"
                value={enrollEmail}
                onChange={(e) => setEnrollEmail(e.target.value)}
              />
            </div>
              <label className="flex items-start gap-2 text-xs text-[var(--text)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={enrollConsent}
                  onChange={(e) => setEnrollConsent(e.target.checked)}
                  required
                />
                <span>Khách hàng đồng ý đăng ký hội viên MilktyWay và tham gia tích điểm theo chính sách. *</span>
              </label>
            {enrollError && (
              <p role="alert" className="text-xs text-[var(--danger)]">
                {enrollError}
              </p>
            )}
          </fieldset>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={enrolling}
              onClick={() => setEnrollOpen(false)}
            >
              Hủy
            </button>
            <button type="submit" className="btn btn-primary" disabled={enrolling}>
              {enrolling ? "Đang lưu..." : "Đăng ký hội viên"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
