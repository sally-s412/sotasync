# Hướng dẫn phân hệ Nhân sự (chấm công, nghỉ phép, nhân viên)

Áp dụng cho bản thật (https://sotasync-staging.vercel.app).

## 1. Bật phân hệ (Chủ sở hữu hoặc Quản trị viên)

**Quản trị → Phân hệ** → bật **Nhân sự** → **Lưu thay đổi**. Menu trái hiện nhóm **Nhân sự** gồm Chấm công, Nghỉ phép, Nhân viên.

## 2. Thêm nhân viên

1. Mời người đó vào tổ chức trước (**Quản trị → Thành viên**, xem `docs/huong-dan-moi-thanh-vien.md`).
2. Vào **Nhân sự → Nhân viên**. Bấm **Thêm phòng ban** nếu cần.
3. Bấm **Thêm nhân viên**, nhập họ tên, chọn **Tài khoản thành viên**, phòng ban và **Quản lý trực tiếp**, rồi bấm **Thêm**.

Gắn tài khoản thành viên thì người đó mới tự chấm công và gửi đơn nghỉ được. Chủ sở hữu muốn tự chấm công cũng cần thêm hồ sơ cho chính mình.

Không xoá nhân viên. Khi ai nghỉ việc, bấm **Sửa** và tick **Đã nghỉ việc**; lịch sử vẫn được giữ.

## 3. Chấm công

- Nhân viên vào **Nhân sự → Chấm công**, bấm **Chấm công vào** khi bắt đầu làm và **Chấm công ra** khi về. Dùng được trên điện thoại.
- Hệ thống chỉ ghi giờ và loại thiết bị (web hay điện thoại). Không lấy vị trí, không chụp ảnh.
- Quản lý trực tiếp xem được bảng công của nhân viên mình ở tab **Nhóm của tôi**.
- Chủ sở hữu và Quản trị viên thấy tab **Toàn bộ**, và có thêm:
  - **Sửa**: sửa giờ vào, giờ ra. Bắt buộc nhập lý do; lý do và người sửa được lưu.
  - **Bổ sung công**: thêm ngày nhân viên quên chấm hoặc đi công tác.
  - **Giờ làm việc**: giờ bắt đầu, giờ kết thúc, ngày làm việc trong tuần, số phút cho phép đến muộn.
  - **Xuất Excel (CSV)**: tải bảng công của tháng.

Giờ làm việc mặc định là 08:30–17:30, thứ Hai đến thứ Sáu, cho phép muộn 5 phút. Đây là giá trị đề xuất; hãy chỉnh theo quy định của công ty.

## 4. Nghỉ phép

- Nhân viên vào **Nhân sự → Nghỉ phép**, xem số ngày phép năm còn lại, bấm **Gửi đơn nghỉ**, chọn loại nghỉ và ngày.
- Số ngày tính theo ngày làm việc (bỏ qua ngày nghỉ trong tuần). Có thể nghỉ nửa ngày khi chỉ nghỉ một ngày.
- Phép năm không được vượt số ngày còn lại. Mặc định 12 ngày mỗi năm; quản trị chỉnh cho từng người ở hồ sơ nhân viên.
- Quản lý trực tiếp duyệt hoặc từ chối ở tab **Đơn nhóm của tôi**; từ chối phải nhập lý do. Nhân viên chưa có quản lý thì Chủ sở hữu hoặc Quản trị viên duyệt.
- Không ai tự duyệt đơn của mình. Đơn còn chờ duyệt thì người gửi huỷ được.

## Chưa có

- Ngày lễ, nghỉ bù, ca làm việc nhiều ca hoặc ca qua đêm.
- Tính lương, bảo hiểm.
- Chấm công theo vị trí GPS hay khuôn mặt: chưa làm vì là dữ liệu cá nhân nhạy cảm, cần PO duyệt chính sách trước.
