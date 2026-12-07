# Tổng kết tích hợp API FE nội bộ MilktyWay

Giao diện chuẩn lấy từ commit FE `2c251c9` của `C:\OOAD`. Các màn nghiệp vụ chính dùng lại bố cục, bảng và biểu mẫu trước tích hợp. Sidebar, cây menu và CSS giữ theo bản chuẩn. FE bổ sung đường dẫn **Quản lý tùy chọn** ở danh sách món và hai thao tác xóa ở chi tiết món. Dữ liệu hiển thị lấy từ BE trên các màn đã nối. Khi API thiếu trường, FE hiển thị `—`, giữ trường ở chế độ chỉ đọc hoặc báo chức năng chưa có API.

Ngày 07/12/2026, FE nội bộ trên nhánh `THuong` đã nối đủ 13 API của phân hệ Đơn hàng dành cho nội bộ qua bốn bước gồm đọc đơn, POS, đơn online và pha chế, hủy đơn. BE local dùng `main` tại `375838c`, bản bổ sung router Đơn hàng và tài liệu OpenAPI cho Catalog và Đơn hàng. Các đường dẫn API nghiệp vụ dưới đây lược tiền tố `/api/v1`. [Thay đổi trên BE](https://github.com/AnnieEvar/MilktyWay-BE/compare/bbc2be3b7fc56ee29ca5975dd5020092e4230dc1...375838cfe96b602659dff6b5424ad2ad89a12405) · [Đối chiếu API Customer FE](./DOI_CHIEU_API_CUSTOMER_FE.md)

## Đối chiếu toàn bộ route BE

| Phân hệ BE | Tổng theo phương thức HTTP và đường dẫn | Có luồng gọi từ FE | Chưa nối vào FE |
| --- | ---: | ---: | --- |
| Xác thực và nhân viên | 8 | 8 | — |
| Chi nhánh, quầy và ca bán | 10 | 10 | — |
| Catalog, menu, giá và công thức | 50 | 49 | 1 báo giá cũ đã được thay thế |
| Danh mục nguyên liệu và đơn vị | 5 | 5 | — |
| Đơn hàng, POS và pha chế | 13 | 13 | — |
| **Tổng trong phạm vi FE nội bộ** | **86** | **85** | **1 báo giá cũ đã được thay thế** |

BE có tổng cộng 95 API nghiệp vụ. Chín API dành riêng cho website khách gồm năm API OTP, hội viên và hồ sơ đã có trước đây, cùng bốn API đặt và theo dõi đơn online mới. API báo giá đơn dùng chung được tính một lần trong 86 API nội bộ. Cột **Có luồng gọi từ FE** tính các thao tác có điểm gọi trong mã FE, kể cả thao tác mở bằng đường dẫn trực tiếp. [Router Đơn hàng](https://github.com/AnnieEvar/MilktyWay-BE/blob/375838cfe96b602659dff6b5424ad2ad89a12405/src/modules/order/http/order.routes.ts#L51-L86)

POS dùng `POST /orders/quote` thay cho `POST /catalog/price-quotes`.

Năm route phục vụ hạ tầng gồm `GET /health/live`, `GET /health/ready`, `GET /openapi.json`, `GET /docs` và `GET /docs/scalar.js`. Kiểm kê dựa trên năm router nghiệp vụ đã gắn trong ứng dụng. [OpenAPI](https://github.com/AnnieEvar/MilktyWay-BE/blob/375838cfe96b602659dff6b5424ad2ad89a12405/src/docs/openapi.ts#L23-L38)

### 6 API vừa bổ sung thao tác FE

| API | Thao tác trên FE |
| --- | --- |
| `POST /catalog/option-groups`, `PATCH /catalog/option-groups/:optionGroupId`, `POST /catalog/option-groups/:optionGroupId/values`, `PATCH /catalog/option-values/:optionValueId` | Vào **Danh sách món → Quản lý tùy chọn** (`/inventory/option-groups`), thêm hoặc sửa nhóm và giá trị. Dùng quyền `catalog.manage`. [Cách dùng và các trường của API](./GIAI_THICH_API_TUY_CHON_CATALOG.md) |
| `DELETE /catalog/products/:productId` | Trong **Chi tiết món**, quản trị viên chọn **Xóa món** và xác nhận. Nút chỉ hiện với bản nháp. BE kiểm tra món còn tham chiếu trước khi xóa. Xóa thành công quay về danh sách. |
| `DELETE /catalog/products/:productId/image` | Trong **Chi tiết món**, quản trị viên chọn **Xóa ảnh món** khi món có ảnh đã lưu. Sau xác nhận và xóa thành công, FE tải lại chi tiết. |

### 5 API Kho đã nối

| API | Thao tác trên FE |
| --- | --- |
| `GET /inventory/units` | Đọc đơn vị cơ sở cho màn `/inventory/units` và ô chọn đơn vị trên form thêm nguyên liệu. |
| `GET /inventory/items` | Đọc danh mục cho màn `/inventory/ingredients` theo phân trang BE. Ô tìm kiếm và bộ lọc nhóm dùng danh mục đã tải. Form tạo món và form công thức ở `/production/recipes/operations` lấy UUID thật cho nguyên liệu và bán thành phẩm. |
| `GET /inventory/items/:id` | Bấm tên nguyên liệu để xem chi tiết hiện tại. FE lấy `lockVersion` từ phản hồi trước khi lưu thay đổi. |
| `POST /inventory/items` | Nút **Thêm nguyên liệu** gửi mã, tên, nhóm, UUID đơn vị chuẩn, ngưỡng tồn an toàn, bảo quản và hạn dùng. |
| `PATCH /inventory/items/:id` | Nút **Cập nhật ngưỡng an toàn** gửi `lockVersion` và `minimum`. Nếu BE trả xung đột phiên bản, nút **Tải dữ liệu mới** đọc lại chi tiết để người dùng nhập lại trên phiên bản mới. |

Quyền đọc các API Kho là `inventory.read`. Chỉ `ADMIN` được thấy và dùng hai thao tác ghi. Bố cục bảng, bộ lọc và biểu mẫu được giữ. Ô đơn vị chuẩn chọn từ danh mục BE. Các chỉ số và ô dữ liệu lô/tồn hiển thị `—` khi BE chưa có API. Quy đổi vẫn lưu trong trình duyệt. BE còn hỗ trợ đổi tên, bảo quản và hạn dùng qua cùng API PATCH. Màn hiện có thao tác sửa ngưỡng an toàn. [Router Kho](https://github.com/AnnieEvar/MilktyWay-BE/blob/bbc2be3b7fc56ee29ca5975dd5020092e4230dc1/src/modules/inventory/http/inventory.routes.ts#L29-L35) · [Schema Kho](https://github.com/AnnieEvar/MilktyWay-BE/blob/bbc2be3b7fc56ee29ca5975dd5020092e4230dc1/src/modules/inventory/http/inventory.schema.ts) · [Quyền trong service](https://github.com/AnnieEvar/MilktyWay-BE/blob/bbc2be3b7fc56ee29ca5975dd5020092e4230dc1/src/modules/inventory/application/inventory.service.ts#L15-L25)

## Các API đã nối

| FE | API đã dùng | Hành vi |
| --- | --- | --- |
| `/login`, `/logout`, `/profile` | `POST /auth/login`, `GET /auth/me`, `GET /auth/csrf`, `POST /auth/refresh`, `POST /auth/logout`, `GET /cash-shifts` khi có chi nhánh | Đăng nhập, khôi phục phiên khi tải lại, đăng xuất, phân quyền và phạm vi theo hồ sơ thật. Hồ sơ đọc thông tin tài khoản và phân công. |
| `/inventory/branches` | `GET/POST /branches`, `PATCH /branches/:id`, `GET /pos-terminals`, `GET /users` | Danh sách, xem chi tiết từ dữ liệu danh sách, thêm/sửa, giờ hoạt động và trạng thái. Tổng số quầy và quản lý lấy từ quầy và phân công. |
| `/inventory/categories` | `GET/POST /catalog/categories`, `PATCH /catalog/categories/:id`, `GET /catalog/products` | Danh sách, đếm món theo nhóm, thêm/sửa tên, mô tả và trạng thái. |
| `/inventory/products`, `/inventory/products/:id`, `/inventory/products/new` | `GET/POST /catalog/products`, `GET/PATCH /catalog/products/:id`, `GET /catalog/option-groups`, `GET /catalog/products/:id/readiness`, `POST /catalog/products/:id/activate`, `PUT /catalog/products/:id/image`, API công thức và khóa bán | Danh sách, chi tiết, lọc theo nguyên liệu trong công thức đã duyệt và xem trạng thái các phiên bản công thức. Form thêm món dùng topping đang hoạt động từ BE và lưu chọn/mặc định cùng giá riêng khởi tạo nếu có nhập giá. BE tạo công thức ban đầu của size khi có nguyên liệu hợp lệ. Form sửa hiển thị topping đã lưu, chỉnh trong cấu hình tùy chọn món và bảng giá. Tải ảnh qua ô chọn tệp có sẵn, BE phải cấu hình R2. |
| `/inventory/products` | `GET/POST /catalog/branches/:branchId/menu-locks`, `POST /catalog/menu-locks/:lockId/release` | Hiển thị và áp dụng khóa món theo phạm vi chi nhánh, dùng thao tác khóa/mở khóa của màn cũ. |
| `/production/recipes` | `GET/POST /catalog/recipes`, `GET/PATCH /catalog/recipes/:id`, `POST /catalog/recipes/:id/submit`, `POST /catalog/recipes/:id/approve` | Danh sách và chi tiết công thức, định lượng, quy tắc đường/đá, bước pha chế, tạo/sửa nháp và gửi duyệt/duyệt. Danh sách chọn nguyên liệu dùng UUID xuất hiện trong công thức BE. |
| `/sales/pos` | `GET /catalog/menu?branchId=…`, `GET /catalog/menu/products/:productId?branchId=…`, `GET /cash-shifts`, `POST /orders/quote`, `POST /pos/orders` | Ca của quầy và menu theo chi nhánh của phiên. Chọn size, đường, đá, topping theo từng món. POS bán trực tiếp tại quầy và báo giá khi thay đổi giỏ hoặc hội viên. Quầy có ca mở mới lập đơn. BE ghi đơn và khoản thu cùng lúc, trả mã đơn và số tiền thối. FE chờ xác nhận khi giá đổi và giữ yêu cầu để gửi lại nếu mất phản hồi. |
| `/sales`, `/sales?orderId=…` | `GET /orders`, `GET /orders/counts`, `GET /orders/:idOrCode`, `POST /orders/:orderId/accept`, `POST /orders/:orderId/reject`, `POST /orders/:orderId/progress` | Danh sách, lọc, phân trang và số đơn chờ theo chi nhánh. Chi tiết hiển thị món, khoản thu và lịch sử. Thu ngân tiếp nhận hoặc từ chối kèm lý do. Đơn online đang giao có thao tác xác nhận đã giao, kèm xác nhận đã thu tiền nếu còn COD. |
| `/sales?cancelRequests=1`, `/sales?orderId=…` | `POST /orders/:orderId/cancel`, `GET /order-cancel-requests`, `POST /order-cancel-requests/:requestId/approve`, `POST /order-cancel-requests/:requestId/reject` | Danh sách yêu cầu hủy đang chờ có phân trang và dùng phạm vi chi nhánh. Hủy trực tiếp, duyệt hoặc từ chối yêu cầu ở chi tiết đơn, theo quyền và trạng thái đơn. |
| `/sales/preparation` | `GET /kitchen/queue?branchId=…`, `POST /orders/:orderId/progress`, `POST /catalog/requirements` | Hàng đợi theo chi nhánh phân công, một thẻ mỗi đơn. Thu ngân và quản lý cập nhật pha chế, sẵn sàng, bàn giao tại quầy hoặc giao đi. Xem định lượng và bước pha theo UUID món, tùy chọn và số ly. |
| `/sales/shifts` | `GET /pos-terminals`, `GET /cash-shifts`, `POST /cash-shifts/open`, `POST /cash-shifts/:id/close`, `GET /cash-shifts/:id/summary` | Quầy và ca theo vai trò/phân công, mở ca với tiền đếm đầu ca, đóng ca với tiền thực đếm và ghi chú, xem tóm tắt theo quyền. |
| `/users`, `/users/roles` | `GET /users`, `GET /branches`, quyền phiên từ `GET /auth/me` | Danh sách, vai trò, phân công và chi tiết nhân viên. Ma trận bốn vai trò vẫn hiển thị theo mẫu giao diện để tham khảo. Quyền truy cập thực tế đến từ phiên BE. |

## Đường dẫn mở trực tiếp

Các chức năng dưới đây dùng API đã có và mở bằng đường dẫn trực tiếp để giữ bố cục và mục menu của các màn cũ.

| Đường dẫn FE | Chức năng và API |
| --- | --- |
| `/inventory/branches?zones=CN01` | Sửa vùng giao hàng cho mã hoặc UUID chi nhánh. `PUT /branches/:id/delivery-zones` thay toàn bộ danh sách vùng của chi nhánh. |
| `/inventory/products/new?mode=catalog` | Tạo món với đầy đủ loại đồ uống, đồ ăn hoặc combo bằng `POST /catalog/products`. |
| `/inventory/products/:id?config=variant` | Thêm size bằng `POST /catalog/products/:id/variants`. Thêm `&variantId=<UUID size>` để sửa size bằng `PATCH /catalog/variants/:id`. |
| `/inventory/products/:id?config=options`, `?config=combo`, `?config=locks` | Tùy chọn món bằng `GET /catalog/option-groups` và `PUT /catalog/products/:id/options`, thành phần combo bằng `PUT /catalog/products/:id/combo-items`, hoặc khóa món theo chi nhánh. |
| `/inventory/products/:id?config=status` | Mở hoặc ngừng bán qua `POST /catalog/products/:id/activate` và `POST /catalog/products/:id/deactivate`. Mở bán kiểm tra `readiness`. |
| `/inventory/price-lists` | `GET/POST /catalog/price-lists` và `GET/PATCH/DELETE /catalog/price-lists/:id` để xem, tạo, sao chép, sửa và xóa nháp. Dùng `POST` với các hậu tố `/submit`, `/withdraw`, `/approve`, `/reject`, `/apply` theo quyền. Tra giá bằng `GET /catalog/prices`. |
| `/production/recipes/operations` | `GET/POST /catalog/recipes` và `GET/PATCH/DELETE /catalog/recipes/:id` cho công thức theo size, topping hoặc bán thành phẩm. Tạo phiên bản từ bản có sẵn và dùng các thao tác `POST` `/submit`, `/withdraw`, `/approve`, `/reject`, `/apply` theo quyền. `POST /catalog/requirements` tính định lượng và lấy bước pha chế. |
| `/sales/shifts/operations` | Tạo quầy qua `POST /pos-terminals` và các thao tác quầy/ca với quyền BE. |
| `/users/operations` | Đổi vai trò hoặc khóa/mở tài khoản bằng `PATCH /users/:id/access`. Phân công qua `POST /staff-assignments`. |

## Request sai quyền và request dư đã xử lý

| Luồng | Thay đổi và kết quả trên máy |
| --- | --- |
| Thu ngân mở trực tiếp chi tiết món với `?config=locks` | FE kiểm tra `catalog.branchAvailability` trước khi mở cấu hình. Luồng giảm từ 11 xuống 7 request trong lần đo, chỉ còn một request đọc chi nhánh và không gọi `menu-locks`. Quản trị viên vẫn khóa và gỡ khóa được. |
| Chi tiết món → Chỉnh sửa tùy chọn | Trang chi tiết đọc loại nhóm từ phản hồi của món. Trình sửa gọi `GET /catalog/option-groups` một lần khi mở. |
| Công thức → Tạo công thức hoặc Tính định lượng | Hai hộp thoại dùng danh sách món đã tải ở trang chính. Form tạo gọi một request danh mục nguyên liệu. Nhóm tùy chọn chỉ tải khi chọn đối tượng là giá trị tùy chọn. Hộp thoại định lượng chỉ tải chi tiết món khi người dùng chọn món. |
| Mở form Tạo món khi đăng nhập quản trị | Giảm từ 30 xuống **3 request** với dữ liệu thử. Form đọc danh mục nguyên liệu, nhóm món và tùy chọn. |
| Mở chi tiết món khi đăng nhập quản trị | Giảm từ 20 xuống **18 request** khi mở bằng UUID. Mở bằng mã món chỉ tìm theo mã trước khi đọc chi tiết. Màn vẫn tải trạng thái khóa từng chi nhánh để giữ thông tin khóa toàn chuỗi theo bố cục hiện có. Mở cấu hình khóa và chọn chi nhánh dùng lại dữ liệu đã tải. |

POS dùng chung cơ chế tải dữ liệu có chống gọi lặp. Mỗi lượt mở gửi một request menu ở cả Vite dev và bản build. Phiên trình duyệt mới có thể nhận `401` từ `GET /auth/csrf?kind=STAFF` khi chưa có cookie rồi đăng nhập bình thường. Khi tải lại với phiên hợp lệ, FE gọi CSRF, làm mới phiên và đọc hồ sơ.

## API và dữ liệu còn thiếu

### Tóm tắt việc còn lại ngày 08/12/2026

- **Danh sách đơn** — BE cần hỗ trợ lọc riêng theo **Ca làm việc**, **Pha chế** và **Giao nhận** trong `GET /orders`. Cần thêm số liệu cho **Doanh thu tích lũy**, **Lợi nhuận ròng** và API **Xuất dữ liệu** theo bộ lọc.
- **Bill và hoàn tiền** — **Xem Bill** đã đọc dữ liệu thật từ chi tiết đơn. Còn thiếu phát hành và tra cứu hóa đơn, dữ liệu hoặc nghiệp vụ để in Bill/KOT và gửi hóa đơn cho khách, cùng luồng hoàn tiền sau khi đóng ca và trả đổi.
- **KDS** — API định lượng cần trả thêm **Loại** nguyên liệu và **Chuẩn M/ly**. Hai cột giữ ở vị trí cũ và hiện `—` khi thiếu dữ liệu.
- **Kiểm thử và lỗi nhỏ** — Cần thử tải/xóa ảnh trên Cloudflare R2 thật. Form danh mục vẫn cho gửi mã có dấu `_`, sau đó BE trả `422`. Một ca kiểm thử dữ liệu mẫu ở BE phụ thuộc giờ chạy vì số thứ tự đơn bắt đầu lại mỗi ngày.
- **Báo giá POS** — Tiếp tục dùng `POST /orders/quote`. Route cũ `POST /catalog/price-quotes` đã được thay thế trong POS.

| Phạm vi | Thiếu phía BE hoặc cần thêm dữ liệu |
| --- | --- |
| Nhân sự và hồ sơ | Cần API tạo tài khoản, sửa hồ sơ, quên/cấp lại và đổi mật khẩu nhân viên. Hiện tài khoản được tạo bằng script provisioning của BE. Còn thiếu API đọc/lưu ma trận quyền tùy chỉnh, lịch sử phân công, lịch làm theo nhân viên và thời điểm đăng nhập cuối. Thiếu danh sách kho theo quyền gồm UUID, mã, tên, chi nhánh và trạng thái. Form phân công hiện nhận UUID kho. |
| Chi nhánh | Trường phân vùng nội bộ của chi nhánh và lịch nhận nguyên liệu từng ca. Vùng giao hàng là dữ liệu riêng. |
| Ngày tạo món | `GET /catalog/products` trả `updatedAt` và thiếu `createdAt`. Thẻ **Mới 30 ngày qua** hiển thị `—`, bộ lọc và sắp xếp theo ngày tạo tạm ngưng. FE giữ ngày chỉnh sửa và ngày tạo riêng. `GET /catalog/products/:id` vẫn có ngày tạo cho từng món. |
| Catalog, công thức và kho | Đã đọc danh mục nguyên liệu, bán thành phẩm và đơn vị qua API Kho. Còn thiếu quy đổi đơn vị trên máy chủ, tồn theo lô/quầy, giá vốn, thay nguyên liệu hàng loạt kèm cập nhật mẻ và lưu thứ tự ưu tiên công thức. |
| Quy tắc và định lượng topping | API tạo món gắn topping theo nhóm, đặt mặc định và gửi giá khởi tạo. Định lượng lưu ở công thức của giá trị tùy chọn. API hỗ trợ điều kiện bắt buộc theo nhóm. Form thêm món giữ ô định lượng để tham chiếu và tạm khóa lựa chọn bắt buộc cho từng topping. |
| Bảng giá và duyệt công thức | Giá hiện dùng toàn chuỗi, theo size và tùy chọn chung/riêng theo món. Cần hợp đồng cho giá theo chi nhánh/kênh, quy tắc ưu tiên và thời gian hiệu lực. API thay toàn bộ dòng giá có giới hạn JSON 16 KiB dù schema nhận tối đa 2.000 dòng. Bảng lớn cần cập nhật theo dòng hoặc theo lô có kiểm soát phiên bản. BE kiểm tra chính sách tách người tạo và người duyệt, còn thiếu dữ liệu về các thao tác hợp lệ để FE biết trước khi người dùng bấm duyệt/áp dụng. |
| POS, thanh toán và hóa đơn | BE đã có tạo, đọc, hủy đơn, hàng đợi pha chế và tra hội viên trong báo giá POS. Còn thiếu API đơn giữ, xác minh giao dịch qua cổng thanh toán, hoàn tiền sau khi đóng ca, trả đổi, hóa đơn, báo hết nguyên liệu như một nghiệp vụ riêng, voucher và VAT. Tổng kết ca hiện chưa cộng khoản thu của các đơn để đối soát. [Hợp đồng Order](https://github.com/AnnieEvar/MilktyWay-BE/blob/375838cfe96b602659dff6b5424ad2ad89a12405/doc/modules/order/03-api-contract.md#L353-L371) · [Hợp đồng tóm tắt ca](https://github.com/AnnieEvar/MilktyWay-BE/blob/375838cfe96b602659dff6b5424ad2ad89a12405/src/modules/branch/http/branch.openapi.ts#L126-L139) |
| Ca bán và quầy | API hiện cho tạo quầy và ghi nhận tiền đếm đầu/cuối ca. Còn thiếu sửa thông tin và bật/tắt quầy, xử lý quầy có ca mở, gửi/rút yêu cầu chốt ca, xác nhận bằng phiên của bên thứ hai và lịch sử bàn giao. Kiểm kê theo lô và đối soát cần giao dịch thu/hoàn, số tiền kỳ vọng, nguyên nhân chênh lệch và duyệt sai lệch. |
| Danh sách đơn hàng · Pha chế và Giao nhận | Cần mở rộng `GET /orders` để nhận hai bộ lọc riêng theo trạng thái **Pha chế** và **Giao nhận**, khớp hai cột đang hiển thị trên FE. BE hiện trả hai trạng thái này trong từng dòng nhưng chỉ nhận bộ lọc `status` chung. Hai bộ lọc cũ giữ nguyên vị trí và tạm khóa. FE đã bỏ bộ lọc chung **Trạng thái đơn** khỏi biểu mẫu. [Hợp đồng danh sách đơn](https://github.com/AnnieEvar/MilktyWay-BE/blob/375838cfe96b602659dff6b5424ad2ad89a12405/src/modules/order/http/order.schema.ts#L118-L141) |
| Danh sách đơn hàng · Ca làm việc | `GET /orders/:idOrCode` đã trả `shiftId` ở chi tiết đơn. Cần bổ sung lọc theo ID ca trong `GET /orders`, áp dụng trước khi phân trang và tính tổng số kết quả. Bộ lọc **Ca làm việc** giữ vị trí cũ và tạm khóa. |
| Danh sách đơn hàng · Báo cáo và xuất dữ liệu | **Doanh thu tích lũy** và **Lợi nhuận ròng** hiển thị `—` ở vị trí cũ. BE chưa trả tổng doanh thu và chưa có giá vốn, chi phí để tính lợi nhuận ròng. Nút **Xuất dữ liệu** tạm khóa vì chưa có API xuất danh sách theo bộ lọc. |
| KDS · Bảng công thức | Hai cột **Loại** và **Chuẩn M/ly** đã được khôi phục và hiển thị `—`. `POST /catalog/requirements` chưa trả phân loại F0/F1 hoặc định lượng chuẩn cho một ly size M. Tên nguyên liệu, đơn vị, tổng lượng cần đong và bước pha vẫn lấy từ BE. |
| Xem Bill · Hóa đơn cho đơn BE | **Xem Bill** mở lại mẫu hóa đơn cũ. `GET /orders/:idOrCode` cung cấp mã đơn, chi nhánh, khách, món, giá, ưu đãi, phí giao và thông tin khoản thu. BE chưa có API phát hành hoặc tra cứu hóa đơn theo đơn, nên mã hóa đơn, địa chỉ xuất hóa đơn, mã số thuế và VAT hiển thị `—`. Các nút **In Bill K80**, **In K57**, **In Phiếu Pha (KOT)** và **Gửi Cho Khách** tạm khóa trên bản xem của đơn BE. Còn thiếu dữ liệu hoặc luồng tương ứng cho in hóa đơn, KOT và gửi hóa đơn điện tử. Hóa đơn cục bộ vẫn mở theo đường dẫn cũ. |
| Quản trị khách hàng | Cần API quản trị danh sách, hồ sơ, điểm, hạng thành viên và API tra cứu hội viên độc lập tại POS. Hiện POS tra hội viên qua `POST /orders/quote` khi giỏ có món. [Đối chiếu API Customer FE](./DOI_CHIEU_API_CUSTOMER_FE.md) |
| Các phân hệ vận hành khác | Chưa có route cho nhập hàng, nhà cung cấp, điều chuyển và cấp phát, mẻ sản xuất, chi phí, dashboard hoặc các báo cáo doanh thu/tồn kho. |

API khóa menu hỗ trợ cả size và giá trị tùy chọn. Các điều khiển khóa hiện tại của FE dùng theo món. Danh mục lấy sản phẩm trước và tải khóa bán riêng. FE tải công thức đã duyệt khi tra nguyên liệu hoặc khi mở chi tiết món. Nếu công thức lỗi, bảng sản phẩm vẫn hiển thị. Số lượng có thể pha ở từng chi nhánh vẫn cần tồn thực tế.

## Kế hoạch tích hợp API Đơn hàng vào FE nội bộ

### 1. Đọc đơn, số lượng và chi tiết (đã nối)

- `order-api.ts` dùng `staffRequest` qua các hàm dùng chung. Màn gửi UUID chi nhánh và các bộ lọc của BE. Bảng hiển thị 10 đơn mỗi trang, số trang lấy từ `meta.total`. Đổi bộ lọc quay về trang 1. Số đơn chờ tiếp nhận, yêu cầu hủy chờ và đơn chờ hoặc đang pha chế lấy từ `GET /orders/counts` theo phạm vi chi nhánh. [Danh sách FE](./src/pages/sales/SalesListPage.tsx) · [Hợp đồng danh sách và chi tiết](https://github.com/AnnieEvar/MilktyWay-BE/blob/375838cfe96b602659dff6b5424ad2ad89a12405/doc/modules/order/03-api-contract.md#L254-L269)
- **Xem Bill** từ danh sách và liên kết mã đơn ở KDS mở `/invoices/invoice-details?orderCode=…` với mẫu hóa đơn cũ và dữ liệu `GET /orders/:idOrCode`. Hộp thoại **Xử lý đơn** trên Bill giữ các thao tác đã nối theo quyền và trạng thái. Đường dẫn `/sales?orderId=…` vẫn dùng cho luồng yêu cầu hủy và các liên kết chi tiết đã có. Hai thẻ tài chính giữ vị trí cũ. Số đơn chờ tiếp nhận và yêu cầu hủy hiển thị ở đầu trang. FE giữ các bộ lọc đang hỗ trợ gồm tìm kiếm, chi nhánh, kênh bán, thanh toán và khoảng ngày. Nút **Xuất dữ liệu** tạm khóa. [Mẫu hóa đơn FE](./src/pages/invoices/InvoiceDetailsPage.tsx) · [Dữ liệu chi tiết đơn BE](https://github.com/AnnieEvar/MilktyWay-BE/blob/375838cfe96b602659dff6b5424ad2ad89a12405/src/modules/order/application/views.ts#L42-L110)
- Đã thử trên Chromium với BE local. Nút **Xem Bill** và mã đơn trong KDS mở cùng mẫu hóa đơn. Đã kiểm tra giá món, tổng tiền, phí giao hàng, thông tin tiền mặt, các trường chưa hỗ trợ, quyền chi nhánh, tiếp nhận và hủy từ **Xử lý đơn**, cùng đường dẫn hóa đơn cục bộ và nút in cũ.
- Đã nghiệm thu bằng Chromium với BE local. Quản trị đọc và lọc nhiều chi nhánh, quản lý và thu ngân chỉ thấy chi nhánh được phân công, đơn ngoài phạm vi trả `404`, tài khoản kho được chuyển về hồ sơ. Đã kiểm tra bộ lọc chuyển về trang 1 và phạm vi ngày theo giờ Việt Nam. [Quyền BE](https://github.com/AnnieEvar/MilktyWay-BE/blob/375838cfe96b602659dff6b5424ad2ad89a12405/src/modules/auth-users/domain/permissions.ts#L22-L28)

### 2. Báo giá và lập đơn tại POS (đã nối)

- POS chỉ lập đơn **Bán trực tiếp tại quầy**. Đã bỏ ô chọn **Mang đi**. Báo giá `POST /orders/quote` và đơn mới `POST /pos/orders` đều gửi `channel: COUNTER`. Đổi giỏ hoặc hội viên thì FE cập nhật báo giá. Khi gửi lại một yêu cầu cũ đang chờ, FE tiếp tục dùng khóa và nội dung gốc, kể cả đơn mang đi đã gửi trước thay đổi này. Danh sách đơn và KDS vẫn đọc đơn mang đi đã lưu. [Báo giá BE](https://github.com/AnnieEvar/MilktyWay-BE/blob/375838cfe96b602659dff6b5424ad2ad89a12405/doc/modules/order/03-api-contract.md#L126-L156) · [POS FE](./src/pages/sales/PosTerminalPage.tsx)
- Nút **Thanh toán** và phím `Ctrl+Enter` gọi `POST /pos/orders`. FE lấy UUID `terminalId` từ phân công phiên, gửi `expectedTotalVnd`, ghi chú, chi tiết món và `payment`. BE tìm ca mở của quầy rồi ghi đơn và khoản thu trong cùng giao dịch. Tiền thối dùng `changeVnd` BE trả về. Với thẻ hoặc chuyển khoản, thu ngân xác nhận đã nhận tiền trước khi FE gửi đơn. [Schema](https://github.com/AnnieEvar/MilktyWay-BE/blob/375838cfe96b602659dff6b5424ad2ad89a12405/src/modules/order/http/order.schema.ts#L71-L97) · [Xử lý lập đơn](https://github.com/AnnieEvar/MilktyWay-BE/blob/375838cfe96b602659dff6b5424ad2ad89a12405/src/modules/order/application/order.service.ts#L373-L464)
- FE sinh `Idempotency-Key` một lần và lưu khóa cùng nội dung yêu cầu trong phiên của tab POS trước khi gửi. Sau khi mất phản hồi hoặc tải lại tab, **Gửi lại yêu cầu** dùng đúng khóa và nội dung cũ. POS xóa giỏ khi nhận `201` hoặc `200` phát lại. Với `OR_TOTAL_CHANGED`, POS hiển thị đơn giá và tổng mới, rồi chờ thu ngân bấm **Dùng giá mới**. Đơn giá trị 0 có thể ở trạng thái `PAID` với `payments` rỗng. Giới hạn BE là 50 dòng, 99 phần/dòng, 20 tùy chọn/dòng và 16 KiB JSON. [Kiểm tra giá](https://github.com/AnnieEvar/MilktyWay-BE/blob/375838cfe96b602659dff6b5424ad2ad89a12405/src/modules/order/application/order-pricing.ts#L106-L128) · [Hợp đồng tạo đơn](https://github.com/AnnieEvar/MilktyWay-BE/blob/375838cfe96b602659dff6b5424ad2ad89a12405/doc/modules/order/03-api-contract.md#L224-L252)
- Đã kiểm thử trên Chromium với BE và PostgreSQL thử nghiệm trên máy. POS khóa thanh toán khi quầy chưa có ca hoặc khách đưa thiếu tiền. Sau khi quản lý mở ca, thu ngân lập đơn có size, topping và hội viên, dùng phím tắt, kiểm tra tiền thối 15.000 ₫ và mã đơn. Khi ca đóng sau lúc báo giá, BE trả `OR_SHIFT_NOT_OPEN` và FE giữ giỏ. Thay giá trong cơ sở dữ liệu thử làm BE trả `409`, sau khi thu ngân xác nhận, POS gửi đơn giá và tổng mới. Khi BE đã ghi đơn nhưng mất phản hồi, tải lại tab rồi gửi lại nhận `200` với đúng mã đơn và đúng một khoản thu. Đã thử cả xác nhận thẻ và chuyển khoản. Mỗi thao tác đổi giỏ hoặc hội viên dùng một báo giá. Sau khi bỏ ô chọn kênh, kiểm thử xác nhận báo giá và đơn mới đều gửi `COUNTER`, còn yêu cầu `TAKEAWAY` cũ gửi lại với đúng khóa và nội dung gốc.

- Đã kiểm thử hai trường hợp biên của POS. Nếu đơn bị hủy trước khi gửi lại yêu cầu, FE hiển thị **Đã hủy** theo trạng thái BE và ẩn tiền thối của khoản thu đã hủy. Đơn 0 ₫ khóa các ô nhập tiền và phương thức thanh toán, vẫn cho lập đơn với tiền khách đưa bằng 0. BE trả danh sách khoản thu rỗng.

### 3. Xử lý đơn online, hàng đợi pha chế và giao hàng (đã nối)

- Thu ngân vào **Bán hàng → Xem Bill → Xử lý đơn** để tiếp nhận hoặc từ chối đơn online đang chờ. Lý do từ chối dài 3–500 ký tự. Các thao tác gửi `expectedStatus`. Khi BE báo trạng thái đã đổi, FE tải lại chi tiết hoặc hàng đợi và cập nhật các nút theo trạng thái thật. [Router](https://github.com/AnnieEvar/MilktyWay-BE/blob/375838cfe96b602659dff6b5424ad2ad89a12405/src/modules/order/http/order.routes.ts#L64-L72) · [Quyền BE](https://github.com/AnnieEvar/MilktyWay-BE/blob/375838cfe96b602659dff6b5424ad2ad89a12405/src/modules/auth-users/domain/permissions.ts#L22-L28)
- Thu ngân và quản lý dùng **Hàng đợi pha chế** theo chi nhánh phân công. Mỗi đơn có một thẻ. Đơn tại quầy hoặc mang đi đi qua **Pha chế → Món đã sẵn sàng → Bàn giao**. Với đơn online, **Giao đi** chuyển đơn sang **Đang giao** và đưa đơn ra khỏi hàng đợi. Vào **Bán hàng → Xem Bill → Xử lý đơn → Xác nhận đã giao** để kết thúc. BE ghi khoản thu COD khi xác nhận giao xong. [Tiến độ và hàng đợi](https://github.com/AnnieEvar/MilktyWay-BE/blob/375838cfe96b602659dff6b5424ad2ad89a12405/doc/modules/order/03-api-contract.md#L284-L338)
- `POST /catalog/requirements` được gọi khi mở công thức hoặc đổi số ly, lấy nguyên liệu và bước pha đã duyệt. Hàng đợi và số đơn chờ tự làm mới mỗi 15 giây khi màn hiển thị, đồng thời tải lại dữ liệu liên quan sau thao tác.
- Bảng công thức KDS giữ thứ tự cột **Nguyên liệu**, **Loại**, **Chuẩn M/ly**, **Cần đong**. Hai cột thiếu dữ liệu hiển thị `—`. Thẻ đơn tiếp tục hiển thị tùy chọn bằng `optionSummary` từ BE. Dữ liệu phân nhóm đường, đá và topping riêng theo từng tùy chọn chưa có trực tiếp trong hàng đợi.
- Kiểm thử lại bảng công thức trên Chromium với BE local. Bảng hiển thị đủ bốn cột, hai cột thiếu dữ liệu hiện `—`, định lượng và bước pha khớp phản hồi API. Đổi từ hai ly xuống một ly cập nhật lượng cần đong. Thẻ đơn vẫn giữ nội dung như trước thay đổi này.
- Đã kiểm thử trên Chromium với BE và PostgreSQL thử nghiệm trên máy. Tiếp nhận cập nhật số đơn chờ, từ chối lưu lý do, và `409 OR_STATUS_CHANGED` làm mới nút thao tác ở cả chi tiết đơn và hàng đợi. Kiểm tra định lượng khi đổi từ hai ly xuống một ly, làm mới hàng đợi khi công thức đang mở, bàn giao đơn mang đi ở chế độ bảng, và giao đơn online từ lúc pha đến khi BE ghi đúng một khoản thu COD. Quản lý chỉ đọc hàng đợi thuộc chi nhánh phân công và không có nút tiếp nhận hoặc từ chối. Build FE và bảy bộ kiểm thử hiện có đều đạt.
- Nghiệm thu hai thiết bị cùng tiếp nhận một đơn, đơn đã hết hạn tiếp nhận, đơn mang đi hoàn tất và đơn online giao COD.

### 4. Hủy đơn và duyệt yêu cầu hủy (đã nối)

- **Bán hàng → Xem Bill → Xử lý đơn → Hủy đơn** gửi trạng thái đang hiển thị, lý do và ghi chú từ 3–500 ký tự. Thu ngân hủy đơn đã tiếp nhận hoặc báo giao thất bại khi đơn đang giao. Quản lý chi nhánh có thể hủy thêm ở các trạng thái chờ tiếp nhận, đang pha hoặc sẵn sàng. [Quy tắc hủy](https://github.com/AnnieEvar/MilktyWay-BE/blob/375838cfe96b602659dff6b5424ad2ad89a12405/src/modules/order/domain/lifecycle.ts#L55-L94)
- **Bán hàng → Yêu cầu hủy** hiển thị các yêu cầu đang chờ theo phạm vi chi nhánh. Mở chi tiết đơn để duyệt hoặc từ chối. Duyệt hủy được khi đơn đang chờ hoặc vừa tiếp nhận. Từ chối cần ghi chú và giữ trạng thái đơn. Sau thao tác, FE tải lại chi tiết, danh sách đơn và số yêu cầu chờ. Khi quay về danh sách yêu cầu, FE đọc lại trang hiện tại. [Hợp đồng hủy](https://github.com/AnnieEvar/MilktyWay-BE/blob/375838cfe96b602659dff6b5424ad2ad89a12405/doc/modules/order/03-api-contract.md#L299-L351)
- Chromium và BE local đã kiểm tra hủy trực tiếp, giao thất bại, yêu cầu hủy gửi bằng phiên khách, lọc danh sách theo chi nhánh, duyệt và từ chối, và xử lý xung đột khi yêu cầu đã được người khác xem xét. Đơn tiền mặt trong ca mở chuyển khoản thu sang `VOIDED`. Ca đã đóng trả `409 OR_REFUND_REQUIRED` và giữ trạng thái đơn lẫn khoản thu. API hoàn tiền sau đóng ca và nghiệp vụ **Trả/đổi** còn thiếu. Build FE và bảy bộ kiểm thử hiện có đều đạt.

### Phạm vi website khách

Bốn route mới dành cho Customer FE là `POST /orders`, `GET /customers/me/orders`, `GET /customers/me/orders/:orderId` và `POST /customers/me/orders/:orderId/cancel-requests`. Customer FE có thể dùng chung `POST /orders/quote` với kênh `ONLINE` và phiên khách. Checkout online hiện hỗ trợ COD. Lịch sử, chi tiết và gửi yêu cầu hủy cần phiên khách. [Router và hợp đồng Customer](https://github.com/AnnieEvar/MilktyWay-BE/blob/375838cfe96b602659dff6b5424ad2ad89a12405/doc/modules/order/03-api-contract.md#L158-L220)

## Chạy lại FE và BE local

Với BE `375838c`, dùng Node.js 24 và PostgreSQL dev theo `.env.example`. Trỏ `DATABASE_URL` và `DIRECT_URL` về cơ sở dữ liệu thử. Đặt `PORT=3017` và thêm `http://localhost:1817` vào `CORS_ORIGINS`. Entry point chính khởi tạo module Order và tiến trình tự hủy đơn quá hạn. Script `start-latest-audit-local.mts` cũ thiếu tham số `orderService` và cần cập nhật nếu tiếp tục dùng bộ chạy thử đó. [Entry point BE](https://github.com/AnnieEvar/MilktyWay-BE/blob/375838cfe96b602659dff6b5424ad2ad89a12405/src/server.ts)

```powershell
Set-Location C:\OOAD\.temp\MilktyWay-BE-final-audit
npm.cmd ci
npm.cmd run db:generate
npm.cmd run db:deploy
npm.cmd run db:seed
npm.cmd run dev
```

Chạy FE trong cửa sổ PowerShell khác.

```powershell
Set-Location C:\OOAD
$env:VITE_API_BASE_URL = 'http://localhost:3017/api/v1'
npm.cmd run dev -- --host localhost --port 1817 --strictPort
```

Mở `http://localhost:1817/login`. `curl.exe -i http://localhost:3017/health/ready` phải trả JSON báo sẵn sàng. Khi đổi cổng, đối chiếu `VITE_API_BASE_URL` bên FE và `CORS_ORIGINS` bên BE.

Nếu dùng cơ sở dữ liệu mới, tạo tài khoản thử bằng `npm run provision:staff` rồi phân công chi nhánh và quầy cho thu ngân, chi nhánh cho quản lý. Mở ca trước khi thử tạo đơn POS. Bộ kiểm thử tự động dùng PostgreSQL tạm riêng. [Dữ liệu seed và ca nghiệm thu](https://github.com/AnnieEvar/MilktyWay-BE/blob/375838cfe96b602659dff6b5424ad2ad89a12405/doc/modules/order/04-seed-and-acceptance.md)

## Rà soát cuối sau khi khôi phục giao diện

### Độ phủ API

- Đối chiếu năm router đã gắn trong BE local `375838c` với điểm gọi trong mã FE. Kết quả là **85/86 API nội bộ có luồng gọi**, gồm **13/13 API Đơn hàng**. `POST /catalog/price-quotes` là route nội bộ duy nhất không còn điểm gọi vì POS dùng `POST /orders/quote`. Chín API chuyên cho Customer FE và năm route hạ tầng nằm ngoài mẫu số 86. Một số thao tác Catalog, công thức, giá, quầy và nhân viên mở bằng đường dẫn trực tiếp đã liệt kê ở trên.
- Giữ các yêu cầu còn thiếu ở mục **API và dữ liệu còn thiếu**, gồm lọc riêng Ca làm việc, Pha chế và Giao nhận, tổng hợp doanh thu/lợi nhuận, xuất dữ liệu, phát hành hóa đơn, KOT hoặc gửi Bill, và phân loại hoặc định lượng chuẩn size M cho KDS. Việc FE đọc được chi tiết đơn giúp điền bản xem Bill nhưng BE vẫn cần dữ liệu và nghiệp vụ hóa đơn riêng.

### Giao diện so với bản trước bước Đơn hàng

Mốc so sánh là FE `5a48f64`, ngay trước bốn bước Đơn hàng. Mốc `2c251c9` là thiết kế trước các đợt tích hợp cũ hơn. Từ `5a48f64`, tệp CSS, sidebar và khai báo route giữ nguyên. Những điểm khác còn lại nằm ở thành phần của từng màn.

| Màn | Khác biệt còn lại |
| --- | --- |
| Danh sách đơn | Nút **Xem Bill**, hai thẻ tài chính và vị trí ba bộ lọc đã được phục hồi. Hai thẻ dùng `—`, ba bộ lọc và **Xuất dữ liệu** tạm khóa. Cột **Chi nhánh / Ca** hiện chỉ hiện **Chi nhánh**, mã đơn có thêm trạng thái, và không còn nhãn **Đơn lớn**, liên kết thay thế, số tiền sau điều chỉnh. Các ô lọc ngày, bộ đếm đơn chờ và nút **Yêu cầu hủy** vẫn hiện. |
| POS | Bố cục menu và giỏ được giữ. Theo yêu cầu chỉ bán tại quầy, ô chọn kênh đã được bỏ. Các trạng thái kiểm tra ca, báo giá mới, thanh toán và gửi lại xuất hiện theo giao dịch. |
| KDS | Giữ thẻ đơn và hai chế độ thẻ/bảng. Ô chi nhánh dùng mã chi nhánh đã phân công. Đơn online dùng **Giao đi**. Hai cột **Loại** và **Chuẩn M/ly** đã về đúng vị trí. Thẻ tiếp tục dùng chuỗi tùy chọn từ BE. Phần quy tắc và số liệu mô phỏng cũ của công thức không còn hiển thị. |
| Bill | Hóa đơn cục bộ giữ giao diện và đường dẫn cũ. Bản xem đơn BE dùng cùng mẫu, hiện trạng thái đơn, trường trống `—` và **Xử lý đơn** theo quyền. Các nút in/gửi được khóa, lịch sử đổi trả cục bộ và QR mẫu chỉ còn trên hóa đơn cũ. |

Đã đối chiếu giao diện trên Chromium ở desktop và ở chiều rộng 390 px. KDS mở trực tiếp ở 390 px không tràn ngang trên cả hai phiên bản. Khi thu nhỏ cửa sổ từ desktop với thanh điều hướng đang mở, cả hai bản đều có thể tràn ngang.

### Kết quả kiểm thử local

- Đợt Chromium trước đó đạt build FE, 7 bộ kiểm thử FE và 106/106 ca integration BE. Kết quả đợt Edge được ghi riêng bên dưới.
- Chromium kiểm tra lại các luồng bao phủ đủ 13 API Đơn hàng. Đã thử danh sách, bộ đếm, chi tiết trên Bill, báo giá, tạo đơn POS, tiếp nhận, từ chối đơn online, hàng đợi, các bước pha chế/giao hàng, hủy đơn và duyệt/từ chối yêu cầu hủy.
- Đã chạy kiểm tra mạng các màn Catalog, công thức, bảng giá, chi nhánh, quầy/ca, nhân viên, nguyên liệu và đơn vị bằng bốn vai trò. Đăng nhập, làm mới phiên POS và đăng xuất hoạt động. Lần gọi CSRF trước đăng nhập có thể trả `401` do phiên chưa có cookie. Các lượt thử dồn dập từng chạm giới hạn đăng nhập `429`, nên các luồng còn lại được chạy lại bằng một FE/BE riêng với cơ sở dữ liệu thử.
- Đã chạy lại 5 API Kho bằng thao tác FE và 6 API thêm/sửa tùy chọn, xóa món/ảnh. Rà điểm gọi đủ 85 API nội bộ, song kiểm thử trình duyệt tập trung vào các luồng trên. Tải ảnh lên Cloudflare R2 thật, in Bill chính thức và gửi hóa đơn điện tử chưa được nghiệm thu trong đợt này.
- Hai lỗi của bản xem Bill đã được sửa và kiểm tra lại với BE local. Trong chế độ in của Chromium, thông báo **BE chưa phát hành hóa đơn** xuất hiện trong phần Bill, còn màn hình giữ thông báo ở vị trí cũ. Sau một lần **Tiếp nhận đơn**, Bill và hộp thoại dùng chung dữ liệu mới qua đúng một lượt `GET /orders/:idOrCode`. Bản hóa đơn cục bộ vẫn dùng hành vi in cũ. [Mẫu Bill](./src/pages/invoices/InvoiceDetailsPage.tsx) · [Hộp thoại xử lý](./src/pages/sales/SalesOrderDetails.tsx)

### Kiểm thử bằng Microsoft Edge ngày 08/12/2026

- Edge `158.0.4370.61` mở FE tại `http://localhost:1817/sales` trong phiên riêng, đăng nhập vào BE local ở cổng `3017`, đọc danh sách và mở **Xem Bill** của một đơn đã có. Hai API đọc trả `200`. Dòng báo BE chưa phát hành hóa đơn vẫn hiển thị trong chế độ in của Edge.
- Các ca có ghi dữ liệu chạy trên một FE, BE và PostgreSQL thử riêng. Build FE và 7 bộ kiểm thử FE đều đạt. Kiểm tra trên Edge bao phủ các nhóm sau.

| Nhóm | Kết quả trên Edge |
| --- | --- |
| Tài khoản và phân quyền | Qua đăng nhập với `ADMIN`, `BRANCH_MANAGER`, `POS_STAFF`, `INVENTORY_STAFF`, khôi phục phiên POS, đăng xuất và kiểm tra phạm vi thấy dữ liệu. Khóa, mở khóa và phân công nhân viên thử thành công. |
| Chi nhánh, quầy và ca | Qua thêm/sửa chi nhánh, lưu vùng giao hàng, tạo quầy, mở ca, đọc tổng kết và đóng ca. |
| Catalog, công thức và bảng giá | Qua thêm/sửa danh mục, lưu sản phẩm, thêm/sửa nhóm và giá trị tùy chọn, chặn mã trùng, khóa/gỡ khóa món theo chi nhánh và xóa dữ liệu thử. Đã chạy các thao tác tạo/sửa, gửi duyệt, rút, từ chối, duyệt và áp dụng bảng giá/công thức. Đã kiểm tra giá có hiệu lực và các phiên bản công thức. |
| Kho | Qua cả 5 API nguyên liệu/đơn vị, mở lại dữ liệu đã lưu, xử lý phiên bản cũ `409` và quyền tài khoản kho/thu ngân. Lượt vào màn và mở hộp thoại kiểm tra giữ số request đã tối ưu. |
| Danh sách đơn và Bill | Qua danh sách, bộ đếm, đọc Bill và in xem trước. Một lần **Tiếp nhận** thành công chỉ phát sinh thêm một `GET /orders/:idOrCode`. |
| POS | Qua menu theo chi nhánh, size/topping, tiền thối, kiểm tra ca, giá thay đổi `409` và gửi lại sau mất phản hồi mà không tạo trùng đơn hay khoản thu. Network ghi nhận `POST /orders/quote` và `POST /pos/orders`. |
| Đơn online, KDS và hủy đơn | Qua tiếp nhận/từ chối, định lượng, pha chế, giao hàng COD, hủy trực tiếp, giao thất bại, duyệt/từ chối yêu cầu hủy và xung đột `409`. Hủy đơn đã thu tiền trong ca mở chuyển khoản thu sang `VOIDED`. Nếu ca đã đóng, BE trả `OR_REFUND_REQUIRED` và giữ nguyên đơn/khoản thu. |

- Đối chiếu mã FE với BE `375838c` cho kết quả 85/86 API nội bộ có điểm gọi, gồm đủ 13 API đơn hàng. Endpoint báo giá cũ `POST /catalog/price-quotes` là route duy nhất không còn được FE nội bộ gọi. Số điểm gọi được kiểm tra qua mã; kiểm thử Edge xác nhận theo các luồng ở bảng trên. Customer FE nằm ngoài phạm vi.
- Bộ integration BE trên PostgreSQL tạm đạt **105/106**. Ca dữ liệu mẫu CN01 kiểm tra bảy số thứ tự phải khác nhau. Lần chạy lúc khoảng 00:25 có dữ liệu thuộc hai ngày kinh doanh và số thứ tự bắt đầu lại theo ngày, nên bảy mã đơn chỉ có bốn giá trị số thứ tự. Đã đối chiếu cùng độ lệch thời gian của seed tại 00:25 và 12:00, cho kết quả lần lượt 4 và 7. Đây là ca kiểm thử seed phụ thuộc giờ chạy. [Kiểm thử dữ liệu mẫu](https://github.com/AnnieEvar/MilktyWay-BE/blob/375838cfe96b602659dff6b5424ad2ad89a12405/tests/integration/order-schema.integration.test.ts#L90)
- Danh mục có thể nhập mã chứa dấu `_`, nhưng BE trả `422` vì mã chỉ chấp nhận chữ, số và dấu `-` giữa các đoạn. Mã hợp lệ lưu được. FE hiện báo lỗi dữ liệu chung cho ca này. [Form danh mục](./src/pages/inventory/CategoriesPage.tsx)
- Chưa kiểm thử tải/xóa tệp trên Cloudflare R2 thật. Phát hành, gửi hóa đơn chính thức và các bộ lọc chưa có API vẫn được ghi ở mục **API và dữ liệu còn thiếu**. Đợt này chỉ cập nhật báo cáo.

### Phát hiện để xử lý sau

- FE hiện yêu cầu thu ngân có `terminalId` cụ thể mới mở POS, trong khi BE cho phân công thu ngân ở cấp chi nhánh và cho phép toàn bộ quầy. Hai trường hợp biên khác qua đối chiếu mã là POS có thể giữ giỏ ở trạng thái chờ khi chi nhánh bị ngừng sau lúc báo giá, và định lượng KDS có thể bị từ chối nếu các tùy chọn lưu trong đơn vượt giới hạn 20 sau khi BE thêm mặc định. [Phân công nhân viên](./src/pages/users/StaffOperationsPage.tsx) · [POS](./src/pages/sales/PosTerminalPage.tsx) · [Định lượng KDS](./src/pages/sales/preparation-api.ts)

## Kiểm tra

- Ngày 07/12/2026, đã đối chiếu mã router mới, tạo Prisma Client và chạy bộ integration của BE `375838c` với PostgreSQL tạm. Vitest báo 106/106 ca đạt. Bước 1 đã chạy qua FE trên Chromium với PostgreSQL local riêng, kiểm tra phân trang thật, lọc, số đơn chờ, chi tiết theo mã/UUID và bốn vai trò.
- `npm.cmd run build:react` và cả 7 bộ kiểm thử của `node scripts/person-one.test.mjs` đều đạt.
- Dùng Chromium với BE local để kiểm tra đăng nhập, khôi phục phiên, quyền truy cập và đăng xuất cho bốn vai trò `ADMIN`, `BRANCH_MANAGER`, `POS_STAFF`, `INVENTORY_STAFF`. Kiểm tra bố cục chính qua tiêu đề, bảng, biểu mẫu và các vùng của POS.
- Kiểm tra lọc món theo UUID nguyên liệu từ BE, hiển thị phiên bản công thức đã thay thế bằng dữ liệu thử, và nút duyệt gửi đúng payload tới `/approve`. Request duyệt được chặn trong trình duyệt.
- Dữ liệu đọc, báo giá POS và mã lỗi đường dẫn đơn/thanh toán/hóa đơn lấy từ BE local. Các phép thử sửa chi nhánh, lưu vùng giao hàng, sửa danh mục, tạo/sửa sản phẩm và mở ca kiểm tra request bằng phản hồi chặn tại FE. Các phép thử này không ghi dữ liệu nghiệp vụ vào BE.
- Kiểm tra lại danh sách món bằng Chromium local. Lượt mở mặc định giảm từ 42 URL API khác nhau xuống 15 request, không gọi công thức lúc mở. Thử một request công thức trả `503`, bảng món vẫn giữ dữ liệu và chọn lại ô nguyên liệu tải lại thành công.
- Kiểm tra bộ lọc 30 ngày đã lưu từ trước. Khi không có `createdAt`, danh sách vẫn hiện và thẻ báo chưa có ngày tạo. Kiểm tra form cũ lấy topping thật và gửi UUID, giá, mặc định đúng schema BE bằng cách chặn request tạo món trong trình duyệt. Đã xóa component POS không còn được gọi.
- Kiểm tra sáu API mới qua Chromium với BE và PostgreSQL thử nghiệm trên máy. Thêm/sửa nhóm và giá trị thành công, giá trị sửa xuất hiện trong form tạo món, mã trùng trả lỗi `409` và form giữ dữ liệu đang nhập. Tài khoản POS bị chặn ở màn quản lý và không có nút xóa món hoặc ảnh.
- Hai thao tác xóa trả `204` sau xác nhận. Xóa ảnh đã bỏ liên kết ảnh trên món; kiểm tra dùng URL ảnh giả lưu trong dữ liệu thử. Xóa bản nháp đưa FE về danh sách và API đọc món trả `404`. Đã kiểm tra hủy xác nhận giữ nguyên dữ liệu.
- Trước khi nối Kho, bản build được đo qua 42 bước đăng nhập và mở các màn trên Chromium với BE `bbc2be3`. Lượt đó ghi 212 request nghiệp vụ, dùng làm mốc so sánh các luồng đã tối ưu.
- Ở đợt kiểm thử trước bước 2, thêm size L và topping có phụ thu rồi tăng số lượng tạo một báo giá cho mỗi thao tác. Tạm tính khớp BE và món bị khóa ở chi nhánh không chọn được. Kết quả kiểm thử thanh toán hiện tại nằm ở bước 2.
- Chạy lại sáu thao tác nhóm tùy chọn và xóa trên BE `bbc2be3` thành công. Build và bảy bộ kiểm thử hiện có đều đạt. Xóa tệp trên Cloudflare R2 vẫn chưa được kiểm thử.
- Sau khi nối Kho, Chromium gọi đủ năm API qua Vite dev và bản build preview với PostgreSQL thử nghiệm. Đơn vị lấy đúng UUID từ BE. Thêm nguyên liệu, mở chi tiết, sửa ngưỡng rồi mở lại đều đúng. Khi thử lưu với phiên bản cũ, BE trả `409` và FE cho tải lại phiên bản mới. Quản lý chi nhánh và nhân viên kho đọc được danh mục. Thu ngân mở URL cấu hình khóa vẫn xem được chi tiết món và chỉ đọc chi nhánh một lần. Quản trị viên đã khóa và gỡ khóa thành công trên dữ liệu thử.
