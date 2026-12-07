import { useCallback, useEffect } from "react";
import DataTable from "../../components/common/DataTable";
import Modal from "../../components/common/Modal";
import { InventoryError, useInventoryQuery } from "../inventory/inventory-ui";
import { listCancelRequests, orderReadError, orderStatuses } from "./order-api";
import { formatCurrency, formatDateTime } from "./sales-support";

const pageSize = 10;

export default function SalesCancelRequests({ branchId, page, onPageChange, onOpenOrder, onClose }: {
    branchId: string; page: number; onPageChange: (page: number) => void;
    onOpenOrder: (orderCode: string) => void; onClose: () => void;
}) {
    const load = useCallback(() => listCancelRequests(page, branchId, pageSize), [page, branchId]);
    const requests = useInventoryQuery(load, orderReadError);
    const total = requests.data?.meta?.total ?? requests.data?.data.length ?? 0;
    const lastPage = Math.max(1, Math.ceil(total / pageSize));

    useEffect(() => {
        if (requests.data && page > lastPage) onPageChange(lastPage);
    }, [requests.data, page, lastPage, onPageChange]);

    return <Modal isOpen title="Yêu cầu hủy đang chờ" size="xl" onClose={onClose}>
        <InventoryError message={requests.error} retry={requests.reload} />
        <DataTable caption="Danh sách yêu cầu hủy của khách" rowKey={row => row.id} data={requests.data?.data}
            loading={requests.loading || (!!requests.data && page > lastPage)} pageSize={pageSize}
            pagination={!requests.error} serverPagination={{ page, total, onPageChange }}
            emptyMessage={requests.error ? "Chưa tải được yêu cầu hủy." : "Không có yêu cầu hủy đang chờ."}
            columns={[
                { id: "order", header: "Đơn hàng", render: row => <div>
                    <strong>{row.order.code}</strong>
                    <div>{orderStatuses[row.order.status]} · {formatCurrency(row.order.totalVnd)}</div>
                </div> },
                { id: "reason", header: "Lý do của khách", render: row => <p className="whitespace-pre-wrap break-words">{row.reason}</p> },
                { id: "created", header: "Thời gian gửi", render: row => formatDateTime(row.createdAt) },
                { id: "action", header: "Thao tác", render: row => <button className="btn btn-secondary btn-sm" type="button"
                    onClick={() => onOpenOrder(row.order.code)} aria-label={`Xem yêu cầu hủy đơn ${row.order.code}`}>Xem chi tiết</button> },
            ]} />
    </Modal>;
}
