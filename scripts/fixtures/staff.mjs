const primaryStaffIds = {
  owner: "NV-ADMIN-01",
  manager: "NV-QL-CN05",
  cashier: "NV-POS-01",
  warehouse: "NV-KHO-01",
};

const branchIds = ["CN01", "CN02", "CN03", "CN05", "CN08"];

/**
 * Danh bạ dùng chung.
 *
 * Barista có trong danh bạ nhưng chưa có tài khoản đăng nhập,
 * vì ứng dụng hiện chỉ có bốn role đăng nhập.
 *
 * counterId là mã quầy cục bộ trong CN, không phải ID toàn chuỗi.
 * Khi liên kết dữ liệu quầy cần dùng cùng branchId.
 */
const staffDirectory = [
  {
    staffId: primaryStaffIds.owner,
    name: "Nguyễn Hoàng Long",
    businessRole: "owner",
    loginRole: "owner",
    email: "long.nh@milktyway.vn",
    branchId: null,
    counterId: null,
    canVerifyShift: false,
  },
  {
    staffId: primaryStaffIds.warehouse,
    name: "Vũ Minh Khoa",
    businessRole: "warehouse",
    loginRole: "warehouse",
    email: "khoa.vm@milktyway.vn",
    branchId: null,
    counterId: null,
    canVerifyShift: false,
  },
  ...branchIds.flatMap((branchId) => [
    {
      staffId:
        branchId === "CN01"
          ? primaryStaffIds.cashier
          : `NV-POS-${branchId}`,
      name:
        branchId === "CN01"
          ? "Lê Quốc Tuấn Anh"
          : `Thu ngân ${branchId}`,
      businessRole: "cashier",
      loginRole: "cashier",
      email:
        branchId === "CN01"
          ? "anh.lqt@milktyway.vn"
          : `pos.${branchId.toLowerCase()}@milktyway.vn`,
      branchId,
      counterId: "Q1",
      canVerifyShift: false,
    },
    {
      staffId: `NV-POS-B-${branchId}`,
      name: `Ca trưởng ${branchId}`,
      businessRole: "cashier",
      loginRole: "cashier",
      email: `pos.b.${branchId.toLowerCase()}@milktyway.vn`,
      branchId,
      counterId: "Q1",
      canVerifyShift: true,
    },
    {
      staffId: `NV-BAR-${branchId}`,
      name: `Pha chế ${branchId}`,
      businessRole: "barista",
      loginRole: null,
      email: null,
      branchId,
      counterId: null,
      canVerifyShift: false,
    },
    {
      staffId:
        branchId === "CN05"
          ? primaryStaffIds.manager
          : `NV-QL-${branchId}`,
      name:
        branchId === "CN05"
          ? "Trần Thu Hà"
          : `Quản lý ${branchId}`,
      businessRole: "manager",
      loginRole: "manager",
      email:
        branchId === "CN05"
          ? "ha.tt@milktyway.vn"
          : `ql.${branchId.toLowerCase()}@milktyway.vn`,
      branchId,
      counterId: null,
      canVerifyShift: true,
    },
  ]),
];

export function seedStaff(auth) {
  Object.assign(auth.primaryStaffIds, primaryStaffIds);
  Object.assign(auth.staffDirectory, staffDirectory);
  for (const staff of staffDirectory) {
    const role = staff.loginRole;
    if (!role) continue;
    const key = role !== "owner" && primaryStaffIds[role] === staff.staffId
      ? "milktyway." + role + ".password"
      : auth.staffProfileKey(staff.staffId, "password");
    localStorage.setItem(key, "123456");
  }
}
