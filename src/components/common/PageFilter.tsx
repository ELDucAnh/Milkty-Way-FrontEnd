import { createElement, type ComponentPropsWithRef, type FormEventHandler, type ReactNode } from "react";

const supportsCustomPicker = typeof window !== "undefined"
    && "HTMLSelectedContentElement" in window
    && typeof CSS !== "undefined"
    && CSS.supports("appearance", "base-select")
    && CSS.supports("selector(select::picker(select))");

interface PageFilterProps {
    className?: string;
    children: ReactNode;
    label?: string;
    header?: ReactNode;
    footer?: ReactNode;
    onClear?: () => void;
    onApply?: () => void;
    onSubmit?: FormEventHandler<HTMLFormElement>;
    onReset?: FormEventHandler<HTMLFormElement>;
}

/** Shared management-list filter card. Each page retains ownership of its filter state. */
export default function PageFilter({
    children, className, label = "Bộ lọc", header, footer, onClear, onApply, onSubmit, onReset,
}: PageFilterProps) {
    const actions = (onClear || onApply || onSubmit || onReset) && (
        <div className="page-filter-actions">
            {(onClear || onReset) && (
                <button type={onReset ? "reset" : "button"} className="btn btn-secondary" onClick={onClear}>Xóa lọc</button>
            )}
            {(onApply || onSubmit) && (
                <button type={onSubmit ? "submit" : "button"} className="btn btn-primary" onClick={onApply}>Áp dụng</button>
            )}
        </div>
    );

    return (
        <section className={`card page-filter mb-6 ${className ?? ""}`.trim()} aria-label={label}>
            {header}
            {onSubmit || onReset ? (
                <form className="page-filter-grid" onSubmit={onSubmit} onReset={onReset}>
                    {children}
                    {actions}
                </form>
            ) : (
                <div className="page-filter-grid">
                    {children}
                    {actions}
                </div>
            )}
            {footer}
        </section>
    );
}

export function PageFilterField({ label, htmlFor, children, wide = false, labelAction }: {
    label: string;
    htmlFor?: string;
    children: ReactNode;
    wide?: boolean;
    labelAction?: ReactNode;
}) {
    return (
        <div className={`page-filter-field${wide ? " page-filter-field-wide" : ""}`}>
            <div className="page-filter-label">
                {htmlFor ? <label className="form-label" htmlFor={htmlFor}>{label}</label>
                    : <span className="form-label">{label}</span>}
                {labelAction}
            </div>
            {children}
        </div>
    );
}

/** Keep the native select behavior and give its closed value a single-line layout. */
export function PageFilterSelect({ children, className = "", ...props }: ComponentPropsWithRef<"select">) {
    const customPicker = supportsCustomPicker && !props.multiple && (props.size ?? 1) <= 1;

    return (
        <select {...props} className={`form-input form-select${customPicker ? " page-filter-select" : ""} ${className}`.trim()}>
            {customPicker && <button type="button">{createElement("selectedcontent")}</button>}
            {children}
        </select>
    );
}
