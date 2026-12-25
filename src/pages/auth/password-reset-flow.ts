import { useEffect, useState } from "react";
import { ApiError, requestStaffPasswordReset } from "../../utils/backend-auth";

export type ResetState = { email: string; expiresAt: number; resendAt: number };
export const resetRequestedMessage = "Nếu email đủ điều kiện, mã xác thực sẽ được gửi. Vui lòng kiểm tra hộp thư đến và thư rác.";

export async function sendResetCode(email: string): Promise<ResetState> {
  const { expiresIn, resendAfterSeconds } = await requestStaffPasswordReset(email);
  const now = Date.now();
  return {
    email: email.trim().toLowerCase(),
    expiresAt: now + expiresIn * 1000,
    resendAt: now + resendAfterSeconds * 1000,
  };
}

export const secondsRemaining = (deadline: number, now: number) => Math.max(0, Math.ceil((deadline - now) / 1000));

export function useResetClock(deadline: number) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (deadline <= Date.now()) {
      setNow(Date.now());
      return;
    }
    const update = () => setNow(Date.now());
    update();
    const timer = window.setInterval(() => {
      update();
      if (Date.now() >= deadline) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [deadline]);
  return now;
}

export function resetRetryAt(error: unknown) {
  if (!(error instanceof ApiError) || error.status !== 429) return 0;
  const retry = error.retryAfter || Number(error.details?.retryAfterSeconds) || 60;
  return Date.now() + Math.min(3600, Math.max(1, retry)) * 1000;
}

export function resetErrorMessage(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 429) return "Bạn đã thử quá nhiều lần. Vui lòng đợi hết thời gian hiển thị.";
    if (error.code === "AUTH_INVALID_OTP" || error.status === 401)
      return "Mã xác thực không đúng, đã hết hạn hoặc đã được sử dụng. Kiểm tra mã hoặc yêu cầu mã mới.";
    if (error.status === 400 || error.status === 422) return "Kiểm tra email, mã xác thực và yêu cầu về mật khẩu.";
  }
  return "Chưa thực hiện được yêu cầu. Vui lòng kiểm tra kết nối và thử lại.";
}
