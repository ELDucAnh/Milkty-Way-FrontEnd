import type { FormEventHandler, ReactNode } from "react";

interface PageFilterProps {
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
    children, label = "Bộ lọc", header, footer, onClear, onApply, onSubmit, onReset,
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
        <section className="card page-filter mb-6" aria-label={label}>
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
