# MilktyWay · Tổng kết tích hợp API FE nội bộ

**Mốc đối chiếu** · FE `THuong` tại `5dfcbee` kèm các thay đổi local sau đợt 7E. BE [`287b54f`](https://github.com/AnnieEvar/MilktyWay-BE/tree/287b54facf24f5ceb103f64ac912b2d1f65e79d5) theo bản Git có sẵn trên máy. Báo cáo bao gồm màn hình của Admin, quản lý chi nhánh, thu ngân và kho. Không bao gồm web customer.

## 1. Kết quả và cách đọc

**230 trong 231 cặp phương thức và đường dẫn thuộc kế hoạch nội bộ đã được nối vào FE.** Cặp còn lại là báo giá một dòng tùy chọn. POS đã báo giá toàn giỏ qua `POST /orders/quote`. Con số 230 thể hiện phạm vi tích hợp theo hồ sơ và mã nguồn, không phải số API đã chạy thành công trên môi trường triển khai.

| Phạm vi | Đã nối / danh mục | Căn cứ |
|---|---:|---|
| Nền tảng đến hết đợt 2 | 119 / 120 | Đối chiếu theo module gọi ở mục 6. Bao gồm Payment, báo cáo, chi phí, danh mục, đơn hàng và POS. |
| Đợt 3A–6 sau bổ sung 7A–7E | 111 / 111 | Lần kiểm tra sau sửa ghi nhận 73 cặp có phản hồi BE local, 38 cặp chỉ có phản hồi giả lập trên Chromium. Mục 7 ghi nguồn cho từng cặp. |
| Riêng 7A–7E | 35 / 35 | Tập con của 111, cả 35 có phản hồi từ BE local. Không cộng thêm vào tổng. |
| Hội viên và khiếu nại dành cho nhân viên | 8 cặp ngoài kế hoạch trên | Đã có route BE, tách riêng ở mục 4. Không tính vào số đã tích hợp. |

Quy ước đếm theo phương thức HTTP + mẫu đường dẫn sau `/api/v1`. Thay đổi ID, tham số lọc hoặc trang không tạo thêm API. Không tính OPTIONS, tài nguyên trang mô phỏng, lời gọi chuẩn bị dữ liệu thử hoặc thao tác chỉ có trên web customer. Bằng chứng một phản hồi thành công chưa bao quát mọi vai trò, trường hợp lỗi và thay đổi trạng thái.

**Tra cứu nhanh** · [Luồng nghiệp vụ](#2-luồng-nghiệp-vụ-đã-tích-hợp) · [Đợt 7](#3-bổ-sung-đợt-7a-đến-7e) · [Giới hạn](#4-giới-hạn-và-phụ-thuộc) · [Chạy và kiểm tra](#5-chạy-và-kiểm-tra) · [120 API nền](#6-danh-mục-120-api-nền) · [111 API mở rộng](#7-đối-chiếu-111-api-mở-rộng)

## 2. Luồng nghiệp vụ đã tích hợp

### Đăng nhập, phân quyền và nhân viên

- [Phiên đăng nhập](src/utils/backend-auth.ts) xử lý đăng nhập, CSRF, làm mới, đọc người dùng hiện tại và đăng xuất. FE giới hạn màn hình và thao tác theo tài khoản, quyền, phạm vi chi nhánh, quầy và kho. BE là nơi quyết định quyền với từng request.
- [Nhân viên](src/pages/users/UsersPage.tsx) và [quản trị nhân sự](src/pages/users/StaffOperationsPage.tsx) hỗ trợ danh sách, thông tin tạo tài khoản, tạo nhân viên, xem và sửa hồ sơ được phép, đổi vai trò hoặc khóa tài khoản, phân công. Thay đổi quyền truy cập của một người khác với sửa chính sách của cả vai trò.
- [Hồ sơ cá nhân](src/pages/auth/ProfilePage.tsx) đọc và cập nhật thông tin, đổi mật khẩu khi đã đăng nhập, xem phiên và thu hồi phiên khác. [Lịch làm việc](src/pages/users/RosterButton.tsx) có tạo, hủy, tra cứu ca, tìm người thay và xử lý yêu cầu đổi ca. Ca nhân sự và ca tiền mặt có trạng thái độc lập.
- Thông báo có danh sách, cập nhật và xử lý hộp thư theo tài khoản. Các màn cấu hình chung, bán hàng, thông báo dùng nhóm `/settings`. Cấu hình kho và thu mua dùng `/inventory/settings`.

### Chi nhánh, sản phẩm, tùy chọn và giá

- [API danh mục](src/pages/inventory/inventory-api.ts) quản lý chi nhánh, vùng giao hàng, danh mục, sản phẩm, size, ảnh, combo, tùy chọn, điều kiện sẵn sàng và trạng thái bán. Khóa món theo chi nhánh dùng menu lock và thao tác release. Tại quầy, menu và giá được lấy theo chi nhánh.
- [Cấu hình sản phẩm](src/pages/inventory/ProductConfiguration.tsx) liên kết tùy chọn với từng món. [Màn tùy chọn](src/pages/inventory/OptionGroupsPage.tsx) tại `/inventory/option-groups` quản lý danh mục dùng chung. Sửa tên hoặc trạng thái ở danh mục có thể ảnh hưởng nhiều món. Gán hoặc gỡ một tùy chọn của riêng món dùng `PUT /catalog/products/:productId/options`.
- Sau khi chọn nhóm, tải giá trị hiện có và dùng ID mà BE trả về. Bảng dưới tóm tắt bốn thao tác ghi đã tích hợp. Danh sách dùng `GET /catalog/option-groups`.

| API | Thao tác | Dữ liệu |
|---|---|---|
| `POST /catalog/option-groups` | **Thêm nhóm**. Ví dụ tạo nhóm **Topping pha chế**. | `code`, `name`, `kind`, `selectionMode`, `sortOrder` tùy chọn. |
| `PATCH /catalog/option-groups/:optionGroupId` | **Sửa nhóm**. Đổi tên, thứ tự hoặc bật/ngừng dùng nhóm. | Chỉ gửi các trường thay đổi trong `name`, `sortOrder`, `isActive`. Mã, loại nhóm và kiểu chọn hiển thị chỉ đọc. |
| `POST /catalog/option-groups/:optionGroupId/values` | **Thêm giá trị** trong một nhóm. Ví dụ thêm **Thạch dừa** vào nhóm đã chọn. | `code`, `name`, `sortOrder` tùy chọn và `recipeFactor` nếu áp dụng cho nhóm đường hoặc đá. |
| `PATCH /catalog/option-values/:optionValueId` | **Sửa giá trị**. Đổi tên, thứ tự, trạng thái hoặc hệ số định lượng nếu áp dụng. | Chỉ gửi các trường thay đổi trong `name`, `sortOrder`, `isActive`, `recipeFactor`. Mã giá trị và nhóm chứa giá trị hiển thị chỉ đọc. |

- [Bảng giá](src/pages/inventory/PriceListsPage.tsx) và [quy trình danh mục](src/pages/inventory/CatalogWorkflow.tsx) hỗ trợ tạo và sửa nháp, gửi duyệt, rút, phê duyệt, từ chối và áp dụng theo quyền. Quản lý giá bán qua bảng giá, không ghi trực tiếp giá hiển thị vào sản phẩm.
- [Công thức](src/pages/production/CatalogRecipesPage.tsx) quản lý phiên bản, thành phần, phê duyệt, áp dụng và tính nhu cầu nguyên liệu. Màn chi tiết và lịch sử dùng [bộ chuyển đổi dữ liệu](src/pages/inventory/useOriginalCatalog.ts). Giữ nguyên ID nghiệp vụ khi hiển thị tên người duyệt.

### POS, đơn hàng, KDS và ca quầy

- [POS](src/pages/sales/PosTerminalPage.tsx) lấy menu, chi tiết món và cấu hình lựa chọn. [Báo giá và tạo đơn](src/pages/sales/pos-order-api.ts) gửi cả giỏ, biến thể, tùy chọn, kênh, thông tin hội viên và mã khuyến mãi. BE kiểm tra giá và điều kiện bán trước khi chốt. FE phân biệt yêu cầu chưa có phản hồi với giao dịch đang chờ thanh toán.
- [Danh sách đơn](src/pages/sales/SalesListPage.tsx) lọc, phân trang và đếm theo phạm vi được phép. [Chi tiết đơn](src/pages/sales/SalesOrderDetails.tsx) dùng trạng thái hiện tại để mở tiếp nhận, từ chối, chuyển bước, giao hàng và hủy. Yêu cầu hủy có danh sách, duyệt và từ chối riêng.
- [Hàng đợi pha chế](src/pages/sales/PreparationQueuePage.tsx) đọc `GET /kitchen/queue`, cập nhật tiến độ qua luồng đơn, xem món, tùy chọn và công thức. Bộ lọc và kiểu hiển thị không phải API độc lập.
- [Ca quầy](src/pages/sales/ShiftsPage.tsx) đọc quầy, ca, mở, đóng, tổng kết và đối soát giao dịch theo quyền. Nhãn ngắn của ca chỉ dùng để hiển thị. ID đầy đủ vẫn đi vào request. Không đồng nhất việc đóng ca với biên bản hai bên ký.

### Thanh toán, hóa đơn và trả hàng bán

[Payment API](src/pages/sales/payment-api.ts) có 8 cặp phương thức và đường dẫn. [Popup Thanh toán](src/pages/sales/PaymentDialog.tsx) dùng lại ở quầy, chi tiết đơn, Bill và tra cứu trả hàng.

| Luồng | Kết quả đã nối |
|---|---|
| Thu tiền | Tạo và đọc danh sách giao dịch theo đơn, đọc một giao dịch, xác nhận, xác minh hoặc hủy tùy trạng thái và quyền. Phân biệt hủy một lần thanh toán với hủy đơn. |
| Giao dịch chờ | Chuyển khoản và thẻ trong môi trường thử dùng Payment mô phỏng. Theo dõi giao dịch khi popup chờ đang mở. Có thể tiếp tục thanh toán hoặc để đơn đã tạo chờ để bán đơn khác. |
| Tránh ghi lặp | Giữ yêu cầu chờ trong phiên tab theo nhân viên và quầy. Khi mất phản hồi, đối chiếu trạng thái và dùng lại khóa của yêu cầu cũ. Không tạo lần thu hay hoàn mới chỉ vì timeout. |
| Hoàn tiền | Tính phần còn hoàn theo từng giao dịch, nhập số tiền và lý do, tải lại sau xử lý. Nút hoàn gắn đúng giao dịch khi lịch sử có nhiều khoản thu. |
| Đối soát | Lấy dữ liệu thanh toán theo ca qua `GET /cash-shifts/:shiftId/reconciliation`. Tách số tiền dự kiến với số thực đếm và số liệu kiểm kê hàng hóa. |
| Hóa đơn | [Invoice API](src/pages/invoices/invoice-api.ts) tra cứu, phát hành theo đơn, liệt kê và xem chi tiết chứng từ. Phân biệt Bill xem trước, hóa đơn BE đã phát hành và lịch sử trên máy. |
| Trả hàng bán | [Tra cứu đơn](src/pages/sales/OrderLookup.tsx) mở lịch sử và hoàn tiền theo quyền. Phiếu cũ ở `?history=1` chỉ để tham khảo. Chưa xử lý đổi trả theo dòng hay tự nhập lại kho. |

### Khuyến mãi, báo cáo và chi phí

- [Khuyến mãi](src/pages/sales/PromotionsPage.tsx) có danh sách, chi tiết, tạo, sửa, xóa nháp, kích hoạt, kết thúc và lịch sử sử dụng. Áp dụng theo phạm vi chi nhánh. Tại POS lấy gợi ý và báo giá lại khi đổi giỏ hoặc mã. Phân biệt ưu đãi do BE tính với phần nội dung ghi chú lưu trong trình duyệt.
- [Dashboard](src/pages/sales/DashboardPage.tsx) tổng hợp theo chi nhánh và thời gian, so sánh kỳ, biểu đồ, lượng khách, món bán chạy và cảnh báo tồn. Báo cáo bán hàng, sản phẩm, hội viên, khuyến mãi, lãi lỗ và xuất CSV dùng [report-api](src/pages/reports/report-api.ts). Báo cáo hội viên tổng hợp không thay thế danh bạ hay lịch sử điểm cá nhân.
- [Chi phí](src/pages/expenses/ExpensesPage.tsx) tải danh sách theo từ khóa, chi nhánh, ngày, danh mục và trạng thái. Phân trang theo tổng từ BE. Thống kê lấy từ `meta.summary` của toàn bộ bộ lọc. Menu từng dòng giữ quyền sửa, xóa, duyệt, từ chối và hủy phiếu. P&L chỉ tính khoản đã duyệt. Chứng từ chi mới lưu tên tệp.

### Kho, mua hàng, sản xuất và đối soát

| Đợt | Phần đã tích hợp | Nơi kiểm tra |
|---|---|---|
| 3A | Bốn API hóa đơn theo đơn và theo ID, bao gồm phát hành bổ sung ở 7B | [Chi tiết hóa đơn](src/pages/invoices/InvoiceDetailsPage.tsx) |
| 3B | Kho, nguyên liệu, đơn vị, quy đổi, lô, chất lượng, tồn, sổ biến động, mức tồn, tạm ẩn cảnh báo, báo thiếu và xuất dùng | [Kho](src/pages/inventory/stock-api.ts) · [Nguyên liệu](src/pages/inventory/IngredientsPage.tsx) · [Quy đổi](src/pages/inventory/UnitsPage.tsx) |
| 4A | Nhà cung cấp, đơn mua và dòng hàng, đặt hoặc hủy, thanh toán, nhận hàng, phiếu nhập trực tiếp, trả nhà cung cấp và ghi nhận hoàn tiền | [Nhà cung cấp](src/pages/suppliers/SuppliersPage.tsx) · [Chi tiết mua](src/pages/purchases/PurchaseDetails.tsx) · [Nhập hàng](src/pages/purchases/ReceiptsPage.tsx) |
| 4B | Báo cáo mua hàng, tiếp nhận, nhà cung cấp và nhập xuất tồn theo kỳ | [Báo cáo mua](src/pages/reports/PurchaseReportPage.tsx) · [Tồn kho](src/pages/reports/InventoryReportPage.tsx) |
| 5A | Mẻ sản xuất, giữ, hoàn thành, hủy, truy vết lô đầu vào và đầu ra. Ma trận phân phối, kế hoạch cố định, ngoại lệ, kế hoạch ca, gửi và duyệt, điều chuyển, yêu cầu xuất, giao, nhận và lịch sử | [Mẻ](src/pages/production/batch-api.ts) · [Kế hoạch](src/pages/distribution/planning-api.ts) · [Điều chuyển](src/pages/purchases/StockTransfersPage.tsx) |
| 5B | Phiếu đếm, duyệt số đếm, đối soát, tạo và sửa nháp, gửi, rút, duyệt, theo dõi biến động và xuất kho | [Kiểm kê](src/pages/inventory/count-api.ts) · [Đối soát](src/pages/stores/ShiftReconciliationPage.tsx) |
| 6 | Hồ sơ, phiên, ca nhân sự, đổi ca, thông báo và cài đặt như mô tả ở đầu mục 2 | [Lịch ca](src/pages/users/roster-api.ts) · [Hồ sơ](src/pages/auth/ProfilePage.tsx) |

Các chứng từ có phiên bản phải dùng phiên bản BE trả về. Khi gặp xung đột, tải lại và đối chiếu trước khi lưu tiếp. Tồn theo kho, theo lô, số đếm và số liệu kỳ có phạm vi khác nhau. Trả nhà cung cấp không dùng API hoàn tiền của đơn bán.

## 3. Bổ sung đợt 7A đến 7E

Đợt 7 hoàn thiện các thao tác trên giao diện còn thiếu sau khi ghép code API và giao diện PageFilter. Mã A1–E7 ở mục 7 cho biết chính xác API, màn hình đã phát request và nguồn phản hồi.

| Đợt | Số cặp | Thao tác đã mở |
|---|---:|---|
| 7A | 5 | Đọc chính sách tồn, hồ sơ nhân viên, chi tiết đơn mua, lịch sử hoàn tiền và phiếu trả nhà cung cấp. |
| 7B | 8 | Phát hành hóa đơn, lưu chính sách tồn, cập nhật quy đổi và nhà cung cấp, hủy mẻ, rút đối soát, sửa hồ sơ nhân viên và thu hồi phiên khác. |
| 7C | 8 | Thử quy đổi, cập nhật QC lô, xử lý báo thiếu, tạo kho, nhập không theo đơn, báo cáo tồn kỳ, xem biến động và xuất dùng hoặc hao hụt. |
| 7D | 7 | Hủy đơn mua, ghi thanh toán, lập, xem, hủy và xác nhận phiếu trả nhà cung cấp, ghi hoàn tiền mua hàng. |
| 7E | 7 | Tra cứu, tạo và hủy lịch làm việc, xem yêu cầu đổi ca, tìm người thay, gửi và quyết định yêu cầu. |

**Hoàn thiện sau tích hợp.** FE hiển thị tên nhân viên theo phiên hoặc danh sách được phép đọc. Khi thiếu tên, không gán người duyệt giả. Đã chỉnh bố cục KDS, 19 trường hợp bộ lọc và 8 vị trí popup, nhóm nút theo giao dịch, phân trang và menu thao tác Chi phí, tiêu đề Thao tác của Sản phẩm, khoảng cách Dashboard, bảng Top 5 bán hàng và ô ghi chú kiểm kê. Các thay đổi trình bày này không tăng số API.

## 4. Giới hạn và phụ thuộc

| Khu vực | Hiện trạng và việc còn lại |
|---|---|
| POS | Giữ giỏ chưa chốt, tìm và khôi phục đơn giữ chưa nối. Mã lưu giỏ thử trước đây dùng mô hình dữ liệu khác. Thanh toán chờ đã tạo đơn là luồng riêng. Giảm thủ công, VAT và ngăn kéo vật lý cần chốt quy tắc hoặc thiết bị. |
| Nhân sự | Ma trận quyền hiện chỉ phản ánh quy tắc cố định. Chưa cho lưu chính sách toàn vai trò. Quên mật khẩu khi chưa đăng nhập, avatar và logo còn cần hợp đồng phù hợp. Không mở đăng ký nhân viên tự do. |
| Thu ngân và chứng từ | Chưa có luồng đầy đủ cho tạm ngưng quầy, hai người ký bàn giao, đổi trả theo dòng, nhập lại hàng bán, công nợ, gửi hóa đơn điện tử và in phiếu pha qua thiết bị. |
| Danh mục và kho | Thay nguyên liệu hàng loạt, ưu tiên công thức, chứng nhận lô bằng tệp và một số chỉ số giá vốn cần thêm dữ liệu hoặc quy trình. |
| Báo cáo và ưu đãi | Doanh thu, lợi nhuận theo đúng bộ lọc danh sách đơn, quà SKU riêng và đồng bộ phần quy định viết tay còn phụ thuộc hợp đồng. Không cộng dữ liệu một trang thành tổng hệ thống. |

Các đề xuất gửi BE nằm trong tài liệu riêng `API_CAN_BE_BO_SUNG.md`. Những đường dẫn đề xuất chưa được tính là API đang chạy.

**Tám route BE có sẵn tách khỏi phạm vi 111** · Đây là nghiệp vụ của nhân viên, không bao gồm web customer. Không yêu cầu BE tạo lại. Chưa ghi nhận tích hợp trong danh sách nghiệm thu nội bộ ở báo cáo này.

| Nghiệp vụ | API |
|---|---|
| Tra cứu tại quầy, danh bạ và lịch sử điểm | `GET /customers/lookup`, `GET /customers`, `POST /customers`, `GET /customers/:customerId`, `GET /customers/:customerId/loyalty-transactions` |
| Tiếp nhận và trả lời khiếu nại | `GET /complaints`, `GET /complaints/:complaintId`, `POST /complaints/:complaintId/respond` |

## 5. Chạy và kiểm tra

### Chạy FE local

Cần Node.js, các gói trong `package-lock.json`, BE đã cấu hình cơ sở dữ liệu và tài khoản thử có quyền phù hợp. Cài bằng `npm ci` khi khởi tạo môi trường mới. Ví dụ PowerShell khi BE chạy cổng 3000 và FE chạy cổng 1800.

```powershell
$env:VITE_API_BASE_URL = "http://localhost:3000/api/v1"
npm run dev -- --port 1800
```

Mở [đăng nhập](http://localhost:1800/login). Cấu hình đúng origin FE ở BE. Không ghi thông tin đăng nhập hoặc khóa bí mật vào báo cáo.

- Để thử QR, BE cần migration Payment và quyền truy cập bảng hoàn tiền. Dùng `PAYMENT_MOCK_ENABLED=true` trong môi trường thử, đặt `PAYMENT_PUBLIC_URL` theo origin BE mà thiết bị quét truy cập được. FE kiểm tra tài nguyên mô phỏng hoặc đọc `VITE_PAYMENT_MOCK_ENABLED` nếu được đặt. Đây không phải xác nhận thanh toán tiền thật.
- Khi thử dữ liệu kho hoặc ca, cần chi nhánh, quầy, kho và phân công hợp lệ. Chỉ chạy kịch bản tạo, duyệt, hủy, hoàn hoặc điều chỉnh tồn trên dữ liệu thử riêng.
- Đường vào thường dùng gồm `/sales/pos`, `/sales`, `/sales/preparation`, `/sales/shifts`, `/sales/returns`, `/invoices`, `/invoices?issued=1`, `/inventory/option-groups`, `/users`, `/reports/sales-report` và `/expenses`. Mục 7 liệt kê thêm các trang đã phát request.

### Kiểm thử hồi quy

```powershell
npm run build:react
$tests = @(
  'auth-matrix', 'staff-operations', 'cash-shifts', 'pos-checkout',
  'payment-api', 'sales-returns', 'promotions', 'promotion-inventory-api',
  'report-api', 'inventory-report-api', 'stock-api', 'purchase-api',
  'workflow-api', 'count-api'
)
foreach ($test in $tests) {
  node "scripts/$test.test.mjs"
  if ($LASTEXITCODE -ne 0) { throw "Test failed $test" }
}
```

Các bài test có dùng dữ liệu mô phỏng hoặc mã hỗ trợ cũ. Đặc biệt, kiểm thử lưu giỏ trong `pos-checkout.test.mjs` không chứng minh màn POS hiện tại giữ đơn được. Khi nghiệm thu cần kiểm tra trên trình duyệt với đúng tài khoản, mã HTTP, nội dung phản hồi và trạng thái sau khi tải lại.

| Kiểm tra trên trình duyệt | Kết quả cần có |
|---|---|
| Đổi tài khoản và chi nhánh | Phạm vi được cập nhật, dữ liệu cũ không hiển thị chéo, API ngoài quyền bị từ chối. |
| Hai lần bấm hoặc mất kết nối khi thanh toán | Không tạo trùng đơn, giao dịch hay khoản hoàn. Đối chiếu lịch sử và khóa chống lặp. |
| Nhận hàng, điều chuyển, kiểm kê | Khớp đơn vị, số lượng, lô, FEFO, tồn và sổ biến động. Không áp dụng lại chứng từ đã chốt. |
| Báo cáo và xuất tệp | Cùng kỳ, múi giờ, bộ lọc, quyền và phạm vi. Tách tiền hoàn khỏi doanh thu gộp. |
| Lỗi và tranh chấp cập nhật | Kiểm tra dữ liệu rỗng, quyền bị thu hồi, bản ghi bị xóa, phiên bản cũ và dữ liệu không hợp lệ. |
| Giao diện | Kiểm tra bộ lọc, menu hành động, popup, phân trang và bàn phím ở kích thước điện thoại và desktop. |

## 6. Danh mục 120 API nền

Danh mục đối chiếu đến hết đợt 2. Cột tệp chỉ nơi tra mã gọi, không phải nhật ký HTTP. Riêng `POST /catalog/price-quotes` là tùy chọn chưa nối.


### auth-users

| Phương thức và đường dẫn | Mã FE hoặc trạng thái |
|---|---|
| `POST /auth/login` | [backend-auth](./src/utils/backend-auth.ts) |
| `POST /auth/refresh` | [backend-auth](./src/utils/backend-auth.ts) |
| `GET /auth/csrf` | [backend-auth](./src/utils/backend-auth.ts) |
| `POST /auth/logout` | [backend-auth](./src/utils/backend-auth.ts) |
| `GET /auth/me` | [backend-auth](./src/utils/backend-auth.ts) |
| `GET /users` | [listStaff](./src/pages/shared/operations-api.ts) |
| `POST /users` | [UsersPage](./src/pages/users/UsersPage.tsx) |
| `GET /users/creation-options` | [UsersPage](./src/pages/users/UsersPage.tsx) |
| `PATCH /users/:id/access` | [StaffOperationsPage](./src/pages/users/StaffOperationsPage.tsx) |
| `POST /staff-assignments` | [StaffOperationsPage](./src/pages/users/StaffOperationsPage.tsx) |

### branch

| Phương thức và đường dẫn | Mã FE hoặc trạng thái |
|---|---|
| `GET /branches` | [inventory-api](./src/pages/inventory/inventory-api.ts) |
| `POST /branches` | [inventory-api](./src/pages/inventory/inventory-api.ts) |
| `PATCH /branches/:id` | [inventory-api](./src/pages/inventory/inventory-api.ts) |
| `PUT /branches/:id/delivery-zones` | [inventory-api](./src/pages/inventory/inventory-api.ts) |
| `GET /pos-terminals` | [operations-api](./src/pages/shared/operations-api.ts) |
| `POST /pos-terminals` | [CashOperationsPage](./src/pages/sales/CashOperationsPage.tsx) |
| `GET /cash-shifts` | [CashOperationsPage](./src/pages/sales/CashOperationsPage.tsx) |
| `POST /cash-shifts/open` | [CashOperationsPage](./src/pages/sales/CashOperationsPage.tsx) |
| `POST /cash-shifts/:id/close` | [CashOperationsPage](./src/pages/sales/CashOperationsPage.tsx) |
| `GET /cash-shifts/:id/summary` | [CashOperationsPage](./src/pages/sales/CashOperationsPage.tsx) |

### catalog

| Phương thức và đường dẫn | Mã FE hoặc trạng thái |
|---|---|
| `GET /catalog/menu` | [pos-catalog-api](./src/pages/sales/pos-catalog-api.ts) |
| `GET /catalog/menu/products/:productId` | [pos-catalog-api](./src/pages/sales/pos-catalog-api.ts) |
| `POST /catalog/price-quotes` | **Tùy chọn** · Báo giá từng dòng tại POS |
| `GET /catalog/categories` | [inventory-api](./src/pages/inventory/inventory-api.ts) |
| `POST /catalog/categories` | [inventory-api](./src/pages/inventory/inventory-api.ts) |
| `PATCH /catalog/categories/:categoryId` | [inventory-api](./src/pages/inventory/inventory-api.ts) |
| `GET /catalog/products` | [inventory-api](./src/pages/inventory/inventory-api.ts) |
| `POST /catalog/products` | [inventory-api](./src/pages/inventory/inventory-api.ts) |
| `GET /catalog/products/:productId` | [inventory-api](./src/pages/inventory/inventory-api.ts) |
| `PATCH /catalog/products/:productId` | [inventory-api](./src/pages/inventory/inventory-api.ts) |
| `DELETE /catalog/products/:productId` | [inventory-api](./src/pages/inventory/inventory-api.ts) |
| `GET /catalog/products/:productId/readiness` | [inventory-api](./src/pages/inventory/inventory-api.ts) |
| `POST /catalog/products/:productId/activate` | [inventory-api](./src/pages/inventory/inventory-api.ts) |
| `POST /catalog/products/:productId/deactivate` | [inventory-api](./src/pages/inventory/inventory-api.ts) |
| `POST /catalog/products/:productId/variants` | [inventory-api](./src/pages/inventory/inventory-api.ts) |
| `PATCH /catalog/variants/:variantId` | [inventory-api](./src/pages/inventory/inventory-api.ts) |
| `PUT /catalog/products/:productId/options` | [inventory-api](./src/pages/inventory/inventory-api.ts) |
| `PUT /catalog/products/:productId/combo-items` | [inventory-api](./src/pages/inventory/inventory-api.ts) |
| `PUT /catalog/products/:productId/image` | [inventory-api](./src/pages/inventory/inventory-api.ts) |
| `DELETE /catalog/products/:productId/image` | [inventory-api](./src/pages/inventory/inventory-api.ts) |
| `GET /catalog/option-groups` | [inventory-api](./src/pages/inventory/inventory-api.ts) |
| `POST /catalog/option-groups` | [inventory-api](./src/pages/inventory/inventory-api.ts) |
| `PATCH /catalog/option-groups/:optionGroupId` | [inventory-api](./src/pages/inventory/inventory-api.ts) |
| `POST /catalog/option-groups/:optionGroupId/values` | [inventory-api](./src/pages/inventory/inventory-api.ts) |
| `PATCH /catalog/option-values/:optionValueId` | [inventory-api](./src/pages/inventory/inventory-api.ts) |
| `GET /catalog/price-lists` | [catalog-workflow-api](./src/pages/inventory/catalog-workflow-api.ts) |
| `POST /catalog/price-lists` | [PriceListsPage](./src/pages/inventory/PriceListsPage.tsx) |
| `GET /catalog/price-lists/:priceListId` | [catalog-workflow-api](./src/pages/inventory/catalog-workflow-api.ts) |
| `PATCH /catalog/price-lists/:priceListId` | [PriceListsPage](./src/pages/inventory/PriceListsPage.tsx) |
| `DELETE /catalog/price-lists/:priceListId` | [CatalogWorkflow](./src/pages/inventory/CatalogWorkflow.tsx) qua [PriceListsPage](./src/pages/inventory/PriceListsPage.tsx) |
| `POST /catalog/price-lists/:priceListId/submit` | [CatalogWorkflow](./src/pages/inventory/CatalogWorkflow.tsx) qua [PriceListsPage](./src/pages/inventory/PriceListsPage.tsx) |
| `POST /catalog/price-lists/:priceListId/withdraw` | [CatalogWorkflow](./src/pages/inventory/CatalogWorkflow.tsx) qua [PriceListsPage](./src/pages/inventory/PriceListsPage.tsx) |
| `POST /catalog/price-lists/:priceListId/approve` | [CatalogWorkflow](./src/pages/inventory/CatalogWorkflow.tsx) qua [PriceListsPage](./src/pages/inventory/PriceListsPage.tsx) |
| `POST /catalog/price-lists/:priceListId/reject` | [CatalogWorkflow](./src/pages/inventory/CatalogWorkflow.tsx) qua [PriceListsPage](./src/pages/inventory/PriceListsPage.tsx) |
| `POST /catalog/price-lists/:priceListId/apply` | [CatalogWorkflow](./src/pages/inventory/CatalogWorkflow.tsx) qua [PriceListsPage](./src/pages/inventory/PriceListsPage.tsx) |
| `GET /catalog/prices` | [PriceListsPage](./src/pages/inventory/PriceListsPage.tsx) |
| `GET /catalog/recipes` | [catalog-workflow-api](./src/pages/inventory/catalog-workflow-api.ts) |
| `POST /catalog/recipes` | [CatalogRecipesPage](./src/pages/production/CatalogRecipesPage.tsx) |
| `GET /catalog/recipes/:recipeId` | [catalog-workflow-api](./src/pages/inventory/catalog-workflow-api.ts) |
| `PATCH /catalog/recipes/:recipeId` | [CatalogRecipesPage](./src/pages/production/CatalogRecipesPage.tsx) |
| `DELETE /catalog/recipes/:recipeId` | [CatalogWorkflow](./src/pages/inventory/CatalogWorkflow.tsx) qua [CatalogRecipesPage](./src/pages/production/CatalogRecipesPage.tsx) |
| `POST /catalog/recipes/:recipeId/submit` | [CatalogWorkflow](./src/pages/inventory/CatalogWorkflow.tsx) qua [CatalogRecipesPage](./src/pages/production/CatalogRecipesPage.tsx) |
| `POST /catalog/recipes/:recipeId/withdraw` | [CatalogWorkflow](./src/pages/inventory/CatalogWorkflow.tsx) qua [CatalogRecipesPage](./src/pages/production/CatalogRecipesPage.tsx) |
| `POST /catalog/recipes/:recipeId/approve` | [CatalogWorkflow](./src/pages/inventory/CatalogWorkflow.tsx) qua [CatalogRecipesPage](./src/pages/production/CatalogRecipesPage.tsx) |
| `POST /catalog/recipes/:recipeId/reject` | [CatalogWorkflow](./src/pages/inventory/CatalogWorkflow.tsx) qua [CatalogRecipesPage](./src/pages/production/CatalogRecipesPage.tsx) |
| `POST /catalog/recipes/:recipeId/apply` | [CatalogWorkflow](./src/pages/inventory/CatalogWorkflow.tsx) qua [CatalogRecipesPage](./src/pages/production/CatalogRecipesPage.tsx) |
| `POST /catalog/requirements` | [CatalogRecipesPage](./src/pages/production/CatalogRecipesPage.tsx) |
| `GET /catalog/branches/:branchId/menu-locks` | [inventory-api](./src/pages/inventory/inventory-api.ts) |
| `POST /catalog/branches/:branchId/menu-locks` | [inventory-api](./src/pages/inventory/inventory-api.ts) |
| `POST /catalog/menu-locks/:lockId/release` | [inventory-api](./src/pages/inventory/inventory-api.ts) |

### inventory

| Phương thức và đường dẫn | Mã FE hoặc trạng thái |
|---|---|
| `GET /inventory/units` | [inventory-api](./src/pages/inventory/inventory-api.ts) |
| `GET /inventory/items` | [inventory-api](./src/pages/inventory/inventory-api.ts) |
| `GET /inventory/items/:id` | [inventory-api](./src/pages/inventory/inventory-api.ts) |
| `POST /inventory/items` | [inventory-api](./src/pages/inventory/inventory-api.ts) |
| `PATCH /inventory/items/:id` | [inventory-api](./src/pages/inventory/inventory-api.ts) |

### order

| Phương thức và đường dẫn | Mã FE hoặc trạng thái |
|---|---|
| `POST /orders/quote` | [pos-order-api](./src/pages/sales/pos-order-api.ts) · Báo giá tại quầy |
| `POST /pos/orders` | [pos-order-api](./src/pages/sales/pos-order-api.ts) |
| `GET /orders` | [order-api](./src/pages/sales/order-api.ts) |
| `GET /orders/counts` | [order-api](./src/pages/sales/order-api.ts) |
| `GET /orders/:idOrCode` | [order-api](./src/pages/sales/order-api.ts) |
| `POST /orders/:orderId/accept` | [order-api](./src/pages/sales/order-api.ts) |
| `POST /orders/:orderId/reject` | [order-api](./src/pages/sales/order-api.ts) |
| `POST /orders/:orderId/progress` | [order-api](./src/pages/sales/order-api.ts) |
| `POST /orders/:orderId/cancel` | [order-api](./src/pages/sales/order-api.ts) |
| `GET /kitchen/queue` | [preparation-api](./src/pages/sales/preparation-api.ts) |
| `GET /order-cancel-requests` | [order-api](./src/pages/sales/order-api.ts) |
| `POST /order-cancel-requests/:requestId/approve` | [order-api](./src/pages/sales/order-api.ts) |
| `POST /order-cancel-requests/:requestId/reject` | [order-api](./src/pages/sales/order-api.ts) |

### payment

| Phương thức và đường dẫn | Mã FE hoặc trạng thái |
|---|---|
| `POST /orders/:orderId/payments` | [payment-api](./src/pages/sales/payment-api.ts) |
| `GET /orders/:orderId/payments` | [payment-api](./src/pages/sales/payment-api.ts) |
| `GET /payments/:paymentId` | [payment-api](./src/pages/sales/payment-api.ts) |
| `POST /payments/:paymentId/confirm` | [payment-api](./src/pages/sales/payment-api.ts) |
| `POST /payments/:paymentId/verify` | [payment-api](./src/pages/sales/payment-api.ts) |
| `POST /payments/:paymentId/cancel` | [payment-api](./src/pages/sales/payment-api.ts) |
| `POST /payments/:paymentId/refunds` | [payment-api](./src/pages/sales/payment-api.ts) |
| `GET /cash-shifts/:shiftId/reconciliation` | [payment-api](./src/pages/sales/payment-api.ts) |

### promotion

| Phương thức và đường dẫn | Mã FE hoặc trạng thái |
|---|---|
| `GET /promotions/available` | [promotions-api](./src/pages/sales/promotions-api.ts) · Gợi ý mã tại POS |
| `POST /promotions/branch-scope` | [promotions-api](./src/pages/sales/promotions-api.ts) |
| `GET /promotions` | [promotions-api](./src/pages/sales/promotions-api.ts) |
| `POST /promotions` | [promotions-api](./src/pages/sales/promotions-api.ts) |
| `GET /promotions/:promotionId` | [promotions-api](./src/pages/sales/promotions-api.ts) |
| `PATCH /promotions/:promotionId` | [promotions-api](./src/pages/sales/promotions-api.ts) |
| `DELETE /promotions/:promotionId` | [promotions-api](./src/pages/sales/promotions-api.ts) · Quản trị nháp |
| `POST /promotions/:promotionId/activate` | [promotions-api](./src/pages/sales/promotions-api.ts) |
| `POST /promotions/:promotionId/end` | [PromotionActions](./src/pages/sales/PromotionActions.tsx) |
| `GET /promotions/:promotionId/redemptions` | [PromotionActions](./src/pages/sales/PromotionActions.tsx) |

### report

| Phương thức và đường dẫn | Mã FE hoặc trạng thái |
|---|---|
| `GET /reports/dashboard` | [useDashboardReports](./src/pages/sales/useDashboardReports.ts) |
| `GET /reports/sales` | [SalesReportPage](./src/pages/reports/SalesReportPage.tsx) qua [report-ui](./src/pages/reports/report-ui.tsx) |
| `GET /reports/products` | [SalesReportPage](./src/pages/reports/SalesReportPage.tsx) qua [report-ui](./src/pages/reports/report-ui.tsx) |
| `GET /reports/promotions` | [ProfitLossPage](./src/pages/reports/ProfitLossPage.tsx) qua [report-ui](./src/pages/reports/report-ui.tsx) |
| `GET /reports/customers` | [CustomerReportPage](./src/pages/reports/CustomerReportPage.tsx) qua [report-ui](./src/pages/reports/report-ui.tsx) |
| `GET /reports/profit-loss` | [ProfitLossPage](./src/pages/reports/ProfitLossPage.tsx) qua [report-ui](./src/pages/reports/report-ui.tsx) |
| `GET /reports/export` | [report-api](./src/pages/reports/report-api.ts) |
| `GET /expenses` | [expense-api](./src/pages/expenses/expense-api.ts) |
| `POST /expenses` | [expense-api](./src/pages/expenses/expense-api.ts) |
| `PATCH /expenses/:expenseId` | [expense-api](./src/pages/expenses/expense-api.ts) |
| `DELETE /expenses/:expenseId` | [expense-api](./src/pages/expenses/expense-api.ts) |
| `POST /expenses/:expenseId/approve` | [expense-api](./src/pages/expenses/expense-api.ts) |
| `POST /expenses/:expenseId/reject` | [expense-api](./src/pages/expenses/expense-api.ts) |
| `POST /expenses/:expenseId/void` | [expense-api](./src/pages/expenses/expense-api.ts) |

## 7. Đối chiếu 111 API mở rộng

Nguồn là bảng kiểm thử sau sửa `KIEM_THU_SAU_SUA_111_API.csv` lưu cục bộ. Bảng dưới đây giữ đủ 111 dòng để đọc độc lập với thư mục tạm. Màn hình là một nơi đã phát request, có thể có nhiều nơi dùng chung. Dấu — ở cột đợt 7 chỉ API đã nằm trong luồng trước 7A. “Mô phỏng” là phản hồi do Chromium giả lập trong lần kiểm tra này, chưa đủ để kết luận BE đã xử lý đúng.

| Đợt | Tổng | BE local | Mô phỏng | Trong đợt 7 |
|---|---:|---:|---:|---:|
| 3A | 4 | 4 | 0 | 1 |
| 3B | 20 | 16 | 4 | 7 |
| 4A | 20 | 18 | 2 | 12 |
| 4B | 4 | 4 | 0 | 1 |
| 5A | 26 | 9 | 17 | 1 |
| 5B | 14 | 6 | 8 | 3 |
| 6 | 23 | 16 | 7 | 10 |
| **Tổng** | **111** | **73** | **38** | **35** |

### 3A · Hóa đơn

| Đợt 7 | Phương thức và đường dẫn | Màn FE | Nguồn | HTTP |
|---|---|---|---|---:|
| B1 | `POST /orders/:orderId/invoice` | `/invoices/invoice-details` | BE local | 201 |
| — | `GET /invoices` | `/invoices` | BE local | 200 |
| — | `GET /invoices/:invoiceId` | `/reports/inventory-report` | BE local | 200 |
| — | `GET /orders/:orderId/invoice` | `/invoices/invoice-details` | BE local | 200 |

### 3B · Kho và lô

| Đợt 7 | Phương thức và đường dẫn | Màn FE | Nguồn | HTTP |
|---|---|---|---|---:|
| A1 | `GET /inventory/stock-policy` | `/reports/inventory-report` | BE local | 200 |
| B2 | `PUT /inventory/stock-policy` | `/reports/inventory-report` | BE local | 200 |
| B3 | `PATCH /inventory/unit-conversions/:id` | `/inventory/units` | BE local | 200 |
| C1 | `POST /inventory/convert` | `/inventory/units` | BE local | 200 |
| C2 | `PATCH /inventory/lots/:id/quality` | `/inventory/ingredients` | BE local | 200 |
| C3 | `PATCH /inventory/shortages/:id` | `/distribution/planning` | BE local | 200 |
| C4 | `POST /inventory/warehouses` | `/settings/inventory` | BE local | 201 |
| — | `GET /inventory/balances` | `/dashboard` | BE local | 200 |
| — | `GET /inventory/lots` | `/dashboard` | BE local | 200 |
| — | `GET /inventory/lots/:id` | `/inventory/ingredients` | BE local | 200 |
| — | `GET /inventory/settings` | `/stores/shift-reconciliation` | BE local | 200 |
| — | `GET /inventory/shortages` | `/distribution/planning` | BE local | 200 |
| — | `GET /inventory/summary` | `/inventory/ingredients` | BE local | 200 |
| — | `GET /inventory/threshold-mutes` | `/dashboard` | BE local | 200 |
| — | `GET /inventory/unit-conversions` | `/inventory/units` | BE local | 200 |
| — | `GET /inventory/warehouses` | `/dashboard` | BE local | 200 |
| — | `POST /inventory/shortages` | `/sales/preparation` | Mô phỏng | 200 |
| — | `POST /inventory/unit-conversions` | `/inventory/units` | Mô phỏng | 200 |
| — | `PUT /inventory/settings` | `/settings/inventory` | Mô phỏng | 200 |
| — | `PUT /inventory/threshold-mutes` | `/reports/inventory-report` | Mô phỏng | 200 |

### 4A · Mua hàng và nhà cung cấp

| Đợt 7 | Phương thức và đường dẫn | Màn FE | Nguồn | HTTP |
|---|---|---|---|---:|
| A3 | `GET /inventory/purchase-orders/:id` | `/reports/purchase-report` | BE local | 200 |
| A4 | `GET /inventory/purchase-orders/:id/refunds` | `/reports/purchase-report` | BE local | 200 |
| A5 | `GET /inventory/supplier-returns` | `/reports/purchase-report` | BE local | 200 |
| B4 | `PATCH /inventory/suppliers/:id` | `/suppliers` | BE local | 200 |
| C5 | `POST /inventory/receipts` | `/purchases/receipts` | BE local | 201 |
| D1 | `POST /inventory/purchase-orders/:id/cancel` | `/purchases` | BE local | 200 |
| D2 | `POST /inventory/purchase-orders/:id/payments` | `/purchases` | BE local | 200 |
| D3 | `POST /inventory/supplier-returns` | `/purchases` | BE local | 201 |
| D4 | `GET /inventory/supplier-returns/:id` | `/purchases` | BE local | 200 |
| D5 | `POST /inventory/supplier-returns/:id/cancel` | `/purchases` | BE local | 200 |
| D6 | `POST /inventory/supplier-returns/:id/confirm` | `/purchases` | BE local | 200 |
| D7 | `POST /inventory/purchase-orders/:id/refunds` | `/purchases` | BE local | 201 |
| — | `GET /inventory/purchase-orders` | `/reports/purchase-report` | BE local | 200 |
| — | `GET /inventory/receipts` | `/purchases/receipts` | BE local | 200 |
| — | `GET /inventory/suppliers` | `/reports/purchase-report` | BE local | 200 |
| — | `GET /inventory/suppliers/:id` | `/suppliers` | BE local | 200 |
| — | `POST /inventory/purchase-orders` | `/purchases/new` | Mô phỏng | 200 |
| — | `POST /inventory/purchase-orders/:id/place` | `/purchases` | BE local | 200 |
| — | `POST /inventory/purchase-orders/:id/receipts` | `/purchases/receipts` | BE local | 201 |
| — | `POST /inventory/suppliers` | `/suppliers` | Mô phỏng | 200 |

### 4B · Báo cáo kho

| Đợt 7 | Phương thức và đường dẫn | Màn FE | Nguồn | HTTP |
|---|---|---|---|---:|
| C6 | `GET /inventory/reports/stock` | `/reports/inventory-report` | BE local | 200 |
| — | `GET /inventory/reports/purchases` | `/reports/purchase-report` | BE local | 200 |
| — | `GET /inventory/reports/receipts` | `/reports/purchase-report` | BE local | 200 |
| — | `GET /inventory/reports/suppliers` | `/reports/supplier-report` | BE local | 200 |

### 5A · Sản xuất và điều chuyển

| Đợt 7 | Phương thức và đường dẫn | Màn FE | Nguồn | HTTP |
|---|---|---|---|---:|
| B5 | `POST /inventory/batches/:id/cancel` | `/production/batches` | BE local | 200 |
| — | `GET /inventory/batches` | `/production/batches` | BE local | 200 |
| — | `GET /inventory/batches/:id` | `/production/batches` | Mô phỏng | 200 |
| — | `GET /inventory/batches/:id/trace` | `/production/batches` | Mô phỏng | 200 |
| — | `GET /inventory/distribution-history` | `/distribution/planning` | BE local | 200 |
| — | `GET /inventory/distribution-matrix` | `/distribution/planning` | BE local | 200 |
| — | `GET /inventory/fixed-plans` | `/distribution/planning` | BE local | 200 |
| — | `GET /inventory/plan-overrides` | `/distribution/planning` | BE local | 200 |
| — | `GET /inventory/plans` | `/distribution/planning` | BE local | 200 |
| — | `GET /inventory/transfer-destinations` | `/production/batches` | BE local | 200 |
| — | `GET /inventory/transfers` | `/production/batches` | BE local | 200 |
| — | `GET /inventory/transfers/:id` | `/purchases/transfers` | Mô phỏng | 200 |
| — | `POST /inventory/batches` | `/production/batches` | Mô phỏng | 200 |
| — | `POST /inventory/batches/:id/complete` | `/production/batches` | Mô phỏng | 200 |
| — | `POST /inventory/batches/:id/hold` | `/production/batches` | Mô phỏng | 200 |
| — | `POST /inventory/plan-overrides` | `/distribution/planning` | Mô phỏng | 200 |
| — | `POST /inventory/plan-overrides/:id/expire` | `/distribution/planning` | Mô phỏng | 200 |
| — | `POST /inventory/plan-overrides/:id/promote` | `/distribution/planning` | Mô phỏng | 200 |
| — | `POST /inventory/plans` | `/distribution/planning` | Mô phỏng | 200 |
| — | `POST /inventory/plans/:id/approve` | `/distribution/planning` | Mô phỏng | 200 |
| — | `POST /inventory/plans/:id/submit` | `/distribution/planning` | Mô phỏng | 200 |
| — | `POST /inventory/transfers` | `/production/batches` | Mô phỏng | 200 |
| — | `POST /inventory/transfers/:id/dispatch` | `/purchases/transfers` | Mô phỏng | 200 |
| — | `POST /inventory/transfers/:id/receive` | `/purchases/transfers` | Mô phỏng | 200 |
| — | `POST /inventory/transfers/:id/request-dispatch` | `/production/batches` | Mô phỏng | 200 |
| — | `PUT /inventory/fixed-plans` | `/distribution/planning` | Mô phỏng | 200 |

### 5B · Kiểm kê và đối soát

| Đợt 7 | Phương thức và đường dẫn | Màn FE | Nguồn | HTTP |
|---|---|---|---|---:|
| B6 | `POST /inventory/reconciliations/:id/withdraw` | `/stores/shift-reconciliation` | BE local | 200 |
| C7 | `GET /inventory/movements` | `/inventory/ingredients` | BE local | 200 |
| C8 | `POST /inventory/issues` | `/inventory/ingredients` | BE local | 201 |
| — | `DELETE /inventory/reconciliations/:id` | `/stores/shift-reconciliation` | Mô phỏng | 200 |
| — | `GET /inventory/count-sheet` | `/stores/shift-reconciliation` | BE local | 200 |
| — | `GET /inventory/counts` | `/stores/shift-reconciliation` | BE local | 200 |
| — | `GET /inventory/reconciliations` | `/stores/shift-reconciliation` | BE local | 200 |
| — | `GET /inventory/reconciliations/:id` | `/stores/shift-reconciliation` | Mô phỏng | 200 |
| — | `PATCH /inventory/reconciliations/:id` | `/stores/shift-reconciliation` | Mô phỏng | 200 |
| — | `POST /inventory/counts` | `/inventory/stock-adjustment` | Mô phỏng | 200 |
| — | `POST /inventory/counts/:id/approve` | `/inventory/stock-adjustment` | Mô phỏng | 200 |
| — | `POST /inventory/reconciliations` | `/stores/shift-reconciliation` | Mô phỏng | 200 |
| — | `POST /inventory/reconciliations/:id/approve` | `/stores/shift-reconciliation` | Mô phỏng | 200 |
| — | `POST /inventory/reconciliations/:id/submit` | `/stores/shift-reconciliation` | Mô phỏng | 200 |

### 6 · Nhân sự, thông báo và cài đặt

| Đợt 7 | Phương thức và đường dẫn | Màn FE | Nguồn | HTTP |
|---|---|---|---|---:|
| A2 | `GET /users/:id/profile` | `/users` | BE local | 200 |
| B7 | `PATCH /users/:id/profile` | `/users` | BE local | 200 |
| B8 | `DELETE /users/me/sessions/:id` | `/profile` | BE local | 200 |
| E1 | `GET /staff/work-shifts` | `/users/operations` | BE local | 200 |
| E2 | `POST /staff/work-shifts` | `/users/operations` | BE local | 201 |
| E3 | `POST /staff/work-shifts/:id/cancel` | `/users/operations` | BE local | 200 |
| E4 | `GET /staff/shift-changes` | `/users/operations` | BE local | 200 |
| E5 | `GET /staff/shift-replacements` | `/profile` | BE local | 200 |
| E6 | `POST /staff/shift-changes` | `/profile` | BE local | 201 |
| E7 | `POST /staff/shift-changes/:id/decision` | `/profile` | BE local | 200 |
| — | `GET /notifications` | `/dashboard` | BE local | 200 |
| — | `GET /settings/general` | `/invoices/invoice-details` | BE local | 200 |
| — | `GET /settings/notifications` | `/settings/notifications` | BE local | 200 |
| — | `GET /settings/sales` | `/sales/pos` | BE local | 200 |
| — | `GET /users/me/profile` | `/profile` | BE local | 200 |
| — | `GET /users/me/sessions` | `/profile` | BE local | 200 |
| — | `PATCH /notifications/:id` | `/profile` | Mô phỏng | 200 |
| — | `PATCH /users/me/profile` | `/profile` | Mô phỏng | 200 |
| — | `POST /notifications/inbox` | `/profile` | Mô phỏng | 200 |
| — | `POST /users/me/password` | `/profile` | Mô phỏng | 200 |
| — | `PUT /settings/general` | `/settings/general` | Mô phỏng | 200 |
| — | `PUT /settings/notifications` | `/settings/notifications` | Mô phỏng | 200 |
| — | `PUT /settings/sales` | `/settings/sales` | Mô phỏng | 200 |
