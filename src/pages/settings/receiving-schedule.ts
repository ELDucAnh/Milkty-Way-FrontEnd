import type { ReceivingSchedule } from "../inventory/stock-api";

export const receivingShifts = ["Ca sáng", "Ca chiều", "Ca tối"];
const clock = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export function receivingScheduleError(schedule: ReceivingSchedule) {
  const { weekly, exceptions } = schedule;
  if (weekly.length > 500 || exceptions.length > 500) return "Mỗi danh sách lịch nhận chỉ chứa tối đa 500 dòng.";
  if ([...weekly, ...exceptions].some(row => !row.branchId || !row.shift.trim() || row.shift.length > 80))
    return "Chọn chi nhánh và ca cho từng dòng lịch.";
  if (exceptions.some(({ date }) => {
    const parsed = Date.parse(date);
    return !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsed) ||
      new Date(parsed).toISOString().slice(0, 10) !== date;
  }))
    return "Chọn ngày hợp lệ cho từng ngoại lệ.";
  if ([...weekly, ...exceptions].some(({ window }) => window &&
    (!clock.test(window.opensAt) || !clock.test(window.closesAt) || window.opensAt >= window.closesAt)))
    return "Giờ mở phải trước giờ đóng trên từng dòng lịch.";
  if (new Set(weekly.map(row => JSON.stringify([row.branchId, row.shift, row.weekday]))).size !== weekly.length ||
    new Set(exceptions.map(row => JSON.stringify([row.branchId, row.shift, row.date]))).size !== exceptions.length)
    return "Trùng lịch nhận của cùng chi nhánh, ca và ngày hoặc thứ.";
  return "";
}
