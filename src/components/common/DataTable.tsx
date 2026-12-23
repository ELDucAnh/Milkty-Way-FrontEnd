import { useState } from "react";
import type { Key, ReactNode } from "react";

export interface DataTableColumn<T> {
    id: string;
    header: ReactNode;
    render: (row: T) => ReactNode;
    className?: string;
}

export interface DataTableProps<T> {
    columns?: readonly DataTableColumn<T>[];
    data?: readonly T[];
    rowKey?: (row: T) => Key;
    caption?: string;
    children?: ReactNode;
    pageSize?: number;
    pagination?: boolean;
    stackOnMobile?: boolean;
    serverPagination?: { page: number; total: number; onPageChange: (page: number) => void };
    loading?: boolean;
    emptyMessage?: string;
}

export default function DataTable<T>({
                                         columns,
                                         data,
                                         rowKey,
                                         caption,
                                         pageSize = 10,
                                         pagination = true,
                                         stackOnMobile = false,
                                         serverPagination,
                                         loading = false,
                                         children,
                                         emptyMessage = "Không có dữ liệu phù hợp.",
                                     }: DataTableProps<T>) {
    const [requestedPage, setRequestedPage] = useState(1);

    if (children !== undefined) {
        return <div className="min-w-0"><div className="overflow-x-auto">{children}</div></div>;
    }

    const tableColumns = columns ?? [];
    const tableData = data ?? [];
    const getRowKey = rowKey ?? ((row: T) => String(row));
    const size = Number.isFinite(pageSize)
        ? Math.max(1, Math.floor(pageSize))
        : 10;

    const total = serverPagination?.total ?? tableData.length;
    const totalPages = Math.max(1, Math.ceil(total / size));
    const currentPage = Math.min(serverPagination?.page ?? requestedPage, totalPages);
    const changePage = serverPagination?.onPageChange ?? setRequestedPage;
    const start = pagination ? (currentPage - 1) * size : 0;
    const rows = pagination && !serverPagination ? tableData.slice(start, start + size) : tableData;

    const firstPage = Math.max(
        1,
        Math.min(currentPage - 2, totalPages - 4),
    );

    const pageNumbers = Array.from(
        { length: Math.min(5, totalPages) },
        (_, index) => firstPage + index,
    );

    return (
        <div className="min-w-0" aria-busy={loading}>
            <div className="overflow-x-auto">
                <table className={stackOnMobile ? "data-table data-table-stacked" : "data-table"}>
                    <caption className="sr-only">{caption}</caption>

                    <thead>
                    <tr>
                        {tableColumns.map((column) => (
                            <th
                                key={column.id}
                                scope="col"
                                className={column.className}
                            >
                                {column.header}
                            </th>
                        ))}
                    </tr>
                    </thead>

                    <tbody>
                    {loading ? (
                        <tr>
                            <td colSpan={tableColumns.length}>
                                <div className="py-6 text-center text-[var(--muted)]">
                                    Đang tải dữ liệu...
                                </div>
                            </td>
                        </tr>
                    ) : rows.length === 0 ? (
                        <tr>
                            <td colSpan={tableColumns.length}>
                                <div className="py-6 text-center text-[var(--muted)]">
                                    {emptyMessage}
                                </div>
                            </td>
                        </tr>
                    ) : (
                        rows.map((row, index) => (
                            <tr key={getRowKey(row) ?? index}>
                                {tableColumns.map((column) => (
                                    <td key={column.id} className={column.className}
                                        data-label={stackOnMobile && typeof column.header === "string" ? column.header : undefined}>
                                        {stackOnMobile ? <div className="data-table-value">{column.render(row)}</div> : column.render(row)}
                                    </td>
                                ))}
                            </tr>
                        ))
                    )}
                    </tbody>
                </table>
            </div>

            {pagination && !loading && (
                <div className="table-footer">
                    <div className="table-footer-info">
                        Hiển thị {total === 0 ? 0 : start + 1}
                        –{Math.min(start + size, total)} / {total}
                    </div>

                    <nav className="pagination" aria-label={`Phân trang ${caption ?? "dữ liệu"}`}>
                        <button
                            type="button"
                            className="page-btn"
                            disabled={currentPage === 1}
                            aria-label="Trang trước"
                            onClick={() => changePage(currentPage - 1)}
                        >
                            ‹
                        </button>

                        {pageNumbers.map((page) => (
                            <button
                                key={page}
                                type="button"
                                className={`page-btn ${page === currentPage ? "active" : ""}`}
                                aria-label={`Trang ${page}`}
                                aria-current={page === currentPage ? "page" : undefined}
                                onClick={() => changePage(page)}
                            >
                                {page}
                            </button>
                        ))}

                        <button
                            type="button"
                            className="page-btn"
                            disabled={currentPage === totalPages}
                            aria-label="Trang sau"
                            onClick={() => changePage(currentPage + 1)}
                        >
                            ›
                        </button>
                    </nav>
                </div>
            )}
        </div>
    );
}
