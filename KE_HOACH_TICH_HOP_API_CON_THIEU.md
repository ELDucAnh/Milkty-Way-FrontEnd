# MilktyWay · Kế hoạch tích hợp API cho FE nội bộ

Phạm vi rà soát ngày 22/12/2026 gồm [FE nội bộ](./src/routes/AppRoutes.tsx) trên nhánh `THuong` tại `16e0acc` và [BE hiện tại](./.temp/MilktyWay-BE/src/app.ts) tại `233b8d3`. Tính cả thay đổi chưa commit trong thư mục làm việc.

## 1. Kết quả đối chiếu

**119/120 API** có nơi gọi. Chỉ còn báo giá từng dòng, chưa cần gọi thêm tại POS. Sau hai đợt, 24/53 màn dùng API cho luồng chính, 7 màn kết hợp, 14 màn cục bộ và 8 màn tĩnh. Xem [kết quả và danh sách API đề xuất](./TONG_KET_TICH_HOP_API_FE.md#L5), kế hoạch 3A và 3B bên dưới, phụ lục 53 màn và 120 API hiện có ở cuối tệp.

| Nhóm BE | API trong phạm vi | FE đã gọi | Việc còn lại |
|---|---:|---:|---|
| Phiên nhân viên và người dùng | 10 | 10 | Đủ route hiện có |
| Chi nhánh, quầy, ca | 10 | 10 | Đủ route hiện có |
| Catalog | 50 | 49 | Báo giá riêng từng dòng tại POS, tùy chọn |
| Nguyên liệu và đơn vị | 5 | 5 | Sửa tên, bảo quản, hạn dùng và ngưỡng |
| Đơn hàng, POS và pha chế | 13 | 13 | Đủ route hiện có |
| Thanh toán và đối soát | 8 | 8 | Đủ route FE nội bộ cần gọi |
| Khuyến mãi | 10 | 10 | Đã nối gợi ý mã tại POS và xóa nháp |
| Báo cáo và chi phí | 14 | 14 | Chưa có route báo cáo nhập hàng, tồn kho và nhà cung cấp |
| **Tổng** | **120** | **119** | **1 API tùy chọn** |

Đếm theo cặp phương thức HTTP và đường dẫn dưới `/api/v1` phục vụ màn hình nội bộ, gồm các API dùng chung cho POS. Loại trừ các luồng ngoài hệ thống nội bộ, trang thanh toán do BE phục vụ, tài liệu và kiểm tra sức khỏe dịch vụ. Màn quản lý hội viên và báo cáo hội viên vẫn thuộc FE nội bộ.

Đối chiếu tĩnh router với mã gọi API, đường dẫn ghép động và nơi sử dụng trong màn hình. Ví dụ, [CatalogWorkflow](./src/pages/inventory/CatalogWorkflow.tsx#L31) dùng chung cho bảng giá và công thức. Hàm chỉ xuất hiện trong test hoặc chưa được gọi không được tính. Số API có nơi gọi không phản ánh mức hoàn thành của màn hình. Đợt 1 đã kiểm thử trên Edge với BE thật và PostgreSQL tạm, gồm cả tình huống hai phiên dùng lượt khuyến mãi cuối.

## 2. Kế hoạch cho FE nội bộ

### Đợt 3 · Kế hoạch sau rà soát ngày 22/12/2026

Xem [19 nhóm yêu cầu BE và hành động cụ thể](./TONG_KET_TICH_HOP_API_FE.md#L30). Đợt 3A có thể làm ngay với mã BE hiện tại. Đợt 3B phụ thuộc dữ liệu BE, chưa gửi yêu cầu đến các URL đề xuất. Giữ bố cục hiện tại, chỉ làm FE nhân viên và quản trị.

#### 3A · Dùng đúng dữ liệu đã có

| Thứ tự | Việc cần làm | Điều kiện đạt |
|---|---|---|
| 1. Dashboard và báo cáo | Đọc `current.cancelledCount`, `cancelledValueVnd`, `cancelRatePercent` và các trường tương ứng ở `prior` hoặc `sales.totals`. Dùng `cancelReasons` khi cần chi tiết. Xem [BE tính tổng](./.temp/MilktyWay-BE/src/modules/report/domain/metrics.ts#L57), [Dashboard BE](./.temp/MilktyWay-BE/src/modules/report/application/report.service.ts#L225), [báo cáo bán hàng](./.temp/MilktyWay-BE/src/modules/report/application/report.service.ts#L369) và [FE](./src/pages/sales/useDashboardReports.ts#L6). | Đơn hủy và tiền hoàn là hai chỉ số riêng. Ví dụ 8 đơn hoàn tất, 2 đơn hủy cho tỷ lệ 20%. Một đơn hoàn một phần vẫn hoàn tất không tăng số hủy. Giá trị đơn hủy lấy theo tạm tính. Không hiện tiền hoàn bằng 0 như dữ liệu đã xác nhận khi BE còn gán cố định. Xử lý đúng kỳ trống và lỗi tải. |
| 2. Hồ sơ và ca | Bỏ dữ liệu mẫu [CCCD](./src/pages/auth/ProfilePage.tsx#L230), [thiết bị gần đây](./src/pages/auth/ProfilePage.tsx#L296) và thông báo đã mở biểu mẫu đổi ca. Dùng `/auth/me`, `/cash-shifts` và `/users` trong phạm vi cho phép. | Không lấy ca đầu danh sách khi chưa khớp quầy. Không có ca thì không gán tên người đang đăng nhập cho người mở ca. Kiểm tra ca do quản lý mở, thu ngân cùng quầy, người ngoài chi nhánh, nhiều ca cũ, không có quyền và lỗi API. |
| 3. Công thức và nguyên liệu | Ở [màn công thức chính](./src/pages/production/RecipesPage.tsx#L154), dùng lại [danh mục BE](./src/pages/inventory/inventory-api.ts#L202) thay cho việc chỉ tổng hợp từ dòng công thức. Giữ dữ liệu lịch sử khi mặt hàng ngừng dùng. [Bộ lọc nguyên liệu BE](./.temp/MilktyWay-BE/src/modules/inventory/http/inventory.schema.ts#L10) có `q`, `group`, `kind` và `includeInactive` nếu cần phân trang phía máy chủ. | Tạo nguyên liệu mới chưa tham gia công thức, tải lại, chọn đúng ID và đơn vị khi lập công thức. Không gán mọi nguyên liệu thành bán thành phẩm. Kiểm tra danh mục rỗng, thiếu quyền, trùng tên, ngừng dùng và lỗi lưu phiên bản cũ. |
| 4. Dữ liệu thử | Ghi rõ dữ liệu cục bộ ở các màn kiểm kê, mẻ, phân phối, PO, nhận/chuyển hàng, nhà cung cấp và báo cáo mẫu. Không tạo cảm giác đã gửi duyệt, xuất PDF hoặc mở chứng từ thật qua toast. | Không tạo bản ghi thật từ seed. Không đưa số liệu giả vào báo cáo hệ thống khi API lỗi. Hai trình duyệt độc lập phải phân biệt được dữ liệu chỉ lưu trên máy. |
| 5. Tùy chọn sau các việc trên | [Truy vấn đơn](./.temp/MilktyWay-BE/src/modules/order/http/order.schema.ts#L143) hỗ trợ `status` và `sort`. [Yêu cầu hủy](./.temp/MilktyWay-BE/src/modules/order/application/order.service.ts#L842) có trạng thái, ghi chú, người và giờ duyệt. Báo cáo bán hàng hỗ trợ [nhóm theo ca](./.temp/MilktyWay-BE/src/modules/report/application/report.service.ts#L340). | Nếu mở tra cứu lịch sử, chỉ cho đọc yêu cầu đã duyệt/từ chối, chuông vẫn lấy yêu cầu chờ. Kiểm tra phân trang, cùng bộ lọc trên CSV, URL chi tiết và đổi chi nhánh. Nhóm doanh thu theo ca không thay thế đối soát tiền mặt. |

#### 3B · Khi BE có hợp đồng P0

- **Báo cáo tài chính.** Đối chiếu [ngày kinh doanh](./.temp/MilktyWay-BE/src/modules/report/infrastructure/prisma-report.repository.ts#L44), [công thức lãi lỗ](./.temp/MilktyWay-BE/src/modules/report/domain/profit-loss.ts#L49) và ngày hoàn. Dùng một bộ dữ liệu có đơn hủy chưa thu, đơn đã thu hoàn đủ, hoàn hai phần và hoàn sang tháng khác. So sánh số thu, số hoàn và doanh thu theo cùng định nghĩa trên Dashboard, báo cáo và CSV. Không tự trừ tiền hoàn lần hai. Khi thiếu quy tắc phân bổ, giữ liên kết báo cáo ở thẻ lợi nhuận.
- **Tồn và lô.** Thống nhất các trường P0.3–P0.4 với BE. Ưu tiên một luồng đọc xuyên suốt danh mục → lô theo vị trí → tồn quầy → cảnh báo. Chỉ thay số liệu ở [báo cáo tồn](./src/pages/reports/InventoryReportPage.tsx#L86) khi đủ nguồn cho từng chỉ số. Kỳ và vị trí trên CSV khớp màn hình. Không dùng ngưỡng, lượng dự kiến hoặc định lượng làm số tồn thật.
- **Quyền.** [Danh sách quyền](./.temp/MilktyWay-BE/src/modules/auth-users/domain/permissions.ts#L19) đã có `inventory.receive`, `inventory.approveCount` và `inventory.reportShortage`. [Router kho](./.temp/MilktyWay-BE/src/modules/inventory/http/inventory.routes.ts) hiện chỉ có năm API đơn vị và danh mục. Chỉ bật thao tác ghi sau khi BE có route, kiểm tra quyền và hỗ trợ chống ghi lặp. [Cập nhật danh mục](./.temp/MilktyWay-BE/src/modules/inventory/application/inventory.service.ts#L23) hiện còn yêu cầu ADMIN.
- **Sau đợt 3.** Ưu tiên PO → nhận lô → cập nhật tồn → kiểm kê. Sau đó mới nối mẻ, phân phối, điều chuyển, biên bản và báo cáo tổng hợp. Nếu P0 chưa sẵn sàng, hoàn tất riêng 3A và giữ trạng thái chưa có dữ liệu ở các phần phụ thuộc.

### Đợt 1 · Đã hoàn thành

| Thứ tự | Hạng mục đã nối | Tiêu chí nghiệm thu |
|---|---|---|
| 1A · POS | Trong [PosCart](./src/components/sales/PosCart.tsx#L260), dùng vùng nhập mã hiện có. Tải `GET /promotions/available?branchId=<UUID>&channel=COUNTER` khi cần, với `promotions.read` và chi nhánh của phiên. Giữ nhập tay. Chọn mã gọi lại [quotePosCart](./src/pages/sales/pos-order-api.ts#L82) cùng giỏ và khách đang chọn. | Mã khả dụng có thể chưa đủ điều kiện giỏ hoặc hội viên. Chỉ hiển thị số tiền giảm do `/orders/quote` trả. Thử rỗng, hết lượt giữa chừng, trùng mã, đổi giỏ, đổi khách, mất mạng và phản hồi cũ. Danh sách gợi ý lỗi vẫn nhập tay được. Đối chiếu tổng tại POS, chốt đơn và Bill. |
| 1B · Nguyên liệu | [IngredientEditor](./src/pages/inventory/IngredientsPage.tsx#L130) và [updateInventoryItem](./src/pages/inventory/inventory-api.ts#L222). [Schema BE](./.temp/MilktyWay-BE/src/modules/inventory/http/inventory.schema.ts) cho phép `name`, `minimum`, `storage`, `shelfLifeDays`. Gửi trường thay đổi cùng `lockVersion`. Giữ mã, nhóm và đơn vị gốc chỉ đọc khi sửa. | Chỉ ADMIN có `inventory.manageItems` được ghi. Bỏ trống hạn dùng gửi `null`, ngưỡng gửi dạng chuỗi. Không gửi khi chưa thay đổi. Kiểm tra 403/409/422 và tải lại sau xung đột để giữ dữ liệu của người sửa trước. |
| 1C · Xóa nháp | Vào [Sửa chương trình](./src/pages/sales/PromotionsPage.tsx#L993) → **Xóa nháp** → **Xác nhận xóa**. [Router BE](./.temp/MilktyWay-BE/src/modules/promotion/http/promotion.routes.ts#L60) có xóa nháp. Chỉ cho ADMIN có `promotions.manage` chọn bản `DRAFT`, xác nhận mã và gửi `DELETE /promotions/:promotionId?lockVersion=…`. | Hủy xác nhận không gửi yêu cầu. Khi nhận 204, tải lại danh sách và phạm vi. Thử nháp đã thay đổi, 404/409 và tài khoản thiếu quyền. Không dùng xóa thay thao tác kết thúc. |

**API tùy chọn** · [BE hỗ trợ báo giá từng dòng cho POS](./.temp/MilktyWay-BE/src/modules/catalog/http/catalog.openapi.ts#L502) qua `POST /catalog/price-quotes`. [POS hiện tại](./src/pages/sales/pos-order-api.ts#L82) gọi `POST /orders/quote` cho toàn đơn và `POST /pos/orders` với kênh `COUNTER`. Giữ nguyên luồng này để tránh gọi hai API báo giá cho cùng thao tác.

### Đợt 2 · Đã hoàn thành phần FE nội bộ

| Khu vực | Đã triển khai trên FE | Cần BE hoặc quyết định nghiệp vụ |
|---|---|---|
| Hóa đơn và trả hàng | Tra đơn và mở Bill từ BE, hoàn theo từng giao dịch Payment. Chứng từ cũ riêng, chỉ xem. | Chưa có phát hành hóa đơn, công nợ B2B, gửi hóa đơn điện tử, phiếu đổi món theo dòng và bút toán nhập lại kho. Không tự đánh số hóa đơn thật hoặc hoàn lần hai từ phiếu cũ. |
| Đối soát ca | Đối soát tiền theo ca thật. Tra nhân sự theo quyền, chọn người ký trên máy và mở phân công tài khoản riêng. | Cần biên bản kiểm kê, phê duyệt và lịch sử bàn giao phía BE. Thay đổi người ký không được tự chuyển phân công của nhân viên. |
| Dashboard, đơn vị và báo cáo kho | Giữ báo cáo bán hàng và đơn vị gốc trên BE. Gắn nhãn phần kho, tệp CSV và hệ số cục bộ. Bỏ tỷ lệ hội viên và số đơn hủy mẫu. | Danh mục nguyên liệu và `minimum` không cho biết số lượng còn lại. Cần API lô, tồn theo vị trí, hạn dùng, ngưỡng chi nhánh và hệ số quy đổi. |
| Khách hàng và nhân viên | Mở báo cáo hội viên và chi tiết người dùng. Chỉ hiển thị người mở ca khi khớp người dùng và chi nhánh. | `/reports/customers` chỉ có tổng hợp và xếp hạng. Cần danh sách, tìm kiếm, đăng ký tại quầy, sổ điểm và quyền điều chỉnh riêng. |
| Hai thẻ ở danh sách đơn | Đi tới hai báo cáo theo kỳ riêng. Giữ dấu — cho tổng theo bộ lọc đơn. | Bộ lọc trạng thái, ca, kênh và từ khóa của danh sách rộng hơn báo cáo. Cần BE trả tổng đúng bộ lọc. Tránh cộng một trang, áp lợi nhuận tháng cho đơn lẻ hoặc tự trừ hoàn tiền ca khỏi doanh thu ngày. |
| Thông báo và cài đặt | [Chuông](./src/components/shared/Header.tsx) hiển thị yêu cầu hủy theo quyền. Đọc và ẩn chỉ trong phiên. Khóa nút lưu khi chưa hỗ trợ. | Muốn đồng bộ cần dữ liệu thông báo, trạng thái đọc và cấu hình theo phạm vi. Ghi chú khuyến mãi tự do hiện chỉ lưu trên máy. |

**Kiểm thử chung** · Dùng cơ sở dữ liệu riêng với ADMIN, hai quản lý khác chi nhánh, POS_STAFF và INVENTORY_STAFF. So sánh hai phiên sau tải lại, thử mất phản hồi, thao tác lặp, dữ liệu rỗng, đổi chi nhánh và quyền bị thu hồi. Không đẩy dữ liệu demo lên BE. Kiểm tra giao diện cũ ở desktop và 390 px, TypeScript, build Vite, `node scripts/person-one.test.mjs` và kiểm thử trình duyệt với BE thật. Kiểm thử chỉ chạy store cục bộ không thay thế luồng FE–BE.

## 3. Các phần cần BE bổ sung

Bảng dưới gom phụ thuộc nghiệp vụ. Bảng [đề xuất cho BE](./TONG_KET_TICH_HOP_API_FE.md#L30) tách phần cần mở rộng API hiện có và phần cần route mới. Các URL đề xuất chưa phải hợp đồng đã triển khai.

| Thứ tự | Hợp đồng cần thống nhất | Phụ thuộc và điều kiện nghiệm thu |
|---|---|---|
| B1 | Kho, vị trí, lô, hạn dùng, quy đổi, tồn và sổ biến động, kiểm kê, báo thiếu, mức tối thiểu theo chi nhánh | Nền cho kho, Dashboard, sản xuất và đối soát. Xác định đơn vị gốc, phạm vi, phiên bản, chống ghi lặp và truy vết. Số dư đầu cộng biến động phải bằng cuối kỳ. |
| B2 | Nhà cung cấp, đơn mua, tiếp nhận từng phần, kiểm tra chất lượng, cách ly, trả nhà cung cấp | Có thể làm danh mục đối tác và đơn mua trước. Nhận hàng cần B1. Một lần nhận hợp lệ tạo đúng lô, lượng và chi phí. |
| B3 | Mẻ sản xuất, tiêu hao lô, đầu ra, kế hoạch phân phối, điều chuyển, nhận chênh lệch, kiểm kê ca | Dùng B1 và phiên bản công thức đã duyệt. Tính nhu cầu qua catalog trước khi ghi kho. Thử hai máy nhận cùng phiếu và truy xuất ngược lô. |
| B4 | Báo cáo nhập hàng, nhà cung cấp, tồn kho và cảnh báo | Dựa trên chứng từ B1–B3. Chốt kỳ, phạm vi, cách tính giá trị và xuất tệp. Tổng báo cáo phải khớp chứng từ. |
| B5 · Song song | Hóa đơn, đổi trả theo dòng, công nợ, CRM, lịch sử điểm, lợi nhuận có hoàn tiền | Thống nhất liên kết đơn, thanh toán, hoàn, hóa đơn và điểm. Tách hoàn tiền khỏi nhập lại kho. Kiểm tra hoàn một phần và chống ghi nhận hai lần. |
| B6 · Song song | Khôi phục mật khẩu và sửa hồ sơ STAFF, ma trận quyền nếu cho cấu hình, thông báo, cài đặt và nhật ký | Xác định người được đọc, ghi, phạm vi chuỗi hoặc chi nhánh và cách làm mới phiên. Giữ tạo nhân viên có phân quyền, không mở đăng ký tự do. |

## 4. Phụ lục màn hình FE nội bộ

53 màn chính sau khi gộp alias. Bỏ redirect, thao tác logout và trang 404. ModulePendingPage và ComponentsPreviewPage không được gắn vào AppRoutes. Header được kiểm riêng ở đợt 2.

- **24 màn API** dùng BE cho luồng chính. Có thể vẫn thiếu một trường hoặc thao tác.
- **7 Kết hợp** có cả API và dữ liệu cục bộ trong nghiệp vụ.
- **14 Cục bộ** lấy nguồn nghiệp vụ chính từ mẫu, state hoặc bộ nhớ trình duyệt.
- **8 Tĩnh** là biểu mẫu chưa nối hoặc bảng tham khảo. Không coi tất cả là dữ liệu giả.

Có 13 màn gọi trực tiếp [useDemoState](./src/pages/shared/useDemoState.ts#L101). Hook đọc, ghép dữ liệu khởi tạo và ghi localStorage. Chỉ nhánh lịch sử trên máy của hóa đơn và trả hàng dùng [sales-orders-store](./src/pages/shared/sales-orders-store.ts#L548). Phân biệt với [useOriginalCatalog](./src/pages/inventory/useOriginalCatalog.ts#L130) dùng cấu trúc DemoState để ánh xạ dữ liệu BE, tùy chọn hiển thị, giỏ tạm và khóa thử lại giao dịch. Không kết luận có mock chỉ vì tên import hoặc việc dùng storage.

| Đường dẫn | Nguồn | Phạm vi và giới hạn | Mã FE |
|---|---|---|---|
| `/login` | API | Đăng nhập STAFF, khôi phục và đăng xuất qua backend-auth. Logout là route thao tác. | [Login](./src/pages/auth/LoginPage.tsx#L2) |
| `/register` | Tĩnh | Chỉ cảnh báo. Cấp tài khoản qua Users với quyền phù hợp. | [Register](./src/pages/auth/RegisterPage.tsx#L19) |
| `/forgot-password` | Tĩnh | Chưa có yêu cầu đặt lại mật khẩu nhân viên. | [ForgotPassword](./src/pages/auth/ForgotPasswordPage.tsx#L11) |
| `/reset-password` | Tĩnh | Chưa có API xác nhận đặt lại mật khẩu nhân viên. | [ResetPassword](./src/pages/auth/ResetPasswordPage.tsx#L13) |
| `/dashboard` | Kết hợp | Doanh thu và sản phẩm từ BE, kho cục bộ. Chưa hiển thị số hủy có sẵn. Tiền hoàn trong báo cáo đang cố định 0 ở BE. | [Dashboard](./src/pages/sales/DashboardPage.tsx) |
| `/sales` | API | Đơn, yêu cầu hủy, Payment và CSV thật. Lịch sử yêu cầu đã xử lý và một số bộ lọc chưa dùng. Chưa có tổng doanh thu, lợi nhuận đúng toàn bộ bộ lọc. | [SalesList](./src/pages/sales/SalesListPage.tsx) |
| `/sales/pos` | API | Menu, quote, lập đơn, thanh toán qua BE. Gợi ý và nhập mã thủ công. Thiếu giữ đơn, báo thiếu và thiết bị mở két. | [PosTerminal](./src/pages/sales/PosTerminalPage.tsx#L136) |
| `/sales/returns` | Kết hợp | Tra đơn và hoàn tiền qua Payment. Phiếu cũ chỉ xem trong lịch sử riêng. | [SalesReturns](./src/pages/sales/SalesReturnsPage.tsx) |
| `/sales/shifts` | API | Phiên BE đọc ca, quầy, tổng kết, đối soát và đóng mở ca. Còn nhánh tương thích cũ khi không có staff BE. Chưa đổi trạng thái quầy. | [Shifts](./src/pages/sales/ShiftsPage.tsx#L36) |
| `/sales/shifts/operations` | API | Tạo quầy, mở, đóng, xem tổng kết theo quyền. | [CashOperations](./src/pages/sales/CashOperationsPage.tsx#L34) |
| `/sales/preparation` | API | Hàng đợi, tiến độ và định lượng thật. Báo thiếu chỉ cảnh báo tại chỗ, chưa trừ kho. | [PreparationQueue](./src/pages/sales/PreparationQueuePage.tsx#L1) |
| `/customers` | Cục bộ | Danh bạ và điểm mẫu trong state. Có liên kết sang báo cáo hội viên theo quyền. | [Customers](./src/pages/sales/CustomersPage.tsx) |
| `/marketing/promotions` | Kết hợp | Danh sách, chi tiết, tạo, sửa, kích hoạt, kết thúc và lượt dùng qua BE. Đã nối xóa nháp. Hai ghi chú nội bộ trong localStorage. | [Promotions](./src/pages/sales/PromotionsPage.tsx#L45) |
| `/marketing/branch-promotions` | API | Danh sách và cập nhật phạm vi theo chi nhánh dùng BE. | [BranchPromotions](./src/pages/sales/BranchPromotionsPage.tsx#L24) |
| `/inventory/products` | API | Món, công thức, khóa bán qua adapter catalog. Không có tồn lô thật để xác định sản lượng tối đa. | [Products](./src/pages/inventory/ProductsPage.tsx#L118) |
| `/inventory/products/new` | API | Tạo, sửa món và tải ảnh. Kiểm tra luồng cấu hình sau khi lưu. | [AddProduct](./src/pages/inventory/AddProductPage.tsx#L212) |
| `/inventory/products/:id` | API | Biến thể, tùy chọn, combo, trạng thái, ảnh, khóa theo chi nhánh, xóa. Các chỉ số cần lô kho còn thiếu. | [ProductDetails](./src/pages/inventory/ProductDetailsPage.tsx#L114) |
| `/inventory/option-groups` | API | Tạo và cập nhật nhóm tùy chọn, giá trị. | [OptionGroups](./src/pages/inventory/OptionGroupsPage.tsx#L1) |
| `/inventory/branches` | API | Danh sách, tạo, sửa, vùng giao, quản lý và quầy. Số quầy theo quy ước một quầy. Lịch nhận hàng chưa có nguồn. | [Branches](./src/pages/inventory/BranchesPage.tsx#L33) |
| `/inventory/categories` | API | Danh sách, tạo và sửa danh mục. | [Categories](./src/pages/inventory/CategoriesPage.tsx#L1) |
| `/inventory/price-lists` | API | Quy trình bảng giá, giá hiệu lực và xóa qua CatalogWorkflow. | [PriceLists](./src/pages/inventory/PriceListsPage.tsx#L72) |
| `/inventory/ingredients` | API | Danh mục, chi tiết và bốn trường sửa qua BE. Lọc tên/nhóm trên FE. Tồn, lô, cận hạn và cách ly chưa có nguồn. | [Ingredients](./src/pages/inventory/IngredientsPage.tsx#L130) |
| `/inventory/stock-adjustment` | Cục bộ | Lô hàng, kiểm kê và điều chỉnh ghi vào bộ dữ liệu demo. | [StockAdjustment](./src/pages/inventory/StockAdjustmentPage.tsx#L33) |
| `/inventory/units` | Kết hợp | Phân biệt đơn vị gốc BE với hệ số trên máy. API lỗi thì không lấy đơn vị mẫu thay thế. | [Units](./src/pages/inventory/UnitsPage.tsx) |
| `/production/recipes` | API | Danh sách và chỉnh sửa qua catalog. Màn chính lấy lựa chọn từ dòng công thức nên có thể thiếu nguyên liệu mới. Chưa lưu ưu tiên, thay hàng loạt hoặc lịch sử thay thế. | [Recipes](./src/pages/production/RecipesPage.tsx#L415) |
| `/production/recipes/operations` | API | Phiên bản, duyệt, áp dụng, xóa và tính nhu cầu nguyên liệu. | [CatalogRecipes](./src/pages/production/CatalogRecipesPage.tsx#L91) |
| `/production/batches` | Cục bộ | Mẻ, truy xuất lô, kiểm tra chất lượng và tồn sau chế biến dùng demo. | [Batches](./src/pages/production/BatchesPage.tsx#L94) |
| `/production/planning` · `/distribution/planning` | Cục bộ | Cả hai đường dẫn cùng dùng kế hoạch, nguyên liệu, cửa hàng và tồn demo. | [DistributionPlanning](./src/pages/distribution/DistributionPlanningPage.tsx#L67) |
| `/purchases` | Cục bộ | Danh sách và trạng thái đơn mua trong dữ liệu demo. | [Purchases](./src/pages/purchases/PurchasesPage.tsx#L26) |
| `/purchases/new` | Cục bộ | Đơn mua lưu trên máy, dùng danh sách nhà cung cấp cố định riêng và tự sinh mã. | [AddPurchase](./src/pages/purchases/AddPurchasePage.tsx#L18) |
| `/purchases/transfers` | Cục bộ | Phiếu chuyển, nguồn, đích, xuất nhận lô và tồn đều cục bộ. | [StockTransfers](./src/pages/purchases/StockTransfersPage.tsx#L54) |
| `/purchases/receipts` | Cục bộ | Nhập, kiểm tra và cách ly lô trong dữ liệu demo. | [Receipts](./src/pages/purchases/ReceiptsPage.tsx#L16) |
| `/stores/ingredients` | Cục bộ | Tồn quầy, lô và mức tối thiểu tại cửa hàng dùng demo. | [StoreIngredients](./src/pages/stores/StoreIngredientsPage.tsx#L48) |
| `/stores/shift-reconciliation` | Kết hợp | Đối soát tiền thật. Tra người ký qua danh sách và phiên khi có quyền. Khi không có users.read vẫn dùng nhân sự cục bộ. Kiểm kê kho, duyệt và tồn sau duyệt chỉ lưu trên máy. | [ShiftReconciliation](./src/pages/stores/ShiftReconciliationPage.tsx) |
| `/invoices` · `/invoices/invoices` | Kết hợp | Tra đơn và xuất CSV đơn theo quyền. Chứng từ trên máy chỉ xem trong lịch sử riêng. | [Invoices](./src/pages/invoices/InvoicesPage.tsx) |
| `/invoices/:id` · `/invoices/invoice-details` | Kết hợp | Mở Bill bằng orderCode. Luồng id hoặc orderId dành cho chứng từ cũ. Khóa gửi điện tử và KOT. | [InvoiceDetails](./src/pages/invoices/InvoiceDetailsPage.tsx) |
| `/expenses` · `/expenses/expenses` | API | Danh sách, tổng theo bộ lọc, tạo, sửa, xóa, duyệt, từ chối, hủy và CSV qua BE. Chứng từ chỉ có tên. | [Expenses](./src/pages/expenses/ExpensesPage.tsx#L42) |
| `/suppliers` · `/suppliers/suppliers` | Cục bộ | Thêm nhà cung cấp vào state, phân tích dùng mẫu. Chuyển sang lập PO chưa mang theo nhà cung cấp đã chọn. | [Suppliers](./src/pages/suppliers/SuppliersPage.tsx#L276) |
| `/users` · `/users/users` | API | Danh sách, tạo và chi tiết từ BE. Ca mở đối chiếu theo người mở và chi nhánh, không suy ra giờ làm. | [Users](./src/pages/users/UsersPage.tsx) |
| `/users/roles` | Tĩnh | Ma trận tham khảo tính từ can và canVisit. Không có API quản lý ma trận. Quyền của phiên thực lấy từ auth/me. | [Roles](./src/pages/users/RolesPage.tsx#L92) |
| `/users/operations` | API | Danh sách, thay đổi quyền truy cập và phân công qua BE. | [StaffOperations](./src/pages/users/StaffOperationsPage.tsx#L35) |
| `/reports/sales-report` | API | Bán hàng, sản phẩm và CSV qua BE. Có thể dùng thêm lý do hủy. Chưa phản ánh tiền hoàn thực tế hoặc kênh B2B. | [SalesReport](./src/pages/reports/SalesReportPage.tsx#L23) |
| `/reports/inventory-report` | Cục bộ | Tồn, giá trị, cảnh báo, ẩn và CSV ghi rõ nguồn trên máy. | [InventoryReport](./src/pages/reports/InventoryReportPage.tsx) |
| `/reports/profit-loss` | API | Lãi lỗ, khuyến mãi, xu hướng và CSV theo kỳ. Giá vốn và thuế là ước tính. Cần chốt cách ghi nhận hoàn tiền. | [ProfitLoss](./src/pages/reports/ProfitLossPage.tsx#L84) |
| `/reports/customer-report` | API | Thống kê hội viên, phân hạng, giữ chân và xếp hạng qua BE. Đổi điểm và lịch sử cá nhân chưa có API. | [CustomerReport](./src/pages/reports/CustomerReportPage.tsx#L19) |
| `/reports/purchase-report` | Cục bộ | mockPurchases và chỉ số mẫu. Xuất PDF và xem chứng từ chỉ thông báo. | [PurchaseReport](./src/pages/reports/PurchaseReportPage.tsx#L18) |
| `/reports/supplier-report` | Cục bộ | mockScorecards và chỉ số mẫu. Xuất PDF chỉ thông báo. | [SupplierReport](./src/pages/reports/SupplierReportPage.tsx#L18) |
| `/settings/general` | Cục bộ | Chỉ lưu cấu hình chung trên trình duyệt. Khóa thao tác logo. | [GeneralSettings](./src/pages/settings/GeneralSettingsPage.tsx) |
| `/settings/inventory` | Tĩnh | Biểu mẫu xem thử. Đặt lại trên trang, khóa lưu. | [InventorySettings](./src/pages/settings/InventorySettingsPage.tsx) |
| `/settings/sales` | Tĩnh | Biểu mẫu xem thử. Đặt lại trên trang, khóa lưu. | [SalesSettings](./src/pages/settings/SalesSettingsPage.tsx) |
| `/settings/purchases` | Tĩnh | Biểu mẫu xem thử. Đặt lại trên trang, khóa lưu. | [PurchasesSettings](./src/pages/settings/PurchasesSettingsPage.tsx) |
| `/settings/notifications` | Tĩnh | Biểu mẫu xem thử. Đặt lại trên trang, khóa lưu. | [NotificationsSettings](./src/pages/settings/NotificationsSettingsPage.tsx) |
| `/profile` · `/pages/profile` | API | Phiên và danh sách ca từ BE. Chưa lọc đúng người mở cho mọi trường hợp. CCCD và thiết bị cũ là mẫu, ảnh, lưu hồ sơ, đổi mật khẩu và xin đổi ca chưa ghi BE. | [Profile](./src/pages/auth/ProfilePage.tsx#L37) |

## 5. Phụ lục 120 API trong phạm vi nội bộ

Mỗi dòng ghi một nơi gọi đại diện hoặc xác định phần còn thiếu. Đường dẫn bỏ tiền tố `/api/v1`. Các liên kết BE trỏ đến mã nguồn trong `.temp/MilktyWay-BE` tại máy này.

### [auth-users](./.temp/MilktyWay-BE/src/modules/auth-users/http/auth.routes.ts)

| Method và path | Nơi FE gọi hoặc việc còn thiếu |
|---|---|
| `POST /auth/login` | [backend-auth](./src/utils/backend-auth.ts#L257) |
| `POST /auth/refresh` | [backend-auth](./src/utils/backend-auth.ts#L238) |
| `GET /auth/csrf` | [backend-auth](./src/utils/backend-auth.ts#L237) |
| `POST /auth/logout` | [backend-auth](./src/utils/backend-auth.ts#L276) |
| `GET /auth/me` | [backend-auth](./src/utils/backend-auth.ts#L203) |
| `GET /users` | [listStaff](./src/pages/shared/operations-api.ts#L51) |
| `POST /users` | [UsersPage](./src/pages/users/UsersPage.tsx#L90) |
| `GET /users/creation-options` | [UsersPage](./src/pages/users/UsersPage.tsx#L69) |
| `PATCH /users/:id/access` | [StaffOperationsPage](./src/pages/users/StaffOperationsPage.tsx#L112) |
| `POST /staff-assignments` | [StaffOperationsPage](./src/pages/users/StaffOperationsPage.tsx#L169) |

### [branch](./.temp/MilktyWay-BE/src/modules/branch/http/branch.routes.ts)

| Method và path | Nơi FE gọi hoặc việc còn thiếu |
|---|---|
| `GET /branches` | [inventory-api](./src/pages/inventory/inventory-api.ts#L226) |
| `POST /branches` | [inventory-api](./src/pages/inventory/inventory-api.ts#L241) |
| `PATCH /branches/:id` | [inventory-api](./src/pages/inventory/inventory-api.ts#L241) |
| `PUT /branches/:id/delivery-zones` | [inventory-api](./src/pages/inventory/inventory-api.ts#L243) |
| `GET /pos-terminals` | [operations-api](./src/pages/shared/operations-api.ts#L31) |
| `POST /pos-terminals` | [CashOperationsPage](./src/pages/sales/CashOperationsPage.tsx#L113) |
| `GET /cash-shifts` | [CashOperationsPage](./src/pages/sales/CashOperationsPage.tsx#L34) |
| `POST /cash-shifts/open` | [CashOperationsPage](./src/pages/sales/CashOperationsPage.tsx#L117) |
| `POST /cash-shifts/:id/close` | [CashOperationsPage](./src/pages/sales/CashOperationsPage.tsx#L120) |
| `GET /cash-shifts/:id/summary` | [CashOperationsPage](./src/pages/sales/CashOperationsPage.tsx#L145) |

### [catalog](./.temp/MilktyWay-BE/src/modules/catalog/http/catalog.routes.ts)

| Method và path | Nơi FE gọi hoặc việc còn thiếu |
|---|---|
| `GET /catalog/menu` | [pos-catalog-api](./src/pages/sales/pos-catalog-api.ts#L72) |
| `GET /catalog/menu/products/:productId` | [pos-catalog-api](./src/pages/sales/pos-catalog-api.ts#L78) |
| `POST /catalog/price-quotes` | **Tùy chọn** · Báo giá từng dòng tại POS |
| `GET /catalog/categories` | [inventory-api](./src/pages/inventory/inventory-api.ts#L245) |
| `POST /catalog/categories` | [inventory-api](./src/pages/inventory/inventory-api.ts#L247) |
| `PATCH /catalog/categories/:categoryId` | [inventory-api](./src/pages/inventory/inventory-api.ts#L247) |
| `GET /catalog/products` | [inventory-api](./src/pages/inventory/inventory-api.ts#L255) |
| `POST /catalog/products` | [inventory-api](./src/pages/inventory/inventory-api.ts#L260) |
| `GET /catalog/products/:productId` | [inventory-api](./src/pages/inventory/inventory-api.ts#L259) |
| `PATCH /catalog/products/:productId` | [inventory-api](./src/pages/inventory/inventory-api.ts#L274) |
| `DELETE /catalog/products/:productId` | [inventory-api](./src/pages/inventory/inventory-api.ts#L262) |
| `GET /catalog/products/:productId/readiness` | [inventory-api](./src/pages/inventory/inventory-api.ts#L272) |
| `POST /catalog/products/:productId/activate` | [inventory-api](./src/pages/inventory/inventory-api.ts#L277) |
| `POST /catalog/products/:productId/deactivate` | [inventory-api](./src/pages/inventory/inventory-api.ts#L278) |
| `POST /catalog/products/:productId/variants` | [inventory-api](./src/pages/inventory/inventory-api.ts#L281) |
| `PATCH /catalog/variants/:variantId` | [inventory-api](./src/pages/inventory/inventory-api.ts#L283) |
| `PUT /catalog/products/:productId/options` | [inventory-api](./src/pages/inventory/inventory-api.ts#L295) |
| `PUT /catalog/products/:productId/combo-items` | [inventory-api](./src/pages/inventory/inventory-api.ts#L297) |
| `PUT /catalog/products/:productId/image` | [inventory-api](./src/pages/inventory/inventory-api.ts#L265) |
| `DELETE /catalog/products/:productId/image` | [inventory-api](./src/pages/inventory/inventory-api.ts#L269) |
| `GET /catalog/option-groups` | [inventory-api](./src/pages/inventory/inventory-api.ts#L285) |
| `POST /catalog/option-groups` | [inventory-api](./src/pages/inventory/inventory-api.ts#L287) |
| `PATCH /catalog/option-groups/:optionGroupId` | [inventory-api](./src/pages/inventory/inventory-api.ts#L289) |
| `POST /catalog/option-groups/:optionGroupId/values` | [inventory-api](./src/pages/inventory/inventory-api.ts#L291) |
| `PATCH /catalog/option-values/:optionValueId` | [inventory-api](./src/pages/inventory/inventory-api.ts#L293) |
| `GET /catalog/price-lists` | [catalog-workflow-api](./src/pages/inventory/catalog-workflow-api.ts#L43) |
| `POST /catalog/price-lists` | [PriceListsPage](./src/pages/inventory/PriceListsPage.tsx#L128) |
| `GET /catalog/price-lists/:priceListId` | [catalog-workflow-api](./src/pages/inventory/catalog-workflow-api.ts#L45) |
| `PATCH /catalog/price-lists/:priceListId` | [PriceListsPage](./src/pages/inventory/PriceListsPage.tsx#L127) |
| `DELETE /catalog/price-lists/:priceListId` | [CatalogWorkflow](./src/pages/inventory/CatalogWorkflow.tsx#L49) qua [PriceListsPage](./src/pages/inventory/PriceListsPage.tsx#L72) |
| `POST /catalog/price-lists/:priceListId/submit` | [CatalogWorkflow](./src/pages/inventory/CatalogWorkflow.tsx#L54) qua [PriceListsPage](./src/pages/inventory/PriceListsPage.tsx#L72) |
| `POST /catalog/price-lists/:priceListId/withdraw` | [CatalogWorkflow](./src/pages/inventory/CatalogWorkflow.tsx#L54) qua [PriceListsPage](./src/pages/inventory/PriceListsPage.tsx#L72) |
| `POST /catalog/price-lists/:priceListId/approve` | [CatalogWorkflow](./src/pages/inventory/CatalogWorkflow.tsx#L54) qua [PriceListsPage](./src/pages/inventory/PriceListsPage.tsx#L72) |
| `POST /catalog/price-lists/:priceListId/reject` | [CatalogWorkflow](./src/pages/inventory/CatalogWorkflow.tsx#L54) qua [PriceListsPage](./src/pages/inventory/PriceListsPage.tsx#L72) |
| `POST /catalog/price-lists/:priceListId/apply` | [CatalogWorkflow](./src/pages/inventory/CatalogWorkflow.tsx#L54) qua [PriceListsPage](./src/pages/inventory/PriceListsPage.tsx#L72) |
| `GET /catalog/prices` | [PriceListsPage](./src/pages/inventory/PriceListsPage.tsx#L181) |
| `GET /catalog/recipes` | [catalog-workflow-api](./src/pages/inventory/catalog-workflow-api.ts#L42) |
| `POST /catalog/recipes` | [CatalogRecipesPage](./src/pages/production/CatalogRecipesPage.tsx#L149) |
| `GET /catalog/recipes/:recipeId` | [catalog-workflow-api](./src/pages/inventory/catalog-workflow-api.ts#L44) |
| `PATCH /catalog/recipes/:recipeId` | [CatalogRecipesPage](./src/pages/production/CatalogRecipesPage.tsx#L148) |
| `DELETE /catalog/recipes/:recipeId` | [CatalogWorkflow](./src/pages/inventory/CatalogWorkflow.tsx#L49) qua [CatalogRecipesPage](./src/pages/production/CatalogRecipesPage.tsx#L91) |
| `POST /catalog/recipes/:recipeId/submit` | [CatalogWorkflow](./src/pages/inventory/CatalogWorkflow.tsx#L54) qua [CatalogRecipesPage](./src/pages/production/CatalogRecipesPage.tsx#L91) |
| `POST /catalog/recipes/:recipeId/withdraw` | [CatalogWorkflow](./src/pages/inventory/CatalogWorkflow.tsx#L54) qua [CatalogRecipesPage](./src/pages/production/CatalogRecipesPage.tsx#L91) |
| `POST /catalog/recipes/:recipeId/approve` | [CatalogWorkflow](./src/pages/inventory/CatalogWorkflow.tsx#L54) qua [CatalogRecipesPage](./src/pages/production/CatalogRecipesPage.tsx#L91) |
| `POST /catalog/recipes/:recipeId/reject` | [CatalogWorkflow](./src/pages/inventory/CatalogWorkflow.tsx#L54) qua [CatalogRecipesPage](./src/pages/production/CatalogRecipesPage.tsx#L91) |
| `POST /catalog/recipes/:recipeId/apply` | [CatalogWorkflow](./src/pages/inventory/CatalogWorkflow.tsx#L54) qua [CatalogRecipesPage](./src/pages/production/CatalogRecipesPage.tsx#L91) |
| `POST /catalog/requirements` | [CatalogRecipesPage](./src/pages/production/CatalogRecipesPage.tsx#L218) |
| `GET /catalog/branches/:branchId/menu-locks` | [inventory-api](./src/pages/inventory/inventory-api.ts#L324) |
| `POST /catalog/branches/:branchId/menu-locks` | [inventory-api](./src/pages/inventory/inventory-api.ts#L326) |
| `POST /catalog/menu-locks/:lockId/release` | [inventory-api](./src/pages/inventory/inventory-api.ts#L328) |

### [inventory](./.temp/MilktyWay-BE/src/modules/inventory/http/inventory.routes.ts)

| Method và path | Nơi FE gọi hoặc việc còn thiếu |
|---|---|
| `GET /inventory/units` | [inventory-api](./src/pages/inventory/inventory-api.ts#L201) |
| `GET /inventory/items` | [inventory-api](./src/pages/inventory/inventory-api.ts#L203) |
| `GET /inventory/items/:id` | [inventory-api](./src/pages/inventory/inventory-api.ts#L206) |
| `POST /inventory/items` | [inventory-api](./src/pages/inventory/inventory-api.ts#L208) |
| `PATCH /inventory/items/:id` | [inventory-api](./src/pages/inventory/inventory-api.ts#L223) |

### [order](./.temp/MilktyWay-BE/src/modules/order/http/order.routes.ts)

| Method và path | Nơi FE gọi hoặc việc còn thiếu |
|---|---|
| `POST /orders/quote` | [pos-order-api](./src/pages/sales/pos-order-api.ts#L84) · Báo giá tại quầy |
| `POST /pos/orders` | [pos-order-api](./src/pages/sales/pos-order-api.ts#L107) |
| `GET /orders` | [order-api](./src/pages/sales/order-api.ts#L104) |
| `GET /orders/counts` | [order-api](./src/pages/sales/order-api.ts#L123) |
| `GET /orders/:idOrCode` | [order-api](./src/pages/sales/order-api.ts#L114) |
| `POST /orders/:orderId/accept` | [order-api](./src/pages/sales/order-api.ts#L127) |
| `POST /orders/:orderId/reject` | [order-api](./src/pages/sales/order-api.ts#L129) |
| `POST /orders/:orderId/progress` | [order-api](./src/pages/sales/order-api.ts#L132) |
| `POST /orders/:orderId/cancel` | [order-api](./src/pages/sales/order-api.ts#L135) |
| `GET /kitchen/queue` | [preparation-api](./src/pages/sales/preparation-api.ts#L42) |
| `GET /order-cancel-requests` | [order-api](./src/pages/sales/order-api.ts#L137) |
| `POST /order-cancel-requests/:requestId/approve` | [order-api](./src/pages/sales/order-api.ts#L139) |
| `POST /order-cancel-requests/:requestId/reject` | [order-api](./src/pages/sales/order-api.ts#L139) |

### [payment](./.temp/MilktyWay-BE/src/modules/payment/http/payment.routes.ts)

| Method và path | Nơi FE gọi hoặc việc còn thiếu |
|---|---|
| `POST /orders/:orderId/payments` | [payment-api](./src/pages/sales/payment-api.ts#L96) |
| `GET /orders/:orderId/payments` | [payment-api](./src/pages/sales/payment-api.ts#L49) |
| `GET /payments/:paymentId` | [payment-api](./src/pages/sales/payment-api.ts#L56) |
| `POST /payments/:paymentId/confirm` | [payment-api](./src/pages/sales/payment-api.ts#L60) |
| `POST /payments/:paymentId/verify` | [payment-api](./src/pages/sales/payment-api.ts#L60) |
| `POST /payments/:paymentId/cancel` | [payment-api](./src/pages/sales/payment-api.ts#L57) |
| `POST /payments/:paymentId/refunds` | [payment-api](./src/pages/sales/payment-api.ts#L66) |
| `GET /cash-shifts/:shiftId/reconciliation` | [payment-api](./src/pages/sales/payment-api.ts#L47) |

### [promotion](./.temp/MilktyWay-BE/src/modules/promotion/http/promotion.routes.ts)

| Method và path | Nơi FE gọi hoặc việc còn thiếu |
|---|---|
| `GET /promotions/available` | [promotions-api](./src/pages/sales/promotions-api.ts#L51) · Gợi ý mã tại POS |
| `POST /promotions/branch-scope` | [promotions-api](./src/pages/sales/promotions-api.ts#L91) |
| `GET /promotions` | [promotions-api](./src/pages/sales/promotions-api.ts#L47) |
| `POST /promotions` | [promotions-api](./src/pages/sales/promotions-api.ts#L64) |
| `GET /promotions/:promotionId` | [promotions-api](./src/pages/sales/promotions-api.ts#L48) |
| `PATCH /promotions/:promotionId` | [promotions-api](./src/pages/sales/promotions-api.ts#L77) |
| `DELETE /promotions/:promotionId` | [promotions-api](./src/pages/sales/promotions-api.ts#L55) · Quản trị nháp |
| `POST /promotions/:promotionId/activate` | [promotions-api](./src/pages/sales/promotions-api.ts#L58) |
| `POST /promotions/:promotionId/end` | [PromotionActions](./src/pages/sales/PromotionActions.tsx#L60) |
| `GET /promotions/:promotionId/redemptions` | [PromotionActions](./src/pages/sales/PromotionActions.tsx#L108) |

### [report](./.temp/MilktyWay-BE/src/modules/report/http/report.routes.ts)

| Method và path | Nơi FE gọi hoặc việc còn thiếu |
|---|---|
| `GET /reports/dashboard` | [useDashboardReports](./src/pages/sales/useDashboardReports.ts#L129) |
| `GET /reports/sales` | [SalesReportPage](./src/pages/reports/SalesReportPage.tsx#L23) qua [report-ui](./src/pages/reports/report-ui.tsx#L15) |
| `GET /reports/products` | [SalesReportPage](./src/pages/reports/SalesReportPage.tsx#L26) qua [report-ui](./src/pages/reports/report-ui.tsx#L15) |
| `GET /reports/promotions` | [ProfitLossPage](./src/pages/reports/ProfitLossPage.tsx#L85) qua [report-ui](./src/pages/reports/report-ui.tsx#L15) |
| `GET /reports/customers` | [CustomerReportPage](./src/pages/reports/CustomerReportPage.tsx#L19) qua [report-ui](./src/pages/reports/report-ui.tsx#L15) |
| `GET /reports/profit-loss` | [ProfitLossPage](./src/pages/reports/ProfitLossPage.tsx#L84) qua [report-ui](./src/pages/reports/report-ui.tsx#L15) |
| `GET /reports/export` | [report-api](./src/pages/reports/report-api.ts#L43) |
| `GET /expenses` | [expense-api](./src/pages/expenses/expense-api.ts#L42) |
| `POST /expenses` | [expense-api](./src/pages/expenses/expense-api.ts#L47) |
| `PATCH /expenses/:expenseId` | [expense-api](./src/pages/expenses/expense-api.ts#L46) |
| `DELETE /expenses/:expenseId` | [expense-api](./src/pages/expenses/expense-api.ts#L52) |
| `POST /expenses/:expenseId/approve` | [expense-api](./src/pages/expenses/expense-api.ts#L54) |
| `POST /expenses/:expenseId/reject` | [expense-api](./src/pages/expenses/expense-api.ts#L54) |
| `POST /expenses/:expenseId/void` | [expense-api](./src/pages/expenses/expense-api.ts#L54) |
