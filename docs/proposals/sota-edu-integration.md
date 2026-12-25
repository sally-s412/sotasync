# Tích hợp SotaSync với Sota Edu (LMS của Sotatek Education)

Trạng thái: **phân tích + đề xuất**, chưa có code tích hợp. Nguồn: OpenAPI công khai của Sota Edu tại
`https://sota-edu.sotatek.works/docs-json` (OpenAPI 3.0, "Sota Edu" 1.0.0, 200 API), đọc ngày 2026-12-26.

## 1. Sota Edu là gì (theo API)
Trang bán **chứng chỉ / kỳ thi** (Cospro, lịch thi, điểm thi, kết quả chứng chỉ), **gói hội viên**, blog, sự kiện, đánh giá.
Đăng nhập bằng **Keycloak** (JWT bearer). Có khách hàng doanh nghiệp (**Corporation**) và nhiều form thu khách:
**Inquiry**, **Course Consultation**, **Contact us**. Không có khái niệm khoá học / ghi danh như giả định trong
`ulearn-lms-integration.md`: đơn vị bán là **lịch thi chứng chỉ** (`scheduleCertificationId`) và **gói hội viên**.

## 2. API của Sota Edu liên quan tới SotaSync

| Nhóm | API | Xác thực | Dùng cho SotaSync |
|---|---|---|---|
| Thu khách | `GET /api/admin/inquiry` (search, fromDate, toDate, page) | JWT admin | Kéo yêu cầu tư vấn → **Lead** |
| | `GET /api/admin/course-consultation` (type, search, page) | JWT admin | Kéo tư vấn khoá học (có company, address, serviceRequest) → **Lead** |
| | `POST /api/contact-us`, `/api/inquiry`, `/api/course-consultation` | công khai | Form trên web Sota Edu; **không có API đọc danh sách contact-us** |
| Doanh nghiệp | `GET/POST/PUT /api/admin/corporation` (code, nameVN, nameEN, manager, email, phone) | JWT admin | ↔ **Customer** (khách doanh nghiệp) |
| Đơn hàng | `GET /api/admin/orders` (paymentStatus, ngày thanh toán, ngày thi), `GET /api/orders/{id}`, `/status` | JWT | Đọc đơn thi / thanh toán → hoạt động, doanh thu, chăm sóc |
| | `GET /api/orders-membership/{id}` | JWT | Đơn gói hội viên |
| Thanh toán | `GET /api/admin/payment/{id}` | JWT admin | Chi tiết thanh toán |
| Học viên | `GET /api/admin/user`, `/by-email/{email}` | JWT admin | Ghép người học theo email |
| | `GET /api/sync-lms-edu/users` (emails, page) | **X-Secret-Key** | Đã có sẵn cho đồng bộ máy–máy, nhưng chỉ cho user |
| Danh mục | `GET /api/certification`, `GET /api/schedule`, `GET /api/membership` | công khai | ↔ **Product** (chứng chỉ, lịch thi, gói hội viên) |
| Khoá API | `POST /api/key-management/create`, `GET /list` | JWT admin | Chưa rõ khoá này dùng cho API nào (spec không mô tả) |
| Webhook | `POST /api/webhook` | công khai | Webhook **vào** Sota Edu từ cổng thanh toán; Sota Edu **không gửi webhook ra** |

## 3. Kết luận
**Tích hợp được, theo kiểu SotaSync chủ động kéo dữ liệu (polling) từ Sota Edu**, vì:
- Sota Edu không gửi webhook ra ngoài → SotaSync gọi định kỳ (cron 5–15 phút) các API danh sách, lọc theo ngày.
- Chiều ngược lại (SotaSync → Sota Edu) hầu như không cần: Sota Edu tự bán và tự thu tiền.

Luồng đề xuất, theo thứ tự giá trị:
1. **Inquiry + Course Consultation → Lead** trong SotaSync (nguồn `Sota Edu`), chống trùng theo id gốc + email.
   Sale nhận lead ngay trong SotaSync thay vì mở trang admin Sota Edu.
2. **Corporation → Customer** (mã `code` làm khoá liên kết), để chăm sóc khách doanh nghiệp, báo giá thi theo đoàn.
3. **Đơn thi đã thanh toán → Activity / dòng thời gian khách hàng** (không sao chép CCCD, ngày sinh: tối thiểu hoá).
4. **Chứng chỉ / gói hội viên → Product** (chỉ tên, giá; Sota Edu là nguồn gốc).

## 4. Điều kiện cần từ phía Sota Edu (chặn triển khai)
1. **Xác thực máy–máy cho API admin.** Hiện API admin cần JWT của người dùng Keycloak. Cần một trong hai:
   - một **service account / client credentials** trong Keycloak với quyền đọc inquiry, course-consultation,
     corporation, orders (khuyến nghị); hoặc
   - mở rộng **X-Secret-Key** (như `/api/sync-lms-edu/users`) cho các API trên.
   Không dùng tài khoản admin của người thật cho tích hợp.
2. Cho biết **base URL** môi trường thật và môi trường thử (spec để `servers: []`).
3. Cho biết mục đích của `key-management` và có kế hoạch **webhook ra** (inquiry.created, order.paid) không;
   nếu có, SotaSync nhận realtime thay vì polling.
4. Schema trả về của các API danh sách (spec chỉ có schema đầu vào; cần ví dụ response hoặc thêm vào spec).
5. Thoả thuận dữ liệu cá nhân: SotaSync chỉ lấy tên, email, điện thoại, công ty; **không** lấy CCCD, ngày sinh,
   điểm thi. Cần chủ sản phẩm duyệt phạm vi và ý kiến pháp lý.

## 5. Phía SotaSync cần làm (khi có mục 4)
- Bảng `ExternalLink(tenantId, system='sota-edu', kind, externalId, localId)` (additive, RLS) để chống trùng.
- Màn cấu hình kết nối theo workspace (base URL, client id/secret lưu mã hoá như `INTEGRATIONS_SECRET`).
- Cron `GET /internal/cron/sota-edu` kéo dữ liệu mới, idempotent, có nhật ký đồng bộ và nút chạy lại.
- Test với server giả lập theo đúng spec Sota Edu.
