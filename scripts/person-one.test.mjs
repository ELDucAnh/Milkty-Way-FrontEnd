import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

// Chạy từng bộ trong tiến trình riêng, dừng ngay khi một bộ thất bại.
const suites = [
  "auth-matrix", "session-branch", "pos-checkout", "preparation-queue",
  "cash-shifts", "sales-returns", "promotions", "payment-api", "report-api", "promotion-inventory-api",
];
for (const suite of suites) {
  const result = spawnSync(process.execPath, [fileURLToPath(new URL(`${suite}.test.mjs`, import.meta.url))], {
    stdio: "inherit",
    windowsHide: true,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
console.log(`PASS: toàn bộ ${suites.length} bộ kiểm thử GĐ0, A1–A5, Payment, Báo cáo, Chi phí, Khuyến mãi và Nguyên liệu.`);
