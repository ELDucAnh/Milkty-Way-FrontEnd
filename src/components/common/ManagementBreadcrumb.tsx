import {Link,useLocation} from "react-router-dom";
import {homePath,canVisit} from "../../utils/auth";
// MW-02: generated from local Sidebar and AppRoutes.
const pages:Record<string,{label:string;group?:string}>={
  "/dashboard": {
    "label": "Bảng điều khiển"
  },
  "/inventory/products": {
    "label": "Sản phẩm",
    "group": "Kho hàng"
  },
  "/inventory/ingredients": {
    "label": "Nguyên vật liệu",
    "group": "Kho hàng"
  },
  "/inventory/products/new": {
    "label": "Thêm sản phẩm",
    "group": "Kho hàng"
  },
  "/inventory/categories": {
    "label": "Danh mục",
    "group": "Kho hàng"
  },
  "/inventory/branches": {
    "label": "Chi nhánh",
    "group": "Kho hàng"
  },
  "/inventory/units": {
    "label": "Đơn vị tính",
    "group": "Kho hàng"
  },
  "/purchases": {
    "label": "Tất cả đơn nhập",
    "group": "Nhập hàng"
  },
  "/purchases/new": {
    "label": "Tạo đơn nhập",
    "group": "Nhập hàng"
  },
  "/purchases/receipts": {
    "label": "Phiếu nhập kho",
    "group": "Nhập hàng"
  },
  "/purchases/transfers": {
    "label": "Điều chuyển kho",
    "group": "Nhập hàng"
  },
  "/production/recipes": {
    "label": "Công thức pha chế",
    "group": "Sản xuất & Pha chế"
  },
  "/production/batches": {
    "label": "Lô sản xuất",
    "group": "Sản xuất & Pha chế"
  },
  "/distribution/planning": {
    "label": "Kế hoạch phân phối"
  },
  "/stores/ingredients": {
    "label": "Nguyên liệu tại quán",
    "group": "Cửa hàng chi nhánh"
  },
  "/stores/shift-reconciliation": {
    "label": "Đối soát ca trực",
    "group": "Cửa hàng chi nhánh"
  },
  "/sales": {
    "label": "Tất cả đơn bán",
    "group": "Bán hàng"
  },
  "/sales/pos": {
    "label": "Điểm bán hàng (POS)",
    "group": "Bán hàng"
  },
  "/sales/shifts": {
    "label": "Ca làm việc & Bàn giao quỹ",
    "group": "Bán hàng"
  },
  "/sales/preparation": {
    "label": "Hàng đợi pha chế (KDS)",
    "group": "Bán hàng"
  },
  "/sales/returns": {
    "label": "Trả hàng bán",
    "group": "Bán hàng"
  },
  "/invoices": {
    "label": "Hóa đơn"
  },
  "/marketing/promotions": {
    "label": "Chương trình khuyến mãi",
    "group": "Marketing"
  },
  "/marketing/branch-promotions": {
    "label": "Áp dụng theo chi nhánh",
    "group": "Marketing"
  },
  "/customers": {
    "label": "Khách hàng"
  },
  "/suppliers": {
    "label": "Nhà cung cấp"
  },
  "/expenses": {
    "label": "Chi phí"
  },
  "/reports/sales-report": {
    "label": "Báo cáo bán hàng",
    "group": "Báo cáo"
  },
  "/reports/purchase-report": {
    "label": "Báo cáo nhập hàng",
    "group": "Báo cáo"
  },
  "/reports/inventory-report": {
    "label": "Báo cáo tồn kho",
    "group": "Báo cáo"
  },
  "/reports/profit-loss": {
    "label": "Lợi nhuận & Lỗ",
    "group": "Báo cáo"
  },
  "/reports/customer-report": {
    "label": "Báo cáo khách hàng",
    "group": "Báo cáo"
  },
  "/reports/supplier-report": {
    "label": "Báo cáo nhà cung cấp",
    "group": "Báo cáo"
  },
  "/users": {
    "label": "Tất cả người dùng",
    "group": "Người dùng"
  },
  "/users/roles": {
    "label": "Vai trò & Quyền hạn",
    "group": "Người dùng"
  },
  "/settings/general": {
    "label": "Cài đặt chung",
    "group": "Cài đặt"
  },
  "/settings/inventory": {
    "label": "Cài đặt kho",
    "group": "Cài đặt"
  },
  "/settings/sales": {
    "label": "Cài đặt bán hàng",
    "group": "Cài đặt"
  },
  "/settings/purchases": {
    "label": "Cài đặt nhập hàng",
    "group": "Cài đặt"
  },
  "/settings/notifications": {
    "label": "Thông báo",
    "group": "Cài đặt"
  },
  "/production/planning": {
    "label": "Kế hoạch phân phối"
  },
  "/inventory/add-product": {
    "label": "Thêm sản phẩm",
    "group": "Kho hàng"
  },
  "/purchases/add-purchase": {
    "label": "Tạo đơn nhập",
    "group": "Nhập hàng"
  },
  "/purchases/purchases": {
    "label": "Tất cả đơn nhập",
    "group": "Nhập hàng"
  },
  "/purchases/stock-transfers": {
    "label": "Điều chuyển kho",
    "group": "Nhập hàng"
  },
  "/invoices/invoices": {
    "label": "Hóa đơn"
  },
  "/expenses/expenses": {
    "label": "Chi phí"
  },
  "/suppliers/suppliers": {
    "label": "Nhà cung cấp"
  },
  "/users/users": {
    "label": "Tất cả người dùng",
    "group": "Người dùng"
  },
  "/sales/promotions": {
    "label": "Chương trình khuyến mãi",
    "group": "Marketing"
  },
  "/profile": {
    "label": "Hồ sơ cá nhân",
    "group": "Tài khoản"
  },
  "/pages/profile": {
    "label": "Hồ sơ cá nhân",
    "group": "Tài khoản"
  }
};
export default function ManagementBreadcrumb(){const {pathname}=useLocation();const p=pathname.replace(/\/+$/,"")||"/";const detail=p.startsWith("/inventory/products/")&&p!=="/inventory/products/new"?{base:"/inventory/products",label:"Chi tiết sản phẩm"}:p.startsWith("/invoices/")&&!pages[p]?{base:"/invoices",label:"Chi tiết hóa đơn"}:null;const item=pages[p]??(detail?pages[detail.base]:undefined);if(!item)return null;const home=homePath();return <nav className="breadcrumb" aria-label="Đường dẫn trang"><Link to={home}>Trang chủ</Link>{item.group&&<><span className="sep" aria-hidden="true">/</span><span>{item.group}</span></>}<span className="sep" aria-hidden="true">/</span>{detail&&canVisit(detail.base)?<><Link to={detail.base}>{item.label}</Link><span className="sep" aria-hidden="true">/</span><span className="current" aria-current="page">{detail.label}</span></>:<span className="current" aria-current="page">{detail?.label??item.label}</span>}</nav>;}
