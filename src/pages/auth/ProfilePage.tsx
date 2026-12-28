import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import { ConfirmInline } from "../../components/shared/ui-kit";
import RosterButton from "../users/RosterButton";
import { can, canVisit, currentStaff, sessionUser, type StaffRecord, type Role } from "../../utils/auth";
import { getBackendBranchId, endRevokedSession, updateSignedInProfile } from "../../utils/backend-auth";
import { canOperate, readOperation, writeOperation } from "../shared/operations-api";
import { type ShiftRecord, shiftStatus } from "../sales/cash-handover-api";
import { InventoryError, useInventoryQuery } from "../inventory/inventory-ui";
import { myProfile, mySessions, type Profile } from "../users/StaffProfile";
import { staffError, useStaffAction } from "../shared/useStaffAction";
import { formatDateTime } from "../../utils/format";
import { formatCurrency } from "../shared/formatters";
import { useCallback, useRef, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import Badge from "../../components/common/Badge";
import { useToast } from "../../components/common/useToast";
import { PrivateImage } from "../../components/shared/PrivateAttachment";
import { imageTypes, withPrivateUpload } from "../shared/private-files-api";

export default function ProfilePage() {
  const staff = currentStaff();
  if (!staff?.loginRole) return <Navigate to="/login" replace />;
  return <StaffProfileForm key={staff.staffId} staff={staff} role={staff.loginRole} />;
}

function StaffProfileForm({ staff, role }: { staff: StaffRecord; role: Role }) {
  const toast = useToast();
  const navigate = useNavigate();
  const user = sessionUser();
  const profile = useInventoryQuery(myProfile, staffError);
  const sessions = useInventoryQuery(mySessions, staffError);
  const { busy, run } = useStaffAction(() => {
    profile.reload();
    sessions.reload();
  });
  const [currentPassword, setCurrentPassword] = useState("");
  function revokeSession(id: string) {
    void run(async () => {
      const result = await writeOperation<{ reauthenticate: boolean }>(
        `/users/me/sessions/${encodeURIComponent(id)}`, "DELETE",
      );
      if (result.reauthenticate) {
        endRevokedSession(staff.staffId);
        navigate("/login", { replace: true });
      } else {
        sessions.reload();
      }
    }, "Đã thu hồi phiên đăng nhập.");
  }
  const [draft, setDraft] = useState<Profile>();
  const [avatar, setAvatar] = useState<File | null>(null);
  const avatarInput = useRef<HTMLInputElement>(null);
  const saved = profile.data;
  const canUseFiles = canOperate("files.use");
  const avatarId = (draft ?? saved)?.avatarFileId;
  const fullName = draft?.fullName ?? saved?.fullName ?? staff.name;
  const phone = (draft ?? saved)?.phone ?? "";
  const address = (draft ?? saved)?.address ?? "";
  const employeeCode = saved?.employeeCode ?? "—";
  function update(fields: Partial<Profile>) {
    if (saved) setDraft({ ...(draft ?? saved), ...fields });
  }
  function savePassword() {
    if (newPassword.trim().length < 12 || newPassword === currentPassword || newPassword !== confirmPassword)
      return toast.error("Mật khẩu mới phải khác mật khẩu cũ, có ít nhất 12 ký tự và khớp xác nhận.");
    void run(async () => {
      const result = await writeOperation<{ reauthenticate: boolean }>("/users/me/password", "POST", {
        currentPassword,
        newPassword,
      });
      if (result.reauthenticate) {
        endRevokedSession(staff.staffId);
        navigate("/login", { replace: true });
      }
    }, "Đã đổi mật khẩu. Vui lòng đăng nhập lại.");
  }
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const changingPassword = !!(newPassword || confirmPassword);

  const initials =
    fullName
      .trim()
      .split(/\s+/)
      .slice(-2)
      .map((w) => w[0]?.toUpperCase() || "")
      .join("") || "—";

  const branchId = getBackendBranchId();
  const loadShifts = useCallback(
    () =>
      branchId && (role === "cashier" || role === "manager")
        ? readOperation<ShiftRecord[]>(`/cash-shifts?branchId=${branchId}&status=OPEN&pageSize=100`)
        : Promise.resolve([]),
    [branchId, role],
  );
  const shifts = useInventoryQuery(loadShifts, staffError);
  const openShifts = shifts.data?.filter(s => shiftStatus(s) === "OPEN");
  const shift = openShifts?.find(s => s.openedById === staff.staffId) ?? openShifts?.[0];
  const openBranchShift = shift
    ? {
        id: shift.id,
        counterName: shift.terminalCode,
        openingCash: shift.openingCashVnd,
        staffName: shift.openedByName?.trim() || "—",
      }
    : null;

  function handleSaveProfile(e?: React.FormEvent) {
    e?.preventDefault();
    if (!saved || busy) return;
    if (changingPassword) {
      if (draft || avatar) return toast.error("Vui lòng lưu hồ sơ và đổi mật khẩu trong hai lần riêng biệt.");
      return savePassword();
    }
    if (!draft && !avatar) return;
    if ((avatar || avatarId !== saved.avatarFileId) && !canUseFiles) return;
    if (fullName.trim().length < 2) return toast.error("Vui lòng nhập đầy đủ họ tên.");
    void run(
      async () => {
        const updated = await withPrivateUpload(avatar, "PROFILE", uploadedId => writeOperation<Profile>("/users/me/profile", "PATCH", {
          profileVersion: draft?.profileVersion ?? saved.profileVersion,
          fullName: fullName.trim(),
          phone: phone.trim() || null,
          address: address.trim(),
          ...(uploadedId ? { avatarFileId: uploadedId } : avatarId !== saved.avatarFileId ? { avatarFileId: avatarId } : {}),
        }));
        updateSignedInProfile(updated);
        setDraft(undefined);
        setAvatar(null);
        profile.reload();
      },
      "Đã lưu hồ sơ.",
      () => setDraft(undefined),
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="page-header">
        <div>
          <ManagementBreadcrumb label="Hồ sơ cá nhân" />
          <h1 className="page-title">Hồ Sơ Nhân Sự &amp; Thông Tin Ca Trực</h1>
          <p className="page-subtitle">Thông tin tài khoản, phân công ca trực và lịch sử phiên làm việc.</p>
        </div>
        <div className="page-header-actions flex-wrap">
        <RosterButton />
        <button
          type="submit"
          form="staff-profile"
          disabled={(!draft && !changingPassword && !avatar) || busy || !saved}
          className="btn btn-primary"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
            <polyline points="17 21 17 13 7 13 7 21" />
            <polyline points="7 3 7 8 15 8" />
          </svg>
          Lưu Thay Đổi
        </button>
        </div>
      </div>
      <InventoryError message={profile.error} retry={profile.reload} />
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Profile Card */}
        <div className="card text-center lg:col-span-1">
          <div className="w-24 h-24 text-[32px] mx-auto mb-4 bg-emerald-600 text-white rounded-full flex items-center justify-center font-bold shadow-md overflow-hidden">
            <PrivateImage id={canUseFiles ? avatarId : null} file={canUseFiles ? avatar : null} alt="Ảnh đại diện" fallback={initials} />
          </div>
          <h2 className="text-lg font-bold text-[var(--text)]">{fullName}</h2>
          <div className="text-[13px] text-[var(--primary)] font-semibold mt-1">{user.roleLabel}</div>
          <div className="text-xs text-[var(--muted)] mt-0.5">Mã NV: {employeeCode}</div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold mt-2 border border-emerald-200">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            {openBranchShift ? `Ca đang mở · ${openBranchShift.id}` : user.branchLabel}
          </div>

          <div className="mt-5 pt-5 border-t border-[var(--border)]">
            <input ref={avatarInput} type="file" accept={imageTypes.join(",")} aria-label="Chọn ảnh đại diện"
              hidden onChange={event => {
                const file = event.currentTarget.files?.[0];
                if (file) setAvatar(file);
                event.currentTarget.value = "";
              }} />
            <button
              type="button"
              className="btn btn-secondary btn-sm w-full justify-center"
              disabled={!saved || busy || !canUseFiles}
              onClick={() => avatarInput.current?.click()}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="17 8 12 3 7 8" />
                <line x1="12" y1="3" x2="12" y2="15" />
              </svg>
              Đổi Ảnh Đại Diện
            </button>
            {canUseFiles && (avatar || avatarId) && <button type="button" className="btn btn-ghost btn-sm" disabled={busy}
              onClick={() => { if (avatar) setAvatar(null); else update({ avatarFileId: null }); }}>
              {avatar ? "Bỏ ảnh đã chọn" : "Gỡ ảnh đại diện"}
            </button>}
          </div>

          <div className="text-left flex flex-col gap-2.5 mt-5 text-xs text-[var(--muted)]">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-[var(--text)]">Chi Nhánh:</span>
              {user.branchLabel}
            </div>
            <div className="flex items-center gap-2">
              <span className="font-semibold text-[var(--text)]">Email:</span>
              {user.email}
            </div>
            <div className="flex items-center gap-2">
              <span className="font-semibold text-[var(--text)]">Hotline:</span>
              {phone || "—"}
            </div>
            <div className="flex items-center gap-2">
              <span className="font-semibold text-[var(--text)]">Gia nhập:</span>
              {saved ? formatDateTime(saved.createdAt) : "—"}
            </div>
          </div>
        </div>

        {/* Profile Form & Ca làm việc */}
        <div className="lg:col-span-2 space-y-6">
          {/* Thông tin ca trực hiện tại */}
          {staff.branchId && (
            <div className="card border border-emerald-200 bg-emerald-50/20">
              <div className="card-header border-b border-emerald-100 pb-3 mb-3 flex items-center justify-between">
                <h3 className="card-title text-emerald-900 m-0">Ca Làm Việc Chi Nhánh {staff.branchId}</h3>
                <Badge variant={openBranchShift ? "success" : "gray"}>
                  {openBranchShift ? `${openBranchShift.counterName} · Đang mở` : shifts.loading ? "Đang tải…" : shifts.error ? "Chưa rõ trạng thái" : "Chưa có ca mở"}
                </Badge>
              </div>
              <InventoryError message={shifts.error} retry={shifts.reload} />
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div className="p-2.5 rounded-lg bg-white border border-emerald-100">
                  <span className="text-[var(--muted)] block">Mã ca hiện tại:</span>
                  <strong className="text-sm text-[var(--text)]">
                    {openBranchShift?.id ?? (shifts.loading || shifts.error ? "—" : "Chưa mở ca")}
                  </strong>
                </div>
                <div className="p-2.5 rounded-lg bg-white border border-emerald-100">
                  <span className="text-[var(--muted)] block">Quỹ tiền mặt đầu ca:</span>
                  <strong className="text-sm text-[var(--primary)]">
                    {openBranchShift ? formatCurrency(openBranchShift.openingCash) : "—"}
                  </strong>
                </div>
                <div className="p-2.5 rounded-lg bg-white border border-emerald-100">
                  <span className="text-[var(--muted)] block">Nhân sự mở ca:</span>
                  <strong className="text-sm text-[var(--text)]">
                    {openBranchShift?.staffName || "—"}
                  </strong>
                </div>
              </div>
              <div className="mt-3 flex justify-end gap-2">
                {openBranchShift && can("shift.closeRequestBranch") && canVisit("/sales/shifts") && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => navigate("/sales/shifts")}
                  >
                    Đóng Ca &amp; Đối Soát Tiền Mặt
                  </button>
                )}
                {!openBranchShift && !shifts.loading && !shifts.error && can("shift.openBranch") && canVisit("/sales/shifts") && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => navigate("/sales/shifts")}
                  >
                    Mở Ca Làm Việc
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Chi tiết hồ sơ */}
          <div className="card">
            <div className="card-header border-b border-[var(--border)] pb-3 mb-4">
              <h3 className="card-title">Cập Nhật Thông Tin Cá Nhân</h3>
            </div>
            <form id="staff-profile" onSubmit={handleSaveProfile} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="form-label">Họ và Tên</label>
                  <input
                    type="text"
                    className="form-input"
                    value={fullName}
                    disabled={!saved || busy}
                    minLength={2}
                    maxLength={150}
                    onChange={(e) => update({ fullName: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="form-label">Số Điện Thoại Liên Lạc</label>
                  <input
                    type="tel"
                    className="form-input"
                    value={phone}
                    disabled={!saved || busy}
                    pattern="0[0-9]{9}"
                    onChange={(e) => update({ phone: e.target.value })}
                  />
                </div>
                <div>
                  <label className="form-label">Địa Chỉ Thường Trú</label>
                  <input
                    type="text"
                    className="form-input"
                    value={address}
                    disabled={!saved || busy}
                    maxLength={500}
                    onChange={(e) => update({ address: e.target.value })}
                  />
                </div>
                {changingPassword && (
                  <label className="form-label">
                    Mật khẩu hiện tại
                    <input
                      type="password"
                      className="form-input"
                      required
                      autoComplete="current-password"
                      maxLength={128}
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                    />
                  </label>
                )}
              </div>
              <div className="border-t border-[var(--border)] pt-4 mt-4">
                <h4 className="text-sm font-bold text-[var(--text)] mb-3">Đổi Mật Khẩu Đăng Nhập</h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="form-label">Mật Khẩu Mới</label>
                    <input
                      type="password"
                      className="form-input"
                      placeholder="Tối thiểu 12 ký tự..."
                      required={changingPassword}
                      autoComplete="new-password"
                      minLength={12}
                      maxLength={128}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="form-label">Xác Nhận Mật Khẩu</label>
                    <input
                      type="password"
                      className="form-input"
                      placeholder="Nhập lại mật khẩu mới..."
                      required={changingPassword}
                      autoComplete="new-password"
                      maxLength={128}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                    />
                  </div>
                </div>
              </div>
            </form>
          </div>

          {/* Thiết bị đăng nhập gần đây */}
          <div className="card">
            <div className="card-header border-b border-[var(--border)] pb-3 mb-3 flex items-center justify-between">
              <h3 className="card-title m-0">Phiên Đăng Nhập</h3>
              <span className="text-xs text-[var(--muted)]">Bảo mật tài khoản POS</span>
            </div>
            <div className="space-y-3 text-xs">
              <InventoryError message={sessions.error} retry={sessions.reload} />
              {sessions.data?.map((session) => (
                <div
                  key={session.id}
                  className="flex flex-wrap gap-2 items-center justify-between p-2.5 rounded-lg border border-[var(--border)]"
                >
                  <div>
                    <strong>{session.current ? "Phiên hiện tại" : "Phiên khác"}</strong>
                    <p>Đăng nhập {formatDateTime(session.createdAt)}</p>
                    <p>
                      Hết hạn {formatDateTime(session.expiresAt)} · Nếu không hoạt động{" "}
                      {formatDateTime(session.idleExpiresAt)}
                    </p>
                  </div>
                  {!busy && (
                    <ConfirmInline triggerLabel="Thu hồi" tone="danger"
                      confirmText={session.current ? "Đăng xuất thiết bị này?" : "Thu hồi phiên này?"}
                      onConfirm={() => revokeSession(session.id)} />
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
