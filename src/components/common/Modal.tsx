import { useLayoutEffect, useId, useRef } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";

export interface ModalProps {
    open?: boolean;
    isOpen?: boolean;
    title: string;
    children: ReactNode;
    onClose: () => void;
    footer?: ReactNode;
    size?: "sm" | "md" | "lg" | "xl" | "2xl";
    closeOnBackdrop?: boolean;
    className?: string;
}

const sizeClasses: Record<"sm" | "md" | "lg" | "xl" | "2xl", string> = {
    sm: "modal-sm",
    md: "",
    lg: "modal-lg",
    xl: "modal-xl",
    "2xl": "modal-2xl",
};

const focusableSelector = [
    "button:not([disabled])",
    "a[href]",
    "input:not([disabled]):not([type='hidden'])",
    "select:not([disabled])",
    "textarea:not([disabled])",
    "[tabindex]:not([tabindex='-1'])",
].join(",");

// All modals share one scroll lock, including nested confirmations.
const dialogs: HTMLElement[] = [];
let savedOverflow = "";

function topDialog() {
    return dialogs[dialogs.length - 1];
}

export default function Modal({
                                  open,
                                  isOpen,
                                  title,
                                  children,
                                  onClose,
                                  footer,
                                  size = "md",
                                  className = "",
                                  closeOnBackdrop = true,
                              }: ModalProps) {
    const modalOpen = open ?? isOpen ?? false;
    const titleId = useId();
    const dialogRef = useRef<HTMLDivElement>(null);
    const closeRef = useRef(onClose);
    const returnFocus = useRef<HTMLElement | null>(null);

    useLayoutEffect(() => {
        closeRef.current = onClose;
    }, [onClose]);

    useLayoutEffect(() => {
        const dialog = dialogRef.current;
        if (!modalOpen || !dialog) return;
        const isTop = () => topDialog() === dialog;

        // Keep the opener across StrictMode effect replays.
        if (!dialog.contains(document.activeElement)) {
            returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        }
        const previousFocus = returnFocus.current;

        if (dialogs.length === 0) {
            savedOverflow = document.body.style.overflow;
            document.body.style.overflow = "hidden";
        }

        dialogs.push(dialog);

        function getFocusableElements(): HTMLElement[] {
            return Array.from(
                dialogRef.current?.querySelectorAll<HTMLElement>(
                    focusableSelector,
                ) ?? [],
            ).filter((element) => element.getClientRects().length > 0);
        }

        function focusFirst() {
            const first = getFocusableElements()[0];
            (first ?? dialogRef.current)?.focus();
        }

        if (isTop()) focusFirst();

        function handleKeyDown(event: KeyboardEvent) {
            if (!isTop() || event.defaultPrevented) return;
            if (event.key === "Escape") {
                event.preventDefault();
                closeRef.current();
                return;
            }

            if (event.key !== "Tab") return;

            const elements = getFocusableElements();
            const first = elements[0];
            const last = elements[elements.length - 1];

            if (!first || !last) {
                event.preventDefault();
                dialogRef.current?.focus();
                return;
            }

            const active = document.activeElement;

            if (event.shiftKey && (active === first || active === dialogRef.current)) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && active === last) {
                event.preventDefault();
                first.focus();
            }
        }

        function handleFocusIn(event: FocusEvent) {
            const target = event.target;
            if (!isTop() || !(target instanceof Element) || dialog?.contains(target)) return;
            // Rich tooltips are rendered in a portal outside the scrollable dialog body.
            if (target.closest("[data-tooltip-owner]")?.getAttribute("data-tooltip-owner") === titleId) return;
            focusFirst();
        }

        document.addEventListener("keydown", handleKeyDown);
        document.addEventListener("focusin", handleFocusIn);

        return () => {
            document.removeEventListener("keydown", handleKeyDown);
            document.removeEventListener("focusin", handleFocusIn);
            const wasTop = isTop();
            const dialogIndex = dialogs.indexOf(dialog);
            if (dialogIndex >= 0) dialogs.splice(dialogIndex, 1);
            if (dialogs.length === 0) document.body.style.overflow = savedOverflow;
            if (wasTop) {
                // Wait for React to remove the closing portal before returning focus.
                queueMicrotask(() => {
                    if (dialogs.includes(dialog)) return;
                    const top = topDialog();
                    if (previousFocus?.isConnected && (!top || top.contains(previousFocus))) {
                        previousFocus.focus({ preventScroll: true });
                    } else if (top && !top.contains(document.activeElement)) {
                        top.focus({ preventScroll: true });
                    }
                });
            }
        };
    }, [modalOpen, titleId]);

    if (!modalOpen) return null;

    return createPortal(
        <div
            className="modal-backdrop"
            onClick={(event) => {
                if (closeOnBackdrop && event.target === event.currentTarget && topDialog() === dialogRef.current) {
                    onClose();
                }
            }}
        >
            <div
                ref={dialogRef}
                data-mw-dialog=""
                className={`modal-box ${sizeClasses[size]} ${className}`}
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                tabIndex={-1}
            >
                <div className="modal-header">
                    <h2
                        id={titleId}
                        className="text-[17px] font-bold text-[var(--heading-color)]"
                    >
                        {title}
                    </h2>

                    <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        aria-label="Đóng hộp thoại"
                        onClick={onClose}
                    >
                        <svg
                            width="18"
                            height="18"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            aria-hidden="true"
                        >
                            <path d="m6 6 12 12M18 6 6 18" />
                        </svg>
                    </button>
                </div>

                <div className="modal-body">{children}</div>

                {footer !== undefined && (
                    <div className="modal-footer flex-wrap">{footer}</div>
                )}
            </div>
        </div>,
        document.body,
    );
}
