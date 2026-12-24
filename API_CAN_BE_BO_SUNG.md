# MilktyWay · API cần bổ sung cho FE nội bộ

**Gửi nhóm BE và FE** · Đối chiếu sau đợt 8A–8E và lượt sửa lỗi, với FE nhánh `THuong` tại `f427144` kèm thay đổi local và BE local tại [`1abcf88`](https://github.com/AnnieEvar/MilktyWay-BE/tree/1abcf88). Tiền tố chung là `/api/v1`.

**Phạm vi** gồm Admin, quản lý chi nhánh, thu ngân, kho và các nghiệp vụ nhân viên thực hiện trên web nội bộ. Không bao gồm web customer, đăng nhập khách, hồ sơ tự phục vụ, địa chỉ, yêu thích hay đơn do khách tự tạo.

## 1. Tóm tắt để chia việc

| Nhóm | Khối lượng đề xuất | Việc cần làm |
|---|---:|---|
| P0 | 5 thao tác HTTP đề xuất | Ma trận quyền động và quên mật khẩu nhân viên |
| P1 | 15 thao tác HTTP đề xuất | Trạng thái quầy, bàn giao ca, đổi trả theo dòng, tệp và nhật ký |
| Sửa trên route hiện có | 1 lỗi POS đã tái hiện | `PATCH /pos/drafts/:draftId` cần hỗ trợ lưu danh sách mã rỗng |
| Mở rộng | 9 nhóm hợp đồng còn việc | Bổ sung trường, quy tắc và dữ liệu trên các API hiện có, xem mục 4 |
| P2 | Theo quyết định nghiệp vụ | Gửi hóa đơn, hóa đơn điện tử, công nợ, thiết bị in, tự động hóa |
| Đã có | 9 API mới của đợt 8 | FE đã nối 6 API giữ đơn và 3 API thay nguyên liệu |

**Còn 20 thao tác HTTP P0–P1 theo danh sách đề xuất cũ**, sau khi đóng POS-01–06 và RCP-01–03. Số lượng có thể giảm nếu BE ghép thao tác vào route hiện có. Tên route, trường và quyền ở các mục đề xuất cần được hai nhóm thống nhất trước khi triển khai.

Ma trận quyền động phụ thuộc quyết định nghiệp vụ về việc cho Admin thay chính sách toàn chuỗi. Nếu cho sửa, BE cần áp dụng quyền hiệu lực nhất quán trên các yêu cầu.

## 2. P0 · Các luồng đang bị chặn

### 2.1. POS · Xóa hết mã giảm giá khi giữ lại giỏ

Luồng giữ, tìm, lấy lại, sửa, hủy và chốt giỏ đã tích hợp. Lỗi còn lại xảy ra khi lấy một giỏ đã lưu có mã giảm giá, xóa toàn bộ mã rồi bấm **Giữ đơn** lần nữa.

**Hiện trạng** · Schema chuẩn hóa `promotionCodes: []` thành `undefined`. Service hiểu là giữ danh sách cũ. Đã tái hiện với BE local, cả phản hồi PATCH và GET sau đó đều còn mã cũ. [Schema BE](https://github.com/AnnieEvar/MilktyWay-BE/blob/1abcf88/src/modules/order/http/order.schema.ts#L53) · [Service BE](https://github.com/AnnieEvar/MilktyWay-BE/blob/1abcf88/src/modules/order/application/draft.service.ts#L293)

**FE hiện tại** · Giữ giỏ đang nhập tại quầy và báo lý do trước khi gửi PATCH. Thu ngân vẫn có thể thanh toán trực tiếp theo báo giá mới hoặc chọn mã khác trước khi giữ lại. [Màn POS](src/pages/sales/PosTerminalPage.tsx)

**Hợp đồng đề xuất cho `PATCH /pos/drafts/:draftId`**

| Request | Kết quả cần có |
|---|---|
| Bỏ hẳn trường `promotionCodes` | Giữ danh sách mã hiện tại. |
| Gửi `promotionCodes: []` | Xóa toàn bộ mã. PATCH, GET, danh sách và thao tác lấy lại nhất quán với giỏ đã lưu. |
| Gửi `promotionCodes: ["MA_MOI"]` | Thay bằng danh sách được gửi. BE áp dụng quy tắc chuẩn hóa và báo giá hiện có. |

Kiểm thử cả ba trường hợp với `lockVersion`, bao gồm yêu cầu dùng phiên bản cũ. Kiểm tra lại tổng tạm tính và báo giá khi lấy giỏ đã xóa mã. Sau khi BE hỗ trợ, bỏ chặn ở FE và chạy lại luồng giữ, lấy lại và thanh toán trên cùng giỏ.

### 2.2. Quản trị · Ma trận phân quyền

[RolesPage.tsx](src/pages/users/RolesPage.tsx) dựng bảng từ quy tắc FE. Các thao tác chọn, lưu và đặt lại chỉ hiện thông báo. BE định nghĩa quyền theo vai trò trong [permissions.ts](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54f/src/modules/auth-users/domain/permissions.ts). `PATCH /users/:id/access` đổi vai trò hoặc trạng thái **một nhân viên**. Ma trận thay đổi quyền của **cả vai trò**.

| Mã | API đề xuất | Dữ liệu và hành vi |
|---|---|---|
| ACL-01 | `GET /roles/permission-matrix` | Trả danh mục quyền theo nhóm, mã quyền, tên hiển thị, các vai trò, quyền mặc định và hiện hành, ô khóa kèm lý do, phụ thuộc, `lockVersion`, người và thời điểm cập nhật. |
| ACL-02 | `PATCH /roles/permission-matrix` | Nhận `changes[]` gồm `role, permission, enabled`, cùng `reason, lockVersion`. Xác thực và lưu nguyên khối, trả ma trận mới. |
| ACL-03 | `POST /roles/permission-matrix/reset` | Khôi phục mặc định cho danh sách vai trò được chỉ định, kèm lý do và phiên bản. Trả kết quả đã lưu và quyền thay đổi. |

- Ánh xạ `owner → ADMIN`, `manager → BRANCH_MANAGER`, `cashier → POS_STAFF`, `warehouse → INVENTORY_STAFF`. Dùng mã quyền BE làm khóa. Một hàng FE có thể cần nhiều quyền. Thống nhất cách biểu diễn quyền một phần và các hàng chỉ liên quan điều hướng.
- Đề xuất chỉ Admin được ghi chính sách toàn chuỗi. Khóa quyền quản trị nền tảng, chặn tự nâng quyền, quyền không hợp lệ và cấu hình làm mất khả năng quản trị. Phạm vi chi nhánh, kho và quầy vẫn được kiểm tra riêng.
- Mọi service phải đọc chính sách hiệu lực. Làm mới quyền trong `GET /auth/me`, vô hiệu cache hoặc phiên cũ khi cần. Khi thu hồi quyền, API ghi phải từ chối ngay cả khi màn hình cũ vẫn mở.
- Ghi nhật ký trước và sau. Hai người cùng sửa một phiên bản thì lần ghi sau trả `409`. FE tải lại trước khi cho ghi tiếp.

### 2.3. Khôi phục mật khẩu nhân viên

[ForgotPasswordPage](src/pages/auth/ForgotPasswordPage.tsx) và [ResetPasswordPage](src/pages/auth/ResetPasswordPage.tsx) chưa thể hoàn tất. Đổi mật khẩu khi đã đăng nhập đã có `POST /users/me/password`.

| Mã | API đề xuất | Dữ liệu và hành vi |
|---|---|---|
| AUTH-01 | `POST /auth/staff/password-reset/request` | Nhận email nhân viên. Trả cùng thông báo cho mọi địa chỉ, giới hạn tần suất và gửi liên kết một lần qua kênh đã xác minh. |
| AUTH-02 | `POST /auth/staff/password-reset/confirm` | Nhận `token, newPassword`. Kiểm tra hết hạn, dùng một lần, chính sách mật khẩu và thu hồi phiên cũ. Không ghi token hoặc mật khẩu vào log. |

Không đề xuất đăng ký nhân viên tự do. Dùng `POST /users` theo quyền cấp tài khoản. Nếu cần nhân viên tự kích hoạt, chốt cơ chế lời mời riêng.

## 3. P1 · Nghiệp vụ còn thiếu

### 3.1. Quầy và bàn giao ca tiền mặt

[ShiftsPage](src/pages/sales/ShiftsPage.tsx) chặn thay đổi trạng thái quầy. [CashShiftActions](src/pages/sales/CashShiftActions.tsx) ở luồng BE mới gửi tiền thực đếm và ghi chú. Đã có mở, đóng, tổng kết, đối soát thanh toán và kiểm kê kho. Các API dưới đây liên kết những dữ liệu này với biên bản và người xác nhận.

| Mã | API đề xuất | Dữ liệu và hành vi |
|---|---|---|
| SHIFT-01 | `PATCH /pos-terminals/:id` | Đổi `isActive`, lý do, phiên bản. Chặn tạm ngưng quầy có ca mở, giỏ đang xử lý hoặc giao dịch chưa chốt theo chính sách đã thống nhất. |
| SHIFT-02 | `GET /cash-shifts/:id/handover` | Trả biên bản, người mở, người giao, người xác nhận, chênh lệch, đơn tồn, tham chiếu kiểm kê và trạng thái. Có thể gộp vào `GET /cash-shifts/:id/summary`. |
| SHIFT-03 | `POST /cash-shifts/:id/handover` | Tạo yêu cầu bàn giao với `closingCashVnd, note, discrepancyReason, reconciliationId, verifierId, lockVersion`. BE tự tính tiền kỳ vọng và ghi người gửi từ phiên. |
| SHIFT-04 | `POST /cash-shifts/:id/handover/withdraw` | Rút yêu cầu còn chờ, lưu lý do và phiên bản. |
| SHIFT-05 | `POST /cash-shifts/:id/handover/decision` | Người thứ hai xác nhận hoặc từ chối bằng phiên của mình, kèm lý do và phiên bản. Nếu chấp nhận, chốt ca đúng một lần. |

Dùng lại `GET /cash-shifts/:shiftId/reconciliation` và `/inventory/reconciliations`. Nếu bắt buộc hai người xác nhận, chặn đường tắt qua `POST /cash-shifts/:id/close`. Không yêu cầu gửi mật khẩu của người thứ hai trong payload. Lịch làm việc và đổi ca nhân viên là luồng khác đã có API.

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

### 3.3. Tệp và chứng từ dùng chung

| Mã | API đề xuất | Dữ liệu và hành vi |
|---|---|---|
| FILE-01 | `POST /files` | Tải tệp theo mục đích `STAFF_AVATAR, CHAIN_LOGO, EXPENSE_PROOF, RECEIPT_CERTIFICATE`. Trả `fileId, name, mimeType, size` và trạng thái kiểm tra. |
| FILE-02 | `GET /files/:id` | Tải nội dung hoặc trả URL có hạn sau khi kiểm tra quyền trên bản ghi đính kèm. |
| FILE-03 | `DELETE /files/:id` | Xóa tệp tạm chưa liên kết hoặc gỡ theo chính sách lưu trữ. Không xóa chứng từ đã chốt trái quyền. |

Có thể tái sử dụng hạ tầng ảnh sản phẩm. Kiểm tra loại và dung lượng tệp, chủ thể và quyền liên kết ở BE. Dọn tệp tạm khi tạo phiếu thất bại. Không dùng tên tệp làm bằng chứng đã tải lên. Xem M06 bên dưới.

### 3.4. Nhật ký thao tác

| Mã | API đề xuất | Dữ liệu và hành vi |
|---|---|---|
| AUD-01 | `GET /audit-logs` | Tra theo loại đối tượng, ID, nhân viên, hành động, thời gian và phạm vi. Phân trang, ẩn dữ liệu nhạy cảm. Ưu tiên thay quyền, ca, hoàn tiền, đổi trả và cấu hình. |

Nhật ký chỉ cần route đọc nếu có màn tra cứu. BE ghi sự kiện khi phát sinh. Lịch sử thay nguyên liệu theo từng công thức đã có API riêng.

## 4. Mở rộng API hiện có

M04 đã hoàn thành trong đợt 8B. Các mục còn lại là đề xuất mở rộng hoặc xác nhận quy tắc trên route hiện có.

| Mã | API hiện có | Phần cần bổ sung hoặc xác nhận |
|---|---|---|
| M01 · POS | `POST /pos/orders`, `POST /orders/quote` | Đã chốt được giỏ giữ bằng `draft: { id, lockVersion }`. Còn giảm thủ công, quyền, giới hạn và lý do. Nếu triển khai VAT, BE trả căn cứ tính, thuế suất, tiền thuế và tổng sau làm tròn. BE tính lại khi chốt. |
| M02 · Quyền | `GET /auth/me`, luồng đăng nhập và làm mới phiên | Trả quyền hiệu lực, phạm vi và phiên bản chính sách. Sau khi đổi quyền, cùng một chính sách phải được dùng ở giao diện, middleware và service. |
| M03 · Tên người thao tác | `GET /cash-shifts`, chi tiết mẻ, điều chuyển, kiểm kê và đối soát | Công thức đã có tên qua `actors`. Còn xác nhận và bổ sung tên người mở, giao, nhận, lập, đếm hoặc duyệt ở các nghiệp vụ còn lại. Trả dữ liệu tối thiểu theo quyền xem. Khi bảng nguồn thiếu tên, xử lý dữ liệu hoặc trả tên rỗng. |
| M05 · Công thức | Danh sách, chi tiết và cập nhật `/catalog/recipes` | Đã đọc và lưu `priority` P1–P3. Còn xác nhận giá vốn theo size và thời điểm định giá, cùng dữ liệu bước pha hoặc sản lượng nếu màn hình cần thêm. Thiếu giá nguyên liệu thì báo thiếu. |
| M06 · Gắn tệp | `/users/me/profile`, `/settings/general`, `/expenses`, `/inventory/receipts`, `/inventory/purchase-orders/:id/receipts` | Nhận và trả tham chiếu avatar, logo, chứng từ chi và chứng nhận theo lô. Giữ tương thích `attachmentName` cũ. Nếu cấu hình thu mua bắt buộc chứng nhận, kiểm tra khi nhận hàng. |
| M07 · Khuyến mãi | `/promotions`, `/promotions/:promotionId`, báo giá và tạo đơn | Đồng bộ nội dung ưu đãi, quy định viết tay đang lưu cục bộ. Nếu cần quà SKU riêng, chốt biến thể, số lượng, giá trị, tồn và hoàn trả. Chỉ thêm phạm vi ca khi khung giờ hiện có không đủ. Không cho FE tự cộng quà. |
| M08 · Ca và nhận hàng | `/inventory/settings`, `/inventory/distribution-matrix`, `/inventory/transfer-destinations`, luồng điều chuyển | Chốt lịch nhận theo chi nhánh và ca, ngoại lệ ngày, cách tính lượng còn thiếu và chênh lệch khi nhận. Nếu cần chốt chênh lệch riêng, lưu lý do, người quyết định và bút toán. Phân biệt tham số lưu tham chiếu với tác vụ tự chạy. |
| M09 · Tồn và báo cáo | `/inventory/reports/stock`, `/inventory/movements`, `/inventory/count-sheet`, `/reports/products` | Xác nhận mức chi tiết theo kho, lô, ca, thời điểm và đơn vị. Chỉ bổ sung chiều dữ liệu còn thiếu nếu màn hình cần. Thống nhất cách tính giá vốn và chỉ tiêu dự báo nếu triển khai. Không dùng số cấp kho cho từng lô. |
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

- **Đợt 8** · POS-01–06 và RCP-01–03 đã tích hợp. M04 đã hoàn thành với `GET /orders` trả `meta.summary`. COD đã tích hợp chọn ca theo phản hồi từ `POST /orders/:orderId/progress`. Xem [tổng kết đợt 8](TONG_KET_TICH_HOP_API_FE.md#8-tích-hợp-đợt-8a-đến-8e) để tra từng route và kết quả.
- **Nhân sự** · `POST /users`, `PATCH /users/:id/access`, `/staff-assignments`, `/users/me/profile`, `/users/:id/profile`, `/users/me/password`, `/users/me/sessions`, `/staff/work-shifts`, `/staff/shift-changes`. Không dùng đổi vai trò cá nhân thay cho ACL-02.
- **Hóa đơn và thanh toán** · `GET/POST /orders/:orderId/invoice` dùng **invoice số ít**, `GET /invoices`, `GET /invoices/:invoiceId`, `POST /payments/:paymentId/refunds`. Không đề nghị tạo lại API phát hành hóa đơn nội bộ, hoàn giao dịch hoặc đối soát ca.
- **Kho và chuỗi cung ứng** · Đã có nhóm kho, lô, quy đổi, tồn, ngưỡng và tắt cảnh báo, báo thiếu, nhà cung cấp, đơn mua, trả nhà cung cấp, nhận hàng, mẻ, truy vết, kế hoạch, điều chuyển, kiểm kê, đối soát và báo cáo kho. Dùng các route dưới `/inventory`. Không lấy danh sách thiếu của đợt 1–2 làm danh sách hiện hành.
- **Thiết lập** · Đã có `/settings/general`, `/settings/sales`, `/settings/notifications`, `/inventory/settings`, `/notifications`, `/notifications/inbox` và cập nhật thông báo theo ID. Kiểm tra trường còn thiếu trước khi thêm route cài đặt mới.
- **Chỉ cần FE** · Căn bố cục, hiển thị tên cột, menu dấu ba chấm, phân trang dựa trên tổng đã trả, in bằng trình duyệt và lưu tùy chọn giao diện. Không yêu cầu BE thêm API cho các thay đổi này.

## 7. Quy ước tích hợp và nghiệm thu

1. **Hợp đồng** · Giữ cách xác thực, CSRF, định dạng lỗi, `data`, `meta`, `page` và `pageSize` đang dùng. Cập nhật OpenAPI kèm ví dụ thành công, thiếu quyền, dữ liệu không hợp lệ và xung đột. Chốt tên field và enum trước khi FE triển khai.
2. **Phạm vi** · BE lấy người thao tác từ phiên, kiểm tra quyền và chi nhánh, kho, quầy trên từng đối tượng. FE chỉ ẩn thao tác theo quyền được cấp. Kiểm thử cả bốn vai trò và dữ liệu khác chi nhánh.
3. **Nhất quán** · Tiền VND nguyên, lượng kho theo đơn vị và độ chính xác hiện hành, ngày nghiệp vụ theo giờ Việt Nam. Phân biệt giá trị 0 với dữ liệu chưa có. Dùng phiên bản cho bản ghi có thể sửa đồng thời và khóa chống lặp cho thao tác có tác động tài chính hoặc tồn.
4. **Trường hợp bắt buộc thử** · Hai máy cùng khôi phục giỏ, mất phản hồi khi chốt, thu hồi quyền giữa phiên, dùng lại token đặt lại mật khẩu, hai người ký trùng, hoàn vượt hạn mức, tệp khác chi nhánh và công thức đổi sau bước xem trước. Kiểm tra cả trường hợp BE từ chối và đảm bảo không phát sinh bản ghi thừa.
5. **Bàn giao** · Mỗi nhóm cần có route thực tế, quyền, schema, ví dụ request và response, dữ liệu thử và kết quả kiểm thử với BE. Phân biệt bằng chứng gọi BE thật với kiểm thử bằng phản hồi mô phỏng.

### Thứ tự xử lý đề xuất sau đợt 8

1. Sửa hợp đồng xóa mã của POS-04 và kiểm thử giỏ đã có mã.
2. Chốt phạm vi P0 của ma trận phân quyền và khôi phục mật khẩu nhân viên.
3. Chốt quy trình P1 cho quầy, bàn giao, đổi trả theo dòng, tệp và nhật ký. Chọn các mở rộng từ mục 4 theo nhu cầu màn hình.

### Nguồn và giới hạn

Danh sách dựa trên router và schema BE tại mốc local đã nêu. Lỗi xóa mã đã được tái hiện bằng PATCH rồi GET với BE local. Chi tiết kiểm thử các phần hoàn thành nằm trong [tổng kết tích hợp FE](TONG_KET_TICH_HOP_API_FE.md).
