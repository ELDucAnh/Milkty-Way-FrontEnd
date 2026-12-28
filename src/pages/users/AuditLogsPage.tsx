import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import DataTable from "../../components/common/DataTable";
import PageFilter, { PageFilterField, PageFilterSelect } from "../../components/common/PageFilter";
import { getBackendStaff } from "../../utils/backend-auth";
import { InventoryError, InventoryHeader, useInventoryQuery } from "../inventory/inventory-ui";
import { fieldText, operationDate, OperationsPager, submitForm, uuidPattern } from "../shared/operations-ui";
import { listAuditLogs, type AuditRow } from "./permissions-api";

const labels: Record<string, string> = {
  PERMISSION_MATRIX_UPDATED: "Cập nhật ma trận quyền",
  PERMISSION_MATRIX_RESET: "Đặt lại ma trận quyền",
  USER_CREATED: "Tạo tài khoản nhân viên",
  USER_ACCESS_UPDATED: "Cập nhật quyền truy cập",
  STAFF_ASSIGNED: "Phân công chi nhánh / kho",
  STAFF_PASSWORD_RESET: "Đặt lại mật khẩu nhân viên",
  SO_PROFILE_UPDATED: "Cập nhật hồ sơ nhân viên",
  SO_SHIFT_SCHEDULED: "Xếp lịch ca làm việc",
  SO_SHIFT_CANCELLED: "Hủy ca làm việc đã xếp",
  SO_SHIFT_CHANGE_REQUESTED: "Gửi yêu cầu đổi ca",
  SO_SHIFT_CHANGE_DECIDED: "Phê duyệt / xử lý đổi ca",
  SO_SETTINGS_UPDATED: "Cập nhật cài đặt chuỗi",
  CASH_HANDOVER_REQUESTED: "Gửi bàn giao ca",
  CASH_HANDOVER_CONFIRMED: "Xác nhận bàn giao ca",
  CASH_HANDOVER_WITHDRAWN: "Rút bàn giao ca",
  CASH_HANDOVER_REJECTED: "Trả phiếu bàn giao để kiểm đếm lại",
  POS_TERMINAL_SUSPENDED: "Tạm ngưng quầy",
  POS_TERMINAL_RESUMED: "Kích hoạt lại quầy",
  ORDER_MANUAL_DISCOUNT: "Giảm giá thủ công tại POS",
  SALES_RETURN_CREATED: "Lập phiếu đổi trả",
  SALES_RETURN_APPROVED: "Duyệt phiếu đổi trả",
  SALES_RETURN_REJECTED: "Từ chối phiếu đổi trả",
  SALES_RETURN_COMPLETED: "Hoàn tất phiếu đổi trả",
  SALES_RETURN_RELEASED: "Giải phóng phiếu đổi trả",
  SALES_RETURN_REPLANNED: "Cập nhật kế hoạch hoàn tiền",
};
const filterFields = [
  ["actorId", "Mã người thao tác", uuidPattern],
  ["targetId", "Mã đối tượng", uuidPattern],
  ["targetType", "Loại đối tượng", undefined, 80],
  ["action", "Mã hành động", undefined, 120],
  ["branchId", "Mã chi nhánh", uuidPattern],
  ["warehouseId", "Mã kho", uuidPattern],
] as const;

export default function AuditLogsPage() {
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const load = useCallback(() => listAuditLogs(page, filters), [page, filters]);
  const query = useInventoryQuery(load);
  const admin = getBackendStaff()?.role === "ADMIN";
  return <div className="space-y-5">
    <InventoryHeader title="Nhật ký thao tác" subtitle="Tra cứu các thao tác đã ghi nhận trong phạm vi được cấp quyền.">
      {admin && <Link className="btn btn-secondary" to="/users/roles">Ma trận phân quyền</Link>}
    </InventoryHeader>
    <form onSubmit={submitForm(form => {
      setPage(1);
      setFilters(Object.fromEntries([...filterFields.map(([key]) => key), "scope"].map(key => [key, fieldText(form, key).trim()])));
    })} onReset={() => { setPage(1); setFilters({}); }}>
      <PageFilter label="Bộ lọc nhật ký thao tác">
        {filterFields.map(([key, label, pattern, maxLength]) => <PageFilterField key={key} label={label} htmlFor={"audit-" + key}>
          <input className="form-input" name={key} id={"audit-" + key} pattern={pattern} maxLength={maxLength ?? 36} />
        </PageFilterField>)}
        <PageFilterField label="Phạm vi" htmlFor="audit-scope">
          <PageFilterSelect id="audit-scope" name="scope">
            <option value="">Tất cả</option>
            {admin && <option value="CHAIN">Toàn chuỗi</option>}
            <option value="BRANCH">Chi nhánh</option>
            <option value="WAREHOUSE">Kho</option>
          </PageFilterSelect>
        </PageFilterField>
        <div className="page-filter-actions">
          <button className="btn btn-primary" type="submit">Áp dụng</button>
          <button className="btn btn-secondary" type="reset">Xóa lọc</button>
        </div>
      </PageFilter>
    </form>
    <InventoryError message={query.error} retry={query.reload} />
    <section className="card overflow-hidden">
      {!query.error && <DataTable<AuditRow> caption="Nhật ký thao tác" data={query.data?.data} rowKey={row => row.id}
        loading={query.loading} pagination={false} columns={[
          { id: "date", header: "Thời gian", render: row => operationDate(row.createdAt) },
          { id: "actor", header: "Người thao tác", render: row => <span title={row.actorId}>{row.actorName || "—"}</span> },
          { id: "action", header: "Hành động", render: row => <span title={row.action}>{labels[row.action] ?? row.action}</span> },
          { id: "target", header: "Đối tượng", render: row => <span title={row.targetId}>{row.targetType ?? "—"}</span> },
          { id: "scope", header: "Phạm vi", render: row => <span title={row.warehouseId ?? row.branchId ?? undefined}>
            {row.warehouseId ? "Kho" : row.branchId ? "Chi nhánh" : row.targetType ? "Toàn chuỗi" : "—"}
          </span> },
          { id: "reason", header: "Lý do", render: row => row.reason || "—" },
        ]} />}
      {query.data?.meta && <OperationsPager page={page} total={query.data.meta.total} onChange={setPage} />}
    </section>
  </div>;
}
