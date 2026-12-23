# MilktyWay · API cần bổ sung cho FE nội bộ

**Gửi nhóm BE và FE** · Đối chiếu FE nhánh `THuong` tại `5dfcbee` kèm các thay đổi local, BE tại [`287b54f`](https://github.com/AnnieEvar/MilktyWay-BE/tree/287b54facf24f5ceb103f64ac912b2d1f65e79d5) từ bản `origin/main` có sẵn trên máy. Chưa đối chiếu các commit remote mới hơn. Tiền tố chung là `/api/v1`.

**Phạm vi** gồm Admin, quản lý chi nhánh, thu ngân, kho và các nghiệp vụ nhân viên thực hiện trên web nội bộ. Không bao gồm web customer, đăng nhập khách, hồ sơ tự phục vụ, địa chỉ, yêu thích hay đơn do khách tự tạo.

## 1. Tóm tắt để chia việc

| Nhóm | Khối lượng đề xuất | Việc cần làm |
|---|---:|---|
| P0 | 11 thao tác HTTP mới | Giữ đơn POS, ma trận quyền động, quên mật khẩu nhân viên |
| P1 | 18 thao tác HTTP mới | Trạng thái quầy, bàn giao ca, đổi trả, tệp, công thức, nhật ký |
| Mở rộng | 10 nhóm hợp đồng | Bổ sung trường, quy tắc và dữ liệu trả về trên API hiện có |
| P2 | Theo quyết định nghiệp vụ | Gửi hóa đơn, hóa đơn điện tử, công nợ, thiết bị in, tự động hóa |
| Đã có | 8 API nhân viên tách khỏi đợt 7 | FE nối danh bạ, điểm và khiếu nại nếu mở phạm vi này. BE không tạo lại |

**29 thao tác P0–P1 là phương án thiết kế đề xuất**, đếm theo cặp phương thức và đường dẫn. Số lượng có thể giảm nếu BE ghép thao tác vào API hiện có. Các tên route, trường và quyền mới dưới đây cần được hai nhóm thống nhất trước khi code. Không cộng 29 vào số 111 của đợt 7 để suy ra tổng số API hệ thống.

Ưu tiên chốt hai quyết định đầu tiên.

1. **Giữ đơn** cần dùng lại sau khi đổi máy hay chỉ ở một trình duyệt? Nếu chỉ lưu tạm trên một máy, FE có thể tự làm. Các route POS bên dưới dành cho phương án lưu tập trung, chống hai quầy cùng lấy một giỏ.
2. **Ma trận quyền** có cho Admin thay đổi chính sách toàn chuỗi không? Nếu quyền cố định theo đặc tả, giữ ma trận chỉ đọc và FE bỏ nút lưu gây hiểu nhầm. Nếu cho sửa, BE phải thực thi quyền động trên mọi yêu cầu.

## 2. P0 · Các luồng đang bị chặn

### 2.1. POS · Giữ đơn, tìm và khôi phục

[PosCart.tsx](src/components/sales/PosCart.tsx) đang hiện cảnh báo cho nút Giữ đơn và Alt+H, hiển thị số 0 cố định và khóa ô tìm kiếm. [pos-drafts-store.ts](src/pages/shared/pos-drafts-store.ts) là mã lưu cục bộ cũ cho mô hình giỏ khác. Đơn giữ là giỏ **chưa chốt**. Đơn đã tạo đang chờ thanh toán đi theo luồng Payment hiện tại.

| Mã | API đề xuất | Dữ liệu và hành vi |
|---|---|---|
| POS-01 | `POST /pos/drafts` | Lưu giỏ, chi nhánh, quầy, ca, kênh, tên gợi nhớ, mã ưu đãi và tham chiếu hội viên nếu có. Trả ID, mã hiển thị, người giữ, thời điểm, trạng thái và phiên bản. |
| POS-02 | `GET /pos/drafts` | Lọc theo `branchId, terminalId, shiftId, status, q, page, pageSize`. Tìm theo mã, tên, điện thoại hoặc món trong phạm vi được phép. Trả `meta.total` cho bộ đếm, số ly và tổng tạm tính. |
| POS-03 | `GET /pos/drafts/:id` | Trả đủ dòng món, biến thể, topping, tùy chọn, số lượng, ghi chú, mã ưu đãi, phiên bản và trạng thái để xem trước khi lấy. |
| POS-04 | `PATCH /pos/drafts/:id` | Cập nhật giỏ hoặc giữ lại sau khi sửa. Kiểm tra `lockVersion` và quyền sở hữu phiên đang giữ. |
| POS-05 | `POST /pos/drafts/:id/resume` | Nhận phiên bản, quầy và ca đích. Giành quyền xử lý nguyên tử, trả giỏ và hạn giữ khóa. Báo rõ nếu quầy khác đang xử lý. |
| POS-06 | `POST /pos/drafts/:id/discard` | Hủy giỏ theo phiên bản và lý do. Lưu dấu vết, không cho hủy giỏ đã chuyển thành đơn. |

**Vòng đời đề xuất** · `HELD → CLAIMED → CONVERTED`. Khi giữ lại hoặc hết hạn khóa trước khi chốt, trở về `HELD`. Cho phép chuyển sang `DISCARDED` theo quyền. BE xác định người thao tác từ phiên. Không lưu dữ liệu thẻ hoặc mã xác thực trong giỏ.

- Khi giữ, chưa ghi doanh thu, trừ tồn, cộng điểm hoặc phát lệnh pha chế. FE chỉ xóa giỏ hiện tại sau khi BE xác nhận lưu thành công.
- Khi lấy lại, gọi `POST /orders/quote` để tính lại giá, tồn, menu, lựa chọn và ưu đãi. Trả lỗi theo dòng nếu món bị khóa. Không ghi đè giỏ hiện tại khi khôi phục thất bại.
- Khi bán, mở rộng `POST /pos/orders` nhận `draftId` và phiên bản hoặc mã nhận giỏ. Tạo đơn và đánh dấu giỏ đã chuyển đổi trong cùng giao dịch. Thử lại cùng khóa phải trả đúng đơn cũ. Thanh toán tiếp tục theo đơn đó.
- Cần thống nhất ai được lấy giỏ của người khác, phạm vi đổi quầy, xử lý giỏ khi đóng ca và thời hạn lưu. Mặc định đề xuất giới hạn theo người giữ và chi nhánh.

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

### 3.4. Công thức và truy vết

| Mã | API đề xuất | Dữ liệu và hành vi |
|---|---|---|
| RCP-01 | `POST /catalog/recipes/substitutions/preview` | Nhận nguyên liệu cũ, mới, lượng, đơn vị, các công thức mục tiêu. Trả thay đổi dự kiến, phiên bản, món và mẻ liên quan, chi phí nếu có, lỗi quy đổi và mã xem trước. |
| RCP-02 | `POST /catalog/recipes/substitutions` | Áp dụng theo mã xem trước, lý do và phương án xử lý mẻ. Tạo phiên bản mới qua quy trình duyệt hiện có. Không sửa ngược lịch sử mẻ đã sản xuất. |
| RCP-03 | `GET /catalog/recipes/:recipeId/substitutions` | Lịch sử thay thế, trước và sau, người thực hiện, thời điểm, lý do, phiên bản liên quan. Có thể trả cùng API chi tiết. |
| AUD-01 | `GET /audit-logs` | Tra theo loại đối tượng, ID, nhân viên, hành động, thời gian và phạm vi. Phân trang, ẩn dữ liệu nhạy cảm. Ưu tiên thay quyền, ca, hoàn tiền, đổi trả và cấu hình. |

[RecipesPage](src/pages/production/RecipesPage.tsx) có thao tác thay nguyên liệu hàng loạt và mức ưu tiên. Dùng lại luồng gửi, duyệt và áp dụng phiên bản. Nhật ký chỉ cần route đọc nếu có màn tra cứu, BE vẫn cần ghi các sự kiện khi phát sinh.

## 4. Mở rộng API hiện có

Ưu tiên mở rộng hợp đồng cũ để FE tiếp tục dùng mã đã tích hợp. Đây là 10 nhóm thay đổi, không phải 10 route mới. Các trường dưới đây là gợi ý nếu dữ liệu tương đương chưa có.

| Mã | API hiện có | Phần cần bổ sung hoặc xác nhận |
|---|---|---|
| M01 · POS | `POST /pos/orders`, `POST /orders/quote` | Hỗ trợ chuyển giỏ giữ thành đơn như POS-05. Tách giảm thủ công khỏi mã khuyến mãi, kiểm tra quyền, giới hạn và lý do. Nếu cho phép VAT, trả căn cứ tính, thuế suất, tiền thuế và tổng sau làm tròn. BE tính lại khi chốt. Không tin tổng tiền từ FE. |
| M02 · Quyền | `GET /auth/me`, luồng đăng nhập và làm mới phiên | Trả quyền hiệu lực, phạm vi và phiên bản chính sách. Sau khi đổi quyền, cùng một chính sách phải được dùng ở giao diện, middleware và service. |
| M03 · Tên người thao tác | `GET /cash-shifts`, chi tiết công thức, mẻ, điều chuyển, kiểm kê và đối soát | Bổ sung tên hiển thị bên cạnh ID người mở, giao, nhận, lập, đếm và duyệt. Chỉ trả thông tin tối thiểu theo quyền xem chứng từ. Tránh buộc FE tải toàn bộ `/users`. ID seed không khớp tài khoản cần xử lý dữ liệu hoặc trả tên rỗng, không gán người giả. |
| M04 · Tổng đơn | `GET /orders`, `GET /orders/counts` | [SalesListPage](src/pages/sales/SalesListPage.tsx) còn để trống doanh thu và lợi nhuận theo lọc. Trả `meta.summary` theo cùng điều kiện, trên toàn bộ trang, gồm doanh thu, giảm, hoàn, giá vốn và lợi nhuận nếu có cơ sở phân bổ. Không dùng tổng của trang hiện tại. Nếu chỉ tính lãi gộp, FE phải đổi nhãn. |
| M05 · Công thức | `GET /catalog/recipes`, chi tiết và API cập nhật công thức | Cho đọc và lưu `priority` theo quyền, phiên bản và quy tắc duyệt. Xác nhận cách trả bước pha, sản lượng, giá vốn theo size và thời điểm định giá. Thiếu giá nguyên liệu thì báo thiếu, không quy về 0. |
| M06 · Gắn tệp | `/users/me/profile`, `/settings/general`, `/expenses`, `/inventory/receipts`, `/inventory/purchase-orders/:id/receipts` | Nhận và trả tham chiếu avatar, logo, chứng từ chi và chứng nhận theo lô. Giữ tương thích `attachmentName` cũ. Nếu cấu hình thu mua bắt buộc chứng nhận, kiểm tra khi nhận hàng. |
| M07 · Khuyến mãi | `/promotions`, `/promotions/:promotionId`, báo giá và tạo đơn | Đồng bộ nội dung ưu đãi, quy định viết tay đang lưu cục bộ. Nếu cần quà SKU riêng, chốt biến thể, số lượng, giá trị, tồn và hoàn trả. Chỉ thêm phạm vi ca khi khung giờ hiện có không đủ. Không cho FE tự cộng quà. |
| M08 · Ca và nhận hàng | `/inventory/settings`, `/inventory/distribution-matrix`, `/inventory/transfer-destinations`, luồng điều chuyển | Chốt lịch nhận theo chi nhánh và ca, ngoại lệ ngày, cách tính lượng còn thiếu và chênh lệch khi nhận. Nếu cần chốt chênh lệch riêng, lưu lý do, người quyết định và bút toán. Phân biệt tham số lưu tham chiếu với tác vụ tự chạy. |
| M09 · Tồn và báo cáo | `/inventory/reports/stock`, `/inventory/movements`, `/inventory/count-sheet`, `/reports/products` | Xác nhận mức chi tiết theo kho, lô, ca, thời điểm và đơn vị. Chỉ bổ sung chiều dữ liệu còn thiếu nếu màn hình cần. Thống nhất cách tính giá vốn và chỉ tiêu dự báo nếu triển khai. Không dùng số cấp kho cho từng lô. |
| M10 · Báo cáo và xuất dữ liệu | `/reports/dashboard`, `/reports/sales`, `/reports/profit-loss`, `/reports/export` | BE đã có xử lý hoàn tiền trong [metrics.ts](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54f/src/modules/report/domain/metrics.ts). Kiểm tra cùng kỳ, cùng chi nhánh và trường hợp hoàn khác ngày bán, hoàn một phần, đổi trả, VAT. Chỉ bổ sung chỉ tiêu hoặc loại xuất còn thiếu. Không tạo lại báo cáo đã có. |

## 5. P2 · Chỉ triển khai khi xác nhận nghiệp vụ

| Nhu cầu | API đề xuất có điều kiện | Cần chốt trước |
|---|---|---|
| Gửi chứng từ đã phát hành | `POST /invoices/:id/send`, `GET /invoices/:id/deliveries` | Kênh email hoặc kênh khác, người nhận, trạng thái gửi, chống gửi lặp. In hoặc tải bản hiện có bằng trình duyệt có thể làm ở FE. |
| Hóa đơn điện tử qua nhà cung cấp | `POST /invoices/:id/e-invoice`, `GET /invoices/:id/e-invoice` | Phân biệt với hóa đơn nội bộ đã có. Chốt nhà cung cấp, trạng thái, mã tra cứu, đồng bộ lỗi và quy trình điều chỉnh trước khi mở tích hợp. |
| Công nợ bán sỉ | `POST /orders/:orderId/receivables`, `GET /receivables`, `GET /receivables/:id`, `POST /receivables/:id/collections` | Đối tượng được nợ, hạn mức, kỳ hạn, số đã thu, còn nợ, liên kết thanh toán và cách ghi nhận doanh thu. |
| Máy in phiếu pha, ngăn kéo tiền | Nếu có dịch vụ thiết bị tập trung, cân nhắc `POST /pos-terminals/:id/print-jobs`, `GET /print-jobs/:id`, `POST /pos-terminals/:id/drawer-events` | Nếu dùng in trình duyệt hoặc SDK tại máy quầy, không cần API điều khiển thiết bị. Nhật ký mở két khác với lệnh mở két thực tế. |
| Tự động hóa tồn kho | Ưu tiên dùng `/inventory/settings`, chỉ thêm tài nguyên lịch nếu có nhiều lịch theo kho | Xác định cảnh báo đến kỳ kiểm kê, giới hạn hao hụt, đề xuất điều chuyển, lịch nhận và người xác nhận. Không tự xuất hoặc hủy tồn chỉ vì đến hạn. |

## 6. API đã có, không yêu cầu BE viết lại

### 6.1. Tám API chỉ dành cho nhân viên trong phạm vi mở rộng

Đây là các thao tác nội bộ đã tách riêng khỏi kế hoạch 111 API. Không đưa endpoint tự phục vụ của web customer vào kế hoạch này. FE cần xác nhận phạm vi trước khi nối thêm.

| Đường dẫn và phương thức đã có | Nơi dùng nếu triển khai |
|---|---|
| `GET /customers/lookup` | Nhân viên tra hội viên tại quầy. Đối chiếu quyền và cách dùng với báo giá POS. |
| `GET /customers` | Danh bạ hội viên của nhân viên |
| `POST /customers` | Nhân viên đăng ký hội viên theo quy trình được phép |
| `GET /customers/:customerId` | Chi tiết hội viên nội bộ |
| `GET /customers/:customerId/loyalty-transactions` | Nút lịch sử điểm trong báo cáo hội viên |
| `GET /complaints` | Danh sách khiếu nại trong phạm vi nhân viên |
| `GET /complaints/:complaintId` | Chi tiết khiếu nại |
| `POST /complaints/:complaintId/respond` | Phản hồi khiếu nại theo quyền |

Nguồn đối chiếu gồm [router Promotion](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54f/src/modules/promotion/http/promotion.routes.ts) và [router Order](https://github.com/AnnieEvar/MilktyWay-BE/blob/287b54f/src/modules/order/http/order.routes.ts). Dòng thông báo thiếu lịch sử điểm ở [CustomerReportPage](src/pages/reports/CustomerReportPage.tsx) cần cập nhật phía FE.

### 6.2. Các hợp đồng cần tái sử dụng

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

### Thứ tự ghép FE đề xuất

- **Đợt 8A** · POS-01–06 và phần giỏ của M01. Kiểm tra giữ, thoát, lấy lại, sửa, hủy, chốt đơn và thử lại sau mất kết nối.
- **Đợt 8B** · ACL-01–03, M02 và nhật ký đổi quyền. AUTH-01–02 có thể làm song song.
- **Đợt 8C** · SHIFT-01–05, M03 và RET-01–06. Chốt trách nhiệm đối soát tiền và kho trước khi mở ghi.
- **Đợt 8D** · FILE-01–03, RCP-01–03 và phần mở rộng còn lại được duyệt. P2 chỉ lập lịch sau khi xác nhận nhu cầu.

### Nguồn và giới hạn

Đối chiếu mã FE hiện hành, các router và schema BE trong Git local. Xem [tổng kết tích hợp FE](TONG_KET_TICH_HOP_API_FE.md) để tra phương thức, đường dẫn, màn hình và nguồn kiểm thử, bao gồm 35 API của đợt 7. Đây là rà soát hợp đồng tĩnh để chia việc. Nếu BE đã thay đổi sau mốc trên, cần đối chiếu lại trước khi tạo ticket.
