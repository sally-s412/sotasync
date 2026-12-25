# Ma trận tính năng SotaSync (cập nhật 25/12/2026)

Hai bản cùng một mã nguồn:
- **Demo** (`sotasync.vercel.app`, chế độ mock): dữ liệu mẫu trong trình duyệt, dùng để đi gặp khách. Đã triển khai.
- **Bản thật** (chế độ api: web + `apps/api` + PostgreSQL): dữ liệu thật, phân quyền và cô lập theo không gian làm việc. **Chưa triển khai lên môi trường nào.** Cấu hình Vercel Preview đã sẵn sàng (xem `docs/architecture/vercel-preview-readiness.md`).

## Cách đọc trạng thái

| Ký hiệu | Nghĩa |
|---|---|
| **UI** | Chỉ có giao diện, không có logic |
| **Mock** | Giao diện chạy logic trên dữ liệu mẫu trong trình duyệt (Demo) |
| **API** | Giao diện gọi API thật, dữ liệu lưu PostgreSQL |
| **Test** | Có test tự động: API (node:test, chạy với PostgreSQL thật), E2E (Playwright qua trình duyệt trên bản thật), QA Demo |
| **Đã triển khai** | Đang chạy trên một URL |
| — | Không có / không áp dụng |

Một tính năng chỉ được coi là **xong ở bản thật** khi có đủ FE gọi API, BE, DB migration, phân quyền, cô lập workspace, test, và có ghi audit nếu có thay đổi dữ liệu. Chưa tính năng nào của bản thật được triển khai, nên cột "Production" ghi "Sẵn sàng Preview" cho những tính năng đã xong.

Quyền dùng tên trong mã (`lead:read`, `email:send`…). Vai trò: owner, admin, sales, approver, finance, support, viewer (`apps/api/src/platform/rbac.ts`).

## Bản thật và Demo theo phân hệ

| Phân hệ | Tính năng | FE | BE | DB | Tích hợp API | Phân quyền | Test | Demo | Production | Giới hạn đã biết |
|---|---|---|---|---|---|---|---|---|---|---|
| Nền tảng | Đăng ký, đăng nhập email/mật khẩu, phiên | API | ✅ | ✅ | ✅ | — | API + E2E | Mock | Sẵn sàng Preview | SSO Google/Microsoft/Apple mới có giao diện (api-mock); chưa nối nhà cung cấp |
| Nền tảng | Chọn workspace; chỉ vào được khi đã được mời | API | ✅ | ✅ | ✅ | Thành viên đang hoạt động | API + E2E | Mock | Sẵn sàng Preview | Workspace đầu tiên tạo bằng lệnh `workspace:create` |
| Nền tảng | Thành viên, vai trò, bật/tắt phân hệ | API | ✅ | ✅ | ✅ | `workspace:members`, `workspace:modules` | API + E2E | Mock | Sẵn sàng Preview | Mời bằng liên kết (7 ngày, dùng một lần), đổi vai trò, tạm khoá; chưa tự gửi email mời |
| Nền tảng | Nhật ký audit | — (chỉ ghi) | ✅ | ✅ | — | `audit:read` | API | Mock | Sẵn sàng Preview | Chưa có màn xem audit ở bản thật |
| CRM | Khách hàng tiềm năng: tạo, sửa, phân loại, loại, chuyển đổi | API | ✅ | ✅ | ✅ | `lead:read/write/convert` | API + E2E 13/13 | Mock | Sẵn sàng Preview | Không xoá (giữ lịch sử) |
| CRM | Khách hàng + trang 360 | API | ✅ | ✅ | ✅ | `customer:read/write` | API + E2E | Mock | Sẵn sàng Preview | Chưa có danh bạ nhiều người liên hệ (chỉ liên hệ chính) |
| CRM | Cơ hội: giai đoạn, thắng/thua, lập báo giá từ cơ hội | API | ✅ | ✅ | ✅ | `opportunity:read/write` | API + E2E 9/9 | Mock | Sẵn sàng Preview | Chưa có bảng kéo thả ở bản thật (dạng danh sách + luồng giai đoạn) |
| CRM | Hoạt động / lịch hẹn / nhiệm vụ | API | ✅ | ✅ | ✅ | `activity:read/write` | API + E2E | Mock | Sẵn sàng Preview | Chưa có lịch dạng tháng, chưa nhắc việc |
| CRM | Báo cáo CRM | — | — | — | — | — | QA Demo | Mock | — | Chỉ có ở Demo |
| Bán hàng | Danh mục sản phẩm & dịch vụ | API | ✅ | ✅ | ✅ | `product:read`, `product:write` (owner/admin) | API + E2E | Mock | Sẵn sàng Preview | Một tiền tệ (VND) |
| Bán hàng | Báo giá: lập, duyệt bởi người khác, gửi, phản hồi của khách có bằng chứng, xác minh bởi người thứ hai, hợp đồng | API | ✅ | ✅ | ✅ | `quotation:*` | API + E2E 13/13 | Mock | Sẵn sàng Preview | Chưa xuất PDF; nút "gửi" chỉ ghi nhận, không tự email báo giá |
| Bán hàng | Đơn hàng (nháp) | API | ✅ | ✅ | ✅ | `sales-order:*` | API + E2E | Mock | Sẵn sàng Preview | Chưa có hoá đơn theo mốc tự động |
| Bán hàng | Hoá đơn, thanh toán, đảo thanh toán, huỷ hoá đơn | API | ✅ | ✅ | ✅ | `invoice:*`, `payment:record` | API + E2E | Mock | Sẵn sàng Preview | Không xoá bản ghi tài chính (chỉ đảo); chưa nối hoá đơn điện tử |
| Tổng quan | Dashboard số liệu thật theo quyền và phân hệ | API | ✅ | ✅ (truy vấn) | ✅ | `dashboard:read` + quyền từng phần | API + E2E | Mock | Sẵn sàng Preview | Bốn dashboard chuyên sâu (điều hành, bán hàng, tài chính, vận hành) chỉ có ở Demo |
| CSKH | Yêu cầu hỗ trợ: tạo, trả lời, ghi chú nội bộ, nhận xử lý, đổi ưu tiên, chuyển trạng thái, mở lại | API | ✅ | ✅ | ✅ | `ticket:read/write`, phân hệ `care` | API + E2E 8/8 | Mock | Sẵn sàng Preview | SLA tính theo giờ thực, chưa theo giờ làm việc |
| CSKH | Cài đặt SLA theo mức ưu tiên | API | ✅ | ✅ | ✅ | `workspace:settings` | API + E2E | Mock | Sẵn sàng Preview | Mức mặc định là **đề xuất**, chưa phải chính sách đã duyệt |
| Email | Gửi email từ khách hàng / kèm trả lời ticket; hàng đợi; thử lại; trạng thái thật | API | ✅ | ✅ | ✅ | `email:read`, `email:send` | API (với máy chủ giả lập nhà cung cấp) + E2E 6/6 | Mock | Sẵn sàng Preview, **chưa gửi thật** | Chưa chọn nhà cung cấp (cần PO duyệt). Không cấu hình thì thư ở trạng thái chờ, không bao giờ báo đã gửi. Chưa theo dõi bounce/complaint tự động |
| Email | Danh sách chặn | API | ✅ | ✅ | ✅ | `email:suppress` (owner/admin) | API + E2E | Mock | Sẵn sàng Preview | Thêm thủ công |
| AI | Trợ lý trên trang khách hàng (tóm tắt, soạn email, gợi ý bước tiếp) | API | ✅ (phía nền tảng) | ✅ | ✅ | `ai:use`, công tắc theo workspace, hạn mức/ngày | API + E2E 6/6 (với giả lập giao thức) | Mock (trả lời theo luật) | Sẵn sàng Preview, **chưa có dịch vụ AI** | Engine AI thuộc Tùng; khi chưa kết nối hiện "Chưa kết nối dịch vụ AI" |
| AI | Công cụ cho AI đọc dữ liệu theo quyền người dùng, ghi nhật ký | — | ✅ | ✅ | ✅ | Ủy quyền theo lượt + kiểm tra lại mỗi lần gọi | API + E2E | — | Sẵn sàng Preview | Contract v0.1 cần Tùng xác nhận |
| AI | Duyệt email do AI đề xuất | API | ✅ | ✅ | ✅ | Người yêu cầu duyệt; `email:send` | API + E2E | Mock | Sẵn sàng Preview | — |
| AI | Quy tắc tự động, lượt chạy tự động | — | — | — | — | — | QA Demo | Mock | — | Chỉ có ở Demo |
| Tích hợp | Khoá API theo phạm vi | API | ✅ | ✅ | ✅ | owner/admin | API + E2E 7/7 | Mock (không truy cập dữ liệu) | Sẵn sàng Preview | Không có quyền quản trị qua khoá |
| Tích hợp | Webhook có chữ ký, thử lại, tự tắt | API | ✅ | ✅ | ✅ | owner/admin | API + E2E | Mock (không gửi ra ngoài) | Sẵn sàng Preview | Gói Vercel Hobby: webhook có thể trễ tới 1 ngày; chưa chống DNS rebinding |
| Tích hợp | Tác vụ nền (hàng đợi email, webhook, AI) | API | ✅ | ✅ | ✅ | `audit:read` | API + E2E | — | Sẵn sàng Preview | — |
| Nhân sự | Nhân viên, phòng ban, chấm công vào/ra, nghỉ phép | API | ✅ | ✅ | ✅ | `hr:self`, `hr:manage`, quản lý trực tiếp | API + E2E | Mock | Sẵn sàng Preview | Không lấy vị trí / ảnh; chưa có ngày lễ, ca, tính lương |
| Giáo dục | Tư vấn tuyển sinh, hồ sơ, pipeline, chương trình | — | — | — | — | — | QA Demo | Mock | — | Chỉ có ở Demo; tích hợp Ulearn ở dạng đề xuất (`docs/proposals/ulearn-lms-integration.md`) |
| Field Ops | Nhân viên/CTV làm việc ngoài hiện trường | — | — | — | — | — | — | — | — | Chỉ có phân tích và đề xuất (`docs/proposals/field-operations.md`), chờ PO xác nhận |
| Landing | Trang giới thiệu, đặt lịch tư vấn | UI | — | — | — | — | QA Demo | Đã triển khai | — | Form đặt lịch chưa có nơi nhận (hiện rõ "chưa gửi") |

## Số liệu kiểm thử (local, 25/12/2026)

| Bộ test | Kết quả |
|---|---|
| API (`apps/api/test`, PostgreSQL 16 thật) | 84/84 |
| E2E bản thật, qua trình duyệt | lead 13/13, sales 13/13, CRM 9/9, CSKH 8/8, email 6/6, AI 6/6, tích hợp 7/7 |
| Demo QA / runtime (CI) | 76/76, 10/10 |
| api-mock P0 / visual (CI) | 39/39, 264/264 |

CI chạy toàn bộ các bộ trên cho mỗi PR, trước khi merge.
