# Đề xuất: tích hợp SotaSync với Ulearn LMS

Trạng thái: **đề xuất**. Không xây lại LMS trong SotaSync. Chưa có code tích hợp. Việc triển khai cần hai thứ:
1. API contract chính thức từ phía Ulearn;
2. PO duyệt.

Mọi tên endpoint của Ulearn dưới đây là **giả định để thảo luận**, chưa phải API thật của Ulearn.

## 1. Phân vai
- **Ulearn** giữ toàn bộ nghiệp vụ học tập: khoá học, lớp, lịch học, bài học, điểm danh, bài tập, điểm, chứng chỉ, nội dung.
- **SotaSync** giữ nghiệp vụ trước và quanh việc học:
  - khách hàng tiềm năng và tư vấn tuyển sinh;
  - báo giá, đơn hàng, hoá đơn, thanh toán học phí;
  - chăm sóc khách hàng;
  - giáo viên/CTV như một nguồn lực (kết hợp Field Operations nếu dạy tại chỗ);
  - báo cáo kinh doanh.
- **Nguyên tắc:** mỗi dữ liệu có một nơi là nguồn gốc. SotaSync không sửa dữ liệu học tập; Ulearn không sửa dữ liệu tài chính.

## 2. Đăng nhập một lần (SSO)
Phương án đề xuất: **SotaSync là nhà cung cấp danh tính (OIDC provider) cho Ulearn**, hoặc cả hai cùng dùng chung một IdP của tổ chức (Google Workspace / Microsoft Entra), nếu khách hàng đã có.

| Phương án | Ưu | Nhược |
|---|---|---|
| A. Cùng IdP của tổ chức (Google/Microsoft) | Đơn giản, người dùng quen; SotaSync đã có thiết kế SSO Google/Microsoft/Apple | Học viên lẻ (phụ huynh, học sinh) có thể không có tài khoản tổ chức |
| B. SotaSync làm OIDC provider cho Ulearn | Một tài khoản cho cả hai; kiểm soát lời mời và workspace tập trung | SotaSync phải vận hành OIDC đúng chuẩn (khoá ký, xoay khoá, logout) |
| C. Ulearn làm IdP, SotaSync tin Ulearn | Phù hợp nếu Ulearn đã có nhiều học viên | Nhân sự kinh doanh phụ thuộc tài khoản LMS |

Khuyến nghị:
- **Nhân viên và giáo viên** dùng A.
- **Học viên** không cần đăng nhập SotaSync; họ chỉ cần tài khoản Ulearn, và SotaSync chỉ lưu liên kết (mục 3).

Phương án B chỉ làm nếu PO cần một tài khoản duy nhất cho phụ huynh xem cả học phí lẫn học tập.

## 3. Ánh xạ đối tượng

| SotaSync | Ulearn (giả định) | Liên kết | Nguồn gốc |
|---|---|---|---|
| Workspace (tenant) | Tổ chức / trường | `ExternalLink(tenantId, system='ulearn', kind='org', externalId)` | Mỗi bên tự quản; ánh xạ 1–1, do admin cấu hình |
| Thành viên (vai trò sales/support/…) | Nhân viên quản trị LMS | theo email đã xác minh + `externalId` | SotaSync (quyền kinh doanh), Ulearn (quyền học vụ) |
| Giáo viên / CTV | Giảng viên | `ExternalLink(kind='teacher')` | Ulearn cho lịch dạy; SotaSync cho hợp đồng/thanh toán CTV |
| Khách hàng (phụ huynh/doanh nghiệp) | Người trả tiền / tổ chức gửi học | `ExternalLink(kind='payer')` | SotaSync |
| Học viên | Học viên | `Learner(customerId, fullName, dob?, externalId)` | Ulearn (hồ sơ học tập); SotaSync chỉ giữ tên + liên kết |
| Sản phẩm (khoá học bán ra) | Khoá học / lớp | `Product.externalRef` | Ulearn (nội dung), SotaSync (giá bán) |
| Đơn hàng đã thanh toán | Ghi danh (enrollment) | `Enrollment(orderLineId, learnerId, externalEnrollmentId, status)` | SotaSync tạo yêu cầu; Ulearn xác nhận |

Dữ liệu trẻ em và học sinh phải được tối thiểu hoá. SotaSync không lưu điểm, nhận xét hay nội dung học tập. Xem `docs/architecture/education-privacy-checklist.md`.

## 4. Luồng chính
1. **Tư vấn → ghi danh.**
   - Lead → khách hàng → báo giá khoá học → đơn hàng → hoá đơn → thanh toán.
   - Khi đơn đạt điều kiện ghi danh (PO quyết định: đã thanh toán đủ, hay đợt đầu), SotaSync gửi `POST {ulearn}/enrollments` với idempotency key bằng mã dòng đơn hàng.
   - Ulearn trả mã ghi danh qua webhook.
2. **Đồng bộ trạng thái học** (một chiều Ulearn → SotaSync, tối thiểu): Ulearn gửi webhook các sự kiện `enrollment.activated`, `enrollment.completed` và `enrollment.dropped`. SotaSync dùng chúng để chăm sóc khách và gia hạn, không lưu chi tiết học tập.
3. **Học phí và công nợ** ở SotaSync. Ulearn chỉ cần biết ghi danh đang hiệu lực hay bị tạm khoá (ví dụ quá hạn học phí, nếu PO muốn).
4. **Hỗ trợ:** phụ huynh hoặc học viên gửi yêu cầu vào CSKH của SotaSync. Nhân viên mở hồ sơ học viên ở Ulearn qua liên kết sâu (deep link), không sao chép dữ liệu.
5. **Giáo viên dạy tại chỗ:** lịch dạy ở Ulearn được đẩy sang SotaSync thành việc hiện trường (nếu làm Field Operations), để có check-in và báo cáo.

## 5. API cần có

**Phía Ulearn** (cần Ulearn cung cấp contract):
- Xác thực máy–máy: OAuth2 client credentials, theo từng môi trường.
- `GET` tổ chức, khoá học, lớp (để ánh xạ sản phẩm).
- `POST /enrollments` (idempotent), `GET /enrollments/{id}`, huỷ hoặc tạm khoá ghi danh.
- Webhook có ký (HMAC) cho các sự kiện ghi danh, kèm cách xoay khoá ký.
- Liên kết sâu tới hồ sơ học viên và lớp.

**Phía SotaSync** (đa phần đã có nền):
- Khoá API theo phạm vi và webhook có ký: đã có (P2).
- Thêm các sự kiện `order.paid`, `enrollment.requested`.
- Endpoint nhận webhook Ulearn: `POST /api/v1/integrations/ulearn/events`, kiểm chữ ký, idempotent.
- Bảng `ExternalLink`, `Learner`, `Enrollment` (additive, RLS).
- Màn cấu hình kết nối theo workspace, và màn ánh xạ khoá học ↔ sản phẩm.

## 6. Rủi ro
- Trùng hoặc lệch danh tính giữa hai hệ thống: ghép theo email đã xác minh kèm `externalId`, không ghép theo tên.
- Ghi danh lặp do gọi lại: dùng idempotency key.
- Lệch trạng thái khi một bên lỗi: thêm hàng đợi thử lại (đã có cho webhook) và màn đối soát.
- Dữ liệu trẻ em: tối thiểu hoá và phân quyền chặt. Cần ý kiến pháp lý trước khi đồng bộ bất kỳ dữ liệu học sinh nào.

## 7. Cần PO và Ulearn quyết định
1. Ulearn có sẵn API và webhook như mục 5 chưa; ai là đầu mối kỹ thuật.
2. Phương án SSO (A/B/C).
3. Điều kiện tạo ghi danh (thanh toán đủ hay đợt đầu) và có tạm khoá khi nợ học phí hay không.
4. Phạm vi dữ liệu học viên SotaSync được giữ.
5. Thứ tự: làm sau khi bản thật chạy ổn trên Preview/Production.
