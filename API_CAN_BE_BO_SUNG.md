# MilktyWay · API cần bổ sung cho FE nội bộ

**Sau đợt 11K** · Đối chiếu [BE `871b632…cbca3ec`](https://github.com/AnnieEvar/MilktyWay-BE/compare/871b632...cbca3ec) với FE nội bộ trên nhánh `THuong`. Tiền tố chung `/api/v1`. Không tính web customer. Cả 8 API mới đã có điểm gọi và phản hồi thành công trên BE thử nghiệm. Xem [tổng kết đợt 11](TONG_KET_TICH_HOP_API_FE.md#11-tích-hợp-đợt-11a-đến-11k).

## 1. Việc cần BE xử lý

Đối chiếu lại ngày 28/12/2026 trên `origin/main` của BE tại `cbca3ec`. Có **9 vấn đề trên API hiện có**, gồm 8 mục sau rà soát 11K và một lỗi doanh thu mới phát hiện ở báo cáo khách hàng. Đề xuất xử lý 3 mục P0 trước, sau đó 6 mục P1. Công việc cấu hình và các tính năng cần chốt nghiệp vụ nằm ở mục 4–5.

| Ưu tiên | API | Phần cần bổ sung và tiêu chí kiểm tra |
|---|---|---|
| P0 · Hoàn tiền dở dang | `POST /returns/:returnId/complete`, `GET /returns/:returnId` | Kiểm tra đủ điều kiện của mọi khoản trước khi ghi. Theo dõi từng khoản đã hoàn theo ID phiếu và giao dịch. Sau lỗi hoặc khi hai người cùng gửi, chỉ tiếp tục phần còn thiếu. Tổng hoàn, điểm và tồn chỉ được ghi một lần. |
| P0 · Hoàn riêng làm kẹt phiếu | `POST /payments/:paymentId/refunds`, `POST /returns/:returnId/decision`, `POST /returns/:returnId/complete` | Khi duyệt, giữ số tiền cần hoàn theo phiếu. Kiểm tra số dư khả dụng trong cùng giao dịch khi hoàn riêng hoặc duyệt phiếu khác. Cho phép hoàn phần dư hợp lệ. Cần quy trình đối soát và giải phóng phiếu đã kẹt có ghi nhật ký. |
| P0 · Lệch tiền do làm tròn | `GET /orders/:orderId/returnable-items`, `POST /returns`, `POST /returns/:returnId/decision`, `POST /returns/:returnId/complete` | Theo dõi cả tiền và lượng đã hoàn hoặc đang giữ theo dòng. Khi từ chối một phiếu, tính lại phần còn lại dựa trên tiền thực tế. Khi trả hết, tổng tiền hoàn phải bằng đúng giá trị dòng sau giảm. |
| P1 · Lập phiếu trùng | `POST /returns` | Hỗ trợ `Idempotency-Key` theo người lập. Cùng khóa và nội dung trả về phiếu cũ kể cả khi gửi đồng thời. Cùng khóa khác nội dung trả 409. Cho phép hai lần trả hợp lệ cùng nội dung khi dùng khóa khác nhau và còn đủ lượng. |
| P1 · Lô có thể nhập lại | `GET /orders/:orderId/returnable-items`, `POST /returns` | Trả các lô đã xuất hợp lệ theo dòng, gồm ID, mã lô, đơn vị, lượng tối đa còn được nhập và quyền thao tác. Kiểm tra lại lô, lượng, phạm vi và trạng thái khi ghi. |
| P1 · Món thay thế | `POST /returns`, `GET /returns/:returnId`, `POST /returns/:returnId/complete` | Trả cấu hình thực tế sau báo giá gồm tùy chọn mặc định. Kiểm tra đơn thay thế đã thu, đúng chi nhánh, biến thể, tùy chọn, số lượng, tổng và chưa liên kết. Chốt việc bắt buộc liên kết khi hoàn tất đổi món. |
| P1 · CSV bán hàng và đơn hàng | `GET /reports/export?report=sales` và `report=orders` | Bổ sung cột giảm thủ công lấy từ `manualDiscountVnd`. CSV bán hàng cần tách cả tiền hoàn để đối chiếu doanh thu thuần với JSON trong cùng bộ lọc. |
| P1 · Điểm khi hoàn một phần | `POST /returns/:returnId/complete` | Lưu hoặc xác định được mức quy đổi của đơn gốc. Dùng cùng căn cứ khi điều chỉnh điểm. Thử cả 10.000 và 20.000 đ/điểm, đổi cấu hình giữa hai lần, hoàn nhiều phiếu và hoàn hết. |
| P1 · Doanh thu khách hàng chưa trừ hoàn tiền | `GET /reports/customers`, `GET /reports/export?report=customers` | Trừ tiền hoàn theo ngày kinh doanh của đơn gốc như báo cáo bán hàng. Áp dụng cho hội viên, khách vãng lai, cơ cấu hạng, tỷ trọng VIP/Gold, xếp hạng và CSV. Đối chiếu với `GET /reports/sales` khi cùng kỳ và phạm vi. |

## 2. Bằng chứng và tình huống kiểm thử

### Báo cáo khách hàng · Đã đối chiếu qua HTTP

Ngày 28/12/2026, truy vấn cùng ngày trên DB thử với Admin toàn chuỗi và quản lý lọc chi nhánh. Cả hai lần cùng có 16 đơn trong bộ dữ liệu này.

| Chỉ số | Giá trị |
|---|---:|
| Hội viên + khách vãng lai theo `/reports/customers` | 379.080 + 1.193.400 = 1.572.480 đ |
| Doanh thu thuần theo `/reports/sales` | 713.700 đ |
| Chênh lệch bằng đúng `refundedVnd` | 858.780 đ |

[Truy vấn doanh thu khách hàng](https://github.com/AnnieEvar/MilktyWay-BE/blob/cbca3ec/src/modules/report/infrastructure/prisma-report.repository.ts#L374-L409) đã trừ các khoản giảm nhưng còn thiếu tiền hoàn. [CSV hội viên](https://github.com/AnnieEvar/MilktyWay-BE/blob/cbca3ec/src/modules/report/application/export.service.ts#L275-L300) lấy lại chính bảng xếp hạng này. Nghiệm thu bằng cách so sánh `memberNetSalesVnd + guestNetSalesVnd` với `netSalesVnd` trên cùng bộ lọc, gồm cả hoàn một phần, hoàn hết và hoàn khác ngày bán. Cộng bảng tổng hợp, tránh chỉ cộng nhóm Top 20.

### Phiếu trả hàng · Đã chạy service với dữ liệu trong bộ nhớ

- **Hoàn riêng** · Duyệt phiếu 100.000 đ, sau đó mô phỏng khoản hoàn riêng 10.000 đ. Hoàn tất trả `OR_RETURN_EXCEEDS_PAYMENTS`, từ chối trả `OR_RETURN_INVALID_STATE`. Phiếu vẫn `APPROVED` và giữ lượng. Thử thêm hai người duyệt và hoàn riêng đồng thời trên DB. [Luồng duyệt và hoàn tất](https://github.com/AnnieEvar/MilktyWay-BE/blob/cbca3ec/src/modules/order/application/returns.service.ts#L330-L412).
- **Làm tròn** · Dòng 3 ly giá 102.000 đ, giảm 2.000 đ. Lập A và B mỗi phiếu 1 ly, từ chối A rồi hoàn tất B. B hoàn 33.334 đ, còn 66.666 đ. BE báo 2 ly còn lại trị giá 66.667 đ rồi từ chối lập phiếu vì vượt 1 đ. [Cách tính tiền theo số lượng](https://github.com/AnnieEvar/MilktyWay-BE/blob/cbca3ec/src/modules/order/domain/returns.ts#L14-L68).
- **Gửi lại yêu cầu tạo** · Gửi hai lần cùng nội dung trả 1 trong 3 ly nhận hai ID khác nhau. FE đã khóa nút lúc gửi và yêu cầu tra cứu khi mất phản hồi. BE cần phân biệt lần thử lại với lần trả mới bằng khóa trên yêu cầu tạo. [Luồng tạo phiếu](https://github.com/AnnieEvar/MilktyWay-BE/blob/cbca3ec/src/modules/order/application/returns.service.ts#L236-L311).

### Các kiểm tra khác của đợt 11

- **Hoàn nhiều phương thức** · Với khoản thẻ trước tiền mặt, gọi hoàn tất khi thiếu ca đã ghi hoàn thẻ rồi trả `422 PA_SHIFT_REQUIRED`. Phiếu vẫn `APPROVED`. [BE đang xử lý lần lượt rồi mới cập nhật phiếu](https://github.com/AnnieEvar/MilktyWay-BE/blob/cbca3ec/src/modules/order/application/returns.service.ts#L386-L482). FE yêu cầu ca trước khi gửi và chặn gửi lại nếu đọc thấy lịch sử hoàn có lý do bắt đầu bằng mã phiếu. Cần tham chiếu cấu trúc từ BE để đối soát cả khi mất phản hồi hoặc người dùng thiếu `payments.read`. Trước khi xử lý phiếu dở dang, đối soát từng khoản đã hoàn, tránh hoàn riêng thêm trên Payment.
- **Nhập lại kho** · Hiện `RESTOCK` yêu cầu `stockItems[{lotId, quantity}]`, lượng dạng chuỗi tối đa 3 số lẻ. Danh sách biến động kho chưa cho biết lượng hợp lệ theo dòng bán. FE hiện cho giữ riêng hoặc hủy bỏ. Đồ uống đã pha không tự động hoàn nguyên liệu.
- **Đổi món** · FE đã hoàn tất được phiếu cũ có `options: []` khi POS tự áp dụng đường và đá miễn phí. FE vẫn kiểm tra tùy chọn khách chọn và phụ thu. [BE lưu đầu vào thay thế](https://github.com/AnnieEvar/MilktyWay-BE/blob/cbca3ec/src/modules/order/application/returns.service.ts#L264-L291), còn bước hoàn tất cho phép bỏ ID và chưa đối chiếu toàn bộ món cùng tiền đã thu. BE vẫn cần lưu cấu hình sau báo giá và xác thực liên kết đơn khi hoàn tất.
- **Báo cáo** · Hai tệp CSV tải thành công nhưng chỉ có cột giảm hội viên và giảm khuyến mãi. JSON đã tính giảm thủ công. [Cột xuất hiện tại](https://github.com/AnnieEvar/MilktyWay-BE/blob/cbca3ec/src/modules/report/application/export.service.ts#L119-L205).
- **Điểm hội viên** · [Khi hoàn tất đơn](https://github.com/AnnieEvar/MilktyWay-BE/blob/cbca3ec/src/modules/order/application/order.service.ts#L979-L994), BE dùng `loyaltySpendPerPointVnd` nếu có cấu hình. [Khi trả một phần](https://github.com/AnnieEvar/MilktyWay-BE/blob/cbca3ec/src/modules/order/infrastructure/prisma-return.repository.ts#L232-L260), BE gọi [hàm chia cố định cho 10.000](https://github.com/AnnieEvar/MilktyWay-BE/blob/cbca3ec/src/modules/order/domain/totals.ts#L93). Đơn thử 94.770 đ tích 9 điểm, hoàn 63.180 đ điều chỉnh −6 điểm đúng ở mức mặc định. Đối chiếu riêng hàm tính ở mức 20.000 đ/điểm cho thấy đơn 100.000 đ tích 5 điểm, sau hoàn 20.000 đ cần còn 4 điểm nhưng hàm trả 8. Cần thử trọn luồng HTTP ở mức này.

## 3. Các yêu cầu đã có và đã nối

| Hạng mục | Kết quả |
|---|---|
| POS-TERM-01, 03 | Tối đa một quầy hiện hành mỗi chi nhánh. Dùng `branchId`, `terminalId` và mã quầy do BE trả về. Giỏ từ quầy lưu trữ có thể khôi phục trong cùng chi nhánh. |
| POS-TERM-02, 04 | Thu ngân có phân công cấp chi nhánh thu tiền và đọc đối soát theo quyền. `POST /pos/orders` nhận `expectedShiftId`, chặn đổi ca và bàn giao đang chờ. |
| HANDOVER-01, 02 | `eligibleReviewers`, tên và mã nhân viên trên biên bản, trả phiếu kèm lý do, thông báo, nhật ký và gửi lại. |
| SHIFT-01 | `PATCH /pos-terminals/:id` tạm ngưng hoặc kích hoạt lại đúng quầy với lý do và phiên bản. |
| M01, M05 | Giảm thủ công qua báo giá và tạo đơn. Giá vốn công thức theo size, mẻ, đơn vị sản lượng và thời điểm định giá. |
| M06, M07 | Tệp riêng `EXPENSE` liên kết qua `attachmentFileId`. Khuyến mãi lưu `benefit` và `naturalRuleText` trên BE. |
| RET-01–06 | Đã có kiểm tra dòng, tạo, danh sách, chi tiết, quyết định và hoàn tất phiếu. Xem giới hạn ở mục 1. |

## 4. Việc BE cần chuẩn bị ngoài thay đổi API

### 4.1. Dữ liệu, vận hành và kiểm thử

| Công việc | Kết quả cần kiểm tra |
|---|---|
| Đối soát dữ liệu cũ | Liệt kê phiếu `APPROVED` đã phát sinh hoàn hoặc thiếu tiền để hoàn tất. Ghép theo ID phiếu, đơn, giao dịch và ca. Kiểm tra điểm và tồn đã ghi trước khi xử lý tiếp. Tránh tự động hoàn lại dựa trên nội dung lý do. |
| Kiểm thử đồng thời trên PostgreSQL | Chạy hai phiên tạo, duyệt, hoàn riêng và hoàn theo phiếu trên cùng đơn. Ngắt phản hồi sau từng bước, đổi ca rồi thử lại. Kiểm tra cả dòng tiền, lượng giữ, lô, lịch sử điểm và nhật ký. |
| Bộ dữ liệu nghiệm thu | Có đơn xuất kho thật theo lô, thanh toán thẻ kèm tiền mặt, đơn có giảm thủ công, đơn hoàn khác ngày, hội viên ở cả hai mức quy đổi. Thử cả người có quyền xem báo cáo nhưng thiếu quyền xem danh bạ. |
| Tệp riêng và email | Xác nhận cấu hình R2 cho chứng từ riêng và SMTP cho OTP trên môi trường triển khai. Kiểm tra đọc tệp đúng phạm vi, thay và gỡ tệp, OTP hết hạn và dùng lại. Đợt 11K dùng kho tệp cục bộ. |
| Tác vụ nền | BE đã có tác vụ hủy đơn quá hạn và tạo cảnh báo. Khi triển khai, kiểm tra lịch chạy, nhật ký lỗi và việc tạo trùng khi chạy nhiều tiến trình. [Nguồn tác vụ](https://github.com/AnnieEvar/MilktyWay-BE/blob/cbca3ec/src/server.ts#L45-L84). |
| Hợp đồng và nâng cấp dữ liệu | Khi thêm khóa chống trùng, tham chiếu hoàn hoặc mức quy đổi theo đơn, cập nhật migration, cách đọc dữ liệu cũ, OpenAPI và ví dụ lỗi để FE xử lý thử lại. |

### 4.2. Nghiệp vụ cần quyết định trước khi phát triển thêm

- **Điểm đã đổi** · Lịch sử điểm cá nhân đã có. Riêng thẻ “Điểm Tích Lũy Đã Đổi” cần số tổng hợp cho cả kỳ và phạm vi chi nhánh. [Đặc tả hội viên](https://github.com/AnnieEvar/MilktyWay-BE/blob/cbca3ec/doc/modules/promotion/07-members.md) và [báo cáo](https://github.com/AnnieEvar/MilktyWay-BE/blob/cbca3ec/doc/modules/report/01-requirements.md) để nghiệp vụ đổi điểm ngoài phạm vi hiện tại. Nếu mở tính năng, chốt cách đổi, hủy và hoàn điểm, sau đó bổ sung tổng vào `GET /reports/customers`. Chỉ tính giao dịch đổi điểm hợp lệ, tách khỏi thu hồi do hoàn tiền và điều chỉnh điểm.
- **Quyền xem lịch sử** · `reports.read` cho phép xem báo cáo. `members.read` cho phép xem giao dịch cá nhân toàn chuỗi. Nếu muốn quản lý chỉ xem lịch sử trong chi nhánh của mình, BE cần chốt phạm vi và lọc giao dịch tại máy chủ trước khi mở quyền đó.
- **Giỏ giữ** · FE cảnh báo giảm thủ công phải nhập lại. Nếu cần giữ `manualDiscount`, mở rộng tạo, sửa, đọc và khôi phục `/pos/drafts`. Kiểm tra lại quyền và mức giảm tại thời điểm bán.
- **Khuyến mãi và báo cáo** · Chốt nhu cầu quà theo SKU riêng, giới hạn theo ca, dự báo tồn và báo cáo đổi trả riêng. Hiện báo cáo bán hàng trừ tiền hoàn vào ngày của đơn gốc. Nếu cần xem dòng tiền theo ngày thực hoàn, định nghĩa thêm chỉ số riêng.
- **Thanh toán thực** · Đợt 11 dùng Payment mô phỏng. Khi triển khai thu tiền qua nhà cung cấp, cần chốt nhà cung cấp, xác nhận giao dịch, hoàn tiền và đối soát. VAT ngoài phạm vi đợt 11.

## 5. P2 · Chỉ triển khai khi xác nhận nghiệp vụ

| Nhu cầu | API đề xuất có điều kiện | Cần chốt trước |
|---|---|---|
| Gửi chứng từ đã phát hành | `POST /invoices/:id/send`, `GET /invoices/:id/deliveries` | Kênh email hoặc kênh khác, người nhận, trạng thái gửi, chống gửi lặp. In hoặc tải bản hiện có bằng trình duyệt có thể làm ở FE. |
| Hóa đơn điện tử qua nhà cung cấp | `POST /invoices/:id/e-invoice`, `GET /invoices/:id/e-invoice` | Phân biệt với hóa đơn nội bộ đã có. Chốt nhà cung cấp, trạng thái, mã tra cứu, đồng bộ lỗi và quy trình điều chỉnh trước khi mở tích hợp. |
| Công nợ bán sỉ | `POST /orders/:orderId/receivables`, `GET /receivables`, `GET /receivables/:id`, `POST /receivables/:id/collections` | Đối tượng được nợ, hạn mức, kỳ hạn, số đã thu, còn nợ, liên kết thanh toán và cách ghi nhận doanh thu. |
| Máy in phiếu pha, ngăn kéo tiền | Nếu có dịch vụ thiết bị tập trung, cân nhắc `POST /pos-terminals/:id/print-jobs`, `GET /print-jobs/:id`, `POST /pos-terminals/:id/drawer-events` | Nếu dùng in trình duyệt hoặc SDK tại máy quầy, không cần API điều khiển thiết bị. Nhật ký mở két khác với lệnh mở két thực tế. |
| Tự động hóa tồn kho | Ưu tiên dùng `/inventory/settings`, chỉ thêm tài nguyên lịch nếu có nhiều lịch theo kho | Xác định cảnh báo đến kỳ kiểm kê, giới hạn hao hụt, đề xuất điều chuyển, lịch nhận và người xác nhận. Không tự xuất hoặc hủy tồn chỉ vì đến hạn. |

## 6. API đã có, không yêu cầu BE viết lại

### 6.1. Hội viên và khiếu nại nội bộ

Tám route này nằm ngoài danh mục kế hoạch. Mã FE hiện hành có điểm gọi cho sáu route. Hai route chi tiết có sẵn để dùng khi phát sinh nhu cầu.

| Đường dẫn và phương thức đã có | Trạng thái FE |
|---|---|
| `GET /customers/lookup` | Đã nối tra hội viên trên trang Khách hàng. |
| `GET /customers` | Đã nối danh bạ hội viên. |
| `POST /customers` | Đã nối đăng ký hội viên cho nhân viên thao tác. |
| `GET /customers/:customerId` | Chưa thấy điểm gọi riêng cho chi tiết hội viên. |
| `GET /customers/:customerId/loyalty-transactions` | Trang Khách hàng và nút **Xem Lịch Sử** ở Báo cáo khách hàng dùng chung bảng lịch sử, tải theo ID và quyền `members.read`. |
| `GET /complaints` | Đã nối danh sách khiếu nại trên trang Trả hàng bán. |
| `GET /complaints/:complaintId` | Chưa thấy điểm gọi riêng cho chi tiết khiếu nại. |
| `POST /complaints/:complaintId/respond` | Đã nối phản hồi khiếu nại theo quyền. |

Điểm gọi FE ở [Khách hàng](src/pages/sales/CustomersPage.tsx), [Báo cáo khách hàng](src/pages/reports/CustomerReportPage.tsx), [bảng lịch sử điểm](src/pages/sales/LoyaltyHistoryTable.tsx) và [Trả hàng bán](src/pages/sales/SalesReturnsPage.tsx). Nguồn hợp đồng ở [router Promotion](https://github.com/AnnieEvar/MilktyWay-BE/blob/cbca3ec/src/modules/promotion/http/promotion.routes.ts) và [router Order](https://github.com/AnnieEvar/MilktyWay-BE/blob/cbca3ec/src/modules/order/http/order.routes.ts).

### 6.2. Các hợp đồng cần tái sử dụng

- **POS đã xử lý trong 9A** · `PATCH /pos/drafts/:draftId` nhận `promotionCodes: []` để xóa hết mã. Bỏ qua trường này sẽ giữ danh sách cũ.
- **Đợt 8** · POS-01–06 và RCP-01–03 đã tích hợp. M04 đã hoàn thành với `GET /orders` trả `meta.summary`. COD đã tích hợp chọn ca theo phản hồi từ `POST /orders/:orderId/progress`. Xem [tổng kết đợt 8](TONG_KET_TICH_HOP_API_FE.md#8-tích-hợp-đợt-8a-đến-8e) để tra từng route và kết quả.
- **Nhân sự** · `POST /users`, `PATCH /users/:id/access`, `/staff-assignments`, `/users/me/profile`, `/users/:id/profile`, `/users/me/password`, `/users/me/sessions`, `/staff/work-shifts`, `/staff/shift-changes`. Đổi quyền cả vai trò dùng `PATCH /permissions/matrix`.
- **Hóa đơn và thanh toán** · `GET/POST /orders/:orderId/invoice` dùng **invoice số ít**, `GET /invoices`, `GET /invoices/:invoiceId`, `POST /payments/:paymentId/refunds`. Không đề nghị tạo lại API phát hành hóa đơn nội bộ, hoàn giao dịch hoặc đối soát ca.
- **Kho và chuỗi cung ứng** · Đã có nhóm kho, lô, quy đổi, tồn, ngưỡng và tắt cảnh báo, báo thiếu, nhà cung cấp, đơn mua, trả nhà cung cấp, nhận hàng, mẻ, truy vết, kế hoạch, điều chuyển, kiểm kê, đối soát và báo cáo kho. Dùng các route dưới `/inventory`. Không lấy danh sách thiếu của đợt 1–2 làm danh sách hiện hành.
- **Thiết lập** · Đã có `/settings/general`, `/settings/sales`, `/settings/notifications`, `/inventory/settings`, `/notifications`, `/notifications/inbox` và cập nhật thông báo theo ID. Kiểm tra trường còn thiếu trước khi thêm route cài đặt mới.
- **Chỉ cần FE** · Căn bố cục, hiển thị tên cột, menu dấu ba chấm, phân trang dựa trên tổng đã trả, in bằng trình duyệt và lưu tùy chọn giao diện. Không yêu cầu BE thêm API cho các thay đổi này.

## 7. Quy ước tích hợp và nghiệm thu

1. **Hợp đồng** · Giữ cách xác thực, CSRF, định dạng lỗi, `data`, `meta`, `page` và `pageSize` đang dùng. Cập nhật OpenAPI kèm ví dụ thành công, thiếu quyền, dữ liệu không hợp lệ và xung đột. Chốt tên field và enum trước khi FE triển khai.
2. **Phạm vi** · BE lấy người thao tác từ phiên, kiểm tra quyền và chi nhánh, kho, quầy trên từng đối tượng. FE chỉ ẩn thao tác theo quyền được cấp. Kiểm thử cả bốn vai trò và dữ liệu khác chi nhánh.
3. **Nhất quán** · Tiền VND nguyên, lượng kho theo đơn vị và độ chính xác hiện hành, ngày nghiệp vụ theo giờ Việt Nam. Phân biệt giá trị 0 với dữ liệu chưa có. Dùng phiên bản cho bản ghi có thể sửa đồng thời và khóa chống lặp cho thao tác có tác động tài chính hoặc tồn.
4. **Trường hợp bắt buộc thử** · Hai máy cùng khôi phục giỏ, mất phản hồi khi chốt, thu hồi quyền giữa phiên, dùng lại OTP đặt lại mật khẩu, hai người ký trùng, hoàn vượt hạn mức, tệp khác chi nhánh và công thức đổi sau bước xem trước. Kiểm tra cả trường hợp BE từ chối và đảm bảo không phát sinh bản ghi thừa.
5. **Bàn giao** · Mỗi nhóm cần có route thực tế, quyền, schema, ví dụ request và response, dữ liệu thử và kết quả kiểm thử với BE. Phân biệt bằng chứng gọi BE thật với kiểm thử bằng phản hồi mô phỏng.
