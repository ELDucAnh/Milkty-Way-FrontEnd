# Tổng kết tích hợp API FE nội bộ MilktyWay

> **Cập nhật 23/12/2026** · Xem [kế hoạch tích hợp BE 287b54f và danh mục 119 API mới](./KE_HOACH_TICH_HOP_API_CON_THIEU.md). Các số liệu, nhận xét và 19 nhóm đề xuất ngày 22/12 bên dưới phản ánh BE ở mốc `233b8d3`.

Giao diện chuẩn lấy từ commit FE `2c251c9` của `C:\OOAD`. Các màn nghiệp vụ chính dùng lại bố cục, bảng và biểu mẫu trước tích hợp. Sidebar, cây menu và CSS giữ theo bản chuẩn. FE bổ sung đường dẫn **Quản lý tùy chọn** ở danh sách món và hai thao tác xóa ở chi tiết món. Dữ liệu hiển thị lấy từ BE trên các màn đã nối. Khi API thiếu trường, FE hiển thị `—`, giữ trường ở chế độ chỉ đọc hoặc báo chức năng chưa có API.

## Rà soát sau đợt 2 và đề xuất cho BE · 22/12/2026

**Nên bắt đầu đợt 3 bằng số liệu hủy đơn, hồ sơ ca và danh mục nguyên liệu trong công thức.** Các việc này dùng được API hiện tại. Song song, BE cần ưu tiên số hoàn trong báo cáo và dữ liệu tồn theo lô. Hai phần này ảnh hưởng trực tiếp đến tiền và số lượng hàng.

### Kết quả đối chiếu mã nguồn

Phạm vi gồm FE nội bộ `THuong` tại `16e0acc` và thay đổi đang có trên máy, BE `233b8d3` trong `.temp/MilktyWay-BE`. Đây là kết quả đọc mã, chưa xác nhận lại bằng phiên chạy thực tế. Không tính web khách hàng, tài nguyên phục vụ thanh toán mô phỏng, tài liệu API hoặc route kỹ thuật. Các đường dẫn API bên dưới bỏ tiền tố `/api/v1`.

- **119/120 cặp phương thức và đường dẫn** có nơi gọi. Phiên và người dùng 10/10, chi nhánh và ca 10/10, catalog 49/50, nguyên liệu 5/5, đơn và pha chế 13/13, Payment 8/8, khuyến mãi 10/10, báo cáo và chi phí 14/14. Chỉ còn `POST /catalog/price-quotes`. [POS](./src/pages/sales/pos-order-api.ts#L82) đã báo giá toàn đơn bằng `POST /orders/quote`. Giữ quy ước bán tại quầy và một quầy vận hành mỗi chi nhánh.
- **53 màn** sau khi gộp 60 đường dẫn trỏ trực tiếp đến màn nghiệp vụ trong [AppRoutes](./src/routes/AppRoutes.tsx#L130). Có 24 màn dùng API cho luồng chính, 7 màn kết hợp, 14 màn cục bộ và 8 màn tĩnh. Các màn dùng API vẫn có thể thiếu trường hoặc thao tác. Chuông thông báo là thành phần dùng chung, không tính thêm một màn.
- **14 màn cục bộ** gồm hội viên nội bộ, kiểm kê kho, mẻ sản xuất, kế hoạch phân phối, danh sách đơn mua, lập đơn mua, điều chuyển, nhận hàng, nguyên liệu tại quầy, nhà cung cấp, ba báo cáo tồn kho/nhập hàng/nhà cung cấp và cài đặt chung.
- **7 màn kết hợp** gồm Dashboard, trả hàng, khuyến mãi, đơn vị, đối soát ca, danh sách hóa đơn và chi tiết Bill. **8 màn tĩnh** gồm đăng ký, quên/đặt lại mật khẩu, ma trận quyền và bốn biểu mẫu cấu hình kho, bán hàng, mua hàng, thông báo.

### Phần có thể xử lý ngay bằng FE

| Ưu tiên | Phát hiện | Việc làm và giới hạn |
|---|---|---|
| 3A.1 · Tiền và hủy đơn | [Dashboard](./src/pages/sales/DashboardPage.tsx#L311) để trống thẻ hủy/hoàn. [Kiểu dữ liệu FE](./src/pages/sales/useDashboardReports.ts#L6) chưa lấy các trường hủy trong `current`, `prior` và `totals`. | Dùng `cancelledCount`, `cancelRatePercent`, `cancelledValueVnd` từ dashboard hoặc sales cùng kỳ và chi nhánh. Nếu đổi nhãn thành “Đơn hủy”, giữ nguyên bố cục. Nếu phải giữ chỉ số gộp, để trống và tách thông tin hủy ở chi tiết. `cancelReasons` có sẵn trong báo cáo bán hàng. |
| 3A.2 · Hồ sơ | [Profile](./src/pages/auth/ProfilePage.tsx#L38) lấy ca mở đầu tiên. [Khi không có ca](./src/pages/auth/ProfilePage.tsx#L160) vẫn điền tên người đăng nhập. Nút đổi ca chỉ thông báo. [Định danh](./src/pages/auth/ProfilePage.tsx#L230) và [thiết bị trước đó](./src/pages/auth/ProfilePage.tsx#L296) ghi cứng. | Ghép chi nhánh, quầy được cấp và người mở từ phiên, danh sách ca và dữ liệu người dùng nếu có quyền. Phân biệt ca của quầy với ca do chính người dùng mở. Khi thiếu căn cứ, chưa tải hoặc lỗi thì không đoán tên. Bỏ thông tin mẫu, khóa thao tác chưa ghi được. |
| 3A.3 · Công thức | [Màn chính](./src/pages/production/RecipesPage.tsx#L396) kiểm tra nguyên liệu theo danh sách rút từ các công thức đã tải. [Bộ chuyển đổi](./src/pages/inventory/useOriginalCatalog.ts#L72) gán sẵn nhóm, đại lượng và ngưỡng. Nguyên liệu mới chưa có trong công thức có thể không chọn được. | Dùng `GET /inventory/items` theo quyền như [màn thao tác](./src/pages/production/CatalogRecipesPage.tsx#L123). Ghép UUID, đơn vị và loại. Cho đọc thành phần cũ đã ngừng dùng, chỉ chọn mới từ danh mục hợp lệ. Không biến `minimum` thành lượng tồn. |
| 3A.4 · Đơn và yêu cầu hủy | [Danh sách đơn](./src/pages/sales/SalesListPage.tsx#L19) chưa truyền `status` và `sort`. [Danh sách yêu cầu](./src/pages/sales/order-api.ts#L137) chỉ lấy `PENDING`. | Nếu cần tra lịch sử, dùng `APPROVED` và `REJECTED`, đọc `reviewedAt`, `reviewedById`, `reviewNote`. Giữ chuông chỉ hiện yêu cầu chờ xử lý. Chỉ thêm bộ lọc khi có chỗ phù hợp trong giao diện hiện tại. |
| 3A.5 · Dữ liệu mẫu | [Nhà cung cấp](./src/pages/suppliers/SuppliersPage.tsx#L280) chỉ thêm vào state. [Lập đơn mua](./src/pages/purchases/AddPurchasePage.tsx#L12) dùng danh sách cố định khác. [Báo cáo nhập](./src/pages/reports/PurchaseReportPage.tsx#L73) và [nhà cung cấp](./src/pages/reports/SupplierReportPage.tsx#L84) chưa tạo PDF. | Ghi rõ phạm vi trên máy, không báo đã ghi hệ thống hoặc tạo tệp khi chưa có kết quả. Giữ dữ liệu thử tách biệt. Chờ khóa định danh nhà cung cấp thật để nối sang đơn mua. |

**Lưu ý về tiền hoàn.** Tại BE, `src/modules/report/domain/metrics.ts` dòng 57–81 tính doanh thu sau giảm giá và gán `refundedVnd` bằng 0. Truy vấn trong `prisma-report.repository.ts` dòng 119–140 đếm đơn hủy riêng theo ngày kinh doanh. Giá trị đơn hủy là tổng tạm tính, không thể suy ra tiền đã hoàn. [FE](./src/pages/sales/useDashboardReports.ts#L43) đang có logic suy đoán khoản hoàn qua so sánh số tiền. Trước khi chốt hợp đồng, tránh mô tả doanh thu là đã trừ đủ tiền hoàn và tránh hiển thị 0 như đã xác minh. Khi BE chốt công thức, dùng trực tiếp số chuẩn cho Dashboard, báo cáo, lãi lỗ và CSV.

### Danh sách API đề nghị BE bổ sung

Đây là đề xuất để trao đổi, chưa phải route đã có. Mỗi dòng là một nhóm nghiệp vụ. Có thể mở rộng response cũ nếu đã có dữ liệu. Ký hiệu `GET/POST` chỉ hai phương thức, `{a,b}` chỉ các hành động riêng. Chưa chốt tên URL, quyền hoặc chính sách kế toán.

| Mã | API mới hoặc thay đổi đề xuất | Thông tin tối thiểu và nơi sử dụng |
|---|---|---|
| P0.1 | Mở rộng `GET /reports/dashboard`, `/reports/sales`, `/reports/profit-loss` và `/reports/export` | Chốt ngày ghi nhận, chi nhánh và phí giao hàng khi hoàn một phần, nhiều lần hoặc khác kỳ. Đếm mỗi đơn hủy hoặc hoàn một lần. Tách doanh thu trước hoàn, số hoàn và doanh thu sau hoàn. Ghi rõ phạm vi của giá vốn và thuế ước tính. |
| P0.2 | Bổ sung tổng trong `GET /orders` theo bộ lọc | Cùng từ khóa, ngày, chi nhánh, ca, kênh, trạng thái đơn, thu tiền, pha chế, giao nhận. Trả doanh thu theo định nghĩa đã chốt. Chỉ trả lợi nhuận ròng khi có quy tắc phân bổ chi phí. Nếu chưa có, giữ liên kết báo cáo riêng ở [danh sách đơn](./src/pages/sales/SalesListPage.tsx#L180). |
| P0.3 | `GET /inventory/locations`, `/inventory/balances`, `/inventory/lots`, `/inventory/lots/:id`, `/inventory/movements` | Kho tổng, khu chế biến, quầy trong phạm vi. UUID nguyên liệu, vị trí, lô, đơn vị gốc, lượng thực có/giữ chỗ/khả dụng, ngày sản xuất, hạn, chất lượng, nguồn chứng từ, thời điểm chốt số. Lọc theo chi nhánh, vị trí, nguyên liệu, trạng thái, hạn dùng. Cấp số tổng cho toàn bộ bộ lọc. |
| P0.4 | `GET/PUT /inventory/thresholds`, `GET/POST /inventory/unit-conversions`, `PATCH /inventory/unit-conversions/:id` | Ngưỡng và mức ghi đè theo vị trí, quy đổi theo đại lượng hoặc riêng nguyên liệu, hệ số dương và quy tắc làm tròn. Giữ đơn vị gốc, tránh thay số lịch sử. Làm rõ ngưỡng và trạng thái ẩn cảnh báo thuộc cá nhân hay chi nhánh. |
| P1.1 | `GET/POST /inventory/counts`, `GET/PATCH /inventory/counts/:id`, `POST /inventory/counts/:id/{submit,approve,reject}` | Ảnh chụp số tồn, người đếm, số thực tế theo lô, lý do, người duyệt và phiên bản. Duyệt đúng một lần sinh biến động. Chặn tự duyệt và duyệt trên tồn đã thay đổi. |
| P1.2 | `GET/POST /inventory/shortages`, `POST /inventory/shortages/:id/{acknowledge,resolve}` | POS, KDS, kho và quầy gửi thiếu hàng theo chi nhánh, nguyên liệu, món hoặc dòng đơn, số thiếu, thời điểm. Xác nhận và xử lý có lịch sử. Tách khỏi khóa bán món. |
| P1.3 | `GET/POST /suppliers`, `GET/PATCH /suppliers/:id`, `GET/POST /purchase-orders`, `GET/PATCH /purchase-orders/:id`, `POST /purchase-orders/:id/{place,cancel}` | Nhà cung cấp, điều khoản, kho nhận, mặt hàng, số đặt, đơn giá, giảm giá, thuế, số đã nhận/còn nhận và trạng thái. BE sinh mã PO. Công nợ cần sổ phát sinh và thanh toán nếu đưa vào phạm vi. |
| P1.4 | `GET/POST /receipts`, `GET /receipts/:id`, `POST /inventory/lots/:id/{release,reject}`, `POST /purchase-returns` | Nhận từng phần theo dòng PO, số chứng từ, nguồn lô, hạn, kiểm tra chất lượng, cách ly, trả nhà cung cấp. Cập nhật PO, lô và sổ biến động trong cùng giao dịch. |
| P1.5 | `GET/POST /production/batches`, `GET /production/batches/:id`, `POST /production/batches/:id/{start,hold,resume,complete,inspect}` | Khóa phiên bản công thức, lô đầu vào, tiêu hao thực, hao hụt, kiểm định và lô đầu ra. `POST /catalog/requirements` chỉ tính định lượng. Chốt thời điểm giữ hàng và trừ tồn khi bán hoặc pha chế để tránh ghi hai lần. |
| P1.6 | `GET/PUT /branches/:id/receipt-schedule`, `GET/POST /distribution/plans`, `PATCH /distribution/plans/:id`, `POST /distribution/plans/:id/{submit,approve,reject}`, `GET/POST /distribution/overrides`, `POST /distribution/overrides/:id/{expire,promote}` | Lịch nhận theo ca, định mức, bổ sung tạm, thời hạn, người duyệt và kế hoạch đã duyệt. |
| P1.7 | `GET/POST /inventory/transfers`, `GET /inventory/transfers/:id`, `POST /inventory/transfers/:id/{dispatch,receive,resolve}` | Nguồn, đích, kế hoạch, lô, số gửi, đang vận chuyển, thực nhận, thiếu/hỏng. Xuất và nhận là hai thời điểm khác nhau. |
| P1.8 | `GET/POST /inventory/shift-counts`, `GET/PATCH /inventory/shift-counts/:id`, `POST /inventory/shift-counts/:id/{submit,approve,reject}` | Có thể dùng chung phiếu kiểm kê P1.1 với loại cuối ca. Cần mã ca, quầy, người mở, người đếm, người duyệt, lý do bàn giao và lịch sử khóa. Tách đối soát tiền theo `shiftId` và phân công nhân sự. |
| P1.9 | `GET /reports/inventory`, `/reports/purchases`, `/reports/suppliers` và mở rộng `GET /reports/export` | Tồn đầu/nhập/xuất/cuối, giá trị và hạn dùng, PO và thực nhận, giao đúng hạn, tỷ lệ đạt, công nợ nếu có nguồn. CSV theo cùng bộ lọc. PDF có thể làm ở FE sau khi có dữ liệu thật. |
| P2.1 | `GET/POST /pos/drafts`, `GET/PATCH /pos/drafts/:id`, `POST /pos/drafts/:id/{resume,discard}`, `PATCH /pos-terminals/:id` | Giữ và khôi phục giỏ ở ca/quầy hợp lệ, báo giá lại khi lấy đơn, chặn hai phiên thu cùng đơn. Chốt quy tắc vô hiệu quầy có ca mở. Mở két vật lý cần tích hợp thiết bị riêng. |
| P2.2 | `GET /invoices`, `GET /invoices/:id`, `POST /orders/:id/invoices`, `POST /invoices/:id/send`, `GET/POST /returns`, `GET /returns/:id`, `POST /returns/:id/{approve,reject}` | Số chứng từ do BE cấp, trạng thái gửi, trả theo dòng, số lượng còn trả, đổi món, liên kết giao dịch hoàn và bút toán kho nếu được phép. Dùng lại Payment. Hóa đơn điện tử, công nợ bán sỉ và in KOT cần yêu cầu nghiệp vụ riêng. |
| P2.3 | `GET/POST /staff/members`, `GET /staff/members/:id`, `GET /staff/members/:id/points`, `POST /staff/members/:id/point-adjustments` | Chỉ dành cho nhân viên nội bộ nếu triển khai CRM tại quầy. Tra cứu theo quyền, thông tin tối thiểu, đăng ký có đồng ý, lịch sử điểm và lý do điều chỉnh. Báo cáo hội viên và báo giá POS không thay thế danh bạ. |
| P2.4 | `PATCH /staff/me`, `POST /staff/me/{password,avatar}`, `GET /staff/me/sessions`, `POST /staff/password-reset/{request,confirm}`, `GET/POST /shift-change-requests`, `POST /shift-change-requests/:id/{approve,reject}` | Tách cập nhật hồ sơ, xác thực và đổi ca. Cấp tài khoản vẫn dùng `POST /users`. Chỉ cần API sửa ma trận nếu chuyển sang quyền cấu hình động. |
| P2.5 | `GET /notifications`, `PATCH /notifications/:id/read`, `POST /notifications/read-all`, `GET/PUT /settings/:section`, `GET /audit-logs` | Đọc theo tài khoản và phạm vi, phân biệt trạng thái đọc với xử lý yêu cầu hủy. Cấu hình chung/kho/bán hàng/mua hàng/cảnh báo có phiên bản, quyền sửa và lịch sử áp dụng. |
| P2.6 | Mở rộng `/catalog/recipes`, `/promotions`, `/expenses`. Đề xuất `POST /catalog/recipes/substitutions/{preview,apply}` và `POST /expenses/:id/attachments` | Ưu tiên và lịch sử thay thế công thức, kiểm tra ảnh hưởng trước duyệt. Hai ghi chú khuyến mãi nội bộ cần trường riêng. SKU quà khác cần quy tắc định giá. Chi phí hiện chỉ có tên tệp, cần tải lên và tải xuống theo quyền. |

### Thứ tự triển khai và nghiệm thu

1. **3A · FE có thể bắt đầu ngay.** Ưu tiên 3A.1–3A.3 và gỡ thông báo thành công giả. Giữ luồng đang chạy. Kiểm tra kỳ không phát sinh đơn, đơn hủy không hoàn, hoàn một phần không hủy, tài khoản không được đọc nhân sự, nguyên liệu mới chưa có công thức và API lỗi.
2. **3B · BE chốt P0, FE nối kho ở chế độ đọc trước.** Có mẫu dữ liệu và quyền theo vị trí mới thay nguồn ở Nguyên liệu → Nguyên liệu tại quầy → Dashboard → Báo cáo tồn. Nếu chưa có quy đổi hoặc ngưỡng thì để trống phần tương ứng. Giữ thao tác ghi thử tách khỏi dữ liệu BE. Chỉ nối số hoàn và thẻ tài chính sau khi có hợp đồng P0.1–P0.2.
3. **Sau 3B.** Chạy một vòng nhà cung cấp → PO → nhận một phần → lô đạt/cách ly → kiểm kê → duyệt → đối chiếu sổ. Sau đó mở mẻ, phân phối, điều chuyển, bàn giao và ba báo cáo. Các yêu cầu P2 có thể tách theo nhóm phụ trách.
4. **Điều kiện chung.** BE kiểm tra quyền theo vai trò và chi nhánh, không chỉ dựa vào nút FE. Chốt phân trang, đơn vị, ngày kinh doanh, `lockVersion`, khóa chống ghi lặp, lỗi xung đột và truy vết người thực hiện. Dùng ADMIN, hai quản lý khác chi nhánh, POS_STAFF và INVENTORY_STAFF. Kiểm thử hai phiên, đổi chi nhánh, quyền bị thu hồi, tải lại sau mất phản hồi, lô hết hạn/cách ly và hoàn khác kỳ. Không gửi mã demo lên BE. Trước nghiệm thu chạy TypeScript, Vite, `node scripts/person-one.test.mjs` và trình duyệt với cơ sở dữ liệu thử riêng trên desktop và ở 390 px.

## Đợt 2 · Tách dữ liệu hệ thống và dữ liệu trên máy

Đợt này dùng lại các API đang có trên BE `233b8d3`. Phạm vi vẫn là **119/120 API nội bộ**. Báo giá từng dòng tại POS vẫn là tùy chọn.

- [Hóa đơn và trả hàng](./src/pages/sales/OrderLookup.tsx) tra đơn theo chi nhánh, kênh, trạng thái và từ khóa. Thẻ đếm lấy tổng từ phân trang BE. Xem Bill là bản xem trước. Các phiếu cũ trong `?history=1` chỉ dùng để tra cứu.
- [Giao dịch](./src/pages/sales/PaymentDialog.tsx) dùng lịch sử Payment và số còn được hoàn. Quyền hoàn thuộc Admin và quản lý chi nhánh. Hoàn tiền mặt cần ca phù hợp đang mở. Khi mất phản hồi, thử lại với cùng khóa và nội dung. Chưa có phát hành hóa đơn, trả từng món hoặc nhập lại kho.
- [Đối soát](./src/pages/stores/ShiftReconciliationPage.tsx) lấy số tiền theo ca. Người ký biên bản kho chỉ lưu trên máy. Khi quản lý không nằm trong danh sách cấp dưới, có thể chọn chính quản lý từ phiên đăng nhập. Phân công tài khoản thực hiện riêng ở [Quản lý nhân viên](./src/pages/users/StaffOperationsPage.tsx).
- [Nhân viên](./src/pages/users/UsersPage.tsx) dùng hồ sơ từ danh sách đã tải. Trạng thái ca chỉ xác nhận người mở ca theo chi nhánh. Danh bạ hội viên là bản thử, có liên kết sang báo cáo hội viên. Hai thẻ tài chính ở danh sách đơn dẫn sang báo cáo theo kỳ riêng.
- Dashboard bỏ các số mẫu về hủy đơn và cơ cấu hội viên. Đơn vị gốc lấy từ BE. Quy đổi, số tồn, lô và ngưỡng kho được đánh dấu cục bộ. [Chuông](./src/components/shared/Header.tsx) hiển thị tối đa 15 yêu cầu hủy đang chờ theo quyền và dẫn tới danh sách đầy đủ. Cài đặt chung lưu trên trình duyệt, các biểu mẫu chưa có API chỉ cho xem thử.

**Kiểm tra** · TypeScript, Vite và 10 bộ trong `node scripts/person-one.test.mjs` đạt. Edge kết nối BE với PostgreSQL tạm riêng và Payment mô phỏng. Đã kiểm tra Admin, hai quản lý khác chi nhánh, thu ngân và nhân viên kho. Đã thử hoàn một phần, vượt số còn hoàn, mất phản hồi và gửi lại sau tải lại, đóng ca, lọc và xuất CSV chi nhánh, thu hồi quyền, API lỗi, lịch sử cũ và khung nhìn 390 px.

## Đợt 1 · Khuyến mãi và nguyên liệu ngày 21/12/2026

FE nội bộ đã gọi **119/120 API** trong phạm vi rà soát với BE `233b8d3`. POS tiếp tục dùng báo giá cả đơn, không cần gọi thêm `POST /catalog/price-quotes` cho từng dòng.

- [Mã giảm giá tại POS](./src/components/sales/PosCart.tsx) lấy gợi ý theo chi nhánh của phiên và kênh COUNTER. Chọn mã sẽ báo giá lại với giỏ, mã đã nhập và hội viên. Chỉ ghi nhận mức giảm từ BE.
- [Khuyến mãi](./src/pages/sales/PromotionsPage.tsx) cho Admin mở **Sửa → Xóa nháp → Xác nhận xóa**. Nút **Quay lại** giữ nội dung đang sửa. Mã đã kích hoạt vẫn dùng thao tác kết thúc riêng.
- [Chi tiết nguyên liệu](./src/pages/inventory/IngredientsPage.tsx) cho Admin sửa tên, bảo quản, hạn dùng và ngưỡng. Mã, nhóm và đơn vị chuẩn chỉ đọc. Xóa nháp và sửa nguyên liệu đều gửi phiên bản hiện tại để tránh ghi đè.

Kiểm thử Edge trên PostgreSQL tạm với BE thật, gồm 4 vai trò và khung nhìn 390 px. Mã gợi ý sai chi nhánh bị loại, lỗi tải vẫn cho nhập tay. Hai phiên cùng dùng lượt cuối chỉ ghi nhận một lượt. Kiểm tra nháp đã xóa, đã đổi phiên bản, đã kích hoạt và tải lại nguyên liệu sau xung đột. [Kiểm thử API](./scripts/promotion-inventory-api.test.mjs) chạy cùng `node scripts/person-one.test.mjs`.

## Báo cáo và Chi phí ngày 21/12/2026

FE `THuong` đã nối đủ các API còn thiếu theo [hợp đồng BE 233b8d3](https://github.com/AnnieEvar/MilktyWay-BE/blob/233b8d37959a2142ff339b98db491978de46007b/doc/modules/report/03-api-contract.md). Dashboard giữ luồng hiện có. Các mục bên dưới cập nhật tình trạng xuất đơn và báo cáo trong các đợt tích hợp trước.

| Màn hình | Dữ liệu và thao tác |
|---|---|
| [Bán hàng](./src/pages/reports/SalesReportPage.tsx) | Doanh thu thuần, số ly, giá trị đơn trung bình, ưu đãi, kênh bán, giờ cao điểm và 5 món bán chạy theo chi nhánh. Kỳ ngày, tuần từ thứ Hai và tháng tính đến hôm nay theo giờ Việt Nam. |
| [Khách hàng](./src/pages/reports/CustomerReportPage.tsx) | Hạng hội viên toàn chuỗi, lượt ghé và tỷ lệ quay lại theo tuần trong tháng. Bảng xếp hạng lấy 20 khách trong 12 tháng tính cả tháng hiện tại. CSV lấy tối đa 5.000 khách. |
| [Lãi lỗ](./src/pages/reports/ProfitLossPage.tsx) | Chọn tháng và chi nhánh để xem cơ cấu chi phí, hiệu quả khuyến mãi và xu hướng 6 tháng. Doanh thu gộp trước giảm giá, chiết khấu tính vào chi phí một lần. Giá vốn và thuế do BE ước tính. CSV theo tab, kỳ và chi nhánh. Tìm kiếm, sắp xếp và lọc chi nhánh lỗ chỉ tác động đến bảng. |
| [Sổ chi phí](./src/pages/expenses/ExpensesPage.tsx) | Tổng lấy từ `meta.summary` trên toàn bộ kết quả lọc theo mã hoặc mô tả, ngày, trạng thái, chi nhánh và danh mục. P&L chỉ ghi nhận phiếu đã duyệt. Dữ liệu mẫu cũ trong trình duyệt không được gửi lên BE. |
| [Xuất dữ liệu](./src/pages/reports/report-api.ts) | Tải CSV có xác thực cho bán hàng, món, khách hàng, P&L, khuyến mãi, chi phí và [đơn hàng](./src/pages/sales/SalesListPage.tsx). Xuất đơn theo bộ lọc đã áp dụng, kể cả ca. |

Quản lý chi nhánh được lập phiếu chờ duyệt, sửa hoặc xóa phiếu chờ do mình lập. Admin lập phiếu được duyệt ngay, có thể sửa, xóa, duyệt hoặc từ chối phiếu chờ và hủy phiếu đã duyệt. Từ chối và hủy phải có lý do. [Các thao tác trên phiếu](./src/pages/expenses/expense-api.ts) gửi `lockVersion`. Khi xung đột, FE tải lại sổ. Nếu mất phản hồi lúc tạo phiếu, kiểm tra lại sổ trước khi lập lại để tránh trùng.

BE chỉ lưu tên chứng từ. Chưa có báo cáo nhập hàng, tồn kho, nhà cung cấp, điểm đã đổi hay lịch sử tích điểm cá nhân trong nhóm API này. Doanh thu dựa trên đơn hoàn tất, chưa khấu trừ riêng sổ hoàn tiền Payment.

**Kiểm thử cục bộ** · Edge với BE thật và PostgreSQL tạm riêng, hai quản lý khác chi nhánh, admin và thu ngân. Đã kiểm tra 7 loại CSV, gia hạn phiên, lọc và phân trang, đổi kỳ, mất phản hồi, lỗi và thử lại, quyền và phiên bản phiếu. Duyệt phiếu điện nước 320.000 đ làm chi phí trong P&L tăng đúng 320.000 đ, hủy phiếu trả về mức cũ. [Kiểm thử hợp đồng](./scripts/report-api.test.mjs) chạy cùng `node scripts/person-one.test.mjs`.

## Payment ngày 21/12/2026

FE nội bộ trên nhánh `THuong` đã nối [8 API Payment](./src/pages/sales/payment-api.ts) với [BE 233b8d3](https://github.com/AnnieEvar/MilktyWay-BE/blob/233b8d37959a2142ff339b98db491978de46007b/doc/modules/payment/README.md). Phần này cập nhật các kết luận trước đây về hoàn tiền, thu qua QR và tiền dự kiến khi đóng ca. Giao dịch và hoàn tiền đều là mô phỏng. Trang do BE phục vụ tự gọi API thứ chín `POST /payments/:paymentId/mock`.

| Màn hình | Cách sử dụng |
|---|---|
| [POS](./src/pages/sales/PosTerminalPage.tsx) | Chọn **Chuyển khoản** hoặc **Thẻ ngân hàng** → **Thanh toán** → **Tạo QR mô phỏng**. Quét QR hoặc mở liên kết để thử kết quả. Vẫn có thể xác nhận **Đã nhận tiền** như trước. Đơn tiền mặt và đơn 0đ giữ luồng thu ngay. |
| [Chi tiết đơn](./src/pages/sales/SalesOrderDetails.tsx) hoặc **Xem Bill → Xử lý đơn** | Mở **Lịch sử thanh toán** để xem từng lần thử, tạo lại phiên cho đơn còn hạn, hủy lần thử, xác nhận thu, xác minh hoặc hoàn tiền theo quyền. Đơn giao COD đã thu qua Payment sẽ không thu lần nữa khi giao xong. |
| [Hoàn tiền](./src/pages/sales/PaymentDialog.tsx) | Quản lý và quản trị viên có thể hoàn một phần đơn hoàn tất. Hoàn đơn đang xử lý sẽ hoàn toàn bộ và hủy đơn. Với tiền mặt hoặc COD, chọn ca chi trả đang mở. Đây là xử lý tiền, chưa bao gồm đổi món hay nhập lại kho. |
| [Ca làm việc](./src/pages/sales/ShiftsPage.tsx) và [Đối soát ca](./src/pages/stores/ShiftReconciliationPage.tsx) | Chọn ca, mở **Đối soát thanh toán · Mô phỏng**. Tiền mặt dự kiến lấy từ BE, gồm đầu ca cộng thu ròng CASH và COD. Biên bản kiểm kê nguyên liệu cục bộ vẫn độc lập với dữ liệu tiền. |

### Cấu hình và khôi phục

- BE cần migration `202612190002_add_simulated_payments` và quyền truy cập bảng `refunds`. Dùng `PAYMENT_MOCK_ENABLED=true` khi thử QR. Đặt `PAYMENT_PUBLIC_URL` thành origin BE truy cập được từ thiết bị quét. Đăng nhập lại để nhận quyền mới.
- Khi chọn phương thức điện tử, FE kiểm tra `HEAD /payments/mock/style.css` trên origin BE để biết trang mô phỏng có sẵn hay không. Nếu dùng proxy riêng, có thể đặt `VITE_PAYMENT_MOCK_ENABLED=true` hoặc `false` phù hợp cấu hình BE. Cờ này chỉ điều khiển lựa chọn QR trên FE.
- POS giữ yêu cầu trong phiên của tab theo nhân viên và quầy. Đóng hộp QR rồi chọn **Tiếp tục thanh toán** để mở lại. Chọn **Để đơn chờ và bán đơn khác** để giải phóng giỏ, sau đó có thể tìm đơn từ danh sách. QR chỉ được kiểm tra định kỳ khi đang mở giao dịch chờ. Khi mất phản hồi, gửi lại yêu cầu cũ để dùng lại khóa chống trùng.

### Kiểm tra cục bộ

Đã thử trên Edge với FE 1847, BE 3047 và PostgreSQL tạm riêng. Đã kiểm tra thu ngay, đơn 0đ, COD, QR thành công, thất bại, hết hạn, hủy và thử lại, tải lại trang, xác minh, hoàn một phần và toàn bộ, đóng ca lệch tiền, hoàn sang ca mới, quyền thu ngân và truy cập khác chi nhánh. Đã thử ngắt phản hồi sau khi BE ghi đơn, phiên thanh toán và khoản hoàn. Chỉ có một đơn và một khoản hoàn tương ứng sau khi gửi lại. Trường hợp thiếu trang QR được thử bằng phản hồi 404 giả lập.

Chạy `node scripts/payment-api.test.mjs` để kiểm tra hợp đồng HTTP bằng phản hồi giả lập hoặc `node scripts/person-one.test.mjs` để chạy cùng các bộ hồi quy. Chưa thử quét QR bằng điện thoại, triển khai lên môi trường dùng chung hoặc thay đổi dữ liệu đang sử dụng.

## Rà soát cuối 5 bước và sửa bổ sung ngày 18/12/2026

Phạm vi là FE nội bộ trên nhánh `THuong`, so với `4a6134e`. Kiểm thử bằng Edge 159, FE 1831, BE local `bddc88a` cổng 3031 và PostgreSQL riêng 55449. Không sửa BE, không ghi dữ liệu thử vào app 1817. Các mục dưới đây thay cho những kết luận cũ về phân công, khuyến mãi và request trùng.

### Một chi nhánh dùng một quầy

- [Chọn quầy](./src/utils/branch-terminal.ts) dựa trên `branchId`. API vẫn yêu cầu UUID `terminalId` riêng. Khi dữ liệu cũ có nhiều quầy, FE dùng quầy hoạt động đầu tiên theo mã trong chính chi nhánh cho phân công mới và mở ca. Hai màn ca bán hiển thị một quầy vận hành, giữ lịch sử ca cũ. Không cho tạo thêm quầy khi chi nhánh đã có quầy.
- [Phân công](./src/pages/users/StaffOperationsPage.tsx) so sánh chi nhánh, kho và quầy trước khi gửi. Nhập lý do mà không thay đổi phân công thì không gọi `POST /staff-assignments`. Nhân viên giữ phiên đăng nhập.
- **Tài khoản cũ gắn quầy khác** cần quản lý hoặc Admin vào `/users/operations` → **Phân công**, kiểm tra chi nhánh, nhập lý do, chọn **Chuyển sang quầy …** và xác nhận. BE thu hồi phiên khi phân công thực sự thay đổi, nhân viên đăng nhập lại. Đã thử Q2 → Q1 tại CN01. Hủy xác nhận không gửi POST, đồng ý gửi đúng một POST. Lưu nguyên Q1 không ghi thêm. Thu ngân đăng nhập lại thấy đúng ca Q1 đang mở.
- **Giới hạn** BE vẫn có thể lưu nhiều quầy và từ chối đơn gửi sai quầy được cấp. FE không tự chuyển tài khoản, xóa quầy hay thay quyền trong dữ liệu cũ. Ràng buộc duy nhất khi hai máy cùng tạo quầy vẫn cần BE.

### Số request đo được

| Thao tác | Trước | Sau |
| --- | --- | --- |
| Quản lý tải trực tiếp từng trang `/users`, `/users/operations`, `/marketing/promotions`, `/marketing/branch-promotions`, `/sales/shifts`, `/sales/shifts/operations` | 2 GET chi nhánh mỗi trang | 1 GET mỗi trang, tính cả khôi phục phiên |
| Thu ngân tải trực tiếp `/sales/shifts` hoặc `/sales/shifts/operations` | Tra quầy khi khôi phục phiên và khi vào trang | 1 GET quầy và 1 GET chi nhánh mỗi trang |
| Mở form sửa sau khi đã đối chiếu món với danh mục | Có nguy cơ tải lại sản phẩm | Dùng chung kết quả sản phẩm, chỉ đọc thêm danh mục và chi tiết |
| Mô phỏng lỗi 500 chỉ ở chi nhánh trên hai màn khuyến mãi | Cần thử lại | Chỉ gọi lại GET chi nhánh, không tải lại chương trình |

[Dữ liệu phiên](./src/utils/backend-auth.ts) chỉ dùng lại trong 30 giây, khi đủ phạm vi và đúng chi nhánh. Đổi hoặc xóa phiên sẽ thay hoặc bỏ dữ liệu này. Admin cần xem chi nhánh ngừng hoạt động vẫn đi qua truy vấn quản trị. Màn thao tác ca chỉ tải lại dữ liệu vừa thay đổi.

### Khuyến mãi và giao diện

- [Bảng khuyến mãi](./src/pages/sales/PromotionsPage.tsx) khôi phục tên dạng văn bản, nội dung ưu đãi và quy định bằng lời. Nhấn ô thông tin chương trình hoặc dùng Enter để xem chi tiết. Tìm theo cả hai nội dung viết tay đã lưu. Chúng chỉ có trên trình duyệt và tài khoản đã nhập vì BE chưa có trường riêng.
- Khung 12:00–18:00 hiện **Ca chiều**. Giờ tự nhập khác mốc ca hiện **Theo khung giờ**. Chọn **Tất cả ca** chuyển sang 00:00–23:59. BE chưa có ID ca khuyến mãi và không tính mốc kết thúc.
- Đã bỏ dự báo tự tính, giữ vị trí và hiện **—** khi BE chưa có dự báo. Kiểm tra trùng món với danh mục ngay khi mở danh sách nếu có cặp cần đối chiếu. Đã thử hai mã có phạm vi giao nhau, có cảnh báo trước khi mở form và chỉ tải sản phẩm một lần trên dữ liệu thử.
- [Ma trận](./src/pages/sales/BranchPromotionsPage.tsx) khôi phục chữ **Khu vực TP.HCM** và **Hạn mức toàn chuỗi tháng này** theo mẫu cũ. Đây là nhãn cũ, BE chưa cấp trường khu vực hay hạn mức riêng theo tháng. Không thêm nút Tải lại. Khi có lỗi, dùng **Lọc** ở bảng hoặc Enter trong ô tìm chi nhánh ở ma trận.

### Kiểm thử lại trên máy

- Bộ lọc với 19 đơn, ba vai trò, kết hợp, đổi chi nhánh và phân trang. KDS 2 ly cập nhật khi mô phỏng công thức đổi, lần đọc kế tiếp không đổi không gọi thêm định lượng.
- Tạo thu ngân, chuyển ba chi nhánh, Admin đổi vai trò và phân công lại kho. Đã thử các trường hợp quầy cũ nêu trên.
- Tạo, sửa, kích hoạt, lịch sử, phân bổ riêng và hàng loạt, xung đột phiên bản 409, xóa nháp, kết thúc. Một lượt chạy gộp hết thời gian chờ khi chuyển tài khoản. Chạy lại riêng trên Edge xác nhận quản lý và thu ngân mở được chi tiết chỉ đọc và ma trận đúng phạm vi.
- Đơn online COD thử `CN01-261218-0016` giảm 12.000 ₫, tổng 81.000 ₫, Bill, bản in và tiếp nhận đúng. POS giảm tổng 17.000 ₫ còn 73.000 ₫. Thử hết lượt 422, hủy hoàn lượt, mất phản hồi và gửi lại chỉ có một lượt dùng.

- TypeScript và build React thành công. Cả 7 bộ kiểm thử trong `node scripts/person-one.test.mjs` đều đạt. Vẫn có cảnh báo gói JS lớn, chỉ thị React Router và `import.meta` trong CommonJS.

## Kết quả sửa FE và kiểm thử đợt đầu ngày 18/12/2026

Đã xử lý 7 lỗi và giảm 4 lần gọi dư của đợt rà soát 17/12. Không sửa mã BE, CSS, sidebar hay route. Không thay dữ liệu app đang chạy ở cổng 1817. Số API có điểm gọi giữ nguyên 96/98. Các mục ngày 17/12 và trước đó ghi lại kết quả theo từng thời điểm.

### 7 lỗi đã kiểm tra lại

| Phần | Kết quả |
| --- | --- |
| 1. [KDS](./src/pages/sales/PreparationRecipePanel.tsx) | Mở 2 ly, mô phỏng hàng đợi trả công thức mới cho cùng món. FE gọi lại định lượng đúng một lần và hiện bước pha mới. Lần đọc hàng đợi kế tiếp không đổi và chuyển về 1 ly đều không gọi thêm. Đã thử đổi món, tách ly, thiếu công thức và giữ Chuẩn M/ly là —. |
| 2. [Đổi vai trò](./src/pages/users/StaffOperationsPage.tsx) | Quản lý vẫn khóa hoặc mở khóa trong phạm vi. FE chỉ cho Admin đổi vai trò vì BE đóng các phân công cũ. Đã thử Admin đổi từ thu ngân sang nhân viên kho, tự mở form phân công và lưu kho thành công. Hai thao tác là hai yêu cầu riêng. Nếu đóng form hoặc lưu phân công lỗi, Admin phải phân công lại trong /users/operations. |
| 3. [Phạm vi khuyến mãi](./src/pages/sales/PromotionsPage.tsx) | Đếm số chi nhánh được áp dụng. Thử ALL và EXCLUDE rỗng đều 12/12, loại một còn 11/12, chỉ chọn một là 1/12. |
| 4. Mua X tặng Y | Mua 3 tặng 1, ngưỡng cấu hình 2, bảng hiện tối thiểu 4 ly theo `max(minQuantity, X + Y)`. Đã kiểm tra nhãn Mã món cho điều kiện theo sản phẩm. |
| 5. Kiểm tra dữ liệu khuyến mãi | Nhập 08:61, 24:00, bỏ trống ưu tiên, nhập 6 hoặc 2,5 đều không gửi PATCH. Tạo, đọc, sửa, kích hoạt, lọc và xem lịch sử với dữ liệu hợp lệ thành công. |
| 6. [POS](./src/pages/sales/pos-order-api.ts) | Cùng một báo giá có mã được áp dụng, mã không được chọn và mã bị từ chối. Hiện đồng thời lý do cho các mã không dùng được và việc loại trừ hội viên. Chặn thanh toán khi có mã bị từ chối. Đơn hợp lệ 90.000 ₫ giảm 17.000 ₫ còn 73.000 ₫. Thử hết lượt lúc tạo đơn (422), hủy hoàn lượt và gửi lại sau mất phản hồi chỉ có một lượt dùng. |
| 7. [Chi tiết đơn](./src/pages/sales/SalesOrderDetails.tsx) | Đơn online COD thử `CN01-261218-0013` tạo qua API khách. Tạm tính 78.000 ₫, giảm theo mã 12.000 ₫, phí giao 15.000 ₫, tổng 81.000 ₫. Hộp chi tiết, Bill và chế độ in đều đúng. Thu ngân tiếp nhận, ghi nhận một lượt dùng. Chưa thử giao hàng hoặc thu COD. |

### Bốn lượt gọi đã loại bỏ

| Thao tác trên Edge | Trước | Sau |
| --- | --- | --- |
| Tải trực tiếp /sales bằng thu ngân hoặc quản lý | Hai lần GET chi nhánh | Một lần. Tận dụng dữ liệu của phiên khi đủ chi nhánh trong phạm vi. Admin vẫn tải danh sách quản trị. |
| Tạo nhân viên | POST /users rồi đọc cả nhân viên và chi nhánh | POST /users rồi GET /users |
| Lưu chương trình không đổi | Có GET /promotions và báo đã lưu | Không gửi request, không báo đã lưu |
| Thử lại khi chỉ tải chi nhánh lỗi 500 (mô phỏng) | Đọc lại cả khuyến mãi và chi nhánh | Chỉ GET /branches |

### Quy ước một chi nhánh, một quầy và các giới hạn

- [FE tra quầy](./src/utils/branch-terminal.ts) theo `branchId`. BE vẫn dùng UUID `terminalId` riêng. Không suy từ số trong mã CN, không gửi UUID chi nhánh vào trường quầy. Tạo hoặc phân công lại thu ngân chỉ cần chọn chi nhánh. Không có quầy hoạt động thì chặn lưu thu ngân.
- Dữ liệu cũ có nhiều quầy. Khi cần chọn mới, FE lấy quầy hoạt động đầu tiên theo mã trong đúng chi nhánh. Khi đăng nhập, tôn trọng quầy cụ thể đã cấp. Đã thử chuyển CN01 → CN02 → CN03 → CN01, từng nơi nhận đúng UUID Q1 của mình. Thu ngân cũ chỉ có phân công chi nhánh vào được POS. Hai form mở ca cùng xác định Q1. Quản lý không thể thêm quầy thứ hai qua FE. Đã mô phỏng chi nhánh chưa có quầy để kiểm tra quyền thêm quầy đầu tiên. Không xóa quầy hoặc ẩn lịch sử cũ.
- Quy ước này áp dụng ở FE. BE chưa ràng buộc duy nhất theo chi nhánh, phân công cũ không có quầy vẫn có thể được BE cấp quyền trên nhiều quầy. Chưa thử tạo quầy đồng thời trên hai máy.
- Đã bỏ nhãn **Máy chủ**, giữ ba thao tác đã duyệt. Khôi phục mật khẩu mặc định có thể sửa trên form tạo nhân viên. BE chưa bắt buộc đổi mật khẩu lần đầu. Nên nhập mật khẩu riêng khi tạo tài khoản sử dụng thật.
- Form tạo/sửa khuyến mãi cho nhập lại **Ca áp dụng**, **Nội dung ưu đãi**, **SKU quà cũ** và **Quy định dễ hiểu**. Chọn ca điền giờ theo mốc cũ 00:00, 12:00, 18:00. Giờ kết thúc lớn nhất là 23:59 và BE loại trừ mốc kết thúc. BE không lưu ID ca. Hai trường văn bản viết tay lưu riêng theo tài khoản và chương trình trên trình duyệt này, đã thử mở lại. Chúng không đồng bộ sang máy khác và không thay đổi cách tính tiền. SKU quà riêng chưa có API, FE báo và yêu cầu xóa SKU trước khi lưu. Chi tiết chỉ xem và các điều kiện bị khóa sau khi có lượt dùng vẫn theo quyền và quy tắc BE.

**Môi trường kiểm thử** dùng Edge 159, FE 1831, BE `bddc88a` cổng 3031 và PostgreSQL riêng 55449. Bộ lọc đơn qua 19 đơn, ba vai trò, phân trang và kết hợp lọc. TypeScript, build React và 7 bộ kiểm thử FE đều đạt. Vite cảnh báo kích thước gói và chỉ thị của React Router, bộ test CommonJS cảnh báo import.meta. Đã kiểm tra thao tác và dữ liệu, chưa so ảnh từng điểm ảnh.

## Lịch sử rà soát 5 bước ngày 17/12/2026, trước khi sửa

Đối chiếu thay đổi trong thư mục làm việc, gồm 3 file FE chưa được Git theo dõi, với `4a6134e` ngay trước bước 1 và BE local `bddc88a`. Dùng `2c251c9` để nhận diện những thay đổi giao diện đã có từ trước. Các phát hiện bên dưới là hiện trạng ngày 17/12. Kết quả sau khi sửa nằm ở đầu file.

### Kết quả kiểm thử trên máy

- Chạy Edge 159 trên FE `1831`, BE `3031` và PostgreSQL thử riêng `55449`. Không dùng database của app ở `1817` để tạo đơn thử. Đếm request nghiệp vụ, bỏ qua CORS và phân biệt làm mới phiên, đọc theo chu kỳ với thao tác của người dùng.
- **Đơn online có mã** tạo qua API khách trên máy, kiểm tra trên FE nội bộ. Mã chỉ cho kênh ONLINE. `POST /orders/quote` báo giá 2 ly, `POST /orders` trả `201` cho đơn COD `CN01-261217-0020`. Tạm tính 78.000 ₫, giảm theo mã 12.000 ₫, giảm hội viên 0 ₫, phí giao hàng 15.000 ₫, tổng 81.000 ₫. Bill và chế độ in trên Edge hiển thị đúng. Thu ngân tiếp nhận thành công, đơn chuyển từ `PENDING_CONFIRMATION` sang `CONFIRMED` và lịch sử ghi đúng 1 lượt 12.000 ₫. Đã thử đến tiếp nhận, chưa chạy giao hàng, thu COD hoặc giao diện web khách.
- **Đơn hàng và KDS** đã đối chiếu 20 đơn, 3 giá trị pha chế, 4 giá trị giao nhận, lọc ca, kết hợp, đổi chi nhánh, xóa lọc, kết quả rỗng, trang 2 và quyền Admin, quản lý, thu ngân. Mỗi lần áp dụng bộ lọc mới gọi 1 `GET /orders`. KDS đúng định lượng, loại, các bước pha và cột Chuẩn M/ly hiện `—` khi thử 2 ly, 1 ly, đổi món, tách ly và mô phỏng thiếu dữ liệu. Lần đầu lấy SKU cần `POST /catalog/requirements`. Đổi từ 2 về 1 ly cùng phiên bản món không gọi lại.
- **Nhân viên và khuyến mãi** đã thử tạo thu ngân, chuyển chi nhánh, quyền theo vai trò, danh sách, chi tiết, tạo, sửa, kích hoạt, phân bổ từng mã và hàng loạt, xóa nháp, kết thúc, lịch sử, xung đột phiên bản và chỉ đọc. Form tạo nhân viên mở mới tải các lựa chọn. Ba nút khuyến mãi dùng lại danh sách hiện có.
- **POS** thử mã không hợp lệ, giới hạn mã, loại trùng, bỏ mã, thay đổi số ly, cộng dồn và loại trừ hội viên. Đơn 90.000 ₫ giảm 9.000 ₫ hội viên và 8.000 ₫ theo mã còn 73.000 ₫, Bill và chế độ in cùng hiện 17.000 ₫. Đã thử hết lượt lúc tạo đơn (`422`), hủy hoàn lượt và gửi lại sau mất phản hồi. Khóa và nội dung gửi lại giữ nguyên, lịch sử chỉ có 1 lượt. Không gọi API gợi ý mã.
- Chưa thấy sai đường dẫn hoặc phương thức HTTP trong các luồng đã kiểm tra. Có 2 giá trị form FE cho gửi nhưng BE từ chối, ghi ở mục 5 bên dưới. Số route có điểm gọi vẫn là **96/98**. Số này không đồng nghĩa mọi tình huống đều đúng.

### Standards · Đối chiếu tài liệu và request

| Mục | Bằng chứng và nhận định |
| --- | --- |
| 1. Dự báo khuyến mãi | [FEEDBACK DETAILS](./FEEDBACK%20DETAILS.md#L863) giao dự báo cho BE. [FE](./src/pages/sales/PromotionsPage.tsx#L96) đang tự tính và có thể báo “Chạm trần thời gian trước” ngay khi chưa có lượt. Chỉ là ước tính, nên để `—` khi thiếu căn cứ. |
| 2. Trạng thái cho tài khoản chỉ đọc | [Mô tả cũ](./AI_CONTEXT_MAP.md#L117) chỉ nói chương trình đang chạy. BE hiện loại nháp nhưng có trả chương trình đã kết thúc hoặc sắp chạy trong phạm vi. FE hiển thị theo BE. Chưa thấy vượt quyền ghi. |
| 3. Tải lại trang bán hàng | Khi thu ngân tải thẳng `/sales`, đã đo 2 GET chi nhánh. [Khôi phục phiên](./src/utils/backend-auth.ts#L140) tra mã chi nhánh và [trang bán hàng](./src/pages/sales/SalesListPage.tsx#L56) lấy lại danh sách đang hoạt động. Tham số khác nhau nhưng dữ liệu trùng trong ca thử. Có thể tái sử dụng nếu cùng phạm vi và đủ trang. |
| 4. Tạo nhân viên | Đã đo `POST /users` rồi `GET /users` và `GET /branches`. [loadEmployees](./src/pages/users/UsersPage.tsx#L38) gộp cả hai truy vấn. Chi nhánh không đổi nên lần đọc lại có thể bỏ. |
| 5. Lưu khuyến mãi không thay đổi | Đã đo không có PATCH nhưng có thêm `GET /promotions` và thông báo đã lưu. [Hàm lưu](./src/pages/sales/promotions-api.ts#L73) bỏ qua ghi, [màn hình](./src/pages/sales/PromotionsPage.tsx#L337) vẫn tải lại mọi trang. |
| 6. Thử lại khi chỉ chi nhánh lỗi | Mô phỏng một GET chi nhánh trả 500. Bấm Tải lại ở [màn khuyến mãi](./src/pages/sales/PromotionsPage.tsx#L285) gọi cả GET khuyến mãi đã thành công. Chỉ cần thử lại truy vấn lỗi. |

Không tính là hai lần đọc do bấm Tiếp nhận. Mở Bill có 1 GET chi tiết. Bấm **Xử lý đơn** chủ động làm mới 1 lần để kiểm tra trạng thái. Bấm **Tiếp nhận** gọi 1 POST và 1 GET sau khi trạng thái thay đổi. Việc đọc lại khi mở hộp có thể cân nhắc nếu có quy tắc về độ mới dữ liệu. [Mã Bill](./src/pages/invoices/InvoiceDetailsPage.tsx#L282)

### Spec · 7 vấn đề chức năng cần xử lý

| Mục | Đã kiểm tra và ảnh hưởng |
| --- | --- |
| 1. KDS nhiều ly có thể dùng công thức cũ | Mô phỏng `GET /kitchen/queue` sau 15 giây trả công thức mới cho cùng món. Bảng 2 ly vẫn hiện bước pha cũ, chuyển về 1 ly hiện bước mới. [PreparationRecipePanel](./src/pages/sales/PreparationRecipePanel.tsx#L235) chưa tính đến thay đổi nội dung công thức khi tải định lượng nhiều ly. Cần làm mới khi công thức đổi, tránh tải lại vô điều kiện mỗi 15 giây. |
| 2. Quản lý không thể phân công sau khi đổi vai trò | Đã thử chuyển thu ngân sang nhân viên kho. BE đóng phân công, số phân công còn 0, nhân viên biến mất khỏi danh sách của quản lý và `POST /staff-assignments` tiếp theo trả 404. Cần Admin phân công lại. Đây là luồng đã có trước 5 bước. [Đổi quyền](./src/pages/users/StaffOperationsPage.tsx#L100) |
| 3. Đếm sai Chi nhánh áp dụng | [Form](./src/pages/sales/PromotionsPage.tsx#L1048) đếm số ID đã chọn. Sau khi tắt rồi bật lại phạm vi, `EXCLUDE` với danh sách loại trừ rỗng hiển thị 0/12 dù áp dụng cả 12. `ALL` cũng có danh sách rỗng. Sai ở số hiển thị. |
| 4. Mức tối thiểu Mua X tặng Y và tên mã món | Đã thấy chương trình mua 3 tặng 1 ghi “Tối thiểu 2 ly”. BE cần ít nhất `max(minQuantity, X + Y)`, ở đây là 4. [Bảng](./src/pages/sales/PromotionsPage.tsx#L662) còn gọi mã sản phẩm là SKU dù điều kiện dùng `productId` cho các size của sản phẩm. |
| 5. Form gửi dữ liệu không hợp lệ | [Giờ bắt đầu](./src/pages/sales/PromotionsPage.tsx#L969) nhận `08:61`. [Ưu tiên](./src/pages/sales/PromotionsPage.tsx#L1313) để trống bị đổi thành 0. Đã thử riêng từng trường và nhận 2 phản hồi `422 VALIDATION_ERROR` từ PATCH. Cần kiểm tra giờ 00–23, phút 00–59 và ưu tiên 1–5 trước khi gửi. |
| 6. POS thiếu lý do khi nhập nhiều mã | Đã nhận đồng thời `APPLIED`, `NOT_SELECTED`, `REJECTED` và `memberDiscountSuppressed: true`. [Ô áp mã](./src/components/sales/PosCart.tsx#L208) chỉ báo mã không tồn tại, che lý do mã khác không được chọn và việc loại trừ ưu đãi hội viên. POS vẫn chặn thanh toán đúng. |
| 7. Chi tiết đơn thiếu khoản giảm theo mã | [Hộp chi tiết](./src/pages/sales/SalesOrderDetails.tsx#L212) mở bằng `/sales?orderId=…` hiện 78.000 ₫, hội viên 0 ₫, giao hàng 15.000 ₫ và tổng 81.000 ₫, thiếu 12.000 ₫ giảm theo mã. Tổng BE đúng. Bảng chi tiết này có trước 5 bước. **Xem Bill** và bản in đúng, còn hộp **Xử lý đơn** trên Bill chỉ có thao tác, không hiển thị bảng tiền này. |

**Trước khi chốt một chi nhánh một quầy.** Đã xác nhận khi chuyển thu ngân sang CN03 chỉ có Q1 và Q2 thì FE gửi `terminalId: null`. Theo [quy tắc BE](https://github.com/AnnieEvar/MilktyWay-BE/blob/bddc88ad7a3fd29c8701644097d1e1209d52c97e/src/modules/branch/domain/branch.ts#L58-L67), phân công cấp chi nhánh cho phép mọi quầy trong phạm vi, kể cả khi kiểm tra quyền đóng ca. [POS](./src/pages/sales/PosTerminalPage.tsx#L36) lại yêu cầu quầy cụ thể. Đây là kết quả đọc mã phân quyền, không thử đóng ca của người khác.

### Giao diện so với trước 5 bước

- Không có thay đổi file CSS, sidebar hoặc cấu hình route trong 5 bước. Vị trí ba bộ lọc đơn hàng, cột Loại và Chuẩn M/ly, bố cục POS và một dòng chiết khấu trên Bill được giữ. Đã so sánh mã và kiểm tra luồng trên Edge, chưa đối chiếu ảnh từng điểm ảnh ở mọi kích thước.
- Đã duyệt chọn kho, bỏ ô Quầy, xóa nháp, lịch sử và phân biệt kết thúc vĩnh viễn. Việc thêm nhãn **Máy chủ** và đặt cả ba nút ở đầu trang là lựa chọn triển khai của FE. Sau bước 4 cả bảng đã dùng BE nên nhãn này không cần để phân biệt dữ liệu nữa.
- Các chi tiết chưa được duyệt riêng gồm đổi dòng **Khu vực TP.HCM** thành địa chỉ chi nhánh, bỏ cụm “tháng này” ở chú thích ngân sách, thêm **Tải lại** khi lỗi, biến tên chương trình thành nút mở lại form chỉ đọc và chọn cách hiển thị chỉ đọc cho các trường BE thiếu. API không bắt buộc các thay đổi trình bày này.
- Form nhân viên đánh dấu mã bắt buộc, bỏ mật khẩu mặc định có sẵn và thay hướng dẫn đổi mật khẩu lần đầu bằng yêu cầu tối thiểu 12 ký tự. Đây là điều chỉnh để tạo tài khoản thật. Ô điện thoại vẫn bắt buộc như FE cũ dù BE nhận `null`.

**Kết quả rà soát ban đầu** ghi nhận 2 điểm đối chiếu tài liệu, 4 tình huống gọi dư và 7 lỗi chức năng. Xem kết quả sửa ngày 18/12 ở đầu file.

## Rà soát ngày 17/12/2026

Đối chiếu FE `THuong` tại `4a6134e` với BE `origin/main` tại `bddc88a` ngày 12/12. So với `375838c`, BE thêm **12 API** và giữ toàn bộ đường dẫn cũ. FE đã nối 2 API nhân viên và 9 API khuyến mãi. POS đã nhận mã nhập tay và Bill đã tính cả hai khoản giảm. API gợi ý mã tại quầy là tùy chọn. Các lần kiểm thử trình duyệt ở cuối báo cáo dùng BE cũ. Các đường dẫn nghiệp vụ lược tiền tố `/api/v1`. [So sánh BE](https://github.com/AnnieEvar/MilktyWay-BE/compare/375838cfe96b602659dff6b5424ad2ad89a12405...bddc88ad7a3fd29c8701644097d1e1209d52c97e)

### Bước 1 đã hoàn thành ngày 17/12/2026

- **Ca làm việc** lấy ca mở và đã đóng qua `GET /cash-shifts?branchId=…` theo phạm vi tài khoản. Nếu có nhiều chi nhánh, chọn chi nhánh trước. Nếu chỉ có một chi nhánh, FE tự tải ca. Mỗi lựa chọn hiện mã quầy và thời gian mở ca. Khi đổi chi nhánh, FE xóa ca cũ.
- **Pha chế** hỗ trợ Chờ pha chế, Đang pha chế và Sẵn sàng. **Giao nhận** hỗ trợ Nhận tại cửa hàng, Chờ giao, Đang giao và Đã giao. Ba ô giữ nguyên vị trí, nhãn và kiểu hiển thị.
- Bấm **Áp dụng bộ lọc** để gửi `shiftId`, `preparation`, `delivery` cùng các điều kiện khác vào `GET /orders`. FE bỏ qua trường trống, trở về trang 1 và lấy tổng kết quả từ `meta.total`. Bộ đếm trạng thái tiếp tục theo chi nhánh. [Mã FE](./src/pages/sales/SalesListPage.tsx) · [Schema BE](https://github.com/AnnieEvar/MilktyWay-BE/blob/bddc88ad7a3fd29c8701644097d1e1209d52c97e/src/modules/order/http/order.schema.ts)
- **Kiểm thử local** trên Edge 159, FE `1817`, BE `bddc88a` cổng `3017` và PostgreSQL thử riêng. Đã kiểm tra 19 đơn CN01, cả 7 trạng thái của hai bộ lọc, kết hợp với ca và kênh bán, kết quả rỗng, đổi chi nhánh, xóa lọc và phân trang. Q1 có 12 đơn chia thành 10 và 2. Q2 đã đóng và có 0 đơn. Admin và quản lý thấy hai ca, thu ngân Q1 chỉ thấy ca Q1. Mỗi lần áp dụng điều kiện mới phát sinh một lượt đọc danh sách. Build FE và cả 7 bộ kiểm thử FE đều đạt.

### Bước 2 và phần chọn kho ngày 17/12/2026

- **Công thức KDS** lấy `items[].recipe.perCup` và `steps` từ `GET /kitchen/queue` cho từng ly đã tính theo size, đường, đá và topping. Cột **Loại** hiển thị F0 (nguyên liệu thô), F1 (bán thành phẩm) hoặc Bao bì. Cột **Chuẩn M/ly** vẫn hiện `—` vì BE chưa cung cấp chuẩn M độc lập. Cảnh báo hiện trong khung cũ khi `complete: false`.
- **Định lượng** dùng `POST /catalog/requirements` để lấy mã SKU ở đầu bảng, tổng chính xác cho nhiều ly và dữ liệu dự phòng khi hàng đợi cũ thiếu `recipe`. Khi đổi từ nhiều ly về 1 ly, FE dùng lại SKU đã tải cho cùng phiên bản món trong bảng đang mở. [Bảng công thức](./src/pages/sales/PreparationRecipePanel.tsx) · [Dữ liệu hàng đợi](./src/pages/sales/preparation-api.ts)
- **Thêm nhân viên** mở form mới gọi `GET /users/creation-options`. Form dùng Modal và kiểu trường chọn chung. Nhân viên kho cần chọn kho thuộc chi nhánh hoặc kho tổng theo quyền. Từ bước 4, thu ngân chỉ chọn chi nhánh, FE xác định quầy theo quy tắc bên dưới. POS hiện yêu cầu quầy cụ thể để bán hàng. [Form nhân viên](./src/pages/users/UsersPage.tsx)
- **Lưu tài khoản** gửi `POST /users` kèm phân công ngay trong một yêu cầu. Mã nhân viên bắt buộc và người tạo tự nhập mật khẩu từ 12 ký tự. Danh sách đọc số điện thoại từ `GET /users`. Tài khoản có quyền `users.create` mới thấy thao tác tạo.
- **Kiểm thử local** trên Edge với BE `bddc88a` và PostgreSQL thử riêng. Đối chiếu trà sữa size L có trân châu ở 2 ly và 1 ly, chuyển sang trà đào size M, tách ly thứ hai và kiểm tra các bước pha. Đã mô phỏng hàng đợi thiếu công thức hoặc loại nguyên liệu. Admin tạo thu ngân gắn quầy, tạo nhân viên kho tổng và thử trùng mã/email trả `409`. Quản lý chỉ thấy chi nhánh được phân công và tạo thành công nhân viên kho tại đó. Kiểm tra form ở chiều rộng 390 px. Build và 7 bộ kiểm thử FE đạt.

### Bước 3 Nhân viên và ba thao tác khuyến mãi đã duyệt ngày 17/12/2026

- **Hồ sơ** dùng số điện thoại từ `GET /auth/me` ở dòng Hotline và ô liên lạc. Thiếu số thì Hotline hiện `—`. Không gọi thêm danh sách nhân viên. API lưu hồ sơ và đổi mật khẩu vẫn thiếu. [Hồ sơ](./src/pages/auth/ProfilePage.tsx)
- **Đổi quyền / Khóa** tại `/users/operations` giữ nguyên biểu mẫu. Admin không thể nâng nhân viên khác thành Admin qua `PATCH /users/:id/access`. Quản lý chi nhánh chỉ khóa hoặc mở khóa nhân viên POS hoặc kho trong phạm vi. Đổi vai trò và phân công lại do Admin thực hiện. Vẫn chặn tự đổi quyền. [Phân quyền](./src/pages/users/StaffOperationsPage.tsx)
- **Khuyến mãi** tại `/marketing/promotions` có ba nút dành cho Admin có `promotions.manage`. Từ bước 4, cả ba dùng chung danh sách `GET /promotions` đã tải ở màn chính. [Mã FE](./src/pages/sales/PromotionActions.tsx)
  - **Xóa nháp** chỉ cho chọn `DRAFT`, xác nhận rồi gửi `DELETE /promotions/:promotionId?lockVersion=…`.
  - **Lịch sử lượt dùng** đọc `GET /promotions/:promotionId/redemptions`, 15 dòng mỗi trang. Hiện mã đơn, chi nhánh, số tiền giảm, thời gian áp dụng và thời gian hoàn lượt nếu có.
  - **Kết thúc vĩnh viễn** cho chương trình đang chạy hoặc đã lên lịch. Yêu cầu lý do 3–500 ký tự và xác nhận trước khi gửi `POST /promotions/:promotionId/end` kèm `lockVersion`. BE không có tạm dừng hoặc kích hoạt lại chương trình đã kết thúc. Khi xóa hoặc kết thúc gặp `409` hay `404`, FE tải lại và yêu cầu chọn lại, không tự gửi lại.
- **Kiểm thử local** trên Edge, FE `1831`, BE `bddc88a` cổng `3031` và PostgreSQL thử riêng `55449`. Đã thử tạo thu ngân và nhân viên kho, trùng tài khoản, giới hạn chi nhánh, tải lại hồ sơ có và không có số điện thoại, khóa/mở, đổi vai trò và BE trả `403` khi thử nâng lên Admin. Đã thử hủy thao tác, xung đột phiên bản, xóa nháp trả `204` và đọc lại trả `404`, xác nhận trạng thái `ENDED`, lịch sử rỗng và 16 lượt trên 2 trang gồm lượt hoàn do hủy đơn. Quản lý và thu ngân không thấy ba nút và không gửi các yêu cầu này. Đã kiểm tra chiều rộng 390 px. TypeScript, build FE và 7 bộ kiểm thử FE đạt.

### Bước 4 Khuyến mãi và phân công theo chi nhánh ngày 17/12/2026

- **Danh sách và chi tiết** tại [Chương trình khuyến mãi](./src/pages/sales/PromotionsPage.tsx) đọc hết các trang `GET /promotions` theo quyền. Bảng cũ lọc tên, mã, trạng thái hiệu lực và kênh bán trên dữ liệu đã tải. Nhấn tên chương trình để xem hoặc biểu tượng bút để sửa. Cả hai dùng `GET /promotions/:promotionId` và mở lại form cũ. Quản lý và thu ngân chỉ đọc trong phạm vi BE cấp. Không có số tiền đã dùng thì hiện `—`.
- **Tạo và sửa** lấy UUID từ danh sách chi nhánh, sản phẩm và danh mục. Chọn một món hoặc một danh mục. Lưu mới bằng `POST /promotions` tạo nháp. `PATCH /promotions/:promotionId` chỉ gửi trường thay đổi và `lockVersion`. Khi đã có lịch sử dùng, khóa mã, loại ưu đãi, phạm vi trần lượt và giới hạn một lượt mỗi hội viên. Lỗi trùng mã giữ form để sửa. Xung đột phiên bản tải lại dữ liệu, không tự ghi đè.
- **Kích hoạt** dùng `POST /promotions/:promotionId/activate`. Nút trên dòng đang chạy hoặc đã lên lịch mở lại hộp xác nhận kết thúc vĩnh viễn. Không có thao tác tạm dừng trên BE. Ba nút đã duyệt ở bước 3 dùng chung danh sách với bảng. Dữ liệu thử trong trình duyệt không được đưa lên BE.
- **Phân bổ** tại [Ma trận chi nhánh](./src/pages/sales/BranchPromotionsPage.tsx) dùng `POST /promotions/branch-scope`. Nút từng mã và Bật/Tắt tất cả chỉ gửi mã cần đổi kèm phiên bản, bỏ qua chương trình đã kết thúc vĩnh viễn. BE nhận tối đa 100 chương trình mỗi yêu cầu. Với nhiều lô, một lô lỗi không hoàn tác lô đã lưu. [Đối chiếu dữ liệu FE](./src/pages/sales/promotions-api.ts)
- **Giới hạn form** BE nhận ngày và khung giờ, chưa có ca riêng, SKU quà cũ, nội dung ưu đãi hay quy định dạng văn bản độc lập. Từ 18/12 đã mở lại bốn trường, xem cách lưu ở đầu file. Mô tả vẫn lưu vào `description`. Dự báo hiện —. FE đối chiếu trùng món với danh mục ngay khi có cặp cần kiểm tra.
- **Thu ngân** chọn chi nhánh khi tạo hoặc phân công. Từ 18/12, FE lấy quầy theo [quy tắc một chi nhánh một quầy](./src/utils/branch-terminal.ts).
- **Kiểm thử local** trên Edge với BE `bddc88a`, FE `1831`, BE `3031`, PostgreSQL riêng `55449`. Đã thử tạo nháp theo món, đọc lại, đổi sang danh mục và mua X tặng Y, sửa một phần, kích hoạt, lọc nhiều kênh, lịch sử rỗng, kết thúc và xóa nháp. Kiểm tra phân bổ từng mã và hàng loạt, trùng mã, xung đột khi sửa và phân bổ (`409`), từ chối kích hoạt mã quá hạn (`422`), quyền quản lý và thu ngân, form ở 390 px. Kết quả phân công cũ đã được thay bằng kiểm thử ngày 18/12. Không chạy giao dịch POS hoặc Bill ở bước này. TypeScript, build React và 7 bộ kiểm thử FE đều đạt.

### Bước 5 Áp mã tại POS và hiển thị trên Bill ngày 17/12/2026

- **Thao tác** ở [POS](./src/components/sales/PosCart.tsx) dùng ô **Mã giảm giá → Mã ưu đãi** sẵn có. Nhập tối đa 5 mã khác nhau, mỗi mã tối đa 30 ký tự, ngăn bằng dấu phẩy rồi bấm **Áp dụng**. FE chuyển chữ hoa và bỏ mã trùng. Xóa nội dung rồi bấm **Áp dụng** để bỏ mã. Xóa giỏ hoặc bán xong sẽ xóa mã. Giảm thủ công và VAT vẫn chưa có API.
- **Báo giá và tạo đơn** gửi cùng `promotionCodes` vào `POST /orders/quote` và `POST /pos/orders`. Đổi món, số lượng hoặc hội viên sẽ báo giá lại cùng mã. Nếu không có mã, FE bỏ trường này. Gõ mã chưa bấm áp dụng không gửi yêu cầu. [Luồng giỏ hàng](./src/pages/sales/PosTerminalPage.tsx)
- **Kiểm tra từng mã** vì `isValid` chỉ phản ánh dòng món. `REJECTED` hiển thị lý do và chặn thanh toán. `NOT_SELECTED` hiển thị lý do không cộng dồn và vẫn cho thanh toán theo báo giá. `memberDiscountSuppressed` cho biết mã loại trừ ưu đãi hội viên. Nếu BE từ chối lúc tạo đơn với `422 PM_PROMOTION_REJECTED`, FE giữ giỏ, bỏ báo giá cũ và cho sửa mã hoặc thử lại. Sau mất phản hồi, gửi lại đúng nội dung và `Idempotency-Key` đã lưu.
- **Bill** giữ dòng **Ưu đãi chiết khấu** và POS giữ dòng **Ưu đãi / giảm giá**. Cả hai cộng `memberDiscountVnd` và `promotionDiscountVnd` đã được BE tính. Tổng thanh toán lấy thẳng `totalVnd`. Không cộng lại từng mã hoặc trừ giảm giá lần nữa. Bill từ `GET /orders/:idOrCode` vẫn là bản xem đơn hàng, chưa phải hóa đơn được BE phát hành.
- **Kiểm thử Edge local** dùng FE `1831`, BE `bddc88a` cổng `3031` và PostgreSQL thử riêng `55449`. Đơn 90.000 ₫ có 9.000 ₫ giảm hội viên và 8.000 ₫ từ hai mã, POS và Bill hiện chung 17.000 ₫, còn 73.000 ₫. Kiểm tra chế độ in, tiền thối, mã sai, trùng, vượt giới hạn, mã không cộng dồn, đổi số lượng, bỏ mã, xóa giỏ và giảm 100% về 0 ₫. Mô phỏng mất phản hồi sau khi BE đã lưu, tải lại và gửi lại chỉ có một đơn và một lượt dùng. Đã kiểm tra đổi mức giảm giữa báo giá và thanh toán (`409`), hết lượt (`422`), hủy đơn hoàn lượt và báo giá lại. Chưa thử tạo đơn online mới có mã ở bước này.

- **Kiểm tra mã nguồn bước 5** TypeScript, build React và cả 7 bộ kiểm thử FE đều đạt. Không sửa mã BE hay logic phân công quầy và chi nhánh.

### Tiến độ tích hợp

1. **Danh sách đơn** — Đã nối và kiểm thử ba bộ lọc. Hai thẻ tài chính và xuất dữ liệu vẫn chờ API.
2. **KDS** — Đã nối loại nguyên liệu, định lượng từng ly và các bước pha. [Công thức FE](./src/pages/sales/PreparationRecipePanel.tsx) · [Cách tính một ly](https://github.com/AnnieEvar/MilktyWay-BE/blob/bddc88ad7a3fd29c8701644097d1e1209d52c97e/src/modules/order/application/kitchen-guide.ts) · [Định lượng](https://github.com/AnnieEvar/MilktyWay-BE/blob/bddc88ad7a3fd29c8701644097d1e1209d52c97e/src/modules/catalog/domain/requirements.ts)
3. **Nhân viên** — Đã nối tạo, phân công ban đầu, số điện thoại và điều kiện đổi quyền. [Form nhân viên](./src/pages/users/UsersPage.tsx) · [Quy tắc phân quyền](https://github.com/AnnieEvar/MilktyWay-BE/blob/bddc88ad7a3fd29c8701644097d1e1209d52c97e/src/modules/auth-users/domain/user-access.policy.ts)
4. **Quản lý khuyến mãi** — Đã nối 9/9 API quản lý, kể cả bảng chính, form và phạm vi chi nhánh. [Chương trình](./src/pages/sales/PromotionsPage.tsx) · [Phạm vi chi nhánh](./src/pages/sales/BranchPromotionsPage.tsx)
5. **Mã giảm giá tại POS và Bill** — Đã nối nhập mã thủ công, báo giá, thanh toán và hiển thị tổng giảm trên mẫu Bill cũ. [POS](./src/pages/sales/pos-order-api.ts) · [Bill](./src/pages/invoices/InvoiceDetailsPage.tsx) · [Quy tắc báo giá](https://github.com/AnnieEvar/MilktyWay-BE/blob/bddc88ad7a3fd29c8701644097d1e1209d52c97e/src/modules/order/application/order-pricing.ts)

### Gợi ý mã tại POS đã nối trong đợt 1

| Màn | API | Cách dùng |
| --- | --- | --- |
| `/sales/pos` | `GET /promotions/available?branchId=…&channel=COUNTER` | Tra mã đang có tại quầy. API báo giá xác định mã nào dùng được cho giỏ cụ thể. |

**Giao diện giữ nguyên theo lựa chọn ở bước 5**

- **POS** tải gợi ý khi mở hộp thoại Mã giảm giá. Nếu tải lỗi, thu ngân có thể nhập tay hoặc thử lại.
- **Bill** — Tách hai dòng là tùy chọn trình bày. Mẫu hiện tại gộp hai khoản giảm, không đổi bố cục.

[Router khuyến mãi](https://github.com/AnnieEvar/MilktyWay-BE/blob/bddc88ad7a3fd29c8701644097d1e1209d52c97e/src/modules/promotion/http/promotion.routes.ts)

**Môi trường bước 1** — Bản chạy thử dùng mã nguồn BE được trích từ commit `bddc88a`, gồm hai migration `202612040002_staff_creation` và `202612110001_add_promotions` trên PostgreSQL riêng. Bản checkout đối chiếu `375838c` là mốc kiểm thử cũ.

## Đối chiếu toàn bộ route BE

| Phân hệ BE | Tổng theo phương thức HTTP và đường dẫn | Có luồng gọi từ FE | Chưa nối vào FE |
| --- | ---: | ---: | --- |
| Xác thực và nhân viên | 10 | 10 | — |
| Chi nhánh, quầy và ca bán | 10 | 10 | — |
| Catalog, menu, giá và công thức | 50 | 49 | 1 báo giá cũ đã được thay thế |
| Danh mục nguyên liệu và đơn vị | 5 | 5 | — |
| Đơn hàng, POS và pha chế | 13 | 13 | — |
| Khuyến mãi | 10 | 9 | 1 API tra mã khả dụng tại POS |
| **Tổng trong phạm vi FE nội bộ** | **98** | **96** | **1 API gợi ý mã và 1 báo giá cũ đã được thay thế** |

BE có **107 API nghiệp vụ**. Chín API riêng của website khách được theo dõi trong [báo cáo Customer FE](./DOI_CHIEU_API_CUSTOMER_FE.md). Các API dùng chung như báo giá và danh sách khuyến mãi khả dụng được tính một lần trong 98 API nội bộ. Cột **Có luồng gọi từ FE** tính điểm gọi trong mã, kể cả các màn mở qua đường dẫn trực tiếp. Một số API đã có điểm gọi vẫn cần đọc hoặc gửi thêm trường như mô tả ở trên.

POS dùng `POST /orders/quote` thay cho `POST /catalog/price-quotes`.

Năm route phục vụ hạ tầng gồm `GET /health/live`, `GET /health/ready`, `GET /openapi.json`, `GET /docs` và `GET /docs/scalar.js`. Kiểm kê dựa trên sáu router nghiệp vụ đã gắn trong ứng dụng. [OpenAPI](https://github.com/AnnieEvar/MilktyWay-BE/blob/bddc88ad7a3fd29c8701644097d1e1209d52c97e/src/docs/openapi.ts)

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
| `PATCH /inventory/items/:id` | Nút **Cập nhật nguyên liệu** gửi `lockVersion` và các trường có thay đổi trong `name`, `minimum`, `storage`, `shelfLifeDays`. Nếu BE trả xung đột phiên bản, nút **Tải dữ liệu mới** đọc lại chi tiết để người dùng nhập lại trên phiên bản mới. |

Quyền đọc các API Kho là `inventory.read`. Chỉ `ADMIN` được thấy và dùng hai thao tác ghi. Bố cục bảng, bộ lọc và biểu mẫu được giữ. Ô đơn vị chuẩn chọn từ danh mục BE. Các chỉ số và ô dữ liệu lô/tồn hiển thị `—` khi BE chưa có API. Quy đổi vẫn lưu trong trình duyệt. Bỏ trống hạn dùng khi sửa để gửi `null`. [Router Kho](https://github.com/AnnieEvar/MilktyWay-BE/blob/bbc2be3b7fc56ee29ca5975dd5020092e4230dc1/src/modules/inventory/http/inventory.routes.ts#L29-L35) · [Schema Kho](https://github.com/AnnieEvar/MilktyWay-BE/blob/bbc2be3b7fc56ee29ca5975dd5020092e4230dc1/src/modules/inventory/http/inventory.schema.ts) · [Quyền trong service](https://github.com/AnnieEvar/MilktyWay-BE/blob/bbc2be3b7fc56ee29ca5975dd5020092e4230dc1/src/modules/inventory/application/inventory.service.ts#L15-L25)

## Các API đã nối

| FE | API đã dùng | Hành vi |
| --- | --- | --- |
| `/login`, `/logout`, `/profile` | `POST /auth/login`, `GET /auth/me`, `GET /auth/csrf`, `POST /auth/refresh`, `POST /auth/logout`, `GET /cash-shifts` khi có chi nhánh | Đăng nhập, khôi phục phiên khi tải lại, đăng xuất, phân quyền và phạm vi theo hồ sơ thật. Hồ sơ đọc thông tin tài khoản, số điện thoại và phân công. |
| `/inventory/branches` | `GET/POST /branches`, `PATCH /branches/:id`, `GET /pos-terminals`, `GET /users` | Danh sách, xem chi tiết từ dữ liệu danh sách, thêm/sửa, giờ hoạt động và trạng thái. Tổng số quầy và quản lý lấy từ quầy và phân công. |
| `/inventory/categories` | `GET/POST /catalog/categories`, `PATCH /catalog/categories/:id`, `GET /catalog/products` | Danh sách, đếm món theo nhóm, thêm/sửa tên, mô tả và trạng thái. |
| `/inventory/products`, `/inventory/products/:id`, `/inventory/products/new` | `GET/POST /catalog/products`, `GET/PATCH /catalog/products/:id`, `GET /catalog/option-groups`, `GET /catalog/products/:id/readiness`, `POST /catalog/products/:id/activate`, `PUT /catalog/products/:id/image`, API công thức và khóa bán | Danh sách, chi tiết, lọc theo nguyên liệu trong công thức đã duyệt và xem trạng thái các phiên bản công thức. Form thêm món dùng topping đang hoạt động từ BE và lưu chọn/mặc định cùng giá riêng khởi tạo nếu có nhập giá. BE tạo công thức ban đầu của size khi có nguyên liệu hợp lệ. Form sửa hiển thị topping đã lưu, chỉnh trong cấu hình tùy chọn món và bảng giá. Tải ảnh qua ô chọn tệp có sẵn, BE phải cấu hình R2. |
| `/inventory/products` | `GET/POST /catalog/branches/:branchId/menu-locks`, `POST /catalog/menu-locks/:lockId/release` | Hiển thị và áp dụng khóa món theo phạm vi chi nhánh, dùng thao tác khóa/mở khóa của màn cũ. |
| `/production/recipes` | `GET/POST /catalog/recipes`, `GET/PATCH /catalog/recipes/:id`, `POST /catalog/recipes/:id/submit`, `POST /catalog/recipes/:id/approve` | Danh sách và chi tiết công thức, định lượng, quy tắc đường/đá, bước pha chế, tạo/sửa nháp và gửi duyệt/duyệt. Danh sách chọn nguyên liệu dùng UUID xuất hiện trong công thức BE. |
| `/sales/pos` | `GET /catalog/menu?branchId=…`, `GET /catalog/menu/products/:productId?branchId=…`, `GET /cash-shifts`, `POST /orders/quote`, `POST /pos/orders` | Ca của quầy và menu theo chi nhánh của phiên. Chọn size, đường, đá, topping theo từng món. POS bán trực tiếp tại quầy và báo giá khi thay đổi giỏ, hội viên hoặc áp mã. Quầy có ca mở mới lập đơn. BE ghi đơn và khoản thu cùng lúc, trả mã đơn và số tiền thối. FE chờ xác nhận khi giá đổi và giữ yêu cầu để gửi lại nếu mất phản hồi. |
| `/sales`, `/sales?orderId=…` | `GET /cash-shifts`, `GET /orders`, `GET /orders/counts`, `GET /orders/:idOrCode`, `POST /orders/:orderId/accept`, `POST /orders/:orderId/reject`, `POST /orders/:orderId/progress` | Danh sách, lọc theo ca, pha chế, giao nhận, phân trang và số đơn chờ theo chi nhánh. Chi tiết hiển thị món, khoản thu và lịch sử. Thu ngân tiếp nhận hoặc từ chối kèm lý do. Đơn online đang giao có thao tác xác nhận đã giao, kèm xác nhận đã thu tiền nếu còn COD. |
| `/sales?cancelRequests=1`, `/sales?orderId=…` | `POST /orders/:orderId/cancel`, `GET /order-cancel-requests`, `POST /order-cancel-requests/:requestId/approve`, `POST /order-cancel-requests/:requestId/reject` | Danh sách yêu cầu hủy đang chờ có phân trang và dùng phạm vi chi nhánh. Hủy trực tiếp, duyệt hoặc từ chối yêu cầu ở chi tiết đơn, theo quyền và trạng thái đơn. |
| `/sales/preparation` | `GET /kitchen/queue?branchId=…`, `POST /orders/:orderId/progress`, `POST /catalog/requirements` | Hàng đợi theo chi nhánh phân công, một thẻ mỗi đơn. Thu ngân và quản lý cập nhật pha chế, sẵn sàng, bàn giao tại quầy hoặc giao đi. Xem định lượng và bước pha theo UUID món, tùy chọn và số ly. |
| `/sales/shifts` | `GET /pos-terminals`, `GET /cash-shifts`, `POST /cash-shifts/open`, `POST /cash-shifts/:id/close`, `GET /cash-shifts/:id/summary` | Quầy và ca theo vai trò/phân công, mở ca với tiền đếm đầu ca, đóng ca với tiền thực đếm và ghi chú, xem tóm tắt theo quyền. |
| `/users`, `/users/roles` | `GET /users`, `GET /users/creation-options`, `POST /users`, `GET /branches`, quyền phiên từ `GET /auth/me` | Danh sách, tạo tài khoản, chọn kho hoặc chi nhánh, tự xác định quầy, vai trò, phân công và chi tiết nhân viên. Ma trận bốn vai trò vẫn hiển thị theo mẫu giao diện để tham khảo. Quyền truy cập thực tế đến từ phiên BE. |
| `/marketing/promotions` | `GET /promotions`, `GET /promotions/:promotionId`, `POST /promotions`, `PATCH /promotions/:promotionId`, `DELETE /promotions/:promotionId`, `POST /promotions/:promotionId/activate`, `POST /promotions/:promotionId/end`, `GET /promotions/:promotionId/redemptions` | Danh sách, chi tiết, tạo nháp, sửa, xóa nháp, kích hoạt, kết thúc vĩnh viễn và lịch sử lượt dùng. |
| `/marketing/branch-promotions` | `GET /branches`, `GET /promotions`, `POST /promotions/branch-scope` | Ma trận phân bổ từng chương trình hoặc hàng loạt theo chi nhánh. |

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

### Ghi nhận trước đây ngày 08/12/2026 trên BE `375838c`

- **Danh sách đơn** — BE cần hỗ trợ lọc riêng theo **Ca làm việc**, **Pha chế** và **Giao nhận** trong `GET /orders`. Cần thêm số liệu cho **Doanh thu tích lũy**, **Lợi nhuận ròng** và API **Xuất dữ liệu** theo bộ lọc.
- **Bill và hoàn tiền** — **Xem Bill** đã đọc dữ liệu thật từ chi tiết đơn. Còn thiếu phát hành và tra cứu hóa đơn, dữ liệu hoặc nghiệp vụ để in Bill/KOT và gửi hóa đơn cho khách, cùng luồng hoàn tiền sau khi đóng ca và trả đổi.
- **KDS** — API định lượng cần trả thêm **Loại** nguyên liệu và **Chuẩn M/ly**. Hai cột giữ ở vị trí cũ và hiện `—` khi thiếu dữ liệu.
- **Kiểm thử và lỗi nhỏ** — Cần thử tải/xóa ảnh trên Cloudflare R2 thật. Form danh mục vẫn cho gửi mã có dấu `_`, sau đó BE trả `422`. Một ca kiểm thử dữ liệu mẫu ở BE phụ thuộc giờ chạy vì số thứ tự đơn bắt đầu lại mỗi ngày.
- **Báo giá POS** — Tiếp tục dùng `POST /orders/quote`. Route cũ `POST /catalog/price-quotes` đã được thay thế trong POS.

### Các phần còn thiếu sau khi đối chiếu ngày 17/12/2026

| Phạm vi | Thiếu phía BE hoặc cần thêm dữ liệu |
| --- | --- |
| Nhân sự và hồ sơ | Đã có tạo nhân viên và danh sách kho đang hoạt động trong `GET /users/creation-options`. Còn thiếu sửa hồ sơ, quên/cấp lại và đổi mật khẩu nhân viên, bắt buộc đổi mật khẩu lần đầu, ma trận quyền tùy chỉnh, lịch sử phân công, lịch làm và thời điểm đăng nhập cuối. |
| Chi nhánh | Trường phân vùng nội bộ của chi nhánh và lịch nhận nguyên liệu từng ca. Vùng giao hàng là dữ liệu riêng. |
| Ngày tạo món | `GET /catalog/products` trả `updatedAt` và thiếu `createdAt`. Thẻ **Mới 30 ngày qua** hiển thị `—`, bộ lọc và sắp xếp theo ngày tạo tạm ngưng. FE giữ ngày chỉnh sửa và ngày tạo riêng. `GET /catalog/products/:id` vẫn có ngày tạo cho từng món. |
| Catalog, công thức và kho | Đã đọc danh mục nguyên liệu, bán thành phẩm và đơn vị qua API Kho. Còn thiếu quy đổi đơn vị trên máy chủ, tồn theo lô/quầy, giá vốn, thay nguyên liệu hàng loạt kèm cập nhật mẻ và lưu thứ tự ưu tiên công thức. |
| Quy tắc và định lượng topping | API tạo món gắn topping theo nhóm, đặt mặc định và gửi giá khởi tạo. Định lượng lưu ở công thức của giá trị tùy chọn. API hỗ trợ điều kiện bắt buộc theo nhóm. Form thêm món giữ ô định lượng để tham chiếu và tạm khóa lựa chọn bắt buộc cho từng topping. |
| Bảng giá và duyệt công thức | Giá hiện dùng toàn chuỗi, theo size và tùy chọn chung/riêng theo món. Cần hợp đồng cho giá theo chi nhánh/kênh, quy tắc ưu tiên và thời gian hiệu lực. API thay toàn bộ dòng giá có giới hạn JSON 16 KiB dù schema nhận tối đa 2.000 dòng. Bảng lớn cần cập nhật theo dòng hoặc theo lô có kiểm soát phiên bản. BE kiểm tra chính sách tách người tạo và người duyệt, còn thiếu dữ liệu về các thao tác hợp lệ để FE biết trước khi người dùng bấm duyệt/áp dụng. |
| POS, thanh toán và hóa đơn | BE đã có tạo, đọc, hủy đơn, hàng đợi pha chế và áp mã khuyến mãi và tra hội viên trong báo giá POS. Còn thiếu API đơn giữ, xác minh giao dịch qua cổng thanh toán, hoàn tiền sau khi đóng ca, trả đổi, hóa đơn, báo hết nguyên liệu như một nghiệp vụ riêng, giảm giá thủ công và VAT. Tổng kết ca hiện chưa cộng khoản thu của các đơn để đối soát. [Hợp đồng Order](https://github.com/AnnieEvar/MilktyWay-BE/blob/375838cfe96b602659dff6b5424ad2ad89a12405/doc/modules/order/03-api-contract.md#L353-L371) · [Hợp đồng tóm tắt ca](https://github.com/AnnieEvar/MilktyWay-BE/blob/375838cfe96b602659dff6b5424ad2ad89a12405/src/modules/branch/http/branch.openapi.ts#L126-L139) |
| Ca bán và quầy | API hiện cho tạo quầy và ghi nhận tiền đếm đầu/cuối ca. Còn thiếu sửa thông tin và bật/tắt quầy, xử lý quầy có ca mở, gửi/rút yêu cầu chốt ca, xác nhận bằng phiên của bên thứ hai và lịch sử bàn giao. Kiểm kê theo lô và đối soát cần giao dịch thu/hoàn, số tiền kỳ vọng, nguyên nhân chênh lệch và duyệt sai lệch. |
| Danh sách đơn hàng · Báo cáo và xuất dữ liệu | **Doanh thu tích lũy** và **Lợi nhuận ròng** trên danh sách đơn vẫn hiển thị `—`. Xem số liệu theo kỳ ở Báo cáo bán hàng và P&L. Nút **Xuất dữ liệu** tải CSV theo bộ lọc đã áp dụng. |
| KDS · Bảng công thức | Đã có `kind` cho **Loại** với `RAW` (F0), `PREPARED` (F1), `PACKAGING` (bao bì). **Chuẩn M/ly** còn thiếu định lượng chuẩn size M độc lập với size và tùy chọn thực tế. |
| Xem Bill · Hóa đơn cho đơn BE | **Xem Bill** mở lại mẫu hóa đơn cũ. `GET /orders/:idOrCode` cung cấp mã đơn, chi nhánh, khách, món, giá, ưu đãi, phí giao và thông tin khoản thu. BE chưa có API phát hành hoặc tra cứu hóa đơn theo đơn, nên mã hóa đơn, địa chỉ xuất hóa đơn, mã số thuế và VAT hiển thị `—`. Các nút **In Bill K80**, **In K57**, **In Phiếu Pha (KOT)** và **Gửi Cho Khách** tạm khóa trên bản xem của đơn BE. Còn thiếu dữ liệu hoặc luồng tương ứng cho in hóa đơn, KOT và gửi hóa đơn điện tử. Hóa đơn cục bộ vẫn mở theo đường dẫn cũ. |
| Quản trị khách hàng | Cần API quản trị danh sách, hồ sơ, điểm, hạng thành viên và API tra cứu hội viên độc lập tại POS. Hiện POS tra hội viên qua `POST /orders/quote` khi giỏ có món. [Đối chiếu API Customer FE](./DOI_CHIEU_API_CUSTOMER_FE.md) |
| Các phân hệ vận hành khác | Chưa có route cho nhập hàng, nhà cung cấp, điều chuyển và cấp phát, mẻ sản xuất hoặc báo cáo tồn kho. Dashboard, báo cáo doanh thu và chi phí đã dùng API. |

API khóa menu hỗ trợ cả size và giá trị tùy chọn. Các điều khiển khóa hiện tại của FE dùng theo món. Danh mục lấy sản phẩm trước và tải khóa bán riêng. FE tải công thức đã duyệt khi tra nguyên liệu hoặc khi mở chi tiết món. Nếu công thức lỗi, bảng sản phẩm vẫn hiển thị. Số lượng có thể pha ở từng chi nhánh vẫn cần tồn thực tế.

## Kế hoạch tích hợp API Đơn hàng vào FE nội bộ

### 1. Đọc đơn, số lượng và chi tiết (đã nối)

- `order-api.ts` dùng `staffRequest` qua các hàm dùng chung. Màn gửi UUID chi nhánh và các bộ lọc của BE. Bảng hiển thị 10 đơn mỗi trang, số trang lấy từ `meta.total`. Đổi bộ lọc quay về trang 1. Số đơn chờ tiếp nhận, yêu cầu hủy chờ và đơn chờ hoặc đang pha chế lấy từ `GET /orders/counts` theo phạm vi chi nhánh. [Danh sách FE](./src/pages/sales/SalesListPage.tsx) · [Hợp đồng danh sách và chi tiết](https://github.com/AnnieEvar/MilktyWay-BE/blob/375838cfe96b602659dff6b5424ad2ad89a12405/doc/modules/order/03-api-contract.md#L254-L269)
- **Xem Bill** từ danh sách và liên kết mã đơn ở KDS mở `/invoices/invoice-details?orderCode=…` với mẫu hóa đơn cũ và dữ liệu `GET /orders/:idOrCode`. Hộp thoại **Xử lý đơn** trên Bill giữ các thao tác đã nối theo quyền và trạng thái. Đường dẫn `/sales?orderId=…` vẫn dùng cho luồng yêu cầu hủy và các liên kết chi tiết đã có. Hai thẻ tài chính giữ vị trí cũ. Số đơn chờ tiếp nhận và yêu cầu hủy hiển thị ở đầu trang. FE giữ các bộ lọc đang hỗ trợ gồm tìm kiếm, chi nhánh, kênh bán, thanh toán và khoảng ngày. Nút **Xuất dữ liệu** tạm khóa. [Mẫu hóa đơn FE](./src/pages/invoices/InvoiceDetailsPage.tsx) · [Dữ liệu chi tiết đơn BE](https://github.com/AnnieEvar/MilktyWay-BE/blob/375838cfe96b602659dff6b5424ad2ad89a12405/src/modules/order/application/views.ts#L42-L110)
- Đã thử trên Chromium với BE local. Nút **Xem Bill** và mã đơn trong KDS mở cùng mẫu hóa đơn. Đã kiểm tra giá món, tổng tiền, phí giao hàng, thông tin tiền mặt, các trường chưa hỗ trợ, quyền chi nhánh, tiếp nhận và hủy từ **Xử lý đơn**, cùng đường dẫn hóa đơn cục bộ và nút in cũ.
- Đã nghiệm thu bằng Chromium với BE local. Quản trị đọc và lọc nhiều chi nhánh, quản lý và thu ngân chỉ thấy chi nhánh được phân công, đơn ngoài phạm vi trả `404`, tài khoản kho được chuyển về hồ sơ. Đã kiểm tra bộ lọc chuyển về trang 1 và phạm vi ngày theo giờ Việt Nam. [Quyền BE](https://github.com/AnnieEvar/MilktyWay-BE/blob/375838cfe96b602659dff6b5424ad2ad89a12405/src/modules/auth-users/domain/permissions.ts#L22-L28)

### 2. Báo giá và lập đơn tại POS (đã nối)

- POS chỉ lập đơn **Bán trực tiếp tại quầy**. Đã bỏ ô chọn **Mang đi**. Báo giá `POST /orders/quote` và đơn mới `POST /pos/orders` đều gửi `channel: COUNTER`. Đổi giỏ, hội viên hoặc mã giảm giá thì FE cập nhật báo giá. Khi gửi lại một yêu cầu cũ đang chờ, FE tiếp tục dùng khóa và nội dung gốc, kể cả đơn mang đi đã gửi trước thay đổi này. Danh sách đơn và KDS vẫn đọc đơn mang đi đã lưu. [Báo giá BE](https://github.com/AnnieEvar/MilktyWay-BE/blob/375838cfe96b602659dff6b5424ad2ad89a12405/doc/modules/order/03-api-contract.md#L126-L156) · [POS FE](./src/pages/sales/PosTerminalPage.tsx)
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

## Rà soát sau khi khôi phục giao diện trên BE `375838c` ngày 07–08/12/2026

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
