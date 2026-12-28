import { canVisit, sessionUser } from "../../utils/auth";
import { useCallback, useEffect, useRef, useState } from "react";
import { canOperate } from "../../pages/shared/operations-api";
import { InventoryError, useInventoryQuery } from "../../pages/inventory/inventory-ui";
import { listCancelRequests, orderReadError } from "../../pages/sales/order-api";
import { useInbox, categoryNames } from "./useInbox";
import { normalizeVi } from "./ui-kit";
import { Link } from "react-router-dom";
import avatar from "../../../assets/img/avator/1.jpg";
import { navigationItems } from "../../routes/navigation";
import Modal from "../common/Modal";

export interface HeaderProps {
  posFocus?: boolean;
  mobileOpen: boolean;
  isDark: boolean;
  onToggleSidebar: () => void;
  onToggleTheme: () => void;
}

export default function Header({
  mobileOpen,
  posFocus = false,
  isDark,
  onToggleSidebar,
  onToggleTheme,
}: HeaderProps) {
  const [, setProfileVersion] = useState(0);
  useEffect(() => {
    const refresh = () => setProfileVersion(version => version + 1);
    function handleStorage(event: StorageEvent) {
      if (event.key === null || event.key.startsWith("milktyway.")) refresh();
    }
    window.addEventListener("milktyway:profile-updated", refresh);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener("milktyway:profile-updated", refresh);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);
  const user = sessionUser();
  const [notifications, setNotifications] = useState(false);
  const [showAllModal, setShowAllModal] = useState(false);
  const staffKey = user.staffId;
  const canReview = canVisit("/sales") && canOperate("orders.cancel");
  const loadRequests = useCallback(() => canReview && staffKey
    ? listCancelRequests(1, "", 15) : Promise.resolve(null), [canReview, staffKey]);
  const requests = useInventoryQuery(loadRequests, orderReadError);
const inbox=useInbox(staffKey,showAllModal,()=>{setNotifications(false);setShowAllModal(false)});
const {rows:notificationsList,unreadCount}=inbox;
const status=inbox.loading?"Đang tải…":inbox.error?"Chưa tải được thông báo":"Không có thông báo mới.";
  const requestLink = canReview && <Link to="/sales?cancelRequests=1" className="text-xs text-[var(--primary)] hover:underline"
    onClick={() => { setNotifications(false); setShowAllModal(false); }}>
    Xem yêu cầu hủy {requests.data && `(${requests.data.meta?.total ?? requests.data.data.length})`}
  </Link>;
  const [userOpen, setUserOpen] = useState(false);
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const userRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!notifications && !userOpen && !query) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (notifications && notifRef.current && !notifRef.current.contains(target)) setNotifications(false);
      if (userOpen && userRef.current && !userRef.current.contains(target)) setUserOpen(false);
      if (query && searchRef.current && !searchRef.current.contains(target)) setQuery("");
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setNotifications(false);
        setUserOpen(false);
        setQuery("");
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [notifications, userOpen, query]);
  const normalizedQuery = normalizeVi(query.trim());
  const searchResults = normalizedQuery
    ? navigationItems
        .filter((item) => canVisit(item.path))
        .filter((item) => normalizeVi(`${item.label} ${item.group ?? ""}`).includes(normalizedQuery))
    : [];



  return (
    <header id="app-header" data-theme={isDark ? "dark" : "light"}>
      <button
        onClick={onToggleSidebar}
        aria-expanded={mobileOpen}
        id="sidebar-toggle-btn"
        className="p-2 rounded-lg hover:bg-[var(--background)] transition-colors"
        style={{
          color: "var(--muted)",
          border: "none",
          background: "none",
          cursor: "pointer",
          flexShrink: "0",
        }}
        aria-label="Mở hoặc đóng thanh điều hướng"
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <line x1="3" y1="12" x2="21" y2="12" />
          <line x1="3" y1="6" x2="21" y2="6" />
          <line x1="3" y1="18" x2="21" y2="18" />
        </svg>
      </button>
      {posFocus && <nav className="pos-quick-nav" aria-label="Lối tắt bán hàng">{[["/sales/pos","Bán hàng POS"],["/sales/preparation","Pha chế KDS"],["/sales/returns","Đổi trả"],["/sales/shifts","Ca & Kiểm kê"]].filter(([path]) => canVisit(path)).map(([path,label]) => <Link key={path} to={path} className="btn btn-secondary btn-sm">{label}</Link>)}</nav>}


      <div ref={searchRef} className="flex-1 max-w-md relative search-box" id="global-search-box">
        <svg
          className="search-icon"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="11" cy="11" r="8" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
        <input
          aria-label="Tìm kiếm toàn hệ thống"
          onChange={(e) => setQuery(e.target.value)}
          value={query}
          id="global-search-input"
          type="text"
          placeholder="Tìm kiếm món, hội viên, hóa đơn, nguyên liệu..."
          className="form-input"
          style={{ height: "40px", fontSize: "13px", background: "var(--background)" }}
          autoComplete="off"
        />
        {normalizedQuery && (
          <div className="global-search-dropdown" style={{ display: "block" }}>
            {searchResults.length === 0 ? (
              <div className="dropdown-item text-[var(--muted)] pointer-events-none">
                Không tìm thấy trang phù hợp
              </div>
            ) : (
              searchResults.map((item) => (
                <Link
                  key={item.path}
                  className="dropdown-item"
                  to={item.path}
                  onClick={() => setQuery("")}
                >
                  {item.label}
                </Link>
              ))
            )}
          </div>
        )}
      </div>

      <div className="flex items-center gap-2 ml-auto">
        <button
          onClick={onToggleTheme}
          id="dark-mode-btn"
          className="p-2 rounded-lg hover:bg-[var(--background)] transition-colors"
          style={{ color: "var(--muted)", border: "none", background: "none", cursor: "pointer" }}
          aria-label="Chuyển chế độ sáng hoặc tối"
        >
          <svg
            id="dark-mode-icon-moon"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{ display: isDark ? "none" : "block" }}
          >
            <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
          </svg>
          <svg
            id="dark-mode-icon-sun"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{ display: isDark ? "block" : "none" }}
          >
            <circle cx="12" cy="12" r="5" />
            <line x1="12" y1="1" x2="12" y2="3" />
            <line x1="12" y1="21" x2="12" y2="23" />
            <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
            <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
            <line x1="1" y1="12" x2="3" y2="12" />
            <line x1="21" y1="12" x2="23" y2="12" />
            <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
            <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
          </svg>
        </button>

        {/* Dropdown Chuông Thông Báo */}
        <div ref={notifRef} className="sm:relative" id="notification-dropdown-wrapper">
          <button
            onClick={() => {
                if (!notifications && canReview) requests.reload();
if(!notifications)inbox.reload();
              setNotifications((v) => !v);
              setUserOpen(false);
            }}
            id="notification-btn"
            className="p-2 rounded-lg hover:bg-[var(--background)] transition-colors relative"
            style={{ color: "var(--muted)", border: "none", background: "none", cursor: "pointer" }}
            aria-label="Thông báo"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
              <path d="M13.73 21a2 2 0 0 1-3.46 0" />
            </svg>
            {unreadCount > 0 && (
              <span
                className="absolute top-1 right-1 w-2 h-2 rounded-full"
                style={{ background: "#EF4444" }}
              ></span>
            )}
          </button>
          <div
            id="notification-dropdown"
            className="dropdown-menu max-sm:!right-3 max-sm:top-full"
            style={{
              display: notifications ? "block" : "none",
              right: 0,
              width: "min(340px, 90vw)",
              maxHeight: "min(440px, 80dvh)",
              overflowY: "auto",
            }}
          >
            <div
              style={{
                padding: "14px 16px",
                borderBottom: "1px solid var(--border)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <span style={{ fontSize: "15px", fontWeight: "600", color: "var(--text)" }}>
                Thông báo
              </span>
              {!!notificationsList.length && (unreadCount > 0 ? (
                <span className="badge badge-danger">{unreadCount} Mới</span>
              ) : (
                <span className="badge badge-success">Đã đọc hết</span>
              ))}
            </div>
            <div style={{ overflowY: "auto", maxHeight: "320px" }}>
              {!notificationsList.length && <p className="p-3 text-xs text-[var(--muted)]">{status}</p>}
<InventoryError message={inbox.error} retry={inbox.reload}/>
              {notificationsList.slice(0, 5).map((item) => (
                <div
                  key={item.id}
                  className={`notification-item ${item.unread ? "unread" : ""}`}
onClick={()=>inbox.open(item)}
                  style={{ cursor: "pointer" }}
                >
                  <div
                    className={`stat-icon icon-bg-${item.tone} flex-shrink-0`}
                    style={{ width: "36px", height: "36px", borderRadius: "10px" }}
                  >
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                    </svg>
                  </div>
                  <div style={{ flex: "1", minWidth: "0" }}>
                    <div style={{ fontSize: "13px", fontWeight: "600", color: "var(--text)" }}>
                      {item.title}
                    </div>
                    <div style={{ fontSize: "12px", color: "var(--muted)", marginTop: "2px" }}>
                      {item.message}
                    </div>
                    <div style={{ fontSize: "11px", color: "var(--muted)", marginTop: "4px" }}>
                      {item.time}
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <div
              style={{
                padding: "12px 16px",
                borderTop: "1px solid var(--border)",
                textAlign: "center",
              }}
            >
              {requestLink}
              <button
                type="button"
                onClick={() => {
                  setNotifications(false);
                  setShowAllModal(true);
                }}
                className="w-full text-center text-xs font-semibold text-[var(--primary)] hover:underline bg-transparent border-0 cursor-pointer py-1"
              >
Thông báo gần đây ({inbox.total}) →
              </button>
            </div>
          </div>
        </div>

        {/* User Profile Dropdown */}
        <div ref={userRef} className="relative" id="user-dropdown-wrapper">
          <button
            onClick={() => {
              setUserOpen((v) => !v);
              setNotifications(false);
            }}
            id="user-menu-btn"
            className="flex items-center gap-2 px-2 py-1.5 rounded-xl hover:bg-[var(--background)] transition-colors"
            style={{ border: "none", background: "none", cursor: "pointer" }}
          >
            <img
              src={avatar}
              alt={user.name}
              className="w-8 h-8 rounded-full flex-shrink-0"
              style={{ objectFit: "cover" }}
            />
            <div className="text-left hidden sm:block">
              <div
                style={{
                  fontSize: "13px",
                  fontWeight: "600",
                  color: "var(--text)",
                  lineHeight: "1.2",
                }}
              >
                {user.name}
              </div>
              <div style={{ fontSize: "11px", color: "var(--muted)" }}>{user.roleLabel}</div>
          <div className="text-[11px] text-[var(--muted)] truncate max-w-[220px]" title={user.branchLabel}>{user.branchLabel}</div>
            </div>
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ color: "var(--muted)" }}
            >
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>
          <div
            id="user-dropdown"
            className="dropdown-menu"
            style={{ display: userOpen ? "block" : "none", right: 0, minWidth: 200 }}
          >
            <div style={{ padding: "12px 16px", borderBottom: "1px solid var(--border)" }}>
              <div style={{ fontSize: "13px", fontWeight: "600", color: "var(--text)" }}>
                {user.name}
              </div>
              <div style={{ fontSize: "12px", color: "var(--muted)" }}>{user.email}</div>
            </div>
            <Link
              to="/profile"
              onClick={() => setUserOpen(false)}
              className="dropdown-item"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                <circle cx="12" cy="7" r="4" />
              </svg>
              Hồ sơ cá nhân
            </Link>
            {canVisit("/settings/general") && (<Link
              to="/settings/general"
              onClick={() => setUserOpen(false)}
              className="dropdown-item"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="12" r="3" />
                <path d="M19.07 4.93l-1.41 1.41M5.34 18.66l-1.41 1.41M2 12h2M20 12h2M6.34 5.34L4.93 4.93M19.07 19.07l-1.41-1.41M12 2v2M12 20v2" />
              </svg>
              Cài đặt hệ thống
            </Link>)}
            <div className="dropdown-divider"></div>
            <Link
              to="/logout"
              onClick={() => setUserOpen(false)}
              className="dropdown-item danger"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
              Đăng xuất
            </Link>
          </div>
        </div>
      </div>

      {/* Modal Popup Trung Tâm Thông Báo Độc Lập */}
      <Modal
        open={showAllModal}
        title="Thông báo gần đây"
        size="xl"
        onClose={() => setShowAllModal(false)}
        footer={
          <div className="flex justify-between items-center w-full flex-wrap gap-3">
            {canVisit("/settings/notifications") && (<Link
              to="/settings/notifications"
              onClick={() => setShowAllModal(false)}
              className="text-xs text-[var(--muted)] hover:text-[var(--primary)] flex items-center gap-1.5"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.07 4.93l-1.41 1.41M5.34 18.66l-1.41 1.41M2 12h2M20 12h2M6.34 5.34L4.93 4.93M19.07 19.07l-1.41-1.41M12 2v2M12 20v2" />
              </svg>
              Cấu hình kịch bản sự cố tự động
            </Link>)}
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setShowAllModal(false)}
            >
              Đóng
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          {/* Header Actions & Filter Tabs */}
          <div className="flex justify-between items-center flex-wrap gap-2.5 pb-2 border-b border-[var(--border)]">
            <div className="flex flex-wrap gap-2 items-center">
              {requestLink}
            </div>

            <div className="flex gap-2">
              {unreadCount > 0 && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
disabled={inbox.busy} onClick={()=>inbox.bulk("READ")}
                >
                  Đánh dấu tất cả đã đọc
                </button>
              )}
              <button
                type="button"
                className="btn btn-secondary btn-sm !text-[var(--danger)]"
                disabled={inbox.busy || !notificationsList.some((n) => !n.unread)} onClick={() => inbox.bulk("ARCHIVE_READ")}
              >
                Xóa tin nhắn đã đọc
              </button>
            </div>
          </div>

          {/* Danh sách thông báo dạng Card */}
          <div className="space-y-2.5 max-h-[480px] overflow-y-auto pr-1">
            {notificationsList.length === 0 ? (
              <div className="text-center py-10 text-[var(--muted)] text-sm">
{status}<InventoryError message={inbox.error} retry={inbox.reload}/>
              </div>
            ) : (
              notificationsList.map((item) => (
                <div
                  key={item.id}
onClick={()=>inbox.open(item)}
                  className={`p-3.5 rounded-xl border transition-all cursor-pointer flex items-start gap-3.5 ${item.unread
                      ? "bg-[rgba(34,181,115,0.04)] border-[var(--primary)] shadow-sm"
                      : "bg-[var(--surface)] border-[var(--border)] hover:bg-[var(--background)]"
                    }`}
                >
                  <div
                    className={`stat-icon icon-bg-${item.tone} flex-shrink-0 mt-0.5`}
                    style={{ width: "40px", height: "40px", borderRadius: "12px" }}
                  >
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                    </svg>
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-sm font-bold text-[var(--text)] m-0 truncate">
                        {item.title}
                      </h4>
                      <div className="flex items-center gap-2 shrink-0">
                        {item.unread && (
                          <span className="w-2 h-2 rounded-full bg-[var(--danger)]" title="Chưa đọc"></span>
                        )}
                        <span className="text-xs text-[var(--muted)]">{item.time}</span>
                      </div>
                    </div>
                    <p className="text-xs text-[var(--body-text)] mt-1 mb-0 leading-relaxed">
                      {item.message}
                    </p>
                    <div className="flex gap-2 items-center mt-2">
                      <span className="badge badge-gray text-[10px]">
{categoryNames[item.category]}
                      </span>
                      <span className="text-[11px] text-[var(--primary)] hover:underline">
                        {item.unread ? "Nhấp để đánh dấu đã đọc" : "Đã đọc"}
                      </span>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </Modal>
    </header>
  );
}
