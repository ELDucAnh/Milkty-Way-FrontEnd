# Tổng kết tích hợp API FE nội bộ MilktyWay

Giao diện chuẩn lấy từ commit FE `2c251c9` của `C:\OOAD`. Các màn nghiệp vụ chính dùng lại bố cục, bảng và biểu mẫu trước tích hợp. Sidebar, cây menu và CSS giữ theo bản chuẩn. FE bổ sung đường dẫn **Quản lý tùy chọn** ở danh sách món và hai thao tác xóa ở chi tiết món. Dữ liệu hiển thị lấy từ BE trên các màn đã nối. Khi API thiếu trường, FE hiển thị `—`, giữ trường ở chế độ chỉ đọc hoặc báo chức năng chưa có API.

Lần rà soát ngày 04/12/2026 đối chiếu FE nội bộ `C:\OOAD` với `main` của `MilktyWay-BE` tại commit `bbc2be3`. So với bản `a206acc` đã dùng trước đây, ba router Auth, Chi nhánh và Catalog giữ nguyên danh sách endpoint. Router Kho thêm năm endpoint. Các đường dẫn API nghiệp vụ dưới đây bỏ tiền tố `/api/v1`. Các luồng tự phục vụ dành cho website khách hàng được theo dõi riêng. [Router trên main](https://github.com/AnnieEvar/MilktyWay-BE/blob/bbc2be3b7fc56ee29ca5975dd5020092e4230dc1/src/app.ts#L63-L72) · [Đối chiếu API Customer FE](./DOI_CHIEU_API_CUSTOMER_FE.md)

## Đối chiếu toàn bộ route BE

| Phân hệ BE | Tổng theo phương thức HTTP và đường dẫn | Có luồng gọi từ FE | Chưa nối vào FE |
| --- | ---: | ---: | --- |
| Xác thực và nhân viên | 8 | 8 | — |
| Chi nhánh, quầy và ca bán | 10 | 10 | — |
| Catalog, menu, giá và công thức | 50 | 50 | — |
| Danh mục nguyên liệu và đơn vị | 5 | 5 | — |
| **Tổng trong phạm vi FE nội bộ** | **73** | **73** | **0** |

BE có tổng cộng 78 API nghiệp vụ. Năm API OTP, đăng ký hội viên và đọc/sửa hồ sơ chính chủ thuộc website khách hàng riêng. Các API phiên dùng chung được tính trong phần xác thực của FE nội bộ. Cột **Có luồng gọi từ FE** tính các thao tác có điểm gọi trong mã FE, kể cả những thao tác mở bằng đường dẫn trực tiếp.

Năm route phục vụ hạ tầng gồm `GET /health/live`, `GET /health/ready`, `GET /openapi.json`, `GET /docs` và `GET /docs/scalar.js`. Kiểm kê dựa trên bốn router nghiệp vụ đã được gắn trong ứng dụng. OpenAPI có phần Kho, còn Catalog được kiểm kê từ mã router.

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
| `/sales/pos` | `GET /catalog/menu?branchId=…`, `GET /catalog/menu/products/:productId?branchId=…`, `POST /catalog/price-quotes`, `GET /cash-shifts` | Ca của quầy và menu theo chi nhánh của phiên. Chọn size, đường, đá, topping theo từng món. Khi thêm, sửa số lượng hoặc bỏ món khỏi giỏ chưa rỗng, FE báo giá lại và hiển thị thành tiền từ BE. Món bị khóa không thêm được. Nút Thanh toán hiển thị thông báo thiếu API. |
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

| Phạm vi | Thiếu phía BE hoặc cần thêm dữ liệu |
| --- | --- |
| Nhân sự và hồ sơ | Cần API tạo tài khoản, sửa hồ sơ, quên/cấp lại và đổi mật khẩu nhân viên. Hiện tài khoản được tạo bằng script provisioning của BE. Còn thiếu API đọc/lưu ma trận quyền tùy chỉnh, lịch sử phân công, lịch làm theo nhân viên và thời điểm đăng nhập cuối. Thiếu danh sách kho theo quyền gồm UUID, mã, tên, chi nhánh và trạng thái. Form phân công hiện nhận UUID kho. |
| Chi nhánh | Trường phân vùng nội bộ của chi nhánh và lịch nhận nguyên liệu từng ca. Vùng giao hàng là dữ liệu riêng. |
| Ngày tạo món | `GET /catalog/products` trả `updatedAt` và thiếu `createdAt`. Thẻ **Mới 30 ngày qua** hiển thị `—`, bộ lọc và sắp xếp theo ngày tạo tạm ngưng. FE giữ ngày chỉnh sửa và ngày tạo riêng. `GET /catalog/products/:id` vẫn có ngày tạo cho từng món. |
| Catalog, công thức và kho | Đã đọc danh mục nguyên liệu, bán thành phẩm và đơn vị qua API Kho. Còn thiếu quy đổi đơn vị trên máy chủ, tồn theo lô/quầy, giá vốn, thay nguyên liệu hàng loạt kèm cập nhật mẻ và lưu thứ tự ưu tiên công thức. |
| Quy tắc và định lượng topping | API tạo món gắn topping theo nhóm, đặt mặc định và gửi giá khởi tạo. Định lượng lưu ở công thức của giá trị tùy chọn. API hỗ trợ điều kiện bắt buộc theo nhóm. Form thêm món giữ ô định lượng để tham chiếu và tạm khóa lựa chọn bắt buộc cho từng topping. |
| Bảng giá và duyệt công thức | Giá hiện dùng toàn chuỗi, theo size và tùy chọn chung/riêng theo món. Cần hợp đồng cho giá theo chi nhánh/kênh, quy tắc ưu tiên và thời gian hiệu lực. API thay toàn bộ dòng giá có giới hạn JSON 16 KiB dù schema nhận tối đa 2.000 dòng. Bảng lớn cần cập nhật theo dòng hoặc theo lô có kiểm soát phiên bản. BE kiểm tra chính sách tách người tạo và người duyệt, còn thiếu dữ liệu về các thao tác hợp lệ để FE biết trước khi người dùng bấm duyệt/áp dụng. |
| POS, thanh toán và hóa đơn | Cần tạo/đọc/hủy đơn POS, lưu/khôi phục đơn giữ, xác nhận hoặc hoàn thanh toán, hóa đơn, phiếu trả/đổi, hàng đợi pha chế, báo hết nguyên liệu, tra hội viên tại quầy và tính khuyến mãi/VAT lúc checkout. Danh sách đơn và hóa đơn hiện dùng dữ liệu mô phỏng. |
| Ca bán và quầy | API hiện cho tạo quầy và ghi nhận tiền đếm đầu/cuối ca. Còn thiếu sửa thông tin và bật/tắt quầy, xử lý quầy có ca mở, gửi/rút yêu cầu chốt ca, xác nhận bằng phiên của bên thứ hai và lịch sử bàn giao. Kiểm kê theo lô và đối soát cần giao dịch thu/hoàn, số tiền kỳ vọng, nguyên nhân chênh lệch và duyệt sai lệch. |
| Quản trị khách hàng | Cần API quản trị danh sách, hồ sơ, điểm, hạng thành viên và tra cứu tại POS. [Đối chiếu API Customer FE](./DOI_CHIEU_API_CUSTOMER_FE.md) |
| Các phân hệ vận hành khác | Chưa có route cho nhập hàng, nhà cung cấp, điều chuyển và cấp phát, mẻ sản xuất, chi phí, dashboard hoặc các báo cáo doanh thu/tồn kho. |

API khóa menu hỗ trợ cả size và giá trị tùy chọn. Các điều khiển khóa hiện tại của FE dùng theo món. Danh mục lấy sản phẩm trước và tải khóa bán riêng. FE tải công thức đã duyệt khi tra nguyên liệu hoặc khi mở chi tiết món. Nếu công thức lỗi, bảng sản phẩm vẫn hiển thị. Số lượng có thể pha ở từng chi nhánh vẫn cần tồn thực tế.

### POS, thanh toán và hóa đơn

Lượt kiểm thử trước nhận `404 ROUTE_NOT_FOUND` cho `POST /orders/pos`, `GET /orders`, `GET /orders/:id`, `GET/POST /orders/:id/payments`, `GET /invoices`, `GET /invoices/:id` và `GET /orders/:id/invoice`. Kiểm kê `main` tại `bbc2be3` vẫn chỉ thấy router Auth, Chi nhánh, Catalog và Kho. POS hiện dừng ở báo giá. [Router BE hiện hành](https://github.com/AnnieEvar/MilktyWay-BE/blob/bbc2be3b7fc56ee29ca5975dd5020092e4230dc1/src/app.ts#L63-L72)

Mốc đầu đề xuất là thu ngân đúng quầy và có ca mở tạo đơn, thu tiền mặt rồi mở được hóa đơn nội bộ từ BE. Các đường dẫn và trường dưới đây vẫn cần chốt trước khi triển khai.

| Ưu tiên | Phần cần bổ sung |
| --- | --- |
| Tạo và đọc đơn | `POST /orders/pos` nhận chi nhánh, quầy, ca, mã chống trùng và các dòng size/tùy chọn. BE kiểm lại giá và khả dụng, lưu thông tin từng dòng tại thời điểm bán, trả ID/mã đơn và tổng phải thu. `GET /orders/:id` dùng để đọc lại trạng thái khi lỗi mạng. |
| Thu tiền và đọc hóa đơn | `POST /orders/:id/payments` ghi tiền mặt, tiền nhận và tiền thối. Ghi giao dịch, chuyển đơn sang `PAID` và cấp hóa đơn trong cùng giao dịch cơ sở dữ liệu. `GET /orders/:id/payments` và `GET /invoices/:id` phục vụ đối soát và mở lại hóa đơn. |
| Hủy và danh sách | Đề xuất `POST /orders/:id/cancel` cho đơn chưa thu tiền, `GET /orders` và `GET /invoices` phân trang và lọc theo phạm vi. Cần chốt cách xử lý đơn chưa thu khi đóng ca, thời điểm giữ/trừ tồn và cách nhả tồn khi hủy. |

Khi gửi lại cùng mã chống trùng và cùng nội dung, BE nên trả giao dịch đã ghi nhận. Nội dung khác với cùng mã cần trả lỗi xung đột. Khi có API, nghiệm thu với món bị khóa hoặc đổi giá sau báo giá, sai quầy/chi nhánh hoặc chưa mở ca, bấm thanh toán hai lần, mất mạng sau khi BE ghi, tiền nhận thiếu và hóa đơn giữ đúng giá lúc bán. Chốt và kiểm thử riêng các luồng chuyển khoản, hoàn tiền, voucher, đồng bộ offline và hóa đơn điện tử.

## Chạy lại FE và BE local

Lượt kiểm thử dùng BE cổng 3017 và FE cổng 1817 vì cổng 3000 đang được ứng dụng khác sử dụng. Khi thư mục thử nghiệm còn trên máy, mở PowerShell và khởi động bản BE đã áp dụng migration Kho.

```powershell
Set-Location C:\OOAD\.temp\MilktyWay-BE-final-audit
& '..\node24\node_modules\node\bin\node.exe' 'node_modules\tsx\dist\cli.mjs' '..\auth-testing\start-latest-audit-local.mts'
```

Chạy FE trong cửa sổ PowerShell khác.

```powershell
Set-Location C:\OOAD
$env:VITE_API_BASE_URL = 'http://localhost:3017/api/v1'
npm.cmd run dev -- --host localhost --port 1817 --strictPort
```

Mở `http://localhost:1817/login`. `curl.exe -i http://localhost:3017/health/ready` phải trả JSON báo sẵn sàng. Khi đổi cổng, đối chiếu `VITE_API_BASE_URL` bên FE và `CORS_ORIGINS` bên BE.

Thiết lập này dùng PostgreSQL thử nghiệm tại `127.0.0.1:55438`. Mật khẩu thử nằm ở biến `LOCAL_STAFF_PASSWORD` trong `C:\OOAD\.temp\auth-testing\final-audit-db\local-auth.env`. Tài khoản mẫu gồm `long.nh@milktyway.vn` (quản trị), `ha.tt@milktyway.vn` (quản lý CN05), `anh.lqt@milktyway.vn` (thu ngân CN01/Q1) và `khoa.vm@milktyway.vn` (kho tổng).

Nếu thư mục tạm đã bị dọn, dựng BE từ commit `bbc2be3` hoặc bản mới hơn có router Kho với Node.js 24 và PostgreSQL dev theo `.env.example`. Chạy `npm ci`, `npm run db:deploy`, `npm run db:generate`, `npm run db:seed` rồi `npm run provision:staff` cho các tài khoản thử trước khi chạy `npm run dev`. Bổ sung phân công chi nhánh, quầy hoặc kho cho từng vai trò nếu cần tái tạo đúng dữ liệu thử. [Mã nguồn và hướng dẫn BE](https://github.com/AnnieEvar/MilktyWay-BE/tree/bbc2be3b7fc56ee29ca5975dd5020092e4230dc1)

## Kiểm tra

- `npm.cmd run build:react` và cả 7 bộ kiểm thử của `node scripts/person-one.test.mjs` đều đạt.
- Dùng Chromium với BE local để kiểm tra đăng nhập, khôi phục phiên, quyền truy cập và đăng xuất cho bốn vai trò `ADMIN`, `BRANCH_MANAGER`, `POS_STAFF`, `INVENTORY_STAFF`. Kiểm tra bố cục chính qua tiêu đề, bảng, biểu mẫu và các vùng của POS.
- Kiểm tra lọc món theo UUID nguyên liệu từ BE, hiển thị phiên bản công thức đã thay thế bằng dữ liệu thử, và nút duyệt gửi đúng payload tới `/approve`. Request duyệt được chặn trong trình duyệt.
- Dữ liệu đọc, báo giá POS và mã lỗi đường dẫn đơn/thanh toán/hóa đơn lấy từ BE local. Các phép thử sửa chi nhánh, lưu vùng giao hàng, sửa danh mục, tạo/sửa sản phẩm và mở ca kiểm tra request bằng phản hồi chặn tại FE. Các phép thử này không ghi dữ liệu nghiệp vụ vào BE.
- Kiểm tra lại danh sách món bằng Chromium local. Lượt mở mặc định giảm từ 42 URL API khác nhau xuống 15 request, không gọi công thức lúc mở. Thử một request công thức trả `503`, bảng món vẫn giữ dữ liệu và chọn lại ô nguyên liệu tải lại thành công.
- Kiểm tra bộ lọc 30 ngày đã lưu từ trước. Khi không có `createdAt`, danh sách vẫn hiện và thẻ báo chưa có ngày tạo. Kiểm tra form cũ lấy topping thật và gửi UUID, giá, mặc định đúng schema BE bằng cách chặn request tạo món trong trình duyệt. Đã xóa component POS không còn được gọi.
- Kiểm tra sáu API mới qua Chromium với BE và PostgreSQL thử nghiệm trên máy. Thêm/sửa nhóm và giá trị thành công, giá trị sửa xuất hiện trong form tạo món, mã trùng trả lỗi `409` và form giữ dữ liệu đang nhập. Tài khoản POS bị chặn ở màn quản lý và không có nút xóa món hoặc ảnh.
- Hai thao tác xóa trả `204` sau xác nhận. Xóa ảnh đã bỏ liên kết ảnh trên món; kiểm tra dùng URL ảnh giả lưu trong dữ liệu thử. Xóa bản nháp đưa FE về danh sách và API đọc món trả `404`. Đã kiểm tra hủy xác nhận giữ nguyên dữ liệu.
- Trước khi nối Kho, bản build được đo qua 42 bước đăng nhập và mở các màn trên Chromium với BE `bbc2be3`. Lượt đó ghi 212 request nghiệp vụ, dùng làm mốc so sánh các luồng đã tối ưu.
- Kiểm thử POS trên bản build bằng size L và một topping có phụ thu. Thêm món rồi tăng số lượng tạo hai báo giá, mỗi thao tác một request, tạm tính khớp BE. Món bị khóa ở chi nhánh hiện tại không chọn được. Bấm thanh toán chỉ hiện thông báo, kiểm tra mạng không thấy request tạo đơn hay thanh toán.
- Chạy lại sáu thao tác nhóm tùy chọn và xóa trên BE `bbc2be3` thành công. Build và bảy bộ kiểm thử hiện có đều đạt. Xóa tệp trên Cloudflare R2 vẫn chưa được kiểm thử.
- Sau khi nối Kho, Chromium gọi đủ năm API qua Vite dev và bản build preview với PostgreSQL thử nghiệm. Đơn vị lấy đúng UUID từ BE. Thêm nguyên liệu, mở chi tiết, sửa ngưỡng rồi mở lại đều đúng. Khi thử lưu với phiên bản cũ, BE trả `409` và FE cho tải lại phiên bản mới. Quản lý chi nhánh và nhân viên kho đọc được danh mục. Thu ngân mở URL cấu hình khóa vẫn xem được chi tiết món và chỉ đọc chi nhánh một lần. Quản trị viên đã khóa và gỡ khóa thành công trên dữ liệu thử.
