# MilktyWay · Kế hoạch tích hợp API cho FE nội bộ

## Sau khi khôi phục giao diện đợt 3A đến 6

Mốc so sánh là FE `2ec5885` trên nhánh THuong, trước đợt 3A. FE nội bộ dùng lại các thao tác cũ. Số 111 trong kế hoạch bên dưới là số API mục tiêu. Sau khi gỡ nút, bộ lọc và hộp thoại thêm ngoài yêu cầu, Chromium ghi nhận **75/111** cặp phương thức và đường dẫn. Trong đó 33 cặp có phản hồi thành công từ bản BE `287b54f` chạy cục bộ. Các kịch bản còn lại dùng phản hồi giả lập trong môi trường kiểm thử. Không bao gồm API khách hàng.

| Đợt | Ghi nhận | Tổng |
|---|---:|---:|
| 3A · Hóa đơn | 3 | 4 |
| 3B · Kho | 12 | 20 |
| 4A · Thu mua | 8 | 20 |
| 4B · Báo cáo | 3 | 4 |
| 5A · Sản xuất và cấp phát | 25 | 26 |
| 5B · Kiểm kê và đối soát | 11 | 14 |
| 6 · Nhân sự, thông báo và cấu hình | 13 | 23 |

### Những điểm cần biết khi nghiệm thu

- Lịch sử trên máy chỉ đọc các bản ghi đã lưu. Không xóa dữ liệu cũ vì không thể phân biệt chắc chắn dữ liệu mẫu đã lưu lẫn với chứng từ thật. Không còn điền sẵn tài khoản, mật khẩu nhân viên, ca thu ngân hoặc danh sách hội viên thử. Danh bạ nội bộ chưa kết nối API hội viên, nút tạo bị khóa.
- Hóa đơn đã phát hành vẫn tra được qua `/invoices?issued=1`. Nút lịch sử ban đầu mở chứng từ trên máy. In và xem trước không tự phát hành hóa đơn.
- Giữ các cột kiểm kê và đối soát ban đầu. Dấu `—` thể hiện BE không trả số liệu đến cấp lô và ca hoặc số liệu bị ẩn khi kiểm kê mù. Không dùng tổng theo ngày hoặc toàn kho thay cho từng lô. Ngày, người đếm và người duyệt vẫn chịu ràng buộc của BE.
- Báo thiếu tại POS dùng món đang chọn. KDS chỉ gửi khi đơn có đủ công thức và xác định được một nguyên liệu duy nhất. Nếu không, FE thông báo để người dùng xác minh. Duyệt kế hoạch dùng lượng đề xuất. Báo cáo mua hàng và nhà cung cấp mặc định theo tháng. Chi tiết đơn trong báo cáo dùng thông báo sẵn có.
- Đổi mật khẩu dùng nút lưu cũ. Trường mật khẩu hiện tại dùng vị trí ô định danh khi người dùng nhập mật khẩu mới. Thay đổi hồ sơ và mật khẩu được lưu riêng. Đổi ca chưa có biểu mẫu phù hợp. Lý do cập nhật cấu hình được tạo từ nhóm và tên trường thay đổi.
- FE chờ trước khi khôi phục phiên gặp HTTP 429. Không thay đổi giới hạn BE. Khi đăng nhập mới có thể xuất hiện 401 ở bước kiểm tra cookie. Chỉ quản lý chi nhánh và thu ngân có quyền vào hàng đợi pha chế theo BE thử nghiệm.

### Kiểm thử sau khi gỡ UI

- Build React, TypeScript với kiểm tra biến và tham số không dùng, 17 tệp Node độc lập, kiểm tra đủ route trong `scripts/test_milktyway_e2e.py` và `git diff --check` đều đạt. Các ca demo đăng nhập cũ không được dùng để xác nhận BE.
- Chromium chạy 10 kịch bản cục bộ, bao gồm dữ liệu trống, giữ hóa đơn đã lưu, retry sau 429, xung đột phiên bản, kiểm kê mù, cấp phát, xuất CSV, in và phân quyền. Kịch bản hồ sơ có một lần quá hạn tải trang khi chạy song song, chạy riêng đạt.
- Chạy FE với BE và PostgreSQL thử nghiệm riêng trên bốn vai trò, 67 lượt truy cập, 359 phản hồi 200, bốn lần kiểm tra phiên chưa đăng nhập trả 401. Ghi hồ sơ và cấu hình bán hàng thành công. Không ghi nhận lỗi JavaScript, 403, 429 hoặc tràn ngang toàn trang ở các màn đã đo 390 và 1366 px. Chưa xác nhận mọi thao tác ghi với BE thật hay môi trường triển khai.

<details>
<summary>36 API chưa ghi nhận từ giao diện sau khi khôi phục</summary>

Các đường dẫn dưới đây chưa được gọi trong bộ kiểm thử hiện tại. Giữ chúng trong danh mục để đối chiếu khi thống nhất lại thao tác trên FE.

| Đợt | Phương thức | Đường dẫn |
|---|---|---|
| 3A | POST | `/orders/:orderId/invoice` |
| 3B | POST | `/inventory/convert` |
| 3B | GET | `/inventory/lots/:id` |
| 3B | PATCH | `/inventory/lots/:id/quality` |
| 3B | PATCH | `/inventory/shortages/:id` |
| 3B | GET | `/inventory/stock-policy` |
| 3B | PUT | `/inventory/stock-policy` |
| 3B | PATCH | `/inventory/unit-conversions/:id` |
| 3B | POST | `/inventory/warehouses` |
| 4A | GET | `/inventory/purchase-orders/:id` |
| 4A | POST | `/inventory/purchase-orders/:id/cancel` |
| 4A | POST | `/inventory/purchase-orders/:id/payments` |
| 4A | GET | `/inventory/purchase-orders/:id/refunds` |
| 4A | POST | `/inventory/purchase-orders/:id/refunds` |
| 4A | POST | `/inventory/receipts` |
| 4A | GET | `/inventory/supplier-returns` |
| 4A | POST | `/inventory/supplier-returns` |
| 4A | GET | `/inventory/supplier-returns/:id` |
| 4A | POST | `/inventory/supplier-returns/:id/cancel` |
| 4A | POST | `/inventory/supplier-returns/:id/confirm` |
| 4A | PATCH | `/inventory/suppliers/:id` |
| 4B | GET | `/inventory/reports/stock` |
| 5A | POST | `/inventory/batches/:id/cancel` |
| 5B | POST | `/inventory/issues` |
| 5B | GET | `/inventory/movements` |
| 5B | POST | `/inventory/reconciliations/:id/withdraw` |
| 6 | GET | `/staff/shift-changes` |
| 6 | POST | `/staff/shift-changes` |
| 6 | POST | `/staff/shift-changes/:id/decision` |
| 6 | GET | `/staff/shift-replacements` |
| 6 | GET | `/staff/work-shifts` |
| 6 | POST | `/staff/work-shifts` |
| 6 | POST | `/staff/work-shifts/:id/cancel` |
| 6 | GET | `/users/:id/profile` |
| 6 | PATCH | `/users/:id/profile` |
| 6 | DELETE | `/users/me/sessions/:id` |

</details>

## Kế hoạch mới sau đợt 2 · 23/12/2026

**Bắt đầu bằng đợt 3A.** Kiểm tra cách hiển thị tiền hoàn và giá vốn trước, sau đó nối hóa đơn. Đợt 3B mở dữ liệu kho thật cho các màn nhập hàng, sơ chế, phân phối và đối soát. Giữ bố cục, CSS và điều hướng hiện tại. Chỉ làm FE nội bộ, loại toàn bộ luồng đăng nhập và tự phục vụ của khách.

Đã so sánh FE `THuong@2ec5885` với [12 commit BE mới](https://github.com/AnnieEvar/MilktyWay-BE/compare/233b8d3...287b54f) trên `origin/main`. Đã fetch về để đọc, thư mục BE vẫn ở `233b8d3`. Kết quả dựa trên mã nguồn. Chưa xác nhận phiên bản đang chạy, migration hay dữ liệu của môi trường tích hợp.

- **120 → 239 API cho nhân viên.** Giữ đủ 120 API cũ. FE đã gọi 119, còn `POST /catalog/price-quotes` là tùy chọn vì POS đã báo giá toàn đơn qua `POST /orders/quote`.
- **119 API mới chưa được FE gọi** gồm 84 cho kho và chuỗi cung ứng, 23 cho nhân sự, thông báo và cấu hình, 4 cho hóa đơn, 5 cho quản lý hội viên và 3 cho xử lý khiếu nại. Đưa **111** vào kế hoạch chính. Tách riêng 8 API nghiệp vụ liên quan khách do nhân viên thao tác. Không tính API web customer.
- Đếm từng cặp phương thức và đường dẫn dưới [`/api/v1`](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/app.ts#L95), kể cả [bảng đăng ký kho](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/inventory.routes.ts#L36), [vận hành](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/auth-users/staff-operations/http/operations.routes.ts#L26) và [ba nhóm cài đặt](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/auth-users/staff-operations/domain/operations.ts#L3). Các liên kết phương thức ở cuối tệp trỏ đến mã BE đúng phiên bản. Trùng đường dẫn điều hướng FE như `/invoices` chưa chứng minh có gọi HTTP.

### Thứ tự triển khai

| Đợt | API mới | Màn hình và kết quả cần đạt |
|---|---:|---|
| 3A | 4 | [Dashboard](./src/pages/sales/useDashboardReports.ts), [Bán hàng](./src/pages/reports/SalesReportPage.tsx), [Lãi lỗ](./src/pages/reports/ProfitLossPage.tsx), [Hóa đơn](./src/pages/invoices/InvoicesPage.tsx) và [in bill](./src/pages/invoices/InvoiceDetailsPage.tsx) dùng số liệu BE. |
| 3B | 20 | [Nguyên liệu](./src/pages/inventory/IngredientsPage.tsx), [tồn tại quầy](./src/pages/stores/StoreIngredientsPage.tsx), [đơn vị](./src/pages/inventory/UnitsPage.tsx), [công thức](./src/pages/production/RecipesPage.tsx), POS/KDS và cài đặt kho dùng chung danh mục, tồn và cảnh báo. |
| 4A | 20 | [Nhà cung cấp](./src/pages/suppliers/SuppliersPage.tsx) → [lập đơn mua](./src/pages/purchases/AddPurchasePage.tsx) → [đặt và thanh toán](./src/pages/purchases/PurchasesPage.tsx) → [kiểm nhận](./src/pages/purchases/ReceiptsPage.tsx) → trả hàng, ghi nhận hoàn tiền. |
| 4B | 4 | [Báo cáo tồn](./src/pages/reports/InventoryReportPage.tsx), [mua hàng](./src/pages/reports/PurchaseReportPage.tsx), kiểm nhận và [nhà cung cấp](./src/pages/reports/SupplierReportPage.tsx) theo kho và kỳ. |
| 5A | 26 | [Sơ chế](./src/pages/production/BatchesPage.tsx) → [lập kế hoạch](./src/pages/distribution/DistributionPlanningPage.tsx) → [điều chuyển](./src/pages/purchases/StockTransfersPage.tsx) và truy vết lô. |
| 5B | 14 | [Kiểm kê](./src/pages/inventory/StockAdjustmentPage.tsx), xuất dùng thủ công, lịch sử biến động và [đối soát ca](./src/pages/stores/ShiftReconciliationPage.tsx). |
| 6 | 23 | [Hồ sơ](./src/pages/auth/ProfilePage.tsx), [nhân sự](./src/pages/users/UsersPage.tsx), [lịch ca](./src/pages/users/StaffOperationsPage.tsx), [chuông thông báo](./src/components/shared/Header.tsx) và cài đặt hệ thống. Có thể làm song song từ 3A sau khi thống nhất quyền. |

### Cách tích hợp và điều kiện nghiệm thu

**Trước khi nối.** Xác nhận môi trường test chạy bản có đủ các API và migration, có tài khoản theo vai trò, chi nhánh và kho. Dùng lại [staffRequest](./src/utils/backend-auth.ts#L129) và [operations-api](./src/pages/shared/operations-api.ts). Kiểm tra cả [quyền theo vai trò](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/auth-users/domain/permissions.ts#L9) và phạm vi dữ liệu của BE. Tách dữ liệu theo người đăng nhập, chi nhánh, kho và bộ lọc. Hủy hoặc bỏ kết quả yêu cầu cũ khi người dùng đổi phạm vi.

- Dùng UUID thật, giữ số thập phân dạng chuỗi theo schema kho, đọc đủ phân trang và trường ngoài `data` như `unreadCount`. Không gửi ID demo hoặc lấy dữ liệu mẫu khi API lỗi. Gỡ [nguồn demo](./src/pages/shared/useDemoState.ts) theo từng luồng đã chuyển xong.
- Mỗi thao tác ghi cần đúng version, lý do và mã yêu cầu theo schema. Khóa gửi lặp, tải lại dữ liệu liên quan sau thành công. Khi gặp 409, đọc lại để đối chiếu trước khi ghi tiếp. Nếu mất kết nối sau khi gửi, kiểm tra kết quả trước khi thử lại.
- Với mỗi đợt, kiểm tra tải lại trang, rỗng, lỗi mạng, phiên hết hạn, thiếu quyền, truy cập chéo chi nhánh, 409/422, nhấn hai lần, đổi bộ lọc nhanh và số liệu sau khi đăng nhập lại. Chạy kiểm tra kiểu, build và các test sẵn có. Đối chiếu giao diện desktop, mobile và bản in khi liên quan. API chưa có thao tác tương ứng trên UI chỉ ghi nhận trong danh mục.

#### 3A · Báo cáo, hoàn tiền và hóa đơn

1. Chỉnh kiểu dữ liệu và hàm tính ở [useDashboardReports](./src/pages/sales/useDashboardReports.ts#L43) cho cả kỳ hiện tại và kỳ trước. [BE đã trừ tiền hoàn](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/report/domain/metrics.ts#L75) trong `netSalesVnd` và `averageOrderVnd` theo ngày kinh doanh của đơn hoàn tất. Bỏ suy đoán và phép trừ bổ sung. Hiển thị riêng `refundedVnd`, `cancelledCount` và `cancelledValueVnd`. Không suy số đơn hoàn từ số tiền.
2. [Lãi lỗ](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/report/domain/profit-loss.ts#L69) đã tính hoàn tiền vào `totalCostVnd`. `estimatedCogsVnd` bao gồm giá vốn thật và ước tính phần còn thiếu. `actualCogsVnd` là phần thật ở tổng bán hàng. Không cộng lại hai trường. Báo cáo món và khuyến mãi vẫn ước tính. So sánh Dashboard, bán hàng, lãi lỗ và các cột CSV cùng phạm vi với đơn hủy, hoàn toàn phần, hoàn nhiều lần khác kỳ và đơn thiếu giá vốn.
3. Tách truy vấn đơn và [hóa đơn đã phát hành](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/doc/modules/order/07-stock-and-invoices.md#L32). Lọc hóa đơn theo ngày phát hành tại Việt Nam, mở chi tiết bằng ID hoặc mã hóa đơn, giữ đường dẫn xem bill theo mã đơn. Xem trước chỉ đọc. Chỉ phát hành khi có thao tác rõ ràng và quyền `invoices.issue`, đơn chưa hủy và đã trả hoặc đã hoàn một phần/toàn bộ. Kiểm tra lần đầu 201, gọi lại 200 cùng mã, đơn chưa đủ điều kiện 409, chưa có hóa đơn hoặc ngoài phạm vi 404. Không tự phát hành sau 404. Đối chiếu `refundedVnd`, `netTotalVnd` và bản in K57/K80.
4. Khi KDS hoàn tất đơn, [BE tự xuất nguyên liệu](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/order/application/order.service.ts#L829). Chỉ tải lại tồn, báo thiếu và báo cáo liên quan. Không gọi thêm `POST /inventory/issues` cho cùng đơn. Kiểm tra hoàn tất lặp chỉ trừ một lần và thiếu tồn vẫn hoàn tất, phát sinh cảnh báo khẩn.

#### 3B · Tồn, lô và quy đổi

- Nối đọc trước theo [phạm vi kho](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/doc/modules/inventory/07-fe-gap-implementation.md#L129). Dùng `/inventory/warehouses` thay đề xuất cũ `locations`. Tách tồn vật lý, giữ chỗ, khả dụng và lô hết hạn/cách ly. Công thức lấy toàn bộ danh mục từ `GET /inventory/items` kể cả nguyên liệu chưa có công thức. Thử kho rỗng, cùng nguyên liệu ở hai kho và lô bị khóa.
- Sau đó nối quy đổi, QC, chính sách tồn, tắt/khôi phục cảnh báo, gửi và giải quyết báo thiếu. Kiểm tra quy đổi sai đơn vị và phiên bản cũ. Cài đặt kho và mua hàng dùng chung `/inventory/settings`, đọc lại tránh ghi đè phần của màn còn lại. Phân biệt [thiết lập chỉ lưu](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/doc/modules/inventory/07-fe-gap-implementation.md#L153) với tác vụ BE tự chạy.

#### 4A–4B · Mua hàng và báo cáo kho

- [Đơn mua](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/doc/modules/inventory/07-fe-gap-implementation.md#L34) đi từ `DRAFT → PLACED → PARTIAL → RECEIVED` hoặc nhận đủ một lần. Tạo đơn chưa tăng tồn. Nhận theo đơn và nhập ngoài đơn dùng hai API riêng. Thử giao thiếu, cách ly, nhận trùng mã phiếu và nhận quá số còn lại. Chỉ lượng đạt làm giảm số còn phải giao.
- [Trả hàng](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/doc/modules/inventory/08-p1-shortages-returns-reports.md#L99) làm giảm nghĩa vụ theo `creditVnd`. Ghi tiền thực hoàn bằng chứng từ riêng. Đối chiếu `debtVnd` và `refundDueVnd` từng đơn, giữ độc lập với hoàn tiền bán hàng.
- Dùng [bốn API dưới `/inventory/reports`](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/doc/modules/inventory/08-p1-shortages-returns-reports.md#L112). Tồn, kiểm nhận và nhà cung cấp dùng `dateFrom/dateTo` theo ngày Việt Nam, tối đa 366 ngày. Mua hàng lọc ngày đơn mua và phản ánh công nợ hiện tại. Kiểm tra tồn đầu cộng nhập trừ xuất và điều chỉnh bằng tồn cuối, đối chiếu với lô, chứng từ và phân trang.

#### 5A–5B · Sơ chế, điều chuyển và kiểm kê

- [Sơ chế](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/doc/modules/inventory/07-fe-gap-implementation.md#L60) dùng công thức đã duyệt cho đầu ra nguyên liệu. Kiểm tra giữ chỗ, hủy giải phóng, hoàn tất trừ một lần và QC lỗi tạo lô cách ly. Nối kế hoạch cố định, ngoại lệ, gửi và duyệt. Điều chuyển chỉ trừ nguồn lúc xuất, cộng đích khi nhận. Kiểm tra nhận thiếu có lý do và truy ngược được lô.
- [Kiểm kê](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/doc/modules/inventory/07-fe-gap-implementation.md#L93) lấy form từ `count-sheet`. Chế độ `BLIND` không để lộ tồn lý thuyết. Kiểm tra khác người đếm và duyệt, lô thay đổi phải lấy lại số liệu. Đối soát kho cho sửa/xóa nháp, gửi, rút, duyệt toàn bộ và khóa sau chốt. Giữ riêng dữ liệu thanh toán theo ca tiền mặt.

#### 6 · Nhân sự, thông báo và cài đặt

- [Hồ sơ](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/doc/modules/auth-users/05-p2-2-staff-operations.md#L14) dùng `profileVersion`, sửa cấp dưới kèm lý do. Bỏ thông tin giấy tờ và thiết bị mẫu. Kiểm tra thu hồi phiên, đổi mật khẩu buộc đăng nhập lại trên mọi phiên. [Đổi ca](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/doc/modules/auth-users/05-p2-2-staff-operations.md#L85) cần người thay nhận rồi quản lý độc lập duyệt. Thử từ chối, hủy, trùng lịch và duyệt đồng thời. Lịch nhân sự tách khỏi `/cash-shifts`.
- [Hộp thư](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/doc/modules/auth-users/05-p2-2-staff-operations.md#L110) dùng `unreadCount` toàn hộp thư, kiểm tra đọc từng mục, đọc hàng loạt, lưu trữ và mở đúng đường dẫn theo quyền. Giữ thao tác duyệt hủy đơn riêng. [Cài đặt](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/doc/modules/auth-users/05-p2-2-staff-operations.md#L160) gửi đủ `value`, `lockVersion` và `reason`. Kiểm tra quyền ADMIN, tự xác nhận đơn, thời hạn và hành vi mở ca. Chỉ bỏ `openingCashVnd` khi `requireCashDeclaration=false`. Danh sách sản phẩm có thêm `sort=createdAt` nếu cần sắp theo ngày tạo.

### Các mục còn tách riêng

- **8 API nhân viên liên quan khách** được liệt kê riêng để tránh nhầm với web customer. [Quản lý hội viên](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/doc/modules/promotion/07-members.md#L22) có tra cứu, đăng ký có đồng ý, danh sách, chi tiết và lịch sử điểm. Khiếu nại có đọc và phản hồi cho quản lý. Chưa đưa các thao tác này vào 111 API chính.
- **Còn thiếu hoặc chưa đủ dữ liệu** theo [đề xuất cũ](./TONG_KET_TICH_HOP_API_FE.md#L32) gồm tổng tiền theo toàn bộ bộ lọc `GET /orders`, số đơn hoàn riêng, giữ đơn POS trên máy chủ, tải ảnh đại diện và tệp chi phí, xem trước/thực hiện thay thế công thức và các trường khuyến mãi nội bộ. Giữ trạng thái chỉ đọc hoặc để trống nơi chưa có dữ liệu. Chưa dùng URL đề xuất để gửi yêu cầu.

---

## Mốc lịch sử ngày 22/12/2026

Các mục 1–5 dưới đây ghi nhận kết quả ở `233b8d3`. Dùng kế hoạch ngày 23/12 ở trên và phụ lục 6 ở cuối tệp để triển khai bản mới.

Phạm vi rà soát ngày 22/12/2026 gồm [FE nội bộ](./src/routes/AppRoutes.tsx) trên nhánh `THuong` tại `16e0acc` và [BE hiện tại](./.temp/MilktyWay-BE/src/app.ts) tại `233b8d3`. Tính cả thay đổi chưa commit trong thư mục làm việc.

## 1. Kết quả đối chiếu

**119/120 API** có nơi gọi. Chỉ còn báo giá từng dòng, chưa cần gọi thêm tại POS. Sau hai đợt, 24/53 màn dùng API cho luồng chính, 7 màn kết hợp, 14 màn cục bộ và 8 màn tĩnh. Xem [kết quả và danh sách API đề xuất](./TONG_KET_TICH_HOP_API_FE.md#L7), kế hoạch 3A và 3B bên dưới, phụ lục 53 màn và 120 API hiện có ở cuối tệp.

| Nhóm BE | API trong phạm vi | FE đã gọi | Việc còn lại |
|---|---:|---:|---|
| Phiên nhân viên và người dùng | 10 | 10 | Đủ route hiện có |
| Chi nhánh, quầy, ca | 10 | 10 | Đủ route hiện có |
| Catalog | 50 | 49 | Báo giá riêng từng dòng tại POS, tùy chọn |
| Nguyên liệu và đơn vị | 5 | 5 | Sửa tên, bảo quản, hạn dùng và ngưỡng |
| Đơn hàng, POS và pha chế | 13 | 13 | Đủ route hiện có |
| Thanh toán và đối soát | 8 | 8 | Đủ route FE nội bộ cần gọi |
| Khuyến mãi | 10 | 10 | Đã nối gợi ý mã tại POS và xóa nháp |
| Báo cáo và chi phí | 14 | 14 | Chưa có route báo cáo nhập hàng, tồn kho và nhà cung cấp |
| **Tổng** | **120** | **119** | **1 API tùy chọn** |

Đếm theo cặp phương thức HTTP và đường dẫn dưới `/api/v1` phục vụ màn hình nội bộ, gồm các API dùng chung cho POS. Loại trừ các luồng ngoài hệ thống nội bộ, trang thanh toán do BE phục vụ, tài liệu và kiểm tra sức khỏe dịch vụ. Màn quản lý hội viên và báo cáo hội viên vẫn thuộc FE nội bộ.

Đối chiếu tĩnh router với mã gọi API, đường dẫn ghép động và nơi sử dụng trong màn hình. Ví dụ, [CatalogWorkflow](./src/pages/inventory/CatalogWorkflow.tsx#L31) dùng chung cho bảng giá và công thức. Hàm chỉ xuất hiện trong test hoặc chưa được gọi không được tính. Số API có nơi gọi không phản ánh mức hoàn thành của màn hình. Đợt 1 đã kiểm thử trên Edge với BE thật và PostgreSQL tạm, gồm cả tình huống hai phiên dùng lượt khuyến mãi cuối.

## 2. Kế hoạch cho FE nội bộ

### Đợt 3 · Kế hoạch sau rà soát ngày 22/12/2026

Xem [19 nhóm yêu cầu BE và hành động cụ thể](./TONG_KET_TICH_HOP_API_FE.md#L32). Đợt 3A có thể làm ngay với mã BE hiện tại. Đợt 3B phụ thuộc dữ liệu BE, chưa gửi yêu cầu đến các URL đề xuất. Giữ bố cục hiện tại, chỉ làm FE nhân viên và quản trị.

#### 3A · Dùng đúng dữ liệu đã có

| Thứ tự | Việc cần làm | Điều kiện đạt |
|---|---|---|
| 1. Dashboard và báo cáo | Đọc `current.cancelledCount`, `cancelledValueVnd`, `cancelRatePercent` và các trường tương ứng ở `prior` hoặc `sales.totals`. Dùng `cancelReasons` khi cần chi tiết. Xem [BE tính tổng](./.temp/MilktyWay-BE/src/modules/report/domain/metrics.ts#L57), [Dashboard BE](./.temp/MilktyWay-BE/src/modules/report/application/report.service.ts#L225), [báo cáo bán hàng](./.temp/MilktyWay-BE/src/modules/report/application/report.service.ts#L369) và [FE](./src/pages/sales/useDashboardReports.ts#L6). | Đơn hủy và tiền hoàn là hai chỉ số riêng. Ví dụ 8 đơn hoàn tất, 2 đơn hủy cho tỷ lệ 20%. Một đơn hoàn một phần vẫn hoàn tất không tăng số hủy. Giá trị đơn hủy lấy theo tạm tính. Không hiện tiền hoàn bằng 0 như dữ liệu đã xác nhận khi BE còn gán cố định. Xử lý đúng kỳ trống và lỗi tải. |
| 2. Hồ sơ và ca | Bỏ dữ liệu mẫu [CCCD](./src/pages/auth/ProfilePage.tsx#L230), [thiết bị gần đây](./src/pages/auth/ProfilePage.tsx#L296) và thông báo đã mở biểu mẫu đổi ca. Dùng `/auth/me`, `/cash-shifts` và `/users` trong phạm vi cho phép. | Không lấy ca đầu danh sách khi chưa khớp quầy. Không có ca thì không gán tên người đang đăng nhập cho người mở ca. Kiểm tra ca do quản lý mở, thu ngân cùng quầy, người ngoài chi nhánh, nhiều ca cũ, không có quyền và lỗi API. |
| 3. Công thức và nguyên liệu | Ở [màn công thức chính](./src/pages/production/RecipesPage.tsx#L154), dùng lại [danh mục BE](./src/pages/inventory/inventory-api.ts#L202) thay cho việc chỉ tổng hợp từ dòng công thức. Giữ dữ liệu lịch sử khi mặt hàng ngừng dùng. [Bộ lọc nguyên liệu BE](./.temp/MilktyWay-BE/src/modules/inventory/http/inventory.schema.ts#L10) có `q`, `group`, `kind` và `includeInactive` nếu cần phân trang phía máy chủ. | Tạo nguyên liệu mới chưa tham gia công thức, tải lại, chọn đúng ID và đơn vị khi lập công thức. Không gán mọi nguyên liệu thành bán thành phẩm. Kiểm tra danh mục rỗng, thiếu quyền, trùng tên, ngừng dùng và lỗi lưu phiên bản cũ. |
| 4. Dữ liệu thử | Ghi rõ dữ liệu cục bộ ở các màn kiểm kê, mẻ, phân phối, PO, nhận/chuyển hàng, nhà cung cấp và báo cáo mẫu. Không tạo cảm giác đã gửi duyệt, xuất PDF hoặc mở chứng từ thật qua toast. | Không tạo bản ghi thật từ seed. Không đưa số liệu giả vào báo cáo hệ thống khi API lỗi. Hai trình duyệt độc lập phải phân biệt được dữ liệu chỉ lưu trên máy. |
| 5. Tùy chọn sau các việc trên | [Truy vấn đơn](./.temp/MilktyWay-BE/src/modules/order/http/order.schema.ts#L143) hỗ trợ `status` và `sort`. [Yêu cầu hủy](./.temp/MilktyWay-BE/src/modules/order/application/order.service.ts#L842) có trạng thái, ghi chú, người và giờ duyệt. Báo cáo bán hàng hỗ trợ [nhóm theo ca](./.temp/MilktyWay-BE/src/modules/report/application/report.service.ts#L340). | Nếu mở tra cứu lịch sử, chỉ cho đọc yêu cầu đã duyệt/từ chối, chuông vẫn lấy yêu cầu chờ. Kiểm tra phân trang, cùng bộ lọc trên CSV, URL chi tiết và đổi chi nhánh. Nhóm doanh thu theo ca không thay thế đối soát tiền mặt. |

#### 3B · Khi BE có hợp đồng P0

- **Báo cáo tài chính.** Đối chiếu [ngày kinh doanh](./.temp/MilktyWay-BE/src/modules/report/infrastructure/prisma-report.repository.ts#L44), [công thức lãi lỗ](./.temp/MilktyWay-BE/src/modules/report/domain/profit-loss.ts#L49) và ngày hoàn. Dùng một bộ dữ liệu có đơn hủy chưa thu, đơn đã thu hoàn đủ, hoàn hai phần và hoàn sang tháng khác. So sánh số thu, số hoàn và doanh thu theo cùng định nghĩa trên Dashboard, báo cáo và CSV. Không tự trừ tiền hoàn lần hai. Khi thiếu quy tắc phân bổ, giữ liên kết báo cáo ở thẻ lợi nhuận.
- **Tồn và lô.** Thống nhất các trường P0.3–P0.4 với BE. Ưu tiên một luồng đọc xuyên suốt danh mục → lô theo vị trí → tồn quầy → cảnh báo. Chỉ thay số liệu ở [báo cáo tồn](./src/pages/reports/InventoryReportPage.tsx#L86) khi đủ nguồn cho từng chỉ số. Kỳ và vị trí trên CSV khớp màn hình. Không dùng ngưỡng, lượng dự kiến hoặc định lượng làm số tồn thật.
- **Quyền.** [Danh sách quyền](./.temp/MilktyWay-BE/src/modules/auth-users/domain/permissions.ts#L19) đã có `inventory.receive`, `inventory.approveCount` và `inventory.reportShortage`. [Router kho](./.temp/MilktyWay-BE/src/modules/inventory/http/inventory.routes.ts) hiện chỉ có năm API đơn vị và danh mục. Chỉ bật thao tác ghi sau khi BE có route, kiểm tra quyền và hỗ trợ chống ghi lặp. [Cập nhật danh mục](./.temp/MilktyWay-BE/src/modules/inventory/application/inventory.service.ts#L23) hiện còn yêu cầu ADMIN.
- **Sau đợt 3.** Ưu tiên PO → nhận lô → cập nhật tồn → kiểm kê. Sau đó mới nối mẻ, phân phối, điều chuyển, biên bản và báo cáo tổng hợp. Nếu P0 chưa sẵn sàng, hoàn tất riêng 3A và giữ trạng thái chưa có dữ liệu ở các phần phụ thuộc.

### Đợt 1 · Đã hoàn thành

| Thứ tự | Hạng mục đã nối | Tiêu chí nghiệm thu |
|---|---|---|
| 1A · POS | Trong [PosCart](./src/components/sales/PosCart.tsx#L260), dùng vùng nhập mã hiện có. Tải `GET /promotions/available?branchId=<UUID>&channel=COUNTER` khi cần, với `promotions.read` và chi nhánh của phiên. Giữ nhập tay. Chọn mã gọi lại [quotePosCart](./src/pages/sales/pos-order-api.ts#L82) cùng giỏ và khách đang chọn. | Mã khả dụng có thể chưa đủ điều kiện giỏ hoặc hội viên. Chỉ hiển thị số tiền giảm do `/orders/quote` trả. Thử rỗng, hết lượt giữa chừng, trùng mã, đổi giỏ, đổi khách, mất mạng và phản hồi cũ. Danh sách gợi ý lỗi vẫn nhập tay được. Đối chiếu tổng tại POS, chốt đơn và Bill. |
| 1B · Nguyên liệu | [IngredientEditor](./src/pages/inventory/IngredientsPage.tsx#L130) và [updateInventoryItem](./src/pages/inventory/inventory-api.ts#L222). [Schema BE](./.temp/MilktyWay-BE/src/modules/inventory/http/inventory.schema.ts) cho phép `name`, `minimum`, `storage`, `shelfLifeDays`. Gửi trường thay đổi cùng `lockVersion`. Giữ mã, nhóm và đơn vị gốc chỉ đọc khi sửa. | Chỉ ADMIN có `inventory.manageItems` được ghi. Bỏ trống hạn dùng gửi `null`, ngưỡng gửi dạng chuỗi. Không gửi khi chưa thay đổi. Kiểm tra 403/409/422 và tải lại sau xung đột để giữ dữ liệu của người sửa trước. |
| 1C · Xóa nháp | Vào [Sửa chương trình](./src/pages/sales/PromotionsPage.tsx#L993) → **Xóa nháp** → **Xác nhận xóa**. [Router BE](./.temp/MilktyWay-BE/src/modules/promotion/http/promotion.routes.ts#L60) có xóa nháp. Chỉ cho ADMIN có `promotions.manage` chọn bản `DRAFT`, xác nhận mã và gửi `DELETE /promotions/:promotionId?lockVersion=…`. | Hủy xác nhận không gửi yêu cầu. Khi nhận 204, tải lại danh sách và phạm vi. Thử nháp đã thay đổi, 404/409 và tài khoản thiếu quyền. Không dùng xóa thay thao tác kết thúc. |

**API tùy chọn** · [BE hỗ trợ báo giá từng dòng cho POS](./.temp/MilktyWay-BE/src/modules/catalog/http/catalog.openapi.ts#L502) qua `POST /catalog/price-quotes`. [POS hiện tại](./src/pages/sales/pos-order-api.ts#L82) gọi `POST /orders/quote` cho toàn đơn và `POST /pos/orders` với kênh `COUNTER`. Giữ nguyên luồng này để tránh gọi hai API báo giá cho cùng thao tác.

### Đợt 2 · Đã hoàn thành phần FE nội bộ

| Khu vực | Đã triển khai trên FE | Cần BE hoặc quyết định nghiệp vụ |
|---|---|---|
| Hóa đơn và trả hàng | Tra đơn và mở Bill từ BE, hoàn theo từng giao dịch Payment. Chứng từ cũ riêng, chỉ xem. | Chưa có phát hành hóa đơn, công nợ B2B, gửi hóa đơn điện tử, phiếu đổi món theo dòng và bút toán nhập lại kho. Không tự đánh số hóa đơn thật hoặc hoàn lần hai từ phiếu cũ. |
| Đối soát ca | Đối soát tiền theo ca thật. Tra nhân sự theo quyền, chọn người ký trên máy và mở phân công tài khoản riêng. | Cần biên bản kiểm kê, phê duyệt và lịch sử bàn giao phía BE. Thay đổi người ký không được tự chuyển phân công của nhân viên. |
| Dashboard, đơn vị và báo cáo kho | Giữ báo cáo bán hàng và đơn vị gốc trên BE. Gắn nhãn phần kho, tệp CSV và hệ số cục bộ. Bỏ tỷ lệ hội viên và số đơn hủy mẫu. | Danh mục nguyên liệu và `minimum` không cho biết số lượng còn lại. Cần API lô, tồn theo vị trí, hạn dùng, ngưỡng chi nhánh và hệ số quy đổi. |
| Khách hàng và nhân viên | Mở báo cáo hội viên và chi tiết người dùng. Chỉ hiển thị người mở ca khi khớp người dùng và chi nhánh. | `/reports/customers` chỉ có tổng hợp và xếp hạng. Cần danh sách, tìm kiếm, đăng ký tại quầy, sổ điểm và quyền điều chỉnh riêng. |
| Hai thẻ ở danh sách đơn | Đi tới hai báo cáo theo kỳ riêng. Giữ dấu — cho tổng theo bộ lọc đơn. | Bộ lọc trạng thái, ca, kênh và từ khóa của danh sách rộng hơn báo cáo. Cần BE trả tổng đúng bộ lọc. Tránh cộng một trang, áp lợi nhuận tháng cho đơn lẻ hoặc tự trừ hoàn tiền ca khỏi doanh thu ngày. |
| Thông báo và cài đặt | [Chuông](./src/components/shared/Header.tsx) hiển thị yêu cầu hủy theo quyền. Đọc và ẩn chỉ trong phiên. Khóa nút lưu khi chưa hỗ trợ. | Muốn đồng bộ cần dữ liệu thông báo, trạng thái đọc và cấu hình theo phạm vi. Ghi chú khuyến mãi tự do hiện chỉ lưu trên máy. |

**Kiểm thử chung** · Dùng cơ sở dữ liệu riêng với ADMIN, hai quản lý khác chi nhánh, POS_STAFF và INVENTORY_STAFF. So sánh hai phiên sau tải lại, thử mất phản hồi, thao tác lặp, dữ liệu rỗng, đổi chi nhánh và quyền bị thu hồi. Không đẩy dữ liệu demo lên BE. Kiểm tra giao diện cũ ở desktop và 390 px, TypeScript, build Vite, `node scripts/person-one.test.mjs` và kiểm thử trình duyệt với BE thật. Kiểm thử chỉ chạy store cục bộ không thay thế luồng FE–BE.

## 3. Các phần cần BE bổ sung

Bảng dưới gom phụ thuộc nghiệp vụ. Bảng [đề xuất cho BE](./TONG_KET_TICH_HOP_API_FE.md#L32) tách phần cần mở rộng API hiện có và phần cần route mới. Các URL đề xuất chưa phải hợp đồng đã triển khai.

| Thứ tự | Hợp đồng cần thống nhất | Phụ thuộc và điều kiện nghiệm thu |
|---|---|---|
| B1 | Kho, vị trí, lô, hạn dùng, quy đổi, tồn và sổ biến động, kiểm kê, báo thiếu, mức tối thiểu theo chi nhánh | Nền cho kho, Dashboard, sản xuất và đối soát. Xác định đơn vị gốc, phạm vi, phiên bản, chống ghi lặp và truy vết. Số dư đầu cộng biến động phải bằng cuối kỳ. |
| B2 | Nhà cung cấp, đơn mua, tiếp nhận từng phần, kiểm tra chất lượng, cách ly, trả nhà cung cấp | Có thể làm danh mục đối tác và đơn mua trước. Nhận hàng cần B1. Một lần nhận hợp lệ tạo đúng lô, lượng và chi phí. |
| B3 | Mẻ sản xuất, tiêu hao lô, đầu ra, kế hoạch phân phối, điều chuyển, nhận chênh lệch, kiểm kê ca | Dùng B1 và phiên bản công thức đã duyệt. Tính nhu cầu qua catalog trước khi ghi kho. Thử hai máy nhận cùng phiếu và truy xuất ngược lô. |
| B4 | Báo cáo nhập hàng, nhà cung cấp, tồn kho và cảnh báo | Dựa trên chứng từ B1–B3. Chốt kỳ, phạm vi, cách tính giá trị và xuất tệp. Tổng báo cáo phải khớp chứng từ. |
| B5 · Song song | Hóa đơn, đổi trả theo dòng, công nợ, CRM, lịch sử điểm, lợi nhuận có hoàn tiền | Thống nhất liên kết đơn, thanh toán, hoàn, hóa đơn và điểm. Tách hoàn tiền khỏi nhập lại kho. Kiểm tra hoàn một phần và chống ghi nhận hai lần. |
| B6 · Song song | Khôi phục mật khẩu và sửa hồ sơ STAFF, ma trận quyền nếu cho cấu hình, thông báo, cài đặt và nhật ký | Xác định người được đọc, ghi, phạm vi chuỗi hoặc chi nhánh và cách làm mới phiên. Giữ tạo nhân viên có phân quyền, không mở đăng ký tự do. |

## 4. Phụ lục màn hình FE nội bộ

53 màn chính sau khi gộp alias. Bỏ redirect, thao tác logout và trang 404. ModulePendingPage và ComponentsPreviewPage không được gắn vào AppRoutes. Header được kiểm riêng ở đợt 2.

- **24 màn API** dùng BE cho luồng chính. Có thể vẫn thiếu một trường hoặc thao tác.
- **7 Kết hợp** có cả API và dữ liệu cục bộ trong nghiệp vụ.
- **14 Cục bộ** lấy nguồn nghiệp vụ chính từ mẫu, state hoặc bộ nhớ trình duyệt.
- **8 Tĩnh** là biểu mẫu chưa nối hoặc bảng tham khảo. Không coi tất cả là dữ liệu giả.

Có 13 màn gọi trực tiếp [useDemoState](./src/pages/shared/useDemoState.ts#L101). Hook đọc, ghép dữ liệu khởi tạo và ghi localStorage. Chỉ nhánh lịch sử trên máy của hóa đơn và trả hàng dùng [sales-orders-store](./src/pages/shared/sales-orders-store.ts#L548). Phân biệt với [useOriginalCatalog](./src/pages/inventory/useOriginalCatalog.ts#L130) dùng cấu trúc DemoState để ánh xạ dữ liệu BE, tùy chọn hiển thị, giỏ tạm và khóa thử lại giao dịch. Không kết luận có mock chỉ vì tên import hoặc việc dùng storage.

| Đường dẫn | Nguồn | Phạm vi và giới hạn | Mã FE |
|---|---|---|---|
| `/login` | API | Đăng nhập STAFF, khôi phục và đăng xuất qua backend-auth. Logout là route thao tác. | [Login](./src/pages/auth/LoginPage.tsx#L2) |
| `/register` | Tĩnh | Chỉ cảnh báo. Cấp tài khoản qua Users với quyền phù hợp. | [Register](./src/pages/auth/RegisterPage.tsx#L19) |
| `/forgot-password` | Tĩnh | Chưa có yêu cầu đặt lại mật khẩu nhân viên. | [ForgotPassword](./src/pages/auth/ForgotPasswordPage.tsx#L11) |
| `/reset-password` | Tĩnh | Chưa có API xác nhận đặt lại mật khẩu nhân viên. | [ResetPassword](./src/pages/auth/ResetPasswordPage.tsx#L13) |
| `/dashboard` | Kết hợp | Doanh thu và sản phẩm từ BE, kho cục bộ. Chưa hiển thị số hủy có sẵn. Tiền hoàn trong báo cáo đang cố định 0 ở BE. | [Dashboard](./src/pages/sales/DashboardPage.tsx) |
| `/sales` | API | Đơn, yêu cầu hủy, Payment và CSV thật. Lịch sử yêu cầu đã xử lý và một số bộ lọc chưa dùng. Chưa có tổng doanh thu, lợi nhuận đúng toàn bộ bộ lọc. | [SalesList](./src/pages/sales/SalesListPage.tsx) |
| `/sales/pos` | API | Menu, quote, lập đơn, thanh toán qua BE. Gợi ý và nhập mã thủ công. Thiếu giữ đơn, báo thiếu và thiết bị mở két. | [PosTerminal](./src/pages/sales/PosTerminalPage.tsx#L136) |
| `/sales/returns` | Kết hợp | Tra đơn và hoàn tiền qua Payment. Phiếu cũ chỉ xem trong lịch sử riêng. | [SalesReturns](./src/pages/sales/SalesReturnsPage.tsx) |
| `/sales/shifts` | API | Phiên BE đọc ca, quầy, tổng kết, đối soát và đóng mở ca. Còn nhánh tương thích cũ khi không có staff BE. Chưa đổi trạng thái quầy. | [Shifts](./src/pages/sales/ShiftsPage.tsx#L36) |
| `/sales/shifts/operations` | API | Tạo quầy, mở, đóng, xem tổng kết theo quyền. | [CashOperations](./src/pages/sales/CashOperationsPage.tsx#L34) |
| `/sales/preparation` | API | Hàng đợi, tiến độ và định lượng thật. Báo thiếu chỉ cảnh báo tại chỗ, chưa trừ kho. | [PreparationQueue](./src/pages/sales/PreparationQueuePage.tsx#L1) |
| `/customers` | Cục bộ | Danh bạ và điểm mẫu trong state. Có liên kết sang báo cáo hội viên theo quyền. | [Customers](./src/pages/sales/CustomersPage.tsx) |
| `/marketing/promotions` | Kết hợp | Danh sách, chi tiết, tạo, sửa, kích hoạt, kết thúc và lượt dùng qua BE. Đã nối xóa nháp. Hai ghi chú nội bộ trong localStorage. | [Promotions](./src/pages/sales/PromotionsPage.tsx#L45) |
| `/marketing/branch-promotions` | API | Danh sách và cập nhật phạm vi theo chi nhánh dùng BE. | [BranchPromotions](./src/pages/sales/BranchPromotionsPage.tsx#L24) |
| `/inventory/products` | API | Món, công thức, khóa bán qua adapter catalog. Không có tồn lô thật để xác định sản lượng tối đa. | [Products](./src/pages/inventory/ProductsPage.tsx#L118) |
| `/inventory/products/new` | API | Tạo, sửa món và tải ảnh. Kiểm tra luồng cấu hình sau khi lưu. | [AddProduct](./src/pages/inventory/AddProductPage.tsx#L212) |
| `/inventory/products/:id` | API | Biến thể, tùy chọn, combo, trạng thái, ảnh, khóa theo chi nhánh, xóa. Các chỉ số cần lô kho còn thiếu. | [ProductDetails](./src/pages/inventory/ProductDetailsPage.tsx#L114) |
| `/inventory/option-groups` | API | Tạo và cập nhật nhóm tùy chọn, giá trị. | [OptionGroups](./src/pages/inventory/OptionGroupsPage.tsx#L1) |
| `/inventory/branches` | API | Danh sách, tạo, sửa, vùng giao, quản lý và quầy. Số quầy theo quy ước một quầy. Lịch nhận hàng chưa có nguồn. | [Branches](./src/pages/inventory/BranchesPage.tsx#L33) |
| `/inventory/categories` | API | Danh sách, tạo và sửa danh mục. | [Categories](./src/pages/inventory/CategoriesPage.tsx#L1) |
| `/inventory/price-lists` | API | Quy trình bảng giá, giá hiệu lực và xóa qua CatalogWorkflow. | [PriceLists](./src/pages/inventory/PriceListsPage.tsx#L72) |
| `/inventory/ingredients` | API | Danh mục, chi tiết và bốn trường sửa qua BE. Lọc tên/nhóm trên FE. Tồn, lô, cận hạn và cách ly chưa có nguồn. | [Ingredients](./src/pages/inventory/IngredientsPage.tsx#L130) |
| `/inventory/stock-adjustment` | Cục bộ | Lô hàng, kiểm kê và điều chỉnh ghi vào bộ dữ liệu demo. | [StockAdjustment](./src/pages/inventory/StockAdjustmentPage.tsx#L33) |
| `/inventory/units` | Kết hợp | Phân biệt đơn vị gốc BE với hệ số trên máy. API lỗi thì không lấy đơn vị mẫu thay thế. | [Units](./src/pages/inventory/UnitsPage.tsx) |
| `/production/recipes` | API | Danh sách và chỉnh sửa qua catalog. Màn chính lấy lựa chọn từ dòng công thức nên có thể thiếu nguyên liệu mới. Chưa lưu ưu tiên, thay hàng loạt hoặc lịch sử thay thế. | [Recipes](./src/pages/production/RecipesPage.tsx#L415) |
| `/production/recipes/operations` | API | Phiên bản, duyệt, áp dụng, xóa và tính nhu cầu nguyên liệu. | [CatalogRecipes](./src/pages/production/CatalogRecipesPage.tsx#L91) |
| `/production/batches` | Cục bộ | Mẻ, truy xuất lô, kiểm tra chất lượng và tồn sau chế biến dùng demo. | [Batches](./src/pages/production/BatchesPage.tsx#L94) |
| `/production/planning` · `/distribution/planning` | Cục bộ | Cả hai đường dẫn cùng dùng kế hoạch, nguyên liệu, cửa hàng và tồn demo. | [DistributionPlanning](./src/pages/distribution/DistributionPlanningPage.tsx#L67) |
| `/purchases` | Cục bộ | Danh sách và trạng thái đơn mua trong dữ liệu demo. | [Purchases](./src/pages/purchases/PurchasesPage.tsx#L26) |
| `/purchases/new` | Cục bộ | Đơn mua lưu trên máy, dùng danh sách nhà cung cấp cố định riêng và tự sinh mã. | [AddPurchase](./src/pages/purchases/AddPurchasePage.tsx#L18) |
| `/purchases/transfers` | Cục bộ | Phiếu chuyển, nguồn, đích, xuất nhận lô và tồn đều cục bộ. | [StockTransfers](./src/pages/purchases/StockTransfersPage.tsx#L54) |
| `/purchases/receipts` | Cục bộ | Nhập, kiểm tra và cách ly lô trong dữ liệu demo. | [Receipts](./src/pages/purchases/ReceiptsPage.tsx#L16) |
| `/stores/ingredients` | Cục bộ | Tồn quầy, lô và mức tối thiểu tại cửa hàng dùng demo. | [StoreIngredients](./src/pages/stores/StoreIngredientsPage.tsx#L48) |
| `/stores/shift-reconciliation` | Kết hợp | Đối soát tiền thật. Tra người ký qua danh sách và phiên khi có quyền. Khi không có users.read vẫn dùng nhân sự cục bộ. Kiểm kê kho, duyệt và tồn sau duyệt chỉ lưu trên máy. | [ShiftReconciliation](./src/pages/stores/ShiftReconciliationPage.tsx) |
| `/invoices` · `/invoices/invoices` | Kết hợp | Tra đơn và xuất CSV đơn theo quyền. Chứng từ trên máy chỉ xem trong lịch sử riêng. | [Invoices](./src/pages/invoices/InvoicesPage.tsx) |
| `/invoices/:id` · `/invoices/invoice-details` | Kết hợp | Mở Bill bằng orderCode. Luồng id hoặc orderId dành cho chứng từ cũ. Khóa gửi điện tử và KOT. | [InvoiceDetails](./src/pages/invoices/InvoiceDetailsPage.tsx) |
| `/expenses` · `/expenses/expenses` | API | Danh sách, tổng theo bộ lọc, tạo, sửa, xóa, duyệt, từ chối, hủy và CSV qua BE. Chứng từ chỉ có tên. | [Expenses](./src/pages/expenses/ExpensesPage.tsx#L42) |
| `/suppliers` · `/suppliers/suppliers` | Cục bộ | Thêm nhà cung cấp vào state, phân tích dùng mẫu. Chuyển sang lập PO chưa mang theo nhà cung cấp đã chọn. | [Suppliers](./src/pages/suppliers/SuppliersPage.tsx#L276) |
| `/users` · `/users/users` | API | Danh sách, tạo và chi tiết từ BE. Ca mở đối chiếu theo người mở và chi nhánh, không suy ra giờ làm. | [Users](./src/pages/users/UsersPage.tsx) |
| `/users/roles` | Tĩnh | Ma trận tham khảo tính từ can và canVisit. Không có API quản lý ma trận. Quyền của phiên thực lấy từ auth/me. | [Roles](./src/pages/users/RolesPage.tsx#L92) |
| `/users/operations` | API | Danh sách, thay đổi quyền truy cập và phân công qua BE. | [StaffOperations](./src/pages/users/StaffOperationsPage.tsx#L35) |
| `/reports/sales-report` | API | Bán hàng, sản phẩm và CSV qua BE. Có thể dùng thêm lý do hủy. Chưa phản ánh tiền hoàn thực tế hoặc kênh B2B. | [SalesReport](./src/pages/reports/SalesReportPage.tsx#L23) |
| `/reports/inventory-report` | Cục bộ | Tồn, giá trị, cảnh báo, ẩn và CSV ghi rõ nguồn trên máy. | [InventoryReport](./src/pages/reports/InventoryReportPage.tsx) |
| `/reports/profit-loss` | API | Lãi lỗ, khuyến mãi, xu hướng và CSV theo kỳ. Giá vốn và thuế là ước tính. Cần chốt cách ghi nhận hoàn tiền. | [ProfitLoss](./src/pages/reports/ProfitLossPage.tsx#L84) |
| `/reports/customer-report` | API | Thống kê hội viên, phân hạng, giữ chân và xếp hạng qua BE. Đổi điểm và lịch sử cá nhân chưa có API. | [CustomerReport](./src/pages/reports/CustomerReportPage.tsx#L19) |
| `/reports/purchase-report` | Cục bộ | mockPurchases và chỉ số mẫu. Xuất PDF và xem chứng từ chỉ thông báo. | [PurchaseReport](./src/pages/reports/PurchaseReportPage.tsx#L18) |
| `/reports/supplier-report` | Cục bộ | mockScorecards và chỉ số mẫu. Xuất PDF chỉ thông báo. | [SupplierReport](./src/pages/reports/SupplierReportPage.tsx#L18) |
| `/settings/general` | Cục bộ | Chỉ lưu cấu hình chung trên trình duyệt. Khóa thao tác logo. | [GeneralSettings](./src/pages/settings/GeneralSettingsPage.tsx) |
| `/settings/inventory` | Tĩnh | Biểu mẫu xem thử. Đặt lại trên trang, khóa lưu. | [InventorySettings](./src/pages/settings/InventorySettingsPage.tsx) |
| `/settings/sales` | Tĩnh | Biểu mẫu xem thử. Đặt lại trên trang, khóa lưu. | [SalesSettings](./src/pages/settings/SalesSettingsPage.tsx) |
| `/settings/purchases` | Tĩnh | Biểu mẫu xem thử. Đặt lại trên trang, khóa lưu. | [PurchasesSettings](./src/pages/settings/PurchasesSettingsPage.tsx) |
| `/settings/notifications` | Tĩnh | Biểu mẫu xem thử. Đặt lại trên trang, khóa lưu. | [NotificationsSettings](./src/pages/settings/NotificationsSettingsPage.tsx) |
| `/profile` · `/pages/profile` | API | Phiên và danh sách ca từ BE. Chưa lọc đúng người mở cho mọi trường hợp. CCCD và thiết bị cũ là mẫu, ảnh, lưu hồ sơ, đổi mật khẩu và xin đổi ca chưa ghi BE. | [Profile](./src/pages/auth/ProfilePage.tsx#L37) |

## 5. Phụ lục 120 API trong phạm vi nội bộ

Mỗi dòng ghi một nơi gọi đại diện hoặc xác định phần còn thiếu. Đường dẫn bỏ tiền tố `/api/v1`. Các liên kết BE trỏ đến mã nguồn trong `.temp/MilktyWay-BE` tại máy này.

### [auth-users](./.temp/MilktyWay-BE/src/modules/auth-users/http/auth.routes.ts)

| Method và path | Nơi FE gọi hoặc việc còn thiếu |
|---|---|
| `POST /auth/login` | [backend-auth](./src/utils/backend-auth.ts#L257) |
| `POST /auth/refresh` | [backend-auth](./src/utils/backend-auth.ts#L238) |
| `GET /auth/csrf` | [backend-auth](./src/utils/backend-auth.ts#L237) |
| `POST /auth/logout` | [backend-auth](./src/utils/backend-auth.ts#L276) |
| `GET /auth/me` | [backend-auth](./src/utils/backend-auth.ts#L203) |
| `GET /users` | [listStaff](./src/pages/shared/operations-api.ts#L51) |
| `POST /users` | [UsersPage](./src/pages/users/UsersPage.tsx#L90) |
| `GET /users/creation-options` | [UsersPage](./src/pages/users/UsersPage.tsx#L69) |
| `PATCH /users/:id/access` | [StaffOperationsPage](./src/pages/users/StaffOperationsPage.tsx#L112) |
| `POST /staff-assignments` | [StaffOperationsPage](./src/pages/users/StaffOperationsPage.tsx#L169) |

### [branch](./.temp/MilktyWay-BE/src/modules/branch/http/branch.routes.ts)

| Method và path | Nơi FE gọi hoặc việc còn thiếu |
|---|---|
| `GET /branches` | [inventory-api](./src/pages/inventory/inventory-api.ts#L226) |
| `POST /branches` | [inventory-api](./src/pages/inventory/inventory-api.ts#L241) |
| `PATCH /branches/:id` | [inventory-api](./src/pages/inventory/inventory-api.ts#L241) |
| `PUT /branches/:id/delivery-zones` | [inventory-api](./src/pages/inventory/inventory-api.ts#L243) |
| `GET /pos-terminals` | [operations-api](./src/pages/shared/operations-api.ts#L31) |
| `POST /pos-terminals` | [CashOperationsPage](./src/pages/sales/CashOperationsPage.tsx#L113) |
| `GET /cash-shifts` | [CashOperationsPage](./src/pages/sales/CashOperationsPage.tsx#L34) |
| `POST /cash-shifts/open` | [CashOperationsPage](./src/pages/sales/CashOperationsPage.tsx#L117) |
| `POST /cash-shifts/:id/close` | [CashOperationsPage](./src/pages/sales/CashOperationsPage.tsx#L120) |
| `GET /cash-shifts/:id/summary` | [CashOperationsPage](./src/pages/sales/CashOperationsPage.tsx#L145) |

### [catalog](./.temp/MilktyWay-BE/src/modules/catalog/http/catalog.routes.ts)

| Method và path | Nơi FE gọi hoặc việc còn thiếu |
|---|---|
| `GET /catalog/menu` | [pos-catalog-api](./src/pages/sales/pos-catalog-api.ts#L72) |
| `GET /catalog/menu/products/:productId` | [pos-catalog-api](./src/pages/sales/pos-catalog-api.ts#L78) |
| `POST /catalog/price-quotes` | **Tùy chọn** · Báo giá từng dòng tại POS |
| `GET /catalog/categories` | [inventory-api](./src/pages/inventory/inventory-api.ts#L245) |
| `POST /catalog/categories` | [inventory-api](./src/pages/inventory/inventory-api.ts#L247) |
| `PATCH /catalog/categories/:categoryId` | [inventory-api](./src/pages/inventory/inventory-api.ts#L247) |
| `GET /catalog/products` | [inventory-api](./src/pages/inventory/inventory-api.ts#L255) |
| `POST /catalog/products` | [inventory-api](./src/pages/inventory/inventory-api.ts#L260) |
| `GET /catalog/products/:productId` | [inventory-api](./src/pages/inventory/inventory-api.ts#L259) |
| `PATCH /catalog/products/:productId` | [inventory-api](./src/pages/inventory/inventory-api.ts#L274) |
| `DELETE /catalog/products/:productId` | [inventory-api](./src/pages/inventory/inventory-api.ts#L262) |
| `GET /catalog/products/:productId/readiness` | [inventory-api](./src/pages/inventory/inventory-api.ts#L272) |
| `POST /catalog/products/:productId/activate` | [inventory-api](./src/pages/inventory/inventory-api.ts#L277) |
| `POST /catalog/products/:productId/deactivate` | [inventory-api](./src/pages/inventory/inventory-api.ts#L278) |
| `POST /catalog/products/:productId/variants` | [inventory-api](./src/pages/inventory/inventory-api.ts#L281) |
| `PATCH /catalog/variants/:variantId` | [inventory-api](./src/pages/inventory/inventory-api.ts#L283) |
| `PUT /catalog/products/:productId/options` | [inventory-api](./src/pages/inventory/inventory-api.ts#L295) |
| `PUT /catalog/products/:productId/combo-items` | [inventory-api](./src/pages/inventory/inventory-api.ts#L297) |
| `PUT /catalog/products/:productId/image` | [inventory-api](./src/pages/inventory/inventory-api.ts#L265) |
| `DELETE /catalog/products/:productId/image` | [inventory-api](./src/pages/inventory/inventory-api.ts#L269) |
| `GET /catalog/option-groups` | [inventory-api](./src/pages/inventory/inventory-api.ts#L285) |
| `POST /catalog/option-groups` | [inventory-api](./src/pages/inventory/inventory-api.ts#L287) |
| `PATCH /catalog/option-groups/:optionGroupId` | [inventory-api](./src/pages/inventory/inventory-api.ts#L289) |
| `POST /catalog/option-groups/:optionGroupId/values` | [inventory-api](./src/pages/inventory/inventory-api.ts#L291) |
| `PATCH /catalog/option-values/:optionValueId` | [inventory-api](./src/pages/inventory/inventory-api.ts#L293) |
| `GET /catalog/price-lists` | [catalog-workflow-api](./src/pages/inventory/catalog-workflow-api.ts#L43) |
| `POST /catalog/price-lists` | [PriceListsPage](./src/pages/inventory/PriceListsPage.tsx#L128) |
| `GET /catalog/price-lists/:priceListId` | [catalog-workflow-api](./src/pages/inventory/catalog-workflow-api.ts#L45) |
| `PATCH /catalog/price-lists/:priceListId` | [PriceListsPage](./src/pages/inventory/PriceListsPage.tsx#L127) |
| `DELETE /catalog/price-lists/:priceListId` | [CatalogWorkflow](./src/pages/inventory/CatalogWorkflow.tsx#L49) qua [PriceListsPage](./src/pages/inventory/PriceListsPage.tsx#L72) |
| `POST /catalog/price-lists/:priceListId/submit` | [CatalogWorkflow](./src/pages/inventory/CatalogWorkflow.tsx#L54) qua [PriceListsPage](./src/pages/inventory/PriceListsPage.tsx#L72) |
| `POST /catalog/price-lists/:priceListId/withdraw` | [CatalogWorkflow](./src/pages/inventory/CatalogWorkflow.tsx#L54) qua [PriceListsPage](./src/pages/inventory/PriceListsPage.tsx#L72) |
| `POST /catalog/price-lists/:priceListId/approve` | [CatalogWorkflow](./src/pages/inventory/CatalogWorkflow.tsx#L54) qua [PriceListsPage](./src/pages/inventory/PriceListsPage.tsx#L72) |
| `POST /catalog/price-lists/:priceListId/reject` | [CatalogWorkflow](./src/pages/inventory/CatalogWorkflow.tsx#L54) qua [PriceListsPage](./src/pages/inventory/PriceListsPage.tsx#L72) |
| `POST /catalog/price-lists/:priceListId/apply` | [CatalogWorkflow](./src/pages/inventory/CatalogWorkflow.tsx#L54) qua [PriceListsPage](./src/pages/inventory/PriceListsPage.tsx#L72) |
| `GET /catalog/prices` | [PriceListsPage](./src/pages/inventory/PriceListsPage.tsx#L181) |
| `GET /catalog/recipes` | [catalog-workflow-api](./src/pages/inventory/catalog-workflow-api.ts#L42) |
| `POST /catalog/recipes` | [CatalogRecipesPage](./src/pages/production/CatalogRecipesPage.tsx#L149) |
| `GET /catalog/recipes/:recipeId` | [catalog-workflow-api](./src/pages/inventory/catalog-workflow-api.ts#L44) |
| `PATCH /catalog/recipes/:recipeId` | [CatalogRecipesPage](./src/pages/production/CatalogRecipesPage.tsx#L148) |
| `DELETE /catalog/recipes/:recipeId` | [CatalogWorkflow](./src/pages/inventory/CatalogWorkflow.tsx#L49) qua [CatalogRecipesPage](./src/pages/production/CatalogRecipesPage.tsx#L91) |
| `POST /catalog/recipes/:recipeId/submit` | [CatalogWorkflow](./src/pages/inventory/CatalogWorkflow.tsx#L54) qua [CatalogRecipesPage](./src/pages/production/CatalogRecipesPage.tsx#L91) |
| `POST /catalog/recipes/:recipeId/withdraw` | [CatalogWorkflow](./src/pages/inventory/CatalogWorkflow.tsx#L54) qua [CatalogRecipesPage](./src/pages/production/CatalogRecipesPage.tsx#L91) |
| `POST /catalog/recipes/:recipeId/approve` | [CatalogWorkflow](./src/pages/inventory/CatalogWorkflow.tsx#L54) qua [CatalogRecipesPage](./src/pages/production/CatalogRecipesPage.tsx#L91) |
| `POST /catalog/recipes/:recipeId/reject` | [CatalogWorkflow](./src/pages/inventory/CatalogWorkflow.tsx#L54) qua [CatalogRecipesPage](./src/pages/production/CatalogRecipesPage.tsx#L91) |
| `POST /catalog/recipes/:recipeId/apply` | [CatalogWorkflow](./src/pages/inventory/CatalogWorkflow.tsx#L54) qua [CatalogRecipesPage](./src/pages/production/CatalogRecipesPage.tsx#L91) |
| `POST /catalog/requirements` | [CatalogRecipesPage](./src/pages/production/CatalogRecipesPage.tsx#L218) |
| `GET /catalog/branches/:branchId/menu-locks` | [inventory-api](./src/pages/inventory/inventory-api.ts#L324) |
| `POST /catalog/branches/:branchId/menu-locks` | [inventory-api](./src/pages/inventory/inventory-api.ts#L326) |
| `POST /catalog/menu-locks/:lockId/release` | [inventory-api](./src/pages/inventory/inventory-api.ts#L328) |

### [inventory](./.temp/MilktyWay-BE/src/modules/inventory/http/inventory.routes.ts)

| Method và path | Nơi FE gọi hoặc việc còn thiếu |
|---|---|
| `GET /inventory/units` | [inventory-api](./src/pages/inventory/inventory-api.ts#L201) |
| `GET /inventory/items` | [inventory-api](./src/pages/inventory/inventory-api.ts#L203) |
| `GET /inventory/items/:id` | [inventory-api](./src/pages/inventory/inventory-api.ts#L206) |
| `POST /inventory/items` | [inventory-api](./src/pages/inventory/inventory-api.ts#L208) |
| `PATCH /inventory/items/:id` | [inventory-api](./src/pages/inventory/inventory-api.ts#L223) |

### [order](./.temp/MilktyWay-BE/src/modules/order/http/order.routes.ts)

| Method và path | Nơi FE gọi hoặc việc còn thiếu |
|---|---|
| `POST /orders/quote` | [pos-order-api](./src/pages/sales/pos-order-api.ts#L84) · Báo giá tại quầy |
| `POST /pos/orders` | [pos-order-api](./src/pages/sales/pos-order-api.ts#L107) |
| `GET /orders` | [order-api](./src/pages/sales/order-api.ts#L104) |
| `GET /orders/counts` | [order-api](./src/pages/sales/order-api.ts#L123) |
| `GET /orders/:idOrCode` | [order-api](./src/pages/sales/order-api.ts#L114) |
| `POST /orders/:orderId/accept` | [order-api](./src/pages/sales/order-api.ts#L127) |
| `POST /orders/:orderId/reject` | [order-api](./src/pages/sales/order-api.ts#L129) |
| `POST /orders/:orderId/progress` | [order-api](./src/pages/sales/order-api.ts#L132) |
| `POST /orders/:orderId/cancel` | [order-api](./src/pages/sales/order-api.ts#L135) |
| `GET /kitchen/queue` | [preparation-api](./src/pages/sales/preparation-api.ts#L42) |
| `GET /order-cancel-requests` | [order-api](./src/pages/sales/order-api.ts#L137) |
| `POST /order-cancel-requests/:requestId/approve` | [order-api](./src/pages/sales/order-api.ts#L139) |
| `POST /order-cancel-requests/:requestId/reject` | [order-api](./src/pages/sales/order-api.ts#L139) |

### [payment](./.temp/MilktyWay-BE/src/modules/payment/http/payment.routes.ts)

| Method và path | Nơi FE gọi hoặc việc còn thiếu |
|---|---|
| `POST /orders/:orderId/payments` | [payment-api](./src/pages/sales/payment-api.ts#L96) |
| `GET /orders/:orderId/payments` | [payment-api](./src/pages/sales/payment-api.ts#L49) |
| `GET /payments/:paymentId` | [payment-api](./src/pages/sales/payment-api.ts#L56) |
| `POST /payments/:paymentId/confirm` | [payment-api](./src/pages/sales/payment-api.ts#L60) |
| `POST /payments/:paymentId/verify` | [payment-api](./src/pages/sales/payment-api.ts#L60) |
| `POST /payments/:paymentId/cancel` | [payment-api](./src/pages/sales/payment-api.ts#L57) |
| `POST /payments/:paymentId/refunds` | [payment-api](./src/pages/sales/payment-api.ts#L66) |
| `GET /cash-shifts/:shiftId/reconciliation` | [payment-api](./src/pages/sales/payment-api.ts#L47) |

### [promotion](./.temp/MilktyWay-BE/src/modules/promotion/http/promotion.routes.ts)

| Method và path | Nơi FE gọi hoặc việc còn thiếu |
|---|---|
| `GET /promotions/available` | [promotions-api](./src/pages/sales/promotions-api.ts#L51) · Gợi ý mã tại POS |
| `POST /promotions/branch-scope` | [promotions-api](./src/pages/sales/promotions-api.ts#L91) |
| `GET /promotions` | [promotions-api](./src/pages/sales/promotions-api.ts#L47) |
| `POST /promotions` | [promotions-api](./src/pages/sales/promotions-api.ts#L64) |
| `GET /promotions/:promotionId` | [promotions-api](./src/pages/sales/promotions-api.ts#L48) |
| `PATCH /promotions/:promotionId` | [promotions-api](./src/pages/sales/promotions-api.ts#L77) |
| `DELETE /promotions/:promotionId` | [promotions-api](./src/pages/sales/promotions-api.ts#L55) · Quản trị nháp |
| `POST /promotions/:promotionId/activate` | [promotions-api](./src/pages/sales/promotions-api.ts#L58) |
| `POST /promotions/:promotionId/end` | [PromotionActions](./src/pages/sales/PromotionActions.tsx#L60) |
| `GET /promotions/:promotionId/redemptions` | [PromotionActions](./src/pages/sales/PromotionActions.tsx#L108) |

### [report](./.temp/MilktyWay-BE/src/modules/report/http/report.routes.ts)

| Method và path | Nơi FE gọi hoặc việc còn thiếu |
|---|---|
| `GET /reports/dashboard` | [useDashboardReports](./src/pages/sales/useDashboardReports.ts#L129) |
| `GET /reports/sales` | [SalesReportPage](./src/pages/reports/SalesReportPage.tsx#L23) qua [report-ui](./src/pages/reports/report-ui.tsx#L15) |
| `GET /reports/products` | [SalesReportPage](./src/pages/reports/SalesReportPage.tsx#L26) qua [report-ui](./src/pages/reports/report-ui.tsx#L15) |
| `GET /reports/promotions` | [ProfitLossPage](./src/pages/reports/ProfitLossPage.tsx#L85) qua [report-ui](./src/pages/reports/report-ui.tsx#L15) |
| `GET /reports/customers` | [CustomerReportPage](./src/pages/reports/CustomerReportPage.tsx#L19) qua [report-ui](./src/pages/reports/report-ui.tsx#L15) |
| `GET /reports/profit-loss` | [ProfitLossPage](./src/pages/reports/ProfitLossPage.tsx#L84) qua [report-ui](./src/pages/reports/report-ui.tsx#L15) |
| `GET /reports/export` | [report-api](./src/pages/reports/report-api.ts#L43) |
| `GET /expenses` | [expense-api](./src/pages/expenses/expense-api.ts#L42) |
| `POST /expenses` | [expense-api](./src/pages/expenses/expense-api.ts#L47) |
| `PATCH /expenses/:expenseId` | [expense-api](./src/pages/expenses/expense-api.ts#L46) |
| `DELETE /expenses/:expenseId` | [expense-api](./src/pages/expenses/expense-api.ts#L52) |
| `POST /expenses/:expenseId/approve` | [expense-api](./src/pages/expenses/expense-api.ts#L54) |
| `POST /expenses/:expenseId/reject` | [expense-api](./src/pages/expenses/expense-api.ts#L54) |
| `POST /expenses/:expenseId/void` | [expense-api](./src/pages/expenses/expense-api.ts#L54) |

## 6. Phụ lục 119 API mới tại 287b54f

Mỗi phương thức là một liên kết đến khai báo BE. Đường dẫn đã lược bỏ tiền tố `/api/v1`.

### 3A · Hóa đơn (4)

| Đường dẫn | Phương thức |
|---|---|
| `/invoices` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/order/http/order.routes.ts#L86) |
| `/invoices/:invoiceId` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/order/http/order.routes.ts#L90) |
| `/orders/:orderId/invoice` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/order/http/order.routes.ts#L85) · [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/order/http/order.routes.ts#L84) |

### 3B · Tồn, lô, quy đổi và cảnh báo (20)

| Đường dẫn | Phương thức |
|---|---|
| `/inventory/balances` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/stock.endpoints.ts#L200) |
| `/inventory/convert` | [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/stock.endpoints.ts#L130) |
| `/inventory/lots` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/stock.endpoints.ts#L144) |
| `/inventory/lots/:id` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/stock.endpoints.ts#L157) |
| `/inventory/lots/:id/quality` | [PATCH](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/stock.endpoints.ts#L165) |
| `/inventory/settings` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L614) · [PUT](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L622) |
| `/inventory/shortages` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/inventory-p1.endpoints.ts#L127) · [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/inventory-p1.endpoints.ts#L114) |
| `/inventory/shortages/:id` | [PATCH](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/inventory-p1.endpoints.ts#L140) |
| `/inventory/stock-policy` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/stock.endpoints.ts#L280) · [PUT](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/stock.endpoints.ts#L289) |
| `/inventory/summary` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/stock.endpoints.ts#L213) |
| `/inventory/threshold-mutes` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/stock.endpoints.ts#L36) · [PUT](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/stock.endpoints.ts#L49) |
| `/inventory/unit-conversions` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/stock.endpoints.ts#L101) · [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/stock.endpoints.ts#L109) |
| `/inventory/unit-conversions/:id` | [PATCH](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/stock.endpoints.ts#L120) |
| `/inventory/warehouses` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/stock.endpoints.ts#L93) · [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/stock.endpoints.ts#L67) |

### 4A · Nhà cung cấp, đơn mua, kiểm nhận và hoàn tiền (20)

| Đường dẫn | Phương thức |
|---|---|
| `/inventory/purchase-orders` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L329) · [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L350) |
| `/inventory/purchase-orders/:id` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L342) |
| `/inventory/purchase-orders/:id/cancel` | [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L368) |
| `/inventory/purchase-orders/:id/payments` | [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L378) |
| `/inventory/purchase-orders/:id/place` | [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L360) |
| `/inventory/purchase-orders/:id/receipts` | [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L387) |
| `/inventory/purchase-orders/:id/refunds` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/inventory-p1.endpoints.ts#L225) · [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/inventory-p1.endpoints.ts#L208) |
| `/inventory/receipts` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/stock.endpoints.ts#L187) · [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/stock.endpoints.ts#L175) |
| `/inventory/supplier-returns` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/inventory-p1.endpoints.ts#L161) · [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/inventory-p1.endpoints.ts#L150) |
| `/inventory/supplier-returns/:id` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/inventory-p1.endpoints.ts#L174) |
| `/inventory/supplier-returns/:id/cancel` | [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/inventory-p1.endpoints.ts#L196) |
| `/inventory/supplier-returns/:id/confirm` | [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/inventory-p1.endpoints.ts#L182) |
| `/inventory/suppliers` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L287) · [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L308) |
| `/inventory/suppliers/:id` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L300) · [PATCH](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L319) |

### 4B · Báo cáo kho và mua hàng (4)

| Đường dẫn | Phương thức |
|---|---|
| `/inventory/reports/purchases` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L690) |
| `/inventory/reports/receipts` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/inventory-p1.endpoints.ts#L248) |
| `/inventory/reports/stock` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/inventory-p1.endpoints.ts#L233) |
| `/inventory/reports/suppliers` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/inventory-p1.endpoints.ts#L261) |

### 5A · Sơ chế, kế hoạch và điều chuyển (26)

| Đường dẫn | Phương thức |
|---|---|
| `/inventory/batches` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L398) · [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L419) |
| `/inventory/batches/:id` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L411) |
| `/inventory/batches/:id/cancel` | [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L439) |
| `/inventory/batches/:id/complete` | [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L448) |
| `/inventory/batches/:id/hold` | [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L429) |
| `/inventory/batches/:id/trace` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L219) |
| `/inventory/distribution-history` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L677) |
| `/inventory/distribution-matrix` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L231) |
| `/inventory/fixed-plans` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L554) · [PUT](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L567) |
| `/inventory/plan-overrides` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L576) · [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L589) |
| `/inventory/plan-overrides/:id/expire` | [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L599) |
| `/inventory/plan-overrides/:id/promote` | [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L606) |
| `/inventory/plans` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L514) · [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L527) |
| `/inventory/plans/:id/approve` | [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L544) |
| `/inventory/plans/:id/submit` | [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L536) |
| `/inventory/transfer-destinations` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/stock.endpoints.ts#L59) |
| `/inventory/transfers` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L458) · [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L479) |
| `/inventory/transfers/:id` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L471) |
| `/inventory/transfers/:id/dispatch` | [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L496) |
| `/inventory/transfers/:id/receive` | [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L504) |
| `/inventory/transfers/:id/request-dispatch` | [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L489) |

### 5B · Kiểm kê và đối soát (14)

| Đường dẫn | Phương thức |
|---|---|
| `/inventory/count-sheet` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/stock.endpoints.ts#L78) |
| `/inventory/counts` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/stock.endpoints.ts#L255) · [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/stock.endpoints.ts#L245) |
| `/inventory/counts/:id/approve` | [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/stock.endpoints.ts#L268) |
| `/inventory/issues` | [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/stock.endpoints.ts#L222) |
| `/inventory/movements` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/stock.endpoints.ts#L232) |
| `/inventory/reconciliations` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L631) · [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L652) |
| `/inventory/reconciliations/:id` | [DELETE](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L270) · [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L644) · [PATCH](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L254) |
| `/inventory/reconciliations/:id/approve` | [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L669) |
| `/inventory/reconciliations/:id/submit` | [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L662) |
| `/inventory/reconciliations/:id/withdraw` | [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/inventory/http/workflow.endpoints.ts#L279) |

### 6 · Nhân sự, thông báo và cài đặt (23)

| Đường dẫn | Phương thức |
|---|---|
| `/notifications` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/auth-users/staff-operations/http/operations.endpoints.ts#L165) |
| `/notifications/:id` | [PATCH](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/auth-users/staff-operations/http/operations.endpoints.ts#L175) |
| `/notifications/inbox` | [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/auth-users/staff-operations/http/operations.endpoints.ts#L185) |
| `/settings/general` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/auth-users/staff-operations/http/operations.endpoints.ts#L212) · [PUT](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/auth-users/staff-operations/http/operations.endpoints.ts#L220) |
| `/settings/notifications` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/auth-users/staff-operations/http/operations.endpoints.ts#L212) · [PUT](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/auth-users/staff-operations/http/operations.endpoints.ts#L220) |
| `/settings/sales` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/auth-users/staff-operations/http/operations.endpoints.ts#L212) · [PUT](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/auth-users/staff-operations/http/operations.endpoints.ts#L220) |
| `/staff/shift-changes` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/auth-users/staff-operations/http/operations.endpoints.ts#L133) · [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/auth-users/staff-operations/http/operations.endpoints.ts#L143) |
| `/staff/shift-changes/:id/decision` | [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/auth-users/staff-operations/http/operations.endpoints.ts#L153) |
| `/staff/shift-replacements` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/auth-users/staff-operations/http/operations.endpoints.ts#L123) |
| `/staff/work-shifts` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/auth-users/staff-operations/http/operations.endpoints.ts#L91) · [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/auth-users/staff-operations/http/operations.endpoints.ts#L101) |
| `/staff/work-shifts/:id/cancel` | [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/auth-users/staff-operations/http/operations.endpoints.ts#L111) |
| `/users/:id/profile` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/auth-users/staff-operations/http/operations.endpoints.ts#L44) · [PATCH](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/auth-users/staff-operations/http/operations.endpoints.ts#L52) |
| `/users/me/password` | [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/auth-users/staff-operations/http/operations.endpoints.ts#L64) |
| `/users/me/profile` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/auth-users/staff-operations/http/operations.endpoints.ts#L27) · [PATCH](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/auth-users/staff-operations/http/operations.endpoints.ts#L35) |
| `/users/me/sessions` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/auth-users/staff-operations/http/operations.endpoints.ts#L75) |
| `/users/me/sessions/:id` | [DELETE](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/auth-users/staff-operations/http/operations.endpoints.ts#L83) |

### Tách riêng · Hội viên và khiếu nại dành cho nhân viên (8)

| Đường dẫn | Phương thức |
|---|---|
| `/complaints` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/order/http/order.routes.ts#L87) |
| `/complaints/:complaintId` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/order/http/order.routes.ts#L88) |
| `/complaints/:complaintId/respond` | [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/order/http/order.routes.ts#L89) |
| `/customers` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/promotion/http/promotion.routes.ts#L80) · [POST](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/promotion/http/promotion.routes.ts#L81) |
| `/customers/:customerId` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/promotion/http/promotion.routes.ts#L82) |
| `/customers/:customerId/loyalty-transactions` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/promotion/http/promotion.routes.ts#L83) |
| `/customers/lookup` | [GET](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54facf24f5ceb103f64ac912b2d1f65e79d5/src/modules/promotion/http/promotion.routes.ts#L79) |
