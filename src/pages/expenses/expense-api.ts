import { staffRequest } from "../../utils/backend-auth";
import { operationPageSize, writeOperation } from "../shared/operations-api";
import { queryString, type BranchRef } from "../reports/report-api";

export const categories = {
  RENT: "Mặt bằng", PAYROLL: "Lương", UTILITIES: "Điện nước",
  MAINTENANCE: "Bảo trì máy", WASTE: "Hủy cận date", SUPPLIES: "Vật tư quầy",
};
export const statuses = {
  PENDING: "Chờ Duyệt", APPROVED: "Đã Duyệt Chi", REJECTED: "Từ Chối", VOIDED: "Đã Hủy",
};
export const actions = { approve: "Duyệt chi", reject: "Từ chối", void: "Hủy phiếu", delete: "Xóa" };
export type Action = keyof typeof actions;
type Actor = { id: string; name: string | null };
export interface ExpenseFields {
  category: keyof typeof categories;
  amountVnd: number;
  expenseDate: string;
  description: string;
  attachmentName?: string | null;
  attachmentFileId?: string | null;
}
export interface Expense extends ExpenseFields {
  attachmentName: string | null;
  attachment?: { fileId: string; name: string } | null;
  id: string;
  code: string;
  branch: BranchRef;
  status: keyof typeof statuses;
  createdBy: Actor | null;
  reviewedBy: Actor | null;
  reviewNote: string | null;
  voidedBy: Actor | null;
  voidReason: string | null;
  lockVersion: number;
}
interface ExpenseMeta {
  summary: {
    count: number;
    totalVnd: number;
    pendingTotalVnd?: number;
    byCategory: Record<Expense["category"], number>;
    byStatus?: Record<Expense["status"], number>;
    amountByStatus?: Record<Expense["status"], number>;
  };
}

export function listExpenses(filters: string, page: number) {
  const query = new URLSearchParams(filters);
  query.set("page", String(page));
  query.set("pageSize", String(operationPageSize));
  return staffRequest<Expense[], ExpenseMeta>("/expenses?" + query);
}

export function saveExpense(branchId: string, fields: ExpenseFields, original: Expense | null) {
  if (original) return writeOperation<Expense>("/expenses/" + original.id, "PATCH", { ...fields, lockVersion: original.lockVersion });
  return writeOperation<Expense>("/expenses", "POST", { ...fields, branchId });
}

export function processExpense({ id, lockVersion }: Expense, action: Action, comment: string) {
  const path = "/expenses/" + id;
  if (action === "delete") return writeOperation(path + "?" + queryString({ lockVersion }), "DELETE");
  const note = comment.trim();
  return writeOperation<Expense>(path + "/" + action, "POST", action === "void" ? { lockVersion, reason: note } : { lockVersion, note });
}
