# Đề xuất: Field Operations (nhân viên và cộng tác viên làm việc ngoài hiện trường)

Trạng thái: **đề xuất để PO xác nhận**. Tài liệu gồm phân tích nghiệp vụ, kiến trúc, mô hình dữ liệu và kế hoạch prototype. Chưa có code nghiệp vụ Field Operations trong bản thật. Khách hàng gợi ý ban đầu là SFL (nhân viên kinh doanh và giáo viên tự do làm việc bên ngoài), nhưng thiết kế dùng chung cho mọi workspace, không làm riêng cho SFL.

## 1. Bài toán
Quản lý cần biết công việc ngoài hiện trường có thực sự diễn ra đúng nơi, đúng giờ, và kết quả có bằng chứng. Người làm hiện trường cần một công cụ đơn giản trên điện thoại.

## 2. Vai trò

| Vai trò | Làm gì | Gắn với RBAC hiện có |
|---|---|---|
| Nhân viên / CTV hiện trường | Xem việc được giao, check-in/check-out, nộp báo cáo, bổ sung | Vai trò mới `field` (hoặc quyền `field:work` gán thêm cho `sales`/`support`) |
| Quản lý hiện trường | Giao việc, xem bản đồ và dashboard, xác minh báo cáo, xử lý cảnh báo | Quyền `field:manage`, `field:verify` |
| Owner/Admin | Cấu hình địa điểm, ngưỡng, chính sách lưu trữ vị trí | `workspace:settings` |
| Kiểm soát / kiểm toán | Xem lịch sử và audit, không sửa | `audit:read` |

CTV (không phải nhân viên chính thức) vẫn là thành viên workspace, có trường `engagement: employee | contractor`. Họ chỉ thấy việc của mình.

## 3. Luồng nghiệp vụ chính
1. **Giao việc.** Quản lý tạo việc hiện trường: khách hàng hoặc địa điểm, khung giờ, người làm, yêu cầu bằng chứng (ảnh, chữ ký, ghi chú, checklist). Việc có thể lặp lại theo lịch.
2. **Check-in.** Người làm mở việc trên điện thoại và bấm check-in. Ứng dụng gửi toạ độ, độ chính xác và giờ thiết bị. **Máy chủ ghi giờ của máy chủ** và tự tính khoảng cách tới địa điểm.
   - Trong vùng cho phép và độ chính xác đủ tốt: hợp lệ.
   - Ngoài vùng, hoặc độ chính xác kém: vẫn ghi nhận, nhưng gắn cờ và bắt nhập lý do.
3. **Làm việc.** Người làm chụp ảnh tại chỗ (camera, không chọn từ thư viện khi thiết bị cho phép) và điền checklist. Mỗi bằng chứng mang giờ máy chủ lúc nhận, toạ độ nếu có, và mã băm nội dung.
4. **Check-out.** Ghi giờ máy chủ, toạ độ và thời lượng.
5. **Nộp báo cáo.** Sau khi nộp, báo cáo **bị khoá**, không ai sửa được. Muốn sửa phải tạo **bản bổ sung**: một bản ghi mới, liên kết với báo cáo gốc, ghi rõ ai và lúc nào. Bản gốc giữ nguyên.
6. **Xác minh.** Quản lý (khác người nộp) xác minh hoặc trả lại kèm lý do. Báo cáo bị trả lại thì người làm nộp bản bổ sung.
7. **Cảnh báo bất thường.** Hệ thống gắn cờ khi gặp một trong các dấu hiệu sau. Quản lý xem và đóng cảnh báo kèm kết luận.
   - Check-in ngoài vùng.
   - Độ chính xác GPS kém.
   - Vị trí "nhảy" phi lý giữa hai lần ghi (tốc độ vượt ngưỡng).
   - Giờ thiết bị lệch nhiều so với giờ máy chủ.
   - Nhiều người check-in cùng toạ độ y hệt.
   - Ảnh trùng mã băm.
   - Thiếu check-out.
   - Báo cáo nộp muộn.
8. **Dashboard quản lý.**
   - Việc hôm nay theo trạng thái.
   - Bản đồ các điểm check-in, có lọc theo người và địa điểm.
   - Tỉ lệ đúng giờ và đúng vị trí.
   - Cảnh báo chưa xử lý.
   - Báo cáo chờ xác minh.

## 4. Tái sử dụng những gì đã có
- **Activities** (CRM): một việc hiện trường là một hoạt động có thêm phần "hiện trường". Hoạt động sẵn có các trường customerId, ownerId, dueAt, status và result, kèm các trạng thái planned/done/cancelled. Nhờ vậy việc hiện trường hiện luôn trên trang khách hàng 360 và trong dashboard.
- **Workspace, RLS, RBAC:** mọi bảng mới có `tenantId`, RLS FORCE, và quyền mới thêm vào `rbac.ts`.
- **Audit:** mọi thao tác thay đổi đều ghi audit. Các bảng bằng chứng chỉ cho thêm, không cho sửa hay xoá (app role không có UPDATE/DELETE), giống cách làm với thanh toán và nhật ký AI.
- **Hàng đợi nền:** cảnh báo trễ hạn và thiếu check-out chạy bằng cron hiện có (`/internal/cron/*`).
- **Webhook:** thêm sự kiện `field.checked_in`, `field.report_submitted` và `field.anomaly_raised` cho hệ thống bên ngoài.

## 5. Mô hình dữ liệu đề xuất

| Bảng | Trường chính | Ghi chú |
|---|---|---|
| `FieldSite` | id, tenantId, name, customerId?, address, lat, lng, radiusM (mặc định 150), active | Địa điểm, có bán kính geofence |
| `FieldTask` | id, tenantId, activityId (1–1), siteId, assigneeId, windowStart, windowEnd, evidenceRules JSON, status (assigned/in_progress/submitted/verified/returned/cancelled), version | Phần "hiện trường" của một Activity |
| `FieldCheck` | id, tenantId, taskId, kind (in/out), serverAt, deviceAt, lat, lng, accuracyM, distanceM, withinFence, reason?, userAgent, ipHash | **Chỉ thêm.** Giờ chuẩn là `serverAt` |
| `FieldEvidence` | id, tenantId, taskId, kind (photo/signature/note/checklist), storageKey, sha256, serverAt, lat?, lng?, capturedVia (camera/upload) | **Chỉ thêm.** File lưu ở object storage riêng tư |
| `FieldReport` | id, tenantId, taskId, supersedesId?, body JSON, submittedAt, submittedById, lockedAt | **Chỉ thêm.** Bản bổ sung là dòng mới có `supersedesId` |
| `FieldVerification` | id, tenantId, reportId, decision (verified/returned), reason, byId, at | Người xác minh khác người nộp |
| `FieldAnomaly` | id, tenantId, taskId, kind, severity, data JSON, raisedAt, resolvedAt?, resolution?, resolvedById? | Cảnh báo cho quản lý |
| `FieldSettings` | tenantId, defaultRadiusM, minAccuracyM (mặc định 100), maxClockSkewS, maxSpeedKmh, locationRetentionDays | Ngưỡng theo workspace |

API dự kiến:
- `/field/sites`
- `/field/tasks` (giao việc)
- `/field/tasks/{id}:check-in`, `:check-out`
- `/field/tasks/{id}/evidence` (URL tải lên có ký, ngắn hạn)
- `/field/tasks/{id}/reports` (nộp và bổ sung)
- `/field/reports/{id}:verify`, `:return`
- `/field/anomalies`
- `/field/dashboard`

## 6. Web/PWA làm được gì và không làm được gì

| Nhu cầu | Web/PWA | Ứng dụng native (sau này) |
|---|---|---|
| Lấy vị trí khi người dùng bấm | Được (Geolocation API, cần HTTPS và người dùng cho phép), có độ chính xác ước tính | Được, chính xác và ổn định hơn |
| Theo dõi vị trí nền liên tục | **Không đáng tin**: trình duyệt dừng khi tắt màn hình hoặc chuyển ứng dụng; iOS gần như không cho | Được, có giới hạn của hệ điều hành và yêu cầu khai báo quyền |
| Phát hiện vị trí giả (fake GPS) | **Không phát hiện được trực tiếp.** Chỉ suy ra từ dấu hiệu: độ chính xác bất thường, nhảy vị trí, trùng toạ độ, lệch IP–vị trí | Một phần: Android có cờ vị trí giả lập; vẫn vượt qua được trên máy đã root/jailbreak |
| Chứng thực thiết bị / ứng dụng (attestation) | **Không có** | Có: Play Integrity (Android), App Attest (iOS) |
| Chụp ảnh tại chỗ | Gợi ý mở camera (`capture`); không chặn tuyệt đối việc chọn ảnh cũ | Kiểm soát tốt hơn, đọc được metadata của camera |
| Làm việc khi mất mạng | Được, với service worker và hàng đợi cục bộ. Khi đó giờ ghi nhận chỉ là giờ thiết bị, phải gắn nhãn "ghi ngoại tuyến" | Được |
| Thông báo đẩy | Được trên Android; iOS cần thêm vào màn hình chính (iOS 16.4+) | Được |

**Cam kết đúng mức:** hệ thống *làm khó và làm lộ* gian lận, không *ngăn tuyệt đối* gian lận. Các lớp bảo vệ gồm:
- giờ máy chủ;
- geofence kèm độ chính xác;
- phát hiện bất thường;
- ảnh có mã băm và giờ nhận;
- báo cáo khoá sau khi nộp, sửa bằng bản bổ sung;
- xác minh bởi người khác;
- audit.

Không ghi trong tài liệu bán hàng là "chống gian lận tuyệt đối" hay "không thể giả mạo".

## 7. Dữ liệu vị trí và quyền riêng tư
Vị trí gắn với một người là dữ liệu cá nhân. Đề xuất kỹ thuật:
- chỉ lấy vị trí khi người dùng bấm check-in hoặc check-out, không theo dõi nền;
- hiển thị rõ cho người dùng mỗi lần lấy vị trí;
- lưu theo thời hạn cấu hình (`locationRetentionDays`), hết hạn thì làm mờ toạ độ thay vì xoá bản ghi;
- chỉ quản lý được giao mới xem vị trí;
- băm IP.

Các biện pháp này **không tự động đồng nghĩa với tuân thủ pháp luật** (ví dụ Nghị định 13/2023/NĐ-CP về bảo vệ dữ liệu cá nhân). Chính sách thông báo, sự đồng ý và thời hạn lưu cần PO và bộ phận pháp lý quyết định.

## 8. Kiến trúc
- **Client:** các màn hình mobile-first trong web app hiện có (cùng design system), có thể cài như PWA. Không làm frontend riêng.
- **API:** module `field` trong `apps/api`, theo cùng quy ước: problem+json, Idempotency-Key cho check-in và nộp báo cáo (chống bấm hai lần khi mạng chập chờn), If-Match, RLS.
- **Lưu file:** object storage riêng tư (đề xuất Vercel Blob hoặc S3-compatible), tải lên bằng URL có ký và hạn ngắn. Cần PO duyệt nhà cung cấp và chi phí.
- **Bản đồ:** hiển thị bằng thư viện bản đồ mở (OpenStreetMap tiles có giới hạn sử dụng) hoặc dịch vụ trả phí. Cần PO chọn.
- **Cờ tính năng:** phân hệ mới `field` trong `MODULES`, tắt mặc định, bật theo workspace.

## 9. Kế hoạch prototype (sau khi PO đồng ý phạm vi)
- Prototype đặt sau cờ phân hệ `field`, chạy trên một workspace thử, trên môi trường Preview riêng, không đụng Demo.
- Gồm: giao việc, check-in/check-out có geofence và độ chính xác, ảnh bằng chứng, nộp và khoá báo cáo, bản bổ sung, xác minh, ba loại cảnh báo (ngoài vùng, độ chính xác kém, thiếu check-out), dashboard đơn giản.
- Có kèm test API và E2E (giả lập vị trí bằng Playwright geolocation), giống các phần khác.

## 10. Cần PO quyết định
1. Phạm vi prototype và khách hàng thử (SFL?).
2. CTV có là thành viên workspace (có tài khoản) hay chỉ nhận link một lần.
3. Ngưỡng mặc định: bán kính, độ chính xác tối thiểu, lệch giờ tối đa.
4. Chính sách dữ liệu vị trí: thông báo, đồng ý, thời hạn lưu (cần pháp lý).
5. Nhà cung cấp lưu ảnh và bản đồ (có chi phí).
6. Có làm ứng dụng native sau này không (để có attestation và vị trí nền).
