# Bật đăng nhập bằng Google và Microsoft (Outlook)

Nút "Tiếp tục với Google" / "Tiếp tục với Microsoft" chỉ hiện khi project Vercel có **mã ứng dụng** của nhà cung cấp.
Mã này phải do chủ sản phẩm tạo bằng tài khoản Google / Microsoft của mình (miễn phí). Không gửi mã qua chat:
dán thẳng vào Vercel.

Ví dụ dưới đây dùng link staging `https://sotasync-staging.vercel.app`. Nếu dùng tên miền khác, thay cho đúng.

## Google (Gmail, Google Workspace) — khoảng 10 phút

1. Mở https://console.cloud.google.com → góc trên bên trái chọn **Select a project → New project** → tên `SotaSync` → **Create**.
2. Menu **APIs & Services → OAuth consent screen** (có thể hiện là **Google Auth Platform**) → **Get started**:
   - App name: `SotaSync`, User support email: email của bạn → **Next**
   - Audience: **External** → **Next**
   - Contact email: email của bạn → **Next** → tick đồng ý → **Create**.
3. Mục **Clients → Create client**:
   - Application type: **Web application**, Name: `SotaSync staging`
   - **Authorized redirect URIs → Add URI**: `https://sotasync-staging.vercel.app/api/v1/auth/sso/google/callback`
   - **Create**. Cửa sổ hiện **Client ID** và **Client secret**: giữ cửa sổ này mở.
4. Mục **Audience → Publish app → Confirm** (nếu không, chỉ các email trong danh sách "Test users" đăng nhập được).
   SotaSync chỉ xin tên và email nên Google không yêu cầu xét duyệt.
5. Vercel → project **sotasync-staging** → **Settings → Environment Variables**, thêm 2 biến (chọn cả Production và Preview):
   - `GOOGLE_CLIENT_ID` = Client ID
   - `GOOGLE_CLIENT_SECRET` = Client secret
6. **Deployments → ⋯ → Redeploy**. Mở trang đăng nhập: nút Google xuất hiện.

## Microsoft (Outlook, Hotmail, Microsoft 365) — khoảng 10 phút

1. Mở https://portal.azure.com (đăng nhập bằng tài khoản Microsoft) → tìm **App registrations** → **New registration**:
   - Name: `SotaSync`
   - Supported account types: **Accounts in any organizational directory and personal Microsoft accounts**
   - Redirect URI: chọn **Web**, nhập `https://sotasync-staging.vercel.app/api/v1/auth/sso/microsoft/callback`
   - **Register**. Chép **Application (client) ID**.
2. **Certificates & secrets → New client secret** → hạn 24 tháng → **Add** → chép cột **Value** ngay (chỉ hiện một lần).
3. **Token configuration → Add optional claim → ID** → tick `email` và `xms_edov` → **Add** (nếu được hỏi về quyền Microsoft Graph, tick đồng ý).
4. Vercel → **Settings → Environment Variables**: `MICROSOFT_CLIENT_ID` và `MICROSOFT_CLIENT_SECRET` → **Redeploy**.

Ghi nhớ ngày hết hạn của client secret; trước hạn tạo secret mới và thay trong Vercel.

## Cách hoạt động

- Chỉ chấp nhận email đã được Google / Microsoft xác minh. Tài khoản công ty trên Microsoft chỉ được nhận khi
  Microsoft xác nhận tên miền email (claim `xms_edov`), để không ai mạo danh email của người khác.
- Email đã có tài khoản mật khẩu → tự liên kết, sau đó đăng nhập bằng cả hai cách. Email mới → tạo tài khoản.
- Đăng nhập không tự cho vào workspace: vẫn cần lời mời (hoặc là người tạo workspace đầu tiên).
- Apple chưa bật: cần tài khoản Apple Developer trả phí (99 USD/năm), cần chủ sản phẩm duyệt chi phí.
- Mỗi tên miền cần đăng ký redirect URI riêng. Bản Preview của từng nhánh không đăng nhập bằng Google được, trừ khi
  đặt `APP_URL`; mặc định server dùng tên miền Production của project.
