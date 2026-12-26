# MilktyWay · API cần bổ sung cho FE nội bộ

**Gửi nhóm BE và FE** · Đợt 9A–9F đã đối chiếu với BE local tại [`8e3ea25`](https://github.com/AnnieEvar/MilktyWay-BE/tree/8e3ea25). Phần quầy POS cập nhật theo BE `origin/main` tại [`871b632`](https://github.com/AnnieEvar/MilktyWay-BE/tree/871b632). Tiền tố chung là `/api/v1`.

**Phạm vi** gồm Admin, quản lý chi nhánh, thu ngân, kho và các nghiệp vụ nhân viên thực hiện trên web nội bộ. Không bao gồm web customer, đăng nhập khách, hồ sơ tự phục vụ, địa chỉ, yêu thích hay đơn do khách tự tạo.

## 1. Tóm tắt để chia việc

| Nhóm | Việc cần làm |
|---|---|
| Quầy POS · P0 | Bổ sung `expectedShiftId` khi tạo đơn để tránh thu tiền sai ca. Thống nhất quyền thanh toán và đối soát của thu ngân chỉ được phân công chi nhánh. |
| Bàn giao ca | Trả danh sách quản lý đủ điều kiện theo ca, phân biệt người trùng tên và hỗ trợ yêu cầu kiểm đếm lại. |
| Đổi trả theo dòng | Giữ 6 thao tác đề xuất ở mục 3.2. |
| Chứng từ chi phí | Dùng API tệp hiện có và bổ sung tham chiếu tệp trên phiếu chi. |
| Mở rộng nghiệp vụ | Xem mục 4 và các nhu cầu có điều kiện ở mục 5. |

P0–P1 có **7 thao tác HTTP đề xuất** gồm 1 thao tác trả phiếu bàn giao và 6 thao tác trả hàng bán theo dòng. Thao tác thứ 8 là đổi trạng thái quầy, chỉ cần nếu cho phép tạm ngưng quầy độc lập với chi nhánh. Xem [14 API đã tích hợp trong đợt 9](TONG_KET_TICH_HOP_API_FE.md#9-tích-hợp-đợt-9a-đến-9f).

## 2. P0 · Quầy và bàn giao ca

### 2.1. POS-TERM-01 · Tối đa một quầy hiện hành mỗi chi nhánh

**BE đã triển khai trong PR #19.** FE dùng `branchId` để lấy danh sách quầy, dùng `terminalId` để thao tác và hiển thị mã `code` do BE trả về. CN01 và CN02 đều có thể dùng mã `Q1` với hai ID quầy riêng. Chi nhánh mới có thể chưa có quầy.

- `GET /pos-terminals?branchId=…` loại quầy đã lưu trữ. `POST /pos-terminals` trả `409 BR_TERMINAL_ALREADY_EXISTS` nếu đã có quầy hiện hành, kể cả khi quầy tạm ngưng. [Hợp đồng API quầy](https://github.com/AnnieEvar/MilktyWay-BE/blob/871b632/doc/branch-api.md#pos-terminals)
- Khi chuyển dữ liệu cũ, BE ưu tiên quầy có ca chưa đóng, tiếp theo là quầy đang hoạt động rồi đến mã `Q1`. BE lưu trữ quầy thừa, chuyển phân công còn hiệu lực và giữ liên kết lịch sử. Nếu một chi nhánh có nhiều ca chưa đóng, cần xử lý các ca thừa trước khi chạy migration. [Migration của PR #19](https://github.com/AnnieEvar/MilktyWay-BE/blob/871b632/prisma/migrations/202612250004_one_pos_terminal_per_branch/migration.sql)

**Đã xử lý đến hết đợt 10E**

- **POS-TERM-03 đã xác nhận trên BE local** · Thu ngân có thể tìm, nhận lại, giữ lại và chốt giỏ của quầy đã lưu trữ tại quầy hiện hành trong cùng chi nhánh. BE chặn nhận giỏ trong thời gian người khác giữ quyền xử lý. Xem [kết quả đợt 10D](TONG_KET_TICH_HOP_API_FE.md#kiểm-thử-đợt-10d).
- **FE đã sửa 4 lỗi** · Khôi phục yêu cầu giữ mới sau F5, đối chiếu giỏ sau khi mất phản hồi cập nhật, giải phóng quầy khi giỏ đã chuyển người giữ và hiển thị đúng quầy tạm ngưng. Các lỗi này dùng API hiện có. Xem [kết quả đợt 10E](TONG_KET_TICH_HOP_API_FE.md#kết-quả-đợt-10e).

#### POS-TERM-02 · Quyền Payment khi chỉ phân công chi nhánh (P0)

Thu ngân có `terminalId = null` đã gửi, rút và gửi lại bàn giao thành công. Cùng tài khoản đó nhận `403` khi gọi `POST /orders/:id/payments` và `GET /cash-shifts/:id/reconciliation` tại quầy hiện hành của chi nhánh. FE đang ẩn thao tác thu riêng và bỏ qua truy vấn đối soát chi tiết cho trường hợp này.

- Đề xuất BE xác định quầy hiện hành từ chi nhánh nếu thu ngân không có ID quầy cụ thể. Vẫn kiểm tra quyền từng thao tác và giữ giới hạn của phân công có ID quầy. Áp dụng cùng quy tắc khi kiểm tra ca cho hoàn tiền mặt nếu vai trò có quyền hoàn.
- Kiểm thử tài khoản có và không có ID quầy. Chỉ cho thu tiền tại ca đang mở của đúng chi nhánh. Chặn truy cập khác chi nhánh kể cả khi hai quầy trùng mã. Không tự cấp thêm quyền thu, hoàn hay xem đối soát.

#### POS-TERM-04 · Kiểm tra ca khi tạo đơn POS (P0, đợt 10E)

**Đã tái hiện trên BE local.** FE vừa kiểm tra quầy đang mở ca A. Nếu ca A đóng và ca B mở trước khi BE xử lý `POST /pos/orders`, BE có thể ghi đơn và khoản thu vào ca B dù thu ngân xác nhận ở ca A.

- Bổ sung trường UUID `expectedShiftId` cho `POST /pos/orders`. FE sẽ gửi ID ca đã xác nhận cùng `terminalId` khi BE hỗ trợ. Schema hiện tại từ chối trường lạ nên FE chưa gửi trường này.
- Trong cùng giao dịch tạo đơn, kiểm tra ca thuộc đúng chi nhánh, đúng quầy, còn mở và chưa chờ bàn giao. Đồng bộ với thao tác đóng hoặc bàn giao ca để ca không đổi giữa lúc kiểm tra và ghi. Áp dụng cho cả đơn mới và đơn chuyển từ giỏ giữ.
- Nếu ca thay đổi, đề xuất trả `409 OR_SHIFT_NOT_OPEN`. Không tạo đơn, ghi khoản thu, sử dụng ưu đãi hay chuyển trạng thái giỏ giữ. FE giữ giỏ và tải lại trạng thái quầy để thu ngân xác nhận lại.
- Kiểm thử khi đổi từ ca A sang B, khi ca A chờ bàn giao và khi gửi sai quầy. Nếu đơn đã ghi thành công tại A nhưng mất phản hồi, gửi lại cùng người, nội dung và `Idempotency-Key` phải trả đơn cũ kể cả sau khi đổi ca. Không tạo thêm đơn ở B.

### 2.2. HANDOVER-01 · Chọn quản lý theo tên

| Mã | API hiện có | Hợp đồng đề xuất |
|---|---|---|
| HANDOVER-01 | `GET /cash-shifts/:id/handover-preview` | Trả danh sách ứng viên gồm `id`, `fullName` và `employeeCode` để phân biệt quản lý trùng tên. Bổ sung mã nhân viên người xác nhận vào biên bản và danh sách ca để đối chiếu sau khi gửi. |

Hiện thu ngân thiếu `users.read` nhận mã từ ô **Mã xác nhận của tôi** của quản lý và dán vào biểu mẫu. Danh sách theo ca giúp thu ngân chọn tên mà không cần quyền đọc toàn bộ nhân sự. Tiếp tục kiểm tra quản lý còn hoạt động, được phân công, khác người gửi và có quyền xác nhận tại thời điểm gửi hoặc chốt.

**Tiêu chí nghiệm thu HANDOVER-01**

- Thu ngân có `shifts.close` và thiếu `users.read` vẫn nhận được `eligibleReviewers` trong phản hồi xem trước. Danh sách chỉ chứa quản lý đang hoạt động, được phân công tại chi nhánh của ca, khác người gửi và có quyền `shifts.verifyHandover`.
- FE hiển thị tên và mã nhân viên trong ô **Quản lý xác nhận** rồi gửi ID đã chọn qua `reviewerId` của `POST /cash-shifts/:id/handover/request`. Thu ngân không phải sao chép hoặc nhập mã quản lý.
- Trả `eligibleReviewers: []` khi không có người đủ điều kiện để FE báo rõ và chặn gửi. Nếu quản lý bị thu quyền hoặc chuyển chi nhánh sau khi tải danh sách, BE từ chối yêu cầu và FE tải lại danh sách.

### 2.3. HANDOVER-02 · Từ chối và yêu cầu đếm lại

Đề xuất `POST /cash-shifts/:id/handover/reject` nhận `handoverId` và lý do. Chỉ quản lý được chỉ định có quyền xác nhận mới được trả phiếu. BE lưu lịch sử, thông báo lý do cho người gửi và cho phép kiểm đếm, gửi lại. Ca vẫn chưa đóng. Chặn xử lý trùng hoặc xử lý đồng thời với xác nhận hay rút yêu cầu. Hiện `withdraw` chỉ dành cho người gửi, còn `confirmRecount` là xác nhận đã đếm lại khi duyệt.

## 3. P1 · Nghiệp vụ còn thiếu

### 3.1. Thay đổi trạng thái quầy

| Mã | API đề xuất | Dữ liệu và hành vi |
|---|---|---|
| SHIFT-01 | `PATCH /pos-terminals/:id` | Đổi `isActive`, lưu lý do và dùng phiên bản để phát hiện ghi đồng thời. Chốt quy tắc với quầy có ca mở, giỏ đang xử lý hoặc giao dịch chưa chốt. |

`GET /pos-terminals/:id/status` đã có trên POS và quản lý ca. Chỉ cần SHIFT-01 nếu cho phép tạm ngưng quầy độc lập với chi nhánh. Kích hoạt lại phải dùng quầy đã gắn với chi nhánh theo POS-TERM-01.


### 3.2. Trả hàng bán và đổi món theo dòng

[OrderLookup](src/pages/sales/OrderLookup.tsx) cho phép hoàn tiền theo giao dịch. Phiếu cũ trên máy chỉ dùng để tra cứu. BE cần quản lý số lượng được trả, giá trị sau ưu đãi, xử lý kho và trạng thái hoàn.

| Mã | API đề xuất | Dữ liệu và hành vi |
|---|---|---|
| RET-01 | `GET /orders/:orderId/returnable-items` | Từng dòng gốc, số lượng mua, đã trả, còn trả, số tiền tối đa sau phân bổ giảm giá và hoàn trước đó. Có thể gộp vào chi tiết đơn. |
| RET-02 | `POST /returns` | Tạo phiếu với `orderId, lines[], reason, mode`. Từng dòng có `orderItemId, quantity, disposition`. Nếu đổi món, nhận thông tin món thay thế để báo chênh lệch. |
| RET-03 | `GET /returns` | Tra cứu theo mã phiếu, đơn, thời gian, trạng thái, chi nhánh, phân trang. |
| RET-04 | `GET /returns/:id` | Chi tiết dòng, người lập và duyệt, hoàn tiền, đơn thay thế, bút toán kho, lịch sử và phiên bản. |
| RET-05 | `POST /returns/:id/decision` | Duyệt hoặc từ chối theo quyền, lý do, phiên bản. Kiểm tra lại lượng và giá trị còn được trả. |
| RET-06 | `POST /returns/:id/complete` | Hoàn tất các bước tài chính, đổi hàng và kho. Trả liên kết đến giao dịch hoàn, đơn mới, biến động kho và các bước đang chờ. |

Dùng lại `POST /payments/:paymentId/refunds`. Chốt một bên điều phối hoàn tiền, tránh FE và BE cùng hoàn. Gửi lại sau lỗi kết nối không được hoàn, trả điểm hoặc nhập kho lần hai. Phân biệt bỏ hàng, không nhập lại và nhập lại có kiểm tra. Không tự cộng lại nguyên liệu của đồ uống đã pha. Tách khỏi trả hàng nhà cung cấp và khiếu nại.

### 3.3. Tệp và chứng từ chi phí

Các API `POST /files`, `GET /files/:id` và `DELETE /files/:id` đã dùng cho avatar, logo, phiếu nhập và chứng nhận lô. Mục đích `EXPENSE` đã có ở dịch vụ tệp. Phiếu chi vẫn cần tham chiếu tới tệp đã tải, xem M06. Kho private trên BE chính trả `503 FILES_UNAVAILABLE` trong lượt thử, cần cấu hình khi triển khai. Đây là việc cấu hình môi trường.

### 3.4. Nhật ký thao tác

`GET /audit-logs` đã dùng cho màn Nhật ký theo quyền và phạm vi. Chỉ bổ sung sự kiện cho nghiệp vụ mới nếu có yêu cầu nghiệp vụ cụ thể.

## 4. Mở rộng API hiện có

M02, M03, M08 và phần tồn theo lô của M09 đã tích hợp theo hợp đồng đợt 9. M04 đã hoàn thành trong 8B. Bảng theo dõi những phần mở rộng còn lại.

| Mã | API hiện có | Phần cần bổ sung hoặc xác nhận |
|---|---|---|
| M01 · POS | `POST /pos/orders`, `POST /orders/quote` | Đã chốt được giỏ giữ bằng `draft: { id, lockVersion }`. Còn giảm thủ công, quyền, giới hạn và lý do. Nếu triển khai VAT, BE trả căn cứ tính, thuế suất, tiền thuế và tổng sau làm tròn. BE tính lại khi chốt. |
| M05 · Công thức | Danh sách, chi tiết và cập nhật `/catalog/recipes` | Đã đọc và lưu `priority` P1–P3. Còn xác nhận giá vốn theo size và thời điểm định giá, cùng dữ liệu bước pha hoặc sản lượng nếu màn hình cần thêm. Thiếu giá nguyên liệu thì báo thiếu. |
| M06 · Chứng từ chi phí | Các thao tác đọc và ghi `/expenses` | Nhận và trả `attachmentFileId`, giữ tương thích `attachmentName` cũ. Kiểm tra mục đích `EXPENSE`, người tải và quyền truy cập phiếu trước khi liên kết hoặc tải tệp. Chốt quy tắc thay thế và gỡ liên kết. |
| M07 · Khuyến mãi | `/promotions`, `/promotions/:promotionId`, báo giá và tạo đơn | Đồng bộ nội dung ưu đãi, quy định viết tay đang lưu cục bộ. Nếu cần quà SKU riêng, chốt biến thể, số lượng, giá trị, tồn và hoàn trả. Chỉ thêm phạm vi ca khi khung giờ hiện có không đủ. Không cho FE tự cộng quà. |
| M09 · Tồn và báo cáo | `/inventory/reports/stock`, `/inventory/movements`, `/reports/products` | Đã có báo cáo gộp theo mặt hàng hoặc lô, lọc ngày và ca theo luồng hiện có. Xác nhận cách tính giá vốn và các chỉ tiêu dự báo nếu triển khai. |
| M10 · Báo cáo và xuất dữ liệu | `/reports/dashboard`, `/reports/sales`, `/reports/profit-loss`, `/reports/export` | Đợt 8 đã kiểm tra tiền hoàn trên doanh thu món, chiến dịch và cột CSV. Còn đối chiếu hoàn khác ngày bán và xác nhận báo cáo cho các nghiệp vụ đổi trả theo dòng hoặc VAT nếu triển khai. |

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

### Thứ tự xử lý đề xuất sau đợt 10E

1. Bổ sung `expectedShiftId` cho đơn POS, thống nhất quyền thu ngân chỉ được phân công chi nhánh, bổ sung danh sách quản lý theo ca và luồng yêu cầu đếm lại. Cấu hình kho tệp riêng, SMTP cho môi trường triển khai.
2. Nối tham chiếu tệp cho chi phí và chốt quy tắc tạm ngưng quầy.
3. Thống nhất hợp đồng đổi trả theo dòng và các phần mở rộng còn lại theo nhu cầu.

**Việc đã xử lý ở FE.** Sidebar Cài đặt đã áp dụng quyền theo vai trò. Trang Lô sản xuất đếm riêng mẻ Không đạt QC từ các bản ghi `FAILED` của `GET /inventory/batches` trong phạm vi được phép xem.

### Nguồn và giới hạn

Danh sách dựa trên router và schema BE tại mốc local đã nêu. Đợt 9A đã xác nhận xóa hết mã trên cùng giỏ bằng PATCH, GET và thao tác khôi phục trên BE local. R2 thật và SMTP ngoài chưa được kiểm chứng. Chi tiết kiểm thử các phần hoàn thành nằm trong [tổng kết tích hợp FE](TONG_KET_TICH_HOP_API_FE.md).
