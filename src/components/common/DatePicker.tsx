import { useRef, type InputHTMLAttributes } from "react";

export type DatePickerType = "date" | "month" | "week" | "datetime-local" | "time";

export interface DatePickerProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  type?: DatePickerType;
  wrapperClassName?: string;
}

export default function DatePicker({
  type = "date",
  className = "",
  wrapperClassName = "",
  disabled,
  readOnly,
  ...props
}: DatePickerProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  function openPicker() {
    const el = inputRef.current;
    if (!el || disabled) return;
    if (readOnly) {
      el.focus();
      return;
    }
    try {
      const pickerEl = el as HTMLInputElement & { showPicker?: () => void };
      if (typeof pickerEl.showPicker === "function") {
        pickerEl.showPicker();
        return;
      }
    } catch {
      // Fallback to focus if browser denies programmatic picker outside direct activation.
    }
    el.focus();
  }

  return (
    <div className={`mw-datepicker ${wrapperClassName}`.trim()}>
      <input
        ref={inputRef}
        type={type}
        disabled={disabled}
        readOnly={readOnly}
        className={`form-input mw-datepicker-input ${className}`.trim()}
        {...props}
      />
      <button
        type="button"
        tabIndex={-1}
        disabled={disabled}
        aria-label={type === "time" ? "Chọn giờ" : "Mở lịch chọn ngày"}
        onClick={openPicker}
        className="mw-datepicker-btn"
      >
        {type === "time" ? (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="10" />
            <polyline points="12 6 12 12 16 14" />
          </svg>
        ) : (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
            <line x1="16" y1="2" x2="16" y2="6" />
            <line x1="8" y1="2" x2="8" y2="6" />
            <line x1="3" y1="10" x2="21" y2="10" />
          </svg>
        )}
      </button>
    </div>
  );
}
