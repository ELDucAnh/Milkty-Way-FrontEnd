import { useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useToast } from "../../components/common/useToast";
import { confirmStaffPasswordReset } from "../../utils/backend-auth";
import { resetErrorMessage, resetRequestedMessage, resetRetryAt, secondsRemaining, sendResetCode, useResetClock, type ResetState } from "./password-reset-flow";

export default function ResetPasswordPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const initial = useLocation().state as ResetState | null;
  const [request, setRequest] = useState<ResetState | null>(initial);
  const [email, setEmail] = useState(initial?.email ?? "");
  const [code, setCode] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [busy, setBusy] = useState<"resend" | "confirm">();
  const [error, setError] = useState("");
  const [retrySendAt, setRetrySendAt] = useState(0);
  const [retryConfirmAt, setRetryConfirmAt] = useState(0);
  const lock = useRef(false);
  const emailInput = useRef<HTMLInputElement>(null);
  const current = request?.email === email.trim().toLowerCase() ? request : null;
  const resendAt = Math.max(current?.resendAt ?? 0, retrySendAt);
  const now = useResetClock(Math.max(current?.expiresAt ?? 0, resendAt, retryConfirmAt));
  const resendSeconds = secondsRemaining(resendAt, now);
  const confirmSeconds = secondsRemaining(retryConfirmAt, now);
  const validitySeconds = current ? secondsRemaining(current.expiresAt, now) : null;
  const expired = validitySeconds === 0;

  async function resend() {
    if (lock.current || Date.now() < resendAt || !emailInput.current?.reportValidity()) return;
    lock.current = true;
    setBusy("resend");
    setError("");
    try {
      const next = await sendResetCode(email);
      setRequest(next);
      navigate("/reset-password", { replace: true, state: next });
      setCode("");
      setRetrySendAt(0);
      toast.info(resetRequestedMessage);
    } catch (failure) {
      setRetrySendAt(resetRetryAt(failure));
      setError(resetErrorMessage(failure));
    } finally {
      lock.current = false;
      setBusy(undefined);
    }
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (lock.current || Date.now() < retryConfirmAt) return;
    if (current && Date.now() >= current.expiresAt) {
      setError("Mã xác thực đã hết hạn. Hãy yêu cầu mã mới.");
      return;
    }
    if (!/^\d{6}$/.test(code)) {
      setError("Nhập mã xác thực gồm 6 chữ số.");
      return;
    }
    if (newPw.length < 12 || newPw.length > 256 || newPw !== confirmPw) {
      setError(newPw !== confirmPw ? "Hai mật khẩu chưa khớp." : "Mật khẩu phải có từ 12 đến 256 ký tự.");
      return;
    }
    lock.current = true;
    setBusy("confirm");
    setError("");
    try {
      await confirmStaffPasswordReset(email, code, newPw);
      toast.success("Đã đặt lại mật khẩu. Vui lòng đăng nhập bằng mật khẩu mới.");
      navigate("/login", { replace: true });
    } catch (failure) {
      setRetryConfirmAt(resetRetryAt(failure));
      setError(resetErrorMessage(failure));
    } finally {
      lock.current = false;
      setBusy(undefined);
    }
  }

  return (
    <div className="w-full max-w-[420px] p-4">
      <div className="auth-card shadow-xl">
        <div className="text-center mb-6">
          <div className="stat-icon icon-bg-primary w-16 h-16 rounded-[20px] mx-auto mb-4 flex items-center justify-center">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--primary)" strokeWidth="2">
              <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" />
            </svg>
          </div>
          <h1 className="auth-title text-xl font-bold">Đặt Lại Mật Khẩu</h1>
          <p className="auth-subtitle text-xs text-[var(--muted)]">
            Thiết lập mật khẩu mới cho tài khoản nhân sự MilktyWay.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div>
            <label className="form-label" htmlFor="reset-email">Email nhân viên <span className="text-red-500">*</span></label>
            <input id="reset-email" ref={emailInput} type="email" autoComplete="email" className="form-input"
              value={email} maxLength={254} required disabled={!!busy} onChange={e => {
                setEmail(e.target.value);
                setCode("");
                setError("");
              }} />
          </div>
          <div>
            <label className="form-label" htmlFor="reset-code">Mã xác thực qua email <span className="text-red-500">*</span></label>
            <div className="flex flex-wrap items-center gap-2">
              <input id="reset-code" type="text" inputMode="numeric" autoComplete="one-time-code"
                className="form-input flex-1 min-w-28" placeholder="6 chữ số" pattern="[0-9]{6}"
                value={code} maxLength={6} required disabled={!!busy} onChange={e => setCode(e.target.value.replace(/\D/g, ""))} />
              <button type="button" className="btn btn-secondary" disabled={!!busy || resendSeconds > 0} onClick={() => void resend()}>
                {busy === "resend" ? "Đang gửi…" : resendSeconds ? `Gửi lại sau ${resendSeconds}s` : "Gửi lại mã"}
              </button>
            </div>
            {validitySeconds !== null && <p className="mt-1 text-xs text-[var(--muted)]">
              {expired ? "Mã đã hết hạn. Hãy yêu cầu mã mới." :
                `Mã còn hiệu lực ${Math.floor(validitySeconds / 60)}:${String(validitySeconds % 60).padStart(2, "0")}`}
            </p>}
          </div>
          <div>
            <label className="form-label" htmlFor="new-pw">
              Mật Khẩu Mới <span className="text-red-500">*</span>
            </label>
            <input
              id="new-pw"
              type="password"
              autoComplete="new-password"
              className="form-input"
              placeholder="Tối thiểu 12 ký tự"
              value={newPw}
              onChange={(e) => setNewPw(e.target.value)}
              required
              minLength={12}
              maxLength={256}
              disabled={!!busy}
            />
          </div>
          <div>
            <label className="form-label" htmlFor="confirm-pw">
              Xác Nhận Mật Khẩu Mới <span className="text-red-500">*</span>
            </label>
            <input
              id="confirm-pw"
              type="password"
              autoComplete="new-password"
              className="form-input"
              placeholder="••••••••"
              value={confirmPw}
              onChange={(e) => setConfirmPw(e.target.value)}
              required
              minLength={12}
              maxLength={256}
              disabled={!!busy}
            />
          </div>
          {error && <p className="text-sm text-[var(--danger)]" role="alert">{error}</p>}
          <button type="submit" className="btn btn-primary btn-lg w-full justify-center mt-1" disabled={!!busy || expired || confirmSeconds > 0}>
            {busy === "confirm" ? "Đang cập nhật…" : confirmSeconds ? `Thử lại sau ${confirmSeconds} giây` : "Cập Nhật Mật Khẩu Mới"}
          </button>
        </form>

        <div className="text-center mt-5">
          <Link
            to="/login"
            className="text-[13px] text-[#22B573] font-medium no-underline hover:underline"
          >
            ← Quay lại Đăng Nhập
          </Link>
        </div>
      </div>
    </div>
  );
}

