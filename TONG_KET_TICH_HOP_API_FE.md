# MilktyWay · Tổng kết tích hợp API FE nội bộ

**Mốc đối chiếu** · Đợt 12F ngày 28/12/2026 dùng FE nội bộ `THuong` trên nền `06fba63` cùng thay đổi local 12A–12E và [BE `59a9c17`](https://github.com/AnnieEvar/MilktyWay-BE/tree/59a9c17) trên PostgreSQL thử riêng. Các kết quả lịch sử giữ theo mốc nghiệm thu tương ứng.

## 1. Kết quả và cách đọc

**Đợt 12 đã kiểm tra 9/9 API thay đổi, không có tuyến mới.** FE tạm khóa giải phóng phiếu đã duyệt trong lúc chờ kiểm thử lại bản sửa BE. Xem [kết quả 12F](#12-đổi-trả-báo-cáo-và-điểm-hội-viên) và [kế hoạch kiểm thử lại](#kế-hoạch-tích-hợp-sau-12f).

**Đợt 11 đã nối 8/8 API mới**. Cả 8 có phản hồi thành công trên BE local. FE đã sửa và kiểm thử lại 2 lỗi luồng và 7 vấn đề giao diện phát hiện trong 11K. Xem [kết quả 11K](#11-tích-hợp-đợt-11a-đến-11k) và [việc cần BE xử lý](API_CAN_BE_BO_SUNG.md).

**Tổng theo danh mục kế hoạch là 261/262** cặp phương thức và đường dẫn. API tùy chọn `POST /catalog/price-quotes` chưa nối. POS dùng `POST /orders/quote` để báo giá toàn giỏ. Đây là tổng tích lũy theo danh mục kế hoạch. Đợt 12F tập trung vào những API của đợt 12.

| Phạm vi | Đã nối / danh mục | Căn cứ |
|---|---:|---|
| Nền tảng đến hết đợt 2 | 119 / 120 | Đối chiếu theo module gọi ở mục 6. Bao gồm Payment, báo cáo, chi phí, danh mục, đơn hàng và POS. |
| Đợt 3A–6 sau bổ sung 7A–7E | 111 / 111 | Lần kiểm tra sau sửa ghi nhận 73 cặp có phản hồi BE local, 38 cặp chỉ có phản hồi giả lập trên Chromium. Mục 7 ghi nguồn cho từng cặp. |
| Riêng 7A–7E | 35 / 35 | Tập con của 111, cả 35 có phản hồi từ BE local. Không cộng thêm vào tổng. |
| Đợt 8A–8E | 9 / 9 | 6 API giữ đơn POS và 3 API thay nguyên liệu. Cả 9 có phản hồi từ BE local. Các mở rộng trên route cũ không tăng số đếm. |
| Đợt 9A–9F | 14 / 14 | 5 API quầy và bàn giao, 4 API quyền và nhật ký, 2 API OTP và 3 API tệp. Cả 14 có phản hồi thành công từ BE local. |
| Đợt 10A–10E | 0 endpoint mới | Đã kiểm thử 24/24 API hiện có gồm 7 ở 10A, 8 ở 10B và 9 ở 10C. Tổng danh mục vẫn là 253 / 254. |
| Đợt 11A–11K | 8 / 8 | 1 API trả phiếu bàn giao, 1 API đổi trạng thái quầy và 6 API đổi trả theo dòng. |
| Đợt 12A–12F | 0 endpoint mới | 6 API đổi trả, 1 API hoàn giao dịch, 2 API báo cáo đã có trong danh mục. |
| Hội viên và khiếu nại dành cho nhân viên | 6 / 8 ngoài danh mục trên | Đối chiếu mã FE tại mục 4, tách khỏi số 261/262. |

Quy ước đếm theo phương thức HTTP + mẫu đường dẫn sau `/api/v1`. Thay đổi ID, tham số lọc hoặc trang không tạo thêm API. Không tính OPTIONS, tài nguyên trang mô phỏng, lời gọi chuẩn bị dữ liệu thử hoặc thao tác chỉ có trên web customer. Bằng chứng một phản hồi thành công chưa bao quát mọi vai trò, trường hợp lỗi và thay đổi trạng thái.

**Tra cứu nhanh** · [Luồng nghiệp vụ](#2-luồng-nghiệp-vụ-đã-tích-hợp) · [Đợt 7](#3-bổ-sung-đợt-7a-đến-7e) · [Giới hạn](#4-giới-hạn-và-phụ-thuộc) · [Chạy và kiểm tra](#5-chạy-và-kiểm-tra) · [120 API nền](#6-danh-mục-120-api-nền) · [111 API mở rộng](#7-đối-chiếu-111-api-mở-rộng)

[Đợt 8A–8E](#8-tích-hợp-đợt-8a-đến-8e) · [Đợt 9A–9F và 14 API mới](#9-tích-hợp-đợt-9a-đến-9f) · [Đợt 10A–10E](#10-tích-hợp-đợt-10a-đến-10e) · [Đợt 11A–11K](#11-tích-hợp-đợt-11a-đến-11k)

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

- [POS](src/pages/sales/PosTerminalPage.tsx) lấy menu, chi tiết món và cấu hình lựa chọn. [Báo giá và tạo đơn](src/pages/sales/pos-order-api.ts) gửi cả giỏ, biến thể, tùy chọn, kênh, thông tin hội viên, mã khuyến mãi và giảm thủ công theo quyền. Khi chốt, FE gửi thêm `expectedShiftId`. BE kiểm tra giá và điều kiện bán trước khi chốt. FE phân biệt yêu cầu chưa có phản hồi với giao dịch đang chờ thanh toán.
- [Danh sách đơn](src/pages/sales/SalesListPage.tsx) lọc, phân trang và đếm theo phạm vi được phép. [Chi tiết đơn](src/pages/sales/SalesOrderDetails.tsx) dùng trạng thái hiện tại để mở tiếp nhận, từ chối, chuyển bước, giao hàng và hủy. Yêu cầu hủy có danh sách, duyệt và từ chối riêng.
- [Hàng đợi pha chế](src/pages/sales/PreparationQueuePage.tsx) đọc `GET /kitchen/queue`, cập nhật tiến độ qua luồng đơn, xem món, tùy chọn và công thức. Bộ lọc và kiểu hiển thị không phải API độc lập.
- [Ca quầy](src/pages/sales/ShiftsPage.tsx) đọc quầy, ca, mở, đóng, tổng kết và đối soát giao dịch theo quyền. Thu ngân chọn quản lý theo tên và mã nhân viên. Quản lý được chỉ định có thể trả phiếu để đếm lại hoặc xác nhận đóng ca. Nhãn ngắn của ca chỉ dùng để hiển thị. ID đầy đủ vẫn đi vào request. Không đồng nhất việc đóng ca với biên bản hai bên ký.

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
| Trả hàng bán | [Trả hàng bán](src/pages/sales/SalesReturnsPage.tsx) hỗ trợ hoàn theo giao dịch và [phiếu trả hoặc đổi món theo dòng](src/pages/sales/SalesReturnPanel.tsx). Khi hoàn tất phiếu, BE tự hoàn tiền. Đã bật nhập lại khi BE cho phép và còn lô hợp lệ. FE đọc tiến độ hoàn theo phương thức và kiểm tra đơn POS thay thế. |

### Khuyến mãi, báo cáo và chi phí

- [Khuyến mãi](src/pages/sales/PromotionsPage.tsx) có danh sách, chi tiết, tạo, sửa, xóa nháp, kích hoạt, kết thúc và lịch sử sử dụng. Áp dụng theo phạm vi chi nhánh. Tại POS lấy gợi ý và báo giá lại khi đổi giỏ hoặc mã. Nội dung ưu đãi và quy định viết tay lấy từ BE. Có thể nhập lại nội dung cũ trên máy khi trường tương ứng còn trống.
- [Dashboard](src/pages/sales/DashboardPage.tsx) tổng hợp theo chi nhánh và thời gian, so sánh kỳ, biểu đồ, lượng khách, món bán chạy và cảnh báo tồn. Báo cáo bán hàng, sản phẩm, hội viên, khuyến mãi, lãi lỗ và xuất CSV dùng [report-api](src/pages/reports/report-api.ts). Báo cáo hội viên tổng hợp không thay thế danh bạ hay lịch sử điểm cá nhân.
- [Chi phí](src/pages/expenses/ExpensesPage.tsx) tải danh sách theo từ khóa, chi nhánh, ngày, danh mục và trạng thái. Phân trang theo tổng từ BE. Thống kê lấy từ `meta.summary` của toàn bộ bộ lọc. Menu từng dòng giữ quyền sửa, xóa, duyệt, từ chối và hủy phiếu. P&L chỉ tính khoản đã duyệt. Có thể tải lên, tải xuống, thay hoặc gỡ liên kết chứng từ theo quyền.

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
| POS | Giữ, tìm, lấy lại, sửa, hủy và chốt giỏ đã tích hợp. Đợt 9A đã xác nhận giữ lại cùng giỏ sau khi xóa hết mã. Đợt 11H đã nối giảm thủ công. Giỏ giữ chưa lưu khoản này. VAT và thiết bị quầy ngoài phạm vi đợt 11. |
| Nhân sự | Đã nối ma trận quyền động, nhật ký và OTP. Cần xác nhận SMTP triển khai. |
| Thu ngân và chứng từ | Đã nối trạng thái quầy và bàn giao hai người. Đợt 11 đã nối chọn quản lý theo ca, trả phiếu, tạm ngưng quầy và đổi trả theo dòng. Đã thử nhập lại lô và tiếp tục khoản hoàn còn thiếu trên phiếu mới. Xem mục 12 về dữ liệu cũ và thao tác đồng thời. |
| Danh mục và kho | Đã nối chứng nhận lô, tên người thao tác và báo cáo theo lô. Mẻ `FAILED` đã có bộ lọc và số đếm riêng trong thẻ **Tạm giữ QC**. |
| Chi phí và ưu đãi | Đã nối chứng từ và đồng bộ quy định viết tay. Cần cấu hình kho tệp khi triển khai. Quà theo SKU riêng còn chờ quyết định. |

Các đề xuất gửi BE nằm trong tài liệu riêng `API_CAN_BE_BO_SUNG.md`. Những đường dẫn đề xuất chưa được tính là API đang chạy.

**Tám route nội bộ có sẵn ngoài danh mục kế hoạch** · Sáu route có điểm gọi FE theo mã hiện hành. Hai route đọc chi tiết có thể dùng khi cần mở màn riêng.

| Nghiệp vụ | Điểm gọi FE | Route chi tiết chưa thấy điểm gọi |
|---|---|---|
| Danh bạ, tra cứu và lịch sử điểm | [Khách hàng](src/pages/sales/CustomersPage.tsx) gọi `GET /customers/lookup`, `GET /customers`, `POST /customers` và `GET /customers/:customerId/loyalty-transactions`. | `GET /customers/:customerId` |
| Xem và trả lời khiếu nại | [Trả hàng bán](src/pages/sales/SalesReturnsPage.tsx) gọi `GET /complaints` và `POST /complaints/:complaintId/respond`. | `GET /complaints/:complaintId` |

## 5. Chạy và kiểm tra

### Chạy FE local

Cần Node.js, các gói trong `package-lock.json`, BE đã cấu hình cơ sở dữ liệu và tài khoản thử có quyền phù hợp. Cài bằng `npm ci` khi khởi tạo môi trường mới. Ví dụ PowerShell khi BE chạy cổng 3000 và FE chạy cổng 1800.

```powershell
$env:VITE_API_BASE_URL = "http://localhost:3000/api/v1"
npm run dev -- --port 1800
```

Mở [đăng nhập](http://localhost:1800/login). Cấu hình đúng origin FE ở BE. Không ghi thông tin đăng nhập hoặc khóa bí mật vào báo cáo.

- FE đã bỏ nút tạo và mở QR mô phỏng từ đợt 9. Xem giao dịch, ghi nhận theo quyền, hoàn tiền và đối soát vẫn gọi BE. FE giữ cảnh báo giao dịch mô phỏng trong môi trường dùng chế độ thử.
- Khi thử dữ liệu kho hoặc ca, cần chi nhánh, quầy, kho và phân công hợp lệ. Chỉ chạy kịch bản tạo, duyệt, hủy, hoàn hoặc điều chỉnh tồn trên dữ liệu thử riêng.
- Đường vào thường dùng gồm `/sales/pos`, `/sales`, `/sales/preparation`, `/sales/shifts`, `/sales/returns`, `/invoices`, `/invoices?issued=1`, `/inventory/option-groups`, `/users`, `/reports/sales-report` và `/expenses`. Mục 7 liệt kê thêm các trang đã phát request.

### Kiểm thử hồi quy

```powershell
npm run build:react
if ($LASTEXITCODE -ne 0) { throw "Build failed" }
foreach ($test in Get-ChildItem scripts/*.test.mjs) {
  node $test.FullName
  if ($LASTEXITCODE -ne 0) { throw "Test failed $($test.Name)" }
}
```

Một số bài test dùng dữ liệu mô phỏng hoặc mã hỗ trợ cũ. Đợt 8 có `pos-drafts.test.mjs` kiểm tra lớp gọi API và có lượt kiểm thử Chromium với BE local riêng. Xem kết quả ở mục 8.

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

## 8. Tích hợp đợt 8A đến 8E

### Chín API mới

Các route dùng tiền tố `/api/v1`. Bảng ghi phản hồi thành công đã kiểm tra với BE local và dữ liệu thử riêng.

| Mã | Phương thức và đường dẫn | Nơi dùng và kết quả kiểm tra | HTTP |
|---|---|---|---:|
| POS-01 | `POST /pos/drafts` | Giữ giỏ từ POS. Khi mất phản hồi, FE khóa chỉnh sửa và gửi lại cùng nội dung và khóa chống trùng. Hai lần gửi trả cùng ID. | 201, 200 khi gửi lại |
| POS-02 | `GET /pos/drafts` | Popup Đơn đang giữ, tìm kiếm và phân trang. Bộ đếm dùng tổng của danh sách chưa lọc từ khóa. | 200 |
| POS-03 | `GET /pos/drafts/:draftId` | Đọc món, mã giảm giá, ghi chú và phiên bản trước khi khôi phục hoặc hủy. | 200 |
| POS-04 | `PATCH /pos/drafts/:draftId` | Sửa số lượng và giữ lại cùng ID với `lockVersion`. Giới hạn xóa mã của đợt 8 đã được xử lý và kiểm tra lại ở đợt 9A. | 200 |
| POS-05 | `POST /pos/drafts/:draftId/resume` | Khôi phục giỏ và báo giá, sau đó chốt đơn với ID giỏ. Hai quầy cùng lấy thì quầy còn lại nhận lỗi 409. | 200 |
| POS-06 | `POST /pos/drafts/:draftId/discard` | Hủy giỏ theo lý do và phiên bản, rồi tải lại danh sách và bộ đếm. | 200 |
| RCP-01 | `POST /catalog/recipes/substitutions/preview` | Kiểm tra thay nguyên liệu theo danh sách công thức được chọn. Trả lượng, giá vốn nếu có và lỗi theo dòng. FE chặn tiếp tục khi có dòng khác đơn vị. | 201 |
| RCP-02 | `POST /catalog/recipes/substitutions` | Áp dụng bản xem trước, ghi phương án xử lý mẻ và tạo phiên bản chờ duyệt. Bản xem trước lỗi thời bị từ chối nguyên khối. | 201 |
| RCP-03 | `GET /catalog/recipes/:recipeId/substitutions` | Tab Lịch sử thay thế hiển thị người thao tác, thời điểm, nguyên liệu và phương án xử lý. Đã kiểm tra trên bản cũ và mới. | 200 |

Mã gọi và điểm vào của màn [POS](src/pages/sales/PosTerminalPage.tsx), [popup Đơn đang giữ](src/components/sales/PosDraftDialog.tsx) và [Công thức](src/pages/production/RecipesPage.tsx).

### Các phần mở rộng trên API hiện có

| Đợt | Hợp đồng | FE đã tích hợp |
|---|---|---|
| 8A | `POST /pos/orders` | Gửi `draft: { id, lockVersion }` khi chốt từ giỏ đã lấy. Xác nhận giá mới trước khi thanh toán nếu báo giá đổi. |
| 8B | `POST /orders/:orderId/progress`, `GET /orders` | Chọn ca theo lỗi `OR_SHIFT_REQUIRED` khi xác nhận thu COD. Tải lại khi ca đã đóng. Đọc `meta.summary` cho doanh thu thuần và lãi gộp theo toàn bộ bộ lọc, hiển thị theo quyền báo cáo. Hai liên kết báo cáo đã được khôi phục. |
| 8C | Danh sách, chi tiết, tạo và cập nhật `/catalog/recipes` | Hiện tên người tạo, gửi duyệt và duyệt từ `actors`. Lưu P1–P3. Gửi riêng `priority` và `lockVersion` khi đổi nhanh. Đã thử sắp xếp, kế thừa trên phiên bản mới và xung đột. |
| 8D | Luồng xem trước và áp dụng thay nguyên liệu | Sau khi tải lại, chỉ gửi công thức còn hợp lệ. Lý do phiên bản tránh lặp cặp mã nguyên liệu. Bảng xem trước giữ lại cảnh báo cốt F1 và các dòng công thức không được chọn. |
| 8E | `GET /expenses` | Hiện tổng đã duyệt, tổng chờ duyệt và số phiếu trong bộ lọc từ BE. Đã đối chiếu duyệt, từ chối, hủy và chuyển trang. |
| 8E | `GET /reports/products`, `GET /reports/promotions`, `GET /reports/export` | Doanh thu thuần món đã trừ hoàn. Doanh thu chiến dịch hiển thị số gộp, lợi nhuận đã tính hoàn. CSV trả cột Hoàn tiền. |
| 8E | `PATCH /catalog/categories/:categoryId` | Hiện lỗi `CA_CATEGORY_IN_USE` và giữ trạng thái nhóm khi BE từ chối tắt danh mục còn món đang dùng. |
| 8E | `POST /orders/quote`, `POST /pos/orders` và dữ liệu khuyến mãi | Giữ thứ tự mã, đọc kết quả áp dụng hoặc từ chối từ BE. Đã kiểm tra cộng dồn, thanh toán, hoàn tiền và mốc 23:59:59 theo giờ Việt Nam. |

### Kiểm tra sau sửa

- `npm run build:react` và 19 tệp `scripts/*.test.mjs` đều đạt.
- Chromium với BE local đã chạy lại các luồng POS, COD, công thức, thay nguyên liệu, chi phí, danh mục, khuyến mãi, hoàn tiền và CSV. Lỗi mất phản hồi khi giữ đơn được thử bằng request ghi thật, sau đó ngắt phản hồi về Chromium. Ca đóng, giá đổi, món bị khóa và bản xem trước hết hạn gồm các tình huống giả lập phản hồi.
- Chưa kiểm chứng hết hạn giữ giỏ 15 phút theo thời gian thực, đầy đủ tác động phụ lên kho, điểm, KDS hoặc hành vi trên môi trường triển khai. Thanh toán QR thử vẫn dùng chế độ mô phỏng của BE.

## 9. Tích hợp đợt 9A đến 9F

### 14 API mới

Các route dùng tiền tố `/api/v1`. Mã HTTP bên dưới là phản hồi thành công đã ghi nhận trên BE local với dữ liệu thử.

| Đợt | Phương thức và đường dẫn | Luồng sử dụng | HTTP |
|---|---|---|---:|
| 9B | `GET /pos-terminals/:id/status` | Trạng thái quầy trên POS và quản lý ca | 200 |
| 9B | `GET /cash-shifts/:id/handover-preview` | Xem biên bản, tiền dự kiến và giao dịch chờ | 200 |
| 9B | `POST /cash-shifts/:id/handover/request` | Gửi bàn giao và chọn người xác nhận | 200 |
| 9B | `POST /cash-shifts/:id/handover/withdraw` | Rút yêu cầu đang chờ | 200 |
| 9B | `POST /cash-shifts/:id/handover/confirm` | Quản lý xác nhận và đếm lại khi vượt ngưỡng | 200 |
| 9C | `GET /permissions/matrix` | Đọc quyền hiện hành, mặc định và ô khóa | 200 |
| 9C | `PATCH /permissions/matrix` | Lưu ô thay đổi, phát hiện phiên bản cũ | 200 |
| 9C | `POST /permissions/matrix/reset` | Khôi phục quyền mặc định | 200 |
| 9C | `GET /audit-logs` | Tra nhật ký theo bộ lọc và phạm vi | 200 |
| 9D | `POST /auth/password-reset/request` | Gửi và gửi lại OTP qua email nhân viên | 202 |
| 9D | `POST /auth/password-reset/confirm` | Đặt mật khẩu mới bằng OTP | 204 |
| 9E | `POST /files` | Tải avatar, logo, chứng từ nhập và chứng nhận lô | 201 |
| 9E | `GET /files/:id` | Xem ảnh và tải tệp theo quyền | 200 |
| 9E | `DELETE /files/:id` | Dọn tệp tạm khi BE từ chối lưu hồ sơ | 204 |

### Hoàn thiện luồng và giao diện

- **9A** · Giữ lại cùng giỏ sau khi xóa hết mã giảm giá bằng `promotionCodes: []`. Chốt quyền quản lý PO cho Admin, giữ quyền nhận hàng theo phân công và áp dụng `RETURN_ONLY` cho lô cách ly trả NCC. Trang Lô sản xuất đếm **Không đạt QC** theo trạng thái `FAILED` từ toàn bộ các trang của `GET /inventory/batches` trong phạm vi tài khoản. Bộ lọc và tìm kiếm chỉ thay đổi danh sách. Mẻ lỗi được tính riêng với mẻ tạm giữ và mẻ đạt.
- **9B** · FE kiểm tra lại biên bản trước khi gửi bàn giao. Nếu tiền, trạng thái hoặc giao dịch chờ thay đổi, FE dừng gửi và tải lại số liệu. Đã bỏ nút tạo và mở QR mô phỏng cùng các nút đổi trạng thái quầy chưa có API.
  - Người gửi có thể rút yêu cầu đang chờ. Quản lý có quyền xác nhận thấy **Chờ tôi xác nhận** và được ưu tiên mở ca được giao theo ID tài khoản. Chỉ quản lý được chỉ định có thể **Xác nhận và đóng ca**. Khi lệch trên 20.000 đ phải xác nhận đã đếm lại.
  - Tại mốc 9B, thu ngân thiếu `users.read` phải dán mã quản lý. Từ 11B, danh sách theo ca thay cho nhập mã thủ công.
- **9C** · Đồng bộ quyền hiệu lực cho menu, URL và nút. Đã sửa sidebar Cài đặt. Chung, Bán hàng và Thông báo chỉ hiện với Admin có quyền. Kho và Thu mua cần quyền đọc cài đặt và kho. Đã tách quyền duyệt kiểm kê, đối soát và quản lý kế hoạch phân phối khỏi quyền quản lý PO.
- **9D–9E** · Đặt lại mật khẩu bằng OTP có đếm ngược gửi lại và thông báo lỗi. Giới hạn tệp FE là 5 MB theo mặc định BE. Lỗi upload 413 hiển thị hướng dẫn chọn tệp nhỏ hơn. Tại mốc 9E chi phí chỉ lưu tên tệp. Đợt 11D đã nối tệp riêng.
- **9F** · Tra lịch nhận theo kho, ngày, ca và ngoại lệ ngay cả khi chỉ có quyền đọc. Điều chuyển hiển thị lượng thiếu, người giao, nhận và xử lý chênh lệch, kèm kiểm tra phiên bản. Màn ca, mẻ, kiểm kê, đối soát và điều chuyển lấy tên người thao tác từ BE. Báo cáo tồn theo kỳ hỗ trợ gộp theo lô qua `groupBy=LOT`.

### Kiểm thử và giới hạn

- Build và **23/23 tệp test** đạt sau sửa. Chromium kiểm tra các nhóm 9A–9F, ghi nhận đủ 14 API, đối chiếu tồn theo mặt hàng và lô, thử bố cục ở 1366 và 390 px. Lượt bàn giao có giao dịch mới 39.000 đ đã xác nhận FE chặn số cũ và gửi thành công sau khi nhập lại.
- Quản lý đã duyệt kiểm kê độc lập trên Chromium. Lượt đối soát và phân phối bổ sung gặp dữ liệu ca trùng, sau đó bị hệ thống duyệt tự động chặn lần chạy lại vì workspace hết credit. Điều kiện hiển thị, quyền và nội dung request đã được kiểm tra bằng Node. Hai thao tác ghi này chưa được xác nhận lại từ đầu đến cuối trên trình duyệt.
- OTP dùng hộp thư phát triển, với phản hồi giả lập cho hết hạn và giới hạn xác nhận. Tệp đã thử với dịch vụ lưu trữ cục bộ. BE local chính trả `503 FILES_UNAVAILABLE`. SMTP ngoài và R2 thật chưa được xác nhận.

## 10. Tích hợp đợt 10A đến 10E

BE giữ tối đa một quầy hiện hành mỗi chi nhánh sau migration `202612250004_one_pos_terminal_per_branch`. FE hiển thị mã do BE trả về và chọn theo `branchId` và `terminalId`. Nhiều chi nhánh có thể dùng cùng mã `Q1`. [Thay đổi trong PR #19](https://github.com/AnnieEvar/MilktyWay-BE/pull/19)

| Đợt | API tái sử dụng | Hành vi đã tích hợp |
|---|---|---|
| 10A · Chi nhánh và quầy | `GET /auth/me`, `GET /branches`, `GET/POST /pos-terminals`, `GET /users/creation-options`, `POST /users`, `POST /staff-assignments` | Đồng bộ phân công khi tải phiên, kiểm tra lại quầy trước khi lưu nhân viên và tải lại danh sách sau lỗi `BR_TERMINAL_ALREADY_EXISTS`. |
| 10B · Ca và bàn giao | `GET /pos-terminals/:id/status`, `GET /cash-shifts`, `POST /cash-shifts/open`, `GET /cash-shifts/:id/handover-preview`, `POST /cash-shifts/:id/handover/{request,withdraw,confirm}`, `GET /cash-shifts/:id/reconciliation` | Kiểm tra quầy còn sẵn sàng trước khi mở ca. Hiển thị ca theo phạm vi BE trả về. Việc có thể xem và bàn giao ca được tách khỏi quyền gọi đối soát theo phương thức. Lịch sử giữ mã quầy gốc. |
| 10C · POS và thanh toán | `GET/POST /pos/drafts`, `GET/PATCH /pos/drafts/:draftId`, `POST /pos/drafts/:draftId/resume`, `POST /pos/orders`, `POST /orders/:id/payments`, `POST /payments/:id/refunds`, `POST /orders/:orderId/progress` | Giữ và khôi phục giỏ tại quầy hiện hành. Chốt đơn, thu tiền, hoàn tiền mặt và COD kiểm tra ca còn mở. Các lần gửi lại yêu cầu chưa rõ kết quả giữ nguyên mã chống trùng. |

### Kiểm thử đợt 10D

| Nhóm | Kết quả |
|---|---|
| Build và tự động | `npm run build:react` thành công, `node --test scripts/*.test.mjs` đạt 23/23 tệp. |
| Dữ liệu trước và sau migration | CN01 giữ Q2 đang có ca mở và lưu trữ Q1. CN02 và CN03 cùng dùng Q1 với ID riêng. Đối chiếu DB xác nhận giữ liên kết quầy và ca gốc của các đơn, ca và chuyển phân công còn hiệu lực khỏi quầy lưu trữ. |
| Quầy và nhân sự | API thật trả một 201 và một 409 khi tạo đồng thời tại chi nhánh chưa có quầy. Quầy tạm ngưng vẫn chiếm vị trí quầy hiện hành. Tạo quầy ngoài phạm vi trả 403. Chromium thử phiên còn ID cũ, làm mới phiên, tạo trùng, đổi quầy giữa lúc lập hồ sơ và lưu phân công. Ghi nhân sự được chặn hoặc giả lập. |
| Ca và bàn giao | Chromium kiểm tra hai điểm mở ca, xung đột khi quầy vừa có ca, gửi và rút bàn giao với thu ngân chỉ được phân công chi nhánh, duyệt và đếm lại, cập nhật trạng thái quầy và đối soát lịch sử của Q1. Đọc dữ liệu qua BE local và giả lập trạng thái hoặc phản hồi ghi cho các tình huống thử. |
| Giỏ giữ, thanh toán và COD | Ghi thật trên bản sao DB riêng. Chromium khôi phục giỏ có quầy gốc đã lưu trữ, giữ lại rồi chuyển thành đơn đã thanh toán tại Q2. Hoàn tiền mặt và COD ghi đúng ca Q2. Kiểm tra giỏ đang do người khác xử lý và quầy lưu trữ qua BE thật. Kiểm tra chặn COD khi màn hình nhận ca đang chờ bàn giao bằng phản hồi đọc mô phỏng. |

### Kết quả đợt 10E

FE giữ nguyên bố cục. Dữ liệu đơn và ca lấy từ BE. [Màn POS](src/pages/sales/PosTerminalPage.tsx) lưu yêu cầu chưa rõ kết quả trong `sessionStorage` theo tài khoản và quầy. Có thể khôi phục sau F5 trong cùng tab. Không bảo đảm khôi phục sau khi đóng tab hoặc xóa dữ liệu trình duyệt.

| Tình huống | Hành vi đã kiểm thử |
|---|---|
| Giữ mới, mất kết nối trước hoặc sau khi BE lưu | Bấm **Giữ đơn** sau F5 gửi lại cùng nội dung và `Idempotency-Key` cho `POST /pos/drafts`. Chỉ có một giỏ được tạo. |
| Giữ lại giỏ đã khôi phục, mất phản hồi `PATCH` | [FE đọc lại giỏ](src/pages/sales/pos-order-api.ts) bằng `GET /pos/drafts/:draftId`. Chỉ coi là đã lưu nếu đúng giỏ, người giữ, trạng thái `HELD`, phiên bản tăng một và nội dung khớp. Nếu BE đã lưu thì không ghi lại. Nếu phiên bản còn nguyên thì có thể thử lại. Khi dữ liệu khác, FE giữ phần chỉnh sửa tại quầy và báo xung đột. |
| Thu ngân khác đã nhận và lưu giỏ | Khi gửi lại yêu cầu tạo giỏ và nhận `409 OR_IDEMPOTENCY_CONFLICT`, FE dừng gửi lại, báo cho thu ngân, giải phóng giỏ tại quầy và tải lại danh sách. Thu ngân có thể bán đơn tiếp theo. |
| Quầy tạm ngưng | [Form mở ca](src/pages/sales/CashShiftActions.tsx) hiển thị tên quầy kèm “Tạm ngưng” và khóa nút mở ca. “Chưa có quầy” dành cho trường hợp không có quầy trong phạm vi xem. |

**Kiểm thử hồi quy** · `npm run build:react` thành công và `node --test scripts/*.test.mjs` đạt 23/23 tệp, gồm [kiểm thử khôi phục giỏ](scripts/pos-drafts.test.mjs). Nhật ký BE trên DB riêng ghi nhận phản hồi 2xx cho 24/24 cặp ở bảng trên, gồm cả thao tác gọi trực tiếp và qua Chromium.

- Đã ghi thật trên DB thử nghiệm khi tạo và chuyển nhân viên giữa CN02 và CN03, gửi, rút, gửi lại bàn giao, xác nhận đếm lại, đóng ca và mở ca mới.
- Đã khôi phục giỏ quầy cũ, chốt đơn, thử lại thanh toán sau F5, tạo và hủy phiên thu tiền, xác nhận thu, hoàn tiền mặt và thu COD. Thanh toán điện tử dùng chế độ mô phỏng của BE. Kiểm thử chủ động ngắt mạng và giả lập một số trạng thái như ca chờ bàn giao khi thu COD.

**Hai giới hạn của 10E đã được xử lý tại 11A** · FE gửi `expectedShiftId` và đã kiểm thử thu tiền, đối soát cho thu ngân chỉ được phân công chi nhánh.

## 11. Tích hợp đợt 11A đến 11K

Kết quả lịch sử trên `cbca3ec`. Mục 12 cập nhật quy tắc đối chiếu món thay thế, hoàn nhiều phương thức, nhập lại lô, CSV và điểm.

### Tám API mới

Đối chiếu [thay đổi BE từ 871b632 đến cbca3ec](https://github.com/AnnieEvar/MilktyWay-BE/compare/871b632...cbca3ec) với [API quầy và bàn giao](src/pages/sales/cash-handover-api.ts) và [API đổi trả](src/pages/sales/sales-return-api.ts). Cột HTTP ghi phản hồi thành công trong nhật ký BE của đợt 11K.

| Đợt | Phương thức và đường dẫn | Điểm gọi và quyền | HTTP |
|---|---|---|---:|
| 11C | `POST /cash-shifts/:id/handover/reject` | [Biên bản](src/pages/sales/ShiftHandoverForm.tsx) · Người được chỉ định có `shifts.verifyHandover`, gửi `handoverId` và lý do 1–300 ký tự | 200 |
| 11G | `PATCH /pos-terminals/:id` | [Quầy và ca bán](src/pages/sales/CashOperationsPage.tsx) · `terminals.manage`, gửi `isActive`, lý do 3–300 ký tự và `lockVersion` | 200 |
| 11I | `GET /orders/:orderId/returnable-items` | `orders.read` · Kiểm tra từng dòng, số lượng đang giữ, đã trả, còn lại và hạn mức tiền | 200 |
| 11I | `POST /returns` | `returns.create` · Lập phiếu trả hoặc đổi món. Đổi món gửi `replacementLines` | 201 |
| 11I | `GET /returns` | `orders.read` · Tìm mã phiếu hoặc đơn, lọc chi nhánh, trạng thái, ngày, đơn gốc và phân trang | 200 |
| 11I | `GET /returns/:returnId` | `orders.read` · Dòng trả, quyết định, người thao tác, lịch sử, hoàn tiền và liên kết đơn thay | 200 |
| 11J | `POST /returns/:returnId/decision` | `returns.approve` · Duyệt hoặc từ chối khi đang chờ. Từ chối cần lý do 3–300 ký tự. Kiểm tra phiên bản | 200 |
| 11J | `POST /returns/:returnId/complete` | `payments.refund` · Hoàn tất phiếu đã duyệt, gửi phiên bản, ca hoàn tiền mặt và ID đơn đổi nếu có. FE không gửi thêm yêu cầu hoàn Payment | 200 |

### Mở rộng trên API hiện có

| Đợt | Dữ liệu và xử lý |
|---|---|
| 11A | [POS](src/pages/sales/PosTerminalPage.tsx) gửi `expectedShiftId` cho cả giỏ mới và giỏ giữ. Khi ca thay đổi, giữ giỏ và yêu cầu xác nhận lại. Khi mất phản hồi, gửi cùng nội dung và khóa. [Payment](src/pages/sales/payment-api.ts) phân biệt phân công theo chi nhánh và theo ID quầy. |
| 11B–11C | `GET /cash-shifts/:id/handover-preview` trả `eligibleReviewers`. Chọn theo tên và mã nhân viên, gửi `reviewerId`. Khi bị trả, đọc `lastRejection`, thông báo cho người gửi, cho đếm và gửi lại. [Nhật ký](src/pages/users/AuditLogsPage.tsx) có nhãn cho bàn giao, quầy, giảm thủ công và phiếu đổi trả. |
| 11D | [Chi phí](src/pages/expenses/ExpensesPage.tsx) dùng `/files` mục đích `EXPENSE` và `attachmentFileId` trên `/expenses`. Giữ nguyên thì bỏ trường ID, gỡ gửi `null`, thay gửi ID mới. Đọc tên chứng từ cũ. Giới hạn FE 5 MB. |
| 11E | [Khuyến mãi](src/pages/sales/PromotionsPage.tsx) đồng bộ `benefit` và `naturalRuleText` tối đa 200 và 2.000 ký tự. POS dùng gợi ý từ `/promotions/available`. Chỉ nhập ghi chú cũ theo yêu cầu và xóa bản cũ còn khớp sau khi lưu thành công. |
| 11F | [Công thức](src/pages/production/RecipesPage.tsx) lấy `estimatedCostVnd` từ danh sách và `cost` từ chi tiết. Dùng giá từng size hoặc cả mẻ và đơn vị sản lượng, thời điểm định giá và nguyên liệu thiếu giá. |
| 11G | Đọc trạng thái, lý do, phiên bản và thời điểm đổi quầy. Không cho ngưng khi ca mở hoặc chờ bàn giao. Chỉ kích hoạt lại quầy của chi nhánh đang hoạt động. |
| 11H | [Giỏ POS](src/components/sales/PosCart.tsx) gửi `manualDiscount` cho cả `POST /orders/quote` và `POST /pos/orders`. Cần quyền `orders.manualDiscount` và quyền bán tương ứng. Thu ngân tối đa 10%, quản lý hoặc Admin tối đa 100% nếu được cấp quyền. Lý do 3–200 ký tự. BE tính số tiền sau ưu đãi khác. Giỏ giữ cảnh báo phải áp dụng lại. |
| 11I–11J | Dùng menu của chi nhánh và đơn POS đã thanh toán để đối chiếu món thay. Hỗ trợ `NO_RESTOCK` và `DISCARD`. Kiểm tra ca trước khi hoàn tiền mặt, đối chiếu lịch sử giao dịch khi có quyền. |

### Kiểm thử 11K

- `npm run build:react` thành công. `node --test scripts/*.test.mjs` đạt 24/24 tệp, gồm [hợp đồng đổi trả](scripts/line-returns-api.test.mjs). Vite cảnh báo dung lượng gói chính. Đã thử Chromium với Admin, quản lý chi nhánh, thu ngân được phân quầy và thu ngân chỉ được phân chi nhánh. So sánh đủ 16 ô của bốn quyền mới với `GET /permissions/matrix` cho bốn vai trò, gồm trạng thái cấp và khả năng chỉnh sửa.
- **10E và 11A–11C** · Giỏ từ quầy lưu trữ, chuyển người giữ, mất phản hồi chốt đơn rồi F5, đổi ca ngay trước khi ghi, bàn giao đang chờ, thu, hủy, xác nhận, hoàn tiền và COD. Thử hai quản lý trùng tên, người duyệt bị khóa sau khi tải, sai người xác nhận, trả phiếu, thông báo, rút đồng thời, tải lại sau 409, gửi lại và mở ca tiếp theo.
- **11D–11G** · Kiểm tra nội dung tệp tải về, tệp đang dùng, khác người tải, phiên bản cũ, dọn tệp tạm, thay và gỡ, kho trả 503. Tạo, sửa, xóa trắng nội dung ưu đãi, đọc chéo tài khoản, khôi phục phần cũ và sửa sau khi đã sử dụng. Đọc giá vốn thực, ngưng và kích hoạt lại quầy, chặn ngưng quầy đang mở và từ chối ghi khác chi nhánh.
- **11H–11J** · Thử ngưỡng giảm 10/11%, báo giá 100%, lý do 200/201 ký tự, cảnh báo giữ giỏ, thanh toán tại quầy và mang đi. Hai yêu cầu trả vượt tổng số lượng cùng lúc chỉ thành công một, yêu cầu còn lại nhận 422. Đã thử từ chối, lập lại, xung đột 409, hai chiều chênh lệch khi đổi món, liên kết sai đơn, mất phản hồi tạo và hoàn tất, gửi lại cùng nội dung và kiểm tra số giao dịch hoàn.
- **Đối chiếu tiền** · Một đơn hội viên qua các bước pha chế đến hoàn tất, hóa đơn, trả 2/3 ly, báo cáo và xem trước bàn giao. Tạm tính 117.000 đ, tổng giảm 22.230 đ, thu 94.770 đ, hoàn 63.180 đ, còn 31.590 đ. Doanh thu thuần và tiền dự kiến trong ca tăng đúng phần còn lại. Điểm từ 9 còn 3. Không phát sinh nhập lại kho. Dữ liệu thử của đơn này không có dòng xuất kho thực tế để nghiệm thu hoàn theo lô.
- **Nguồn dữ liệu** · Chưa thấy dữ liệu nghiệp vụ giả được chèn vào các luồng FE 11A–11J. `DemoState` là kiểu dữ liệu cũ, danh mục đọc API. `sessionStorage` giữ yêu cầu chờ, `localStorage` hỗ trợ chuyển ghi chú cũ. Nhãn “Mô phỏng” có sẵn trên Payment và đối soát, số liệu lấy từ API. Môi trường thử dùng Payment mô phỏng và kho tệp cục bộ, chưa thử chuyển tiền thật hoặc R2.
- **Tình huống chủ động tạo** · Đã ngắt phản hồi mạng, giả lập danh sách quản lý rỗng, ca chờ khi thu COD và ba trường hợp giá vốn gồm 0, thiếu giá, giá mẻ và đơn vị. Một số đơn được đặt trạng thái hoàn tất hoặc tách thẻ và tiền mặt trong DB thử. Lượt đối chiếu hội viên và đổi món giá thấp hơn đã chạy qua API tiến độ pha chế thực.

### Kết quả kiểm thử sau khi sửa 11K

| Mức | Nơi kiểm tra | Kết quả và cách xử lý |
|---|---|---|
| FE · Luồng | Trả hàng bán → Đơn hoàn tiền & Hoàn trả | Quay lại tab tự tải lại đơn theo bộ lọc và trang đang xem. Sau khi hoàn nốt, trạng thái chuyển sang “Đã hoàn tiền” và nút lập phiếu biến mất cả khi phản hồi bình thường và khi mất phản hồi. |
| FE · Luồng | Đổi món → Hoàn tất | [Đối chiếu món](src/pages/sales/sales-return-api.ts) ưu tiên khớp chính xác. Khi cần, FE loại khỏi phép so sánh các tùy chọn tự áp dụng miễn phí có số lượng 1 trên đơn POS. Phiếu cũ thiếu đường và đá mặc định đã hoàn tất với đúng một giao dịch hoàn. Vẫn chặn sai tùy chọn khách chọn, số lượng, số tiền và chi nhánh. |
| FE · Bố cục | Phiếu đổi trả | Hai ô ngày cùng hàng. Điện thoại hiển thị đủ các tab theo quyền. |
| FE · Bảng | Tra cứu đơn và danh sách phiếu | Nút lập phiếu hiển thị trong vùng bảng, bảng phiếu dùng khung thẻ chung. Rút gọn nút **Chi tiết**, giữ mã trong tên trợ năng và ẩn lý do lập trùng trong lịch sử. |
| FE · Nhãn | Ma trận quyền và Dashboard | Việt hóa bốn quyền mới, xếp hai quyền đổi trả vào nhóm Đơn hàng và thanh toán. Mô tả doanh thu ghi rõ khoản giảm thủ công. |
| BE · Tài chính | Hoàn nhiều phương thức | Có thể hoàn qua thẻ rồi lỗi thiếu ca tiền mặt, để phiếu ở trạng thái đã duyệt. FE chặn các trường hợp nhận biết được. Cần BE bảo đảm không hoàn lặp và cho phép tiếp tục phần thiếu. |

**Phạm vi UI** · Không thêm trang, mục sidebar hay thay đổi CSS chung trong đợt 11. Tab phiếu, popup lập và duyệt, trường lý do, nút trả phiếu, nút trạng thái quầy và thao tác chứng từ phục vụ các API đã nối. Nút nhập nội dung cũ chỉ xuất hiện khi có dữ liệu phù hợp. Kiểm tra lại trên Chromium ở 13 chiều rộng từ 320 đến 1.920 px, cả hai bảng đổi trả đều không tràn ngang hoặc che nút thao tác. Xem [danh sách cần BE bổ sung](API_CAN_BE_BO_SUNG.md) về hoàn dở dang, lô nhập lại, món thay, xuất CSV và điểm.

## 12. Đổi trả, báo cáo và điểm hội viên

### Phạm vi 12A–12E

Đối chiếu [thay đổi BE từ `cbca3ec` đến `59a9c17`](https://github.com/AnnieEvar/MilktyWay-BE/compare/cbca3ec...59a9c17). Cả 9 cặp phương thức và đường dẫn bên dưới có điểm gọi FE và đã nhận phản hồi thành công trên BE thử. Một API có thể phục vụ nhiều bước. Các thao tác còn bị chặn được ghi riêng bên dưới.

| Đợt | API sau `/api/v1` | Hành vi đã kiểm tra |
|---|---|---|
| 12A, 12C | `GET /orders/:orderId/returnable-items` | Đọc lượng và tiền đã trả, đang giữ, còn lại và trần hoàn của đơn. Lô thuộc cấp đơn. Chỉ cho nhập lại khi có quyền, đúng chi nhánh, có `canRestock` và lô còn hạn mức. |
| 12A, 12C, 12D | `POST /returns` | Lưu nội dung cùng `Idempotency-Key` theo người, đơn và phiên tab. Hỗ trợ 201 và 200 khi gửi lại. Kiểm tra tối đa 20 mục lô mỗi dòng, lượng dương tới 3 chữ số thập phân, cộng theo lô toàn phiếu. Gửi món, biến thể, lượng và tùy chọn cho phiếu đổi. |
| 12B | `GET /returns` | Tìm theo mã, đơn gốc, chi nhánh, ngày và trạng thái. Làm mới danh sách sau quyết định hoặc hoàn tất. |
| 12B, 12D | `GET /returns/:returnId` | Popup đọc `refundPlan`, `refundedVnd`, `pendingRefundVnd`, món sau báo giá, tùy chọn mặc định, tạm tính và chênh lệch. Đọc lại sau lỗi để biết khoản còn thiếu. |
| 12B, 12C | `POST /returns/:returnId/decision` | Duyệt hoặc từ chối phiếu chờ bằng `lockVersion`. Từ chối trả lại lượng lô đang giữ. Chưa mở `REJECT` cho phiếu đã duyệt. |
| 12B, 12D | `POST /returns/:returnId/complete` | Yêu cầu ca khi còn tiền mặt hoặc COD. Đổi món cần `replacementOrderId`. So từng dòng, lượng, tùy chọn và `replacementSubtotalVnd` với tạm tính trước giảm. BE ghi tiền, tồn và điểm. |
| 12B | `POST /payments/:paymentId/refunds` | Chỉ dùng cho hoàn riêng. Khi gặp 422 `PA_REFUND_EXCEEDS_PAYMENT`, hiển thị số giữ và số có thể hoàn từ chi tiết lỗi của giao dịch. |
| 12E | `GET /reports/customers` | Đối chiếu doanh thu hội viên, khách vãng lai, hạng, VIP/Gold và Top với doanh thu bán hàng cùng kỳ, cùng chi nhánh. |
| 12E | `GET /reports/export` | Tải ba loại CSV qua giao diện. Kiểm tra giảm thủ công ở đơn hàng và bán hàng, tiền hoàn và dòng tổng bán hàng, doanh thu thuần khách hàng. |

API hỗ trợ đã có gồm `GET /orders/:idOrCode`, `GET /orders/:orderId/payments`, `GET /reports/sales` và `GET /customers/:customerId/loyalty-transactions`. [Báo cáo khách hàng](src/pages/reports/CustomerReportPage.tsx) và [Khách hàng](src/pages/sales/CustomersPage.tsx) dùng chung [lịch sử điểm](src/pages/sales/LoyaltyHistoryTable.tsx) theo `members.read`. FE hiển thị kết quả BE trả về.

### Nghiệm thu 12F

- **Môi trường** · PostgreSQL riêng, 21 migration đến `202612280002_returns_reliability`. Build React và 24/24 tệp kiểm thử FE đạt. Bổ sung hồi quy [đổi trả](scripts/line-returns-api.test.mjs), [Payment](scripts/payment-api.test.mjs) và [CSV](scripts/report-api.test.mjs). Bản BE thử đạt 34 kiểm thử đơn vị Order, Report, Loyalty và 31 kiểm thử tích hợp Payment, Report. Bộ tái hiện lỗi trên DB riêng ghi nhận 5 lỗi ở bản BE `59a9c17`.
- **Lập và hoàn phiếu** · Chromium ngắt phản hồi sau khi BE đã lưu, tải lại và gửi cùng khóa. Hai lần nhận cùng ID, DB có một phiếu. Thử lỗi ở khoản tiền mặt sau khi đã hoàn thẻ 10.000 đ, gửi lại chỉ ghi phần thiếu. Nhập 1,250 đơn vị đúng một lần. Đơn thử có bút toán xuất lô được tạo trong DB thử. Trên phiếu khác, lượng còn nhập từ 1,250 xuống 0,050 khi giữ 1,200 và trở lại 1,250 sau từ chối.
- **Phân quyền** · Thu ngân lập phiếu, không có nút duyệt. Quản lý cùng chi nhánh duyệt, bị chặn khi thiếu ca, hoàn riêng vượt phần khả dụng trả 422 và hoàn 1.000 đ hợp lệ thành công. Quản lý có `payments.refund` nhưng thiếu `payments.read` vẫn hoàn tất theo kế hoạch đầy đủ. Quản lý chi nhánh khác đọc phiếu nhận 404. Admin xem được lịch sử điểm, quản lý thiếu `members.read` bị khóa nút và API trả 403.
- **Đổi món** · Thử lập phiếu từ menu, đối chiếu đơn đã giảm giá, chặn sai số lượng, BE từ chối tái dùng đơn đã gắn khi gửi tuần tự. Không có khoản hoàn mới cho phiếu bị chặn.
- **Báo cáo và điểm** · Tổng doanh thu hội viên và khách vãng lai khớp `netSalesVnd`. Đổi Top 1 sang Top 100 giữ nguyên tổng, theo hạng và VIP/Gold. Chuyển ngày hoàn sang hôm sau vẫn trừ theo ngày bán. Đối chiếu cả đơn vừa giảm thủ công vừa hoàn một phần. Điểm tích ban đầu được dựng trong DB thử. Mức đã lưu 20.000 đ/điểm và đơn cũ thiếu mức dùng 10.000 đ/điểm cho kết quả đúng sau hoàn một phần. Đã kiểm tra hoàn hết về 0 ở mức 20.000 đ.
- **Dữ liệu và UI** · Chưa thấy dữ liệu nghiệp vụ giả thay API ở các luồng 12A–12E. `sessionStorage` lưu yêu cầu chờ. Payment chạy mô phỏng trên BE thử, không chuyển tiền thật. Các điều khiển thêm nằm trong popup đổi trả, phục vụ chọn lô và phục hồi yêu cầu. Có thêm nội dung tiến độ, báo giá, lỗi và hai nhãn nhật ký. Không thêm tuyến trang, sidebar, CSS chung hoặc thay bố cục báo cáo. Ba trạng thái lập phiếu nhập lô, xem chi tiết và xem đổi món đều không tràn ngang tại 320, 375, 390, 640, 768, 1.024, 1.280, 1.366 và 1.920 px.

### Kết quả sau sửa 12F

| Nơi xử lý | Hiện tượng | Kết quả |
|---|---|---|
| FE · Gửi lại | Máy khác đã hoàn hết đơn khi đang lập phiếu. | Xóa yêu cầu chờ khi BE trả 409 `OR_RETURN_ORDER_NOT_PAID` hoặc `OR_RETURN_ORDER_NOT_COMPLETED`, tải lại đơn và hạn mức. Vẫn giữ khóa khi mất phản hồi hoặc xung đột khóa. |
| FE · Chi tiết lô | Phiếu chỉ chứa ID lô. | Tra lô theo đơn gốc, hiển thị mã lô, nguyên liệu, lượng và đơn vị. Khi không tìm thấy, báo thiếu mã lô. |
| FE · Chọn lô | Màn hẹp cắt thông tin, hạn mức có thể đổi khi đang nhập. | Hiển thị thông tin đầy đủ dưới ô chọn. Khi vượt mức, nêu mã lô và giới hạn trên toàn phiếu. Đã thử hạn mức giảm từ 2 g còn 0,5 g giữa hai phiên. |
| FE · Món thay | BE chưa lưu ghi chú trên phiếu đổi. | Ẩn ô ghi chú riêng khi chọn món thay. Đã thử nhập ghi chú ở POS và kiểm tra nội dung trong giỏ. |

### Kế hoạch tích hợp sau 12F

BE đã báo sửa 5 lỗi từng phát hiện trên `59a9c17`. FE cần ghi nhận mã commit mới, áp dụng migration tương ứng trên DB thử và kiểm tra lại các trường hợp dưới đây trước khi xác nhận hoàn tất.

| Ưu tiên | Tình huống | Điều kiện nghiệm thu |
|---|---|---|
| P0 | Từ chối và hoàn tất cùng phiếu đồng thời | Phiếu bị từ chối không phát sinh hoàn tiền, nhập kho hoặc điều chỉnh điểm. Khi đã bắt đầu hoàn, phải chặn từ chối. Chỉ mở thao tác giải phóng phiếu đã duyệt sau khi kiểm tra đạt. |
| P0 | Hai phiếu đổi cùng chọn một đơn thay thế | Chỉ một phiếu được liên kết. Phiếu còn lại bị chặn trước khi ghi tiền, kho và điểm. |
| P0 | Phiếu cũ đã hoàn một phần | Nhận đúng khoản đã hoàn, chỉ tiếp tục phần thiếu và không ghi lặp. |
| P1 | Hai yêu cầu lập phiếu cùng khóa và nội dung | Chỉ tạo một phiếu. Hai phản hồi trả cùng ID, không báo vượt số lượng. |
| P1 | Phiếu đổi cũ thiếu tùy chọn mặc định | Chấp nhận cấu hình tương đương đã xác minh, vẫn chặn sai món, lượng hoặc phụ thu. |
