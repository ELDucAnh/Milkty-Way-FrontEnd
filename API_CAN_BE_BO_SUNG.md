# MilktyWay · API cần bổ sung cho FE nội bộ

**Sau đợt 11K** · Đối chiếu [BE `871b632…cbca3ec`](https://github.com/AnnieEvar/MilktyWay-BE/compare/871b632...cbca3ec) với FE nội bộ trên nhánh `THuong`. Tiền tố chung `/api/v1`. Không tính web customer. Cả 8 API mới đã có điểm gọi và phản hồi thành công trên BE thử nghiệm. Xem [tổng kết đợt 11](TONG_KET_TICH_HOP_API_FE.md#11-tích-hợp-đợt-11a-đến-11k).

## 1. Việc cần BE xử lý

Ưu tiên dưới đây là đề xuất sau kiểm thử. Các vấn đề nằm trên hợp đồng hiện có. Chưa cần tạo lại 8 route của đợt 11.

| Ưu tiên | API | Phần cần bổ sung và tiêu chí kiểm tra |
|---|---|---|
| P0 · Hoàn tiền dở dang | `POST /returns/:returnId/complete`, `GET /returns/:returnId` | Kiểm tra đủ điều kiện của mọi khoản trước khi ghi. Theo dõi từng khoản đã hoàn theo ID phiếu và giao dịch. Sau lỗi hoặc khi hai người cùng gửi, chỉ tiếp tục phần còn thiếu. Tổng hoàn, điểm và tồn chỉ được ghi một lần. |
| P1 · Lô có thể nhập lại | `GET /orders/:orderId/returnable-items`, `POST /returns` | Trả các lô đã xuất hợp lệ theo dòng, gồm ID, mã lô, đơn vị, lượng tối đa còn được nhập và quyền thao tác. Kiểm tra lại lô, lượng, phạm vi và trạng thái khi ghi. |
| P1 · Món thay thế | `POST /returns`, `GET /returns/:returnId`, `POST /returns/:returnId/complete` | Trả cấu hình thực tế sau báo giá gồm tùy chọn mặc định. Kiểm tra đơn thay thế đã thu, đúng chi nhánh, biến thể, tùy chọn, số lượng, tổng và chưa liên kết. Chốt việc bắt buộc liên kết khi hoàn tất đổi món. |
| P1 · CSV bán hàng và đơn hàng | `GET /reports/export?report=sales` và `report=orders` | Bổ sung cột giảm thủ công lấy từ `manualDiscountVnd`. CSV bán hàng cần tách cả tiền hoàn để đối chiếu doanh thu thuần với JSON trong cùng bộ lọc. |
| P1 · Điểm khi hoàn một phần | `POST /returns/:returnId/complete` | Xác nhận chính sách quy đổi áp dụng cho đơn gốc. Dùng cùng căn cứ khi điều chỉnh điểm. Kiểm tra với mức khác 10.000 đ/điểm, nhiều phiếu và khi hoàn hết. Đây là rủi ro từ mã nguồn, chưa tái hiện ở mức khác mặc định. |

## 2. Bằng chứng và tình huống kiểm thử

- **Hoàn nhiều phương thức** · Với khoản thẻ trước tiền mặt, gọi hoàn tất khi thiếu ca đã ghi hoàn thẻ rồi trả `422 PA_SHIFT_REQUIRED`. Phiếu vẫn `APPROVED`. [BE đang xử lý lần lượt rồi mới cập nhật phiếu](https://github.com/AnnieEvar/MilktyWay-BE/blob/cbca3ec/src/modules/order/application/returns.service.ts#L386-L482). FE yêu cầu ca trước khi gửi và chặn gửi lại nếu đọc thấy lịch sử hoàn có lý do bắt đầu bằng mã phiếu. Cần tham chiếu cấu trúc từ BE để đối soát cả khi mất phản hồi hoặc người dùng thiếu `payments.read`. Trước khi xử lý phiếu dở dang, đối soát từng khoản đã hoàn, tránh hoàn riêng thêm trên Payment.
- **Nhập lại kho** · Hiện `RESTOCK` yêu cầu `stockItems[{lotId, quantity}]`, lượng dạng chuỗi tối đa 3 số lẻ. Danh sách biến động kho chưa cho biết lượng hợp lệ theo dòng bán. FE hiện cho giữ riêng hoặc hủy bỏ. Đồ uống đã pha không tự động hoàn nguyên liệu.
- **Đổi món** · FE đã hoàn tất được phiếu cũ có `options: []` khi POS tự áp dụng đường và đá miễn phí. FE vẫn kiểm tra tùy chọn khách chọn và phụ thu. [BE lưu đầu vào thay thế](https://github.com/AnnieEvar/MilktyWay-BE/blob/cbca3ec/src/modules/order/application/returns.service.ts#L264-L291), còn bước hoàn tất cho phép bỏ ID và chưa đối chiếu toàn bộ món cùng tiền đã thu. BE vẫn cần lưu cấu hình sau báo giá và xác thực liên kết đơn khi hoàn tất.
- **Báo cáo** · Hai tệp CSV tải thành công nhưng chỉ có cột giảm hội viên và giảm khuyến mãi. JSON đã tính giảm thủ công. [Cột xuất hiện tại](https://github.com/AnnieEvar/MilktyWay-BE/blob/cbca3ec/src/modules/report/application/export.service.ts#L119-L205).
- **Điểm hội viên** · [Khi hoàn tất đơn](https://github.com/AnnieEvar/MilktyWay-BE/blob/cbca3ec/src/modules/order/application/order.service.ts#L979-L994), BE dùng `loyaltySpendPerPointVnd` nếu có cấu hình. [Khi trả một phần](https://github.com/AnnieEvar/MilktyWay-BE/blob/cbca3ec/src/modules/order/infrastructure/prisma-return.repository.ts#L232-L260), BE gọi [hàm chia cố định cho 10.000](https://github.com/AnnieEvar/MilktyWay-BE/blob/cbca3ec/src/modules/order/domain/totals.ts#L93). Đơn thử 94.770 đ tích 9 điểm, hoàn 63.180 đ điều chỉnh −6 điểm đúng ở mức mặc định.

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

## 4. Phần cần chốt thêm

- Giỏ giữ hiện không lưu `manualDiscount`. FE cảnh báo trước khi giữ. Nếu muốn lưu, mở rộng tạo, sửa, đọc và khôi phục `/pos/drafts`, kiểm tra lại quyền và mức giảm tại thời điểm bán.
- M07, M09 và M10 còn các nhu cầu tùy chọn về quà theo SKU, phạm vi ca, dự báo tồn, báo cáo đổi trả và phân bổ hoàn khác ngày bán. VAT ngoài phạm vi đợt 11.
- Kho tệp riêng và SMTP cần cấu hình khi triển khai. Kiểm thử 11K dùng kho cục bộ. Tên quyền, bố cục bộ lọc, đồng bộ tab sau hoàn và nhãn Dashboard do FE xử lý.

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
| `GET /customers/:customerId/loyalty-transactions` | Đã nối lịch sử điểm trên trang Khách hàng. |
| `GET /complaints` | Đã nối danh sách khiếu nại trên trang Trả hàng bán. |
| `GET /complaints/:complaintId` | Chưa thấy điểm gọi riêng cho chi tiết khiếu nại. |
| `POST /complaints/:complaintId/respond` | Đã nối phản hồi khiếu nại theo quyền. |

Điểm gọi FE ở [Khách hàng](src/pages/sales/CustomersPage.tsx) và [Trả hàng bán](src/pages/sales/SalesReturnsPage.tsx). Nguồn hợp đồng ở [router Promotion](https://github.com/AnnieEvar/MilktyWay-BE/blob/1abcf88/src/modules/promotion/http/promotion.routes.ts) và [router Order](https://github.com/AnnieEvar/MilktyWay-BE/blob/1abcf88/src/modules/order/http/order.routes.ts).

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
