# Hướng dẫn đưa bản thật SotaSync lên Vercel (chỉ bấm, không cần gõ lệnh)

Khoảng 10 phút. Bạn cần tài khoản Vercel đã nối với GitHub (tài khoản đang chạy bản Demo là được).
Bản Demo `sotasync.vercel.app` **không bị ảnh hưởng**: bản thật là một project riêng, có link riêng.

## Bước 1. Tạo project mới
1. Mở https://vercel.com/new
2. Ở danh sách repository, tìm **sotasync** và bấm **Import**.
3. Đặt **Project Name**, ví dụ `sotasync-app` (đây sẽ là link `sotasync-app.vercel.app`).
4. Ở **Root Directory**, bấm **Edit**, chọn thư mục **deploy → app**, bấm **Continue**.
5. Không cần sửa gì khác. Bấm **Deploy**.
6. Chờ khoảng 2–3 phút đến khi thấy chúc mừng. Lúc này trang đã lên nhưng **chưa có database**, nên chưa đăng nhập được.

## Bước 2. Thêm database Neon (miễn phí)
1. Trong project vừa tạo, mở tab **Storage**.
2. Bấm **Create Database** (hoặc **Connect Database**), chọn **Neon**, bấm **Continue**.
3. Chọn vùng **Singapore**, gói **Free**, bấm **Continue** / **Create**.
4. Ở bước kết nối, để chọn đủ các môi trường (Production, Preview, Development) và bấm **Connect**.

## Bước 3. Deploy lại để tạo bảng
1. Mở tab **Deployments**.
2. Ở dòng trên cùng, bấm dấu **⋯** → **Redeploy** → **Redeploy**.
3. Chờ xong. Lần này hệ thống tự tạo bảng trong database.

## Bước 4. Tạo tài khoản quản trị (làm ngay)
1. Mở link của project (ví dụ `https://sotasync-app.vercel.app`).
2. Đăng ký tài khoản của bạn, rồi tạo tổ chức (workspace) đầu tiên.
3. **Chỉ người đầu tiên** tạo được tổ chức. Sau đó hệ thống khoá lại: người khác chỉ vào được khi bạn mời
   (Workspace → Thành viên). Vì vậy hãy làm bước này ngay sau khi deploy.

## Xong
- Ứng dụng: `https://<tên-project>.vercel.app`
- Tài liệu API (Swagger): `https://<tên-project>.vercel.app/api/v1/docs`
- Kiểm tra máy chủ: `https://<tên-project>.vercel.app/api/v1/readyz` hiện `{"status":"ok"}` là ổn.

Gửi link cho Claude để kiểm tra tự động trên bản thật.

## Chưa bật (cần quyết định thêm)
- **Đăng nhập Google / Microsoft:** cần tạo mã ứng dụng, làm theo `docs/huong-dan-dang-nhap-google-microsoft.md`.
- **Gửi email thật:** cần chọn nhà cung cấp email. Chưa bật thì email nằm ở trạng thái chờ, ứng dụng nói rõ là chưa gửi.
- **Trợ lý AI:** cần dịch vụ AI (phần của Tùng).
- **Webhook:** cần thêm biến `INTEGRATIONS_SECRET`.
- **Gửi lại email/webhook tự động:** cần biến `CRON_SECRET`; gói miễn phí chỉ chạy mỗi ngày một lần.

## Có gì xảy ra phía sau
- Mỗi lần deploy, bước build tự chạy migration (chỉ thêm, không xoá dữ liệu, có kiểm checksum) bằng kết nối chủ do Neon
  cung cấp, và tạo/cập nhật tài khoản database ít quyền `sotasync_app`.
- Ứng dụng luôn kết nối bằng `sotasync_app` (không có BYPASSRLS, không DELETE dữ liệu nghiệp vụ), dữ liệu tách theo
  workspace bằng RLS. Mật khẩu của tài khoản này được suy ra từ mật khẩu chủ, nên không cần nhập thêm bí mật nào.
- Tắt việc tự tạo tổ chức đầu tiên: đặt biến `ALLOW_WORKSPACE_CREATION=false`.
- Cách cấu hình thủ công (không dùng tích hợp Neon): `docs/architecture/deploy-app-vercel.md`.
