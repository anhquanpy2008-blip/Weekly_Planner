# WeekFlow

WeekFlow là trang web lập lịch và quản lý công việc cá nhân theo tuần. Mọi dữ liệu bạn tạo (lịch, công việc, dự án, ghi chú, mục tiêu...) đều được lưu trực tiếp trên trình duyệt của bạn, mở lên là dùng ngay, không cần đăng ký tài khoản.

## Cách chạy trên máy

Cần cài sẵn Node.js, sau đó mở terminal trong thư mục dự án và chạy:

```bash
cd product
npm install
npm run dev
```

---

## Hướng dẫn sử dụng các mục trên web

### 1. Tổng quan (Dashboard)
Trang mở đầu để xem nhanh tình hình trong ngày và trong tuần:
- Xem số công việc đã xong trong tuần, tổng giờ đã lên lịch và giờ đã làm thực tế.
- Xem danh sách lịch trình hôm nay và khoảng thời gian còn trống.
- Xem 5 công việc ưu tiên nhất (có thể bấm tick hoàn thành hoặc bấm nút ▶ để bắt đầu bấm giờ luôn).
- Xem nhanh tiến độ các dự án đang làm, mục tiêu tuần, ghi chú đã ghim và ngày lễ Việt Nam sắp tới.
- Có ô **Nhập lịch nhanh** để gõ thẳng lịch bằng chữ thường rồi mở Smart Input.

### 2. Lịch tuần (Weekly Planner)
Dùng để sắp xếp thời gian biểu từ Thứ 2 đến Chủ nhật:
- **Thêm lịch:** Bấm vào một khung giờ trống trên lịch hoặc kéo chọn nhiều giờ liên tiếp để tạo sự kiện mới.
- **Sửa / di chuyển:** Kéo thả khối lịch sang giờ khác, ngày khác, hoặc kéo cạnh dưới để tăng/giảm thời lượng.
- **Lịch lặp hàng tuần:** Khi tạo sự kiện có thể bật lặp lại theo các thứ cố định trong tuần (ví dụ lịch học, lịch làm việc T2–T6).
- **Mẫu ngày (Templates):** Lưu sẵn một lịch mẫu cho cả ngày (ví dụ "Ngày đi học", "Ngày đi làm") rồi áp dụng cho nhiều ngày khác nhau.
- **Sao chép lịch & Tìm khung trống:** Có sẵn nút sao chép lịch sang ngày/tuần khác (tự báo nếu bị trùng giờ) và nút tìm giờ trống trong tuần.
- **Smart Input:** Nhập nhanh nhiều lịch và công việc cùng lúc bằng tiếng Việt tự nhiên (ví dụ: `T2-T6 08:00-12:00 Làm việc` hoặc `Thứ 3 và thứ 5 học tiếng Anh 19h đến 21h`). Trước khi lưu luôn có bảng xem trước và báo trùng giờ.

### 3. Công việc & Dự án (Tasks)
Quản lý danh sách đầu việc cần làm:
- Lọc nhanh theo: *Tất cả, Hôm nay, Tuần này, Sắp tới, Quá hạn, Đã xong*, hoặc tìm theo tên và sắp xếp theo độ ưu tiên / deadline.
- Bấm vào một công việc để mở bảng chi tiết bên phải: sửa mô tả, chia nhỏ thành các công việc con (subtasks), kéo thanh tiến độ, xếp thẳng lên Lịch tuần hoặc ghi nhận thời gian đã làm.
- **Quản lý Dự án:** Bấm nút **Dự án** để tạo/sửa/xóa dự án, gắn màu và hạn mục tiêu.

### 4. Bấm giờ tập trung
- Bấm nút **▶** ngay trên từng công việc (ở trang Công việc hoặc Tổng quan), hoặc bấm biểu tượng đồng hồ ở góc dưới thanh bên trái để mở bảng bấm giờ.
- Hỗ trợ 2 chế độ: **Đếm ngược** (chọn nhanh 25/5, 50/10, 15/3 hoặc tự chỉnh số phút) và **Bấm giờ tự do**.
- Khi bấm **Dừng & lưu** hoặc hết phiên tập trung, thời gian sẽ tự động lưu vào nhật ký thời gian thực tế của công việc đó.
- Thanh bấm giờ có thể kéo di chuyển, nhấp đúp thu gọn/mở rộng, tùy chọn nhạc chuông hết giờ và bật thông báo trình duyệt.

### 5. Ghi chú (Notes)
- Tạo ghi chú có tiêu đề, gắn thẻ (tag) và ghim ghi chú quan trọng lên đầu.
- Hỗ trợ viết bằng Markdown cơ bản (tiêu đề, in đậm, danh sách...) và chuyển sang tab **Xem trước** để đọc gọn hơn.
- Có nút xuất ghi chú ra file `.md` về máy.

### 6. Mục tiêu (Goals)
- Đặt mục tiêu cho từng tuần theo 4 kiểu: số công việc hoàn thành, số phút đã làm, số lần thực hiện hoặc tự kéo phần trăm.
- Tiến độ sẽ tự cập nhật dựa trên công việc bạn hoàn thành và thời gian bạn đã ghi nhận.

### 7. Thống kê (Analytics)
- Xem biểu đồ so sánh giờ **Kế hoạch** và giờ **Thực tế** theo từng ngày trong tuần và theo từng danh mục.
- Xem lại danh sách nhật ký thời gian, thêm mới hoặc xóa.

### 8. Cài đặt (Settings)
- **Giao diện:** Chuyển chế độ Sáng / Tối / Hệ thống, chọn các chủ đề có sẵn (gồm cả ảnh tĩnh và nền động nhẹ) hoặc tự tạo chủ đề với bảng màu và ảnh/video nền của riêng bạn.
- **Lịch & Khung giờ:** Chỉnh giờ bắt đầu/kết thúc hiển thị trên lịch, quản lý danh mục màu và khung giờ rảnh mặc định trong tuần.
- **Ngày lễ & Âm lịch:** Bật/tắt hiển thị ngày Âm lịch, ngày lễ Việt Nam, tra cứu nhanh Dương lịch → Âm lịch và tự thêm ngày nghỉ cá nhân.
- **Sao lưu & Dữ liệu:** Xuất/nhập bản sao lưu `.json` và bật nhắc sao lưu định kỳ.

### 9. Đồng bộ đám mây & Telegram Bot
Giúp đồng bộ dữ liệu giữa nhiều trình duyệt và xem lịch, nhận bản tin hằng ngày ngay trên Telegram:
- **Cách bật & kết nối:**
  1. Vào **Cài đặt → Đồng bộ đám mây** và bấm **Bật đồng bộ** (hệ thống tạo một **Mã khôi phục** riêng cho bạn — lưu mã này để khôi phục sang trình duyệt khác, không chia sẻ cho người lạ).
  2. Bấm **Kết nối Telegram**, mở liên kết sang ứng dụng Telegram rồi bấm **Start** để hoàn tất liên kết.
- **Danh sách lệnh của bot Telegram:**

| Lệnh | Chức năng |
|---|---|
| `/start <code>` | Liên kết tài khoản (tự động gửi khi bấm nút Kết nối Telegram) |
| `/now` hoặc `/baocao` | Gửi ngay bản tổng hợp đầy đủ (lịch, công việc, mục tiêu, ngày lễ) |
| `/today`, `/tomorrow`, `/week` | Xem lịch hôm nay, ngày mai hoặc cả tuần |
| `/next` | Xem sự kiện đang diễn ra và sự kiện tiếp theo |
| `/tasks`, `/overdue`, `/deadlines` | Xem công việc đang mở, quá hạn hoặc có deadline trong 7 ngày tới |
| `/goals`, `/stats` | Xem tiến độ mục tiêu tuần và thống kê tuần |
| `/free` | Xem các khung giờ rảnh hôm nay |
| `/notes`, `/holidays` | Xem ghi chú đã ghim và ngày lễ sắp tới |
| `/settime 07:30`, `/pause`, `/resume` | Đổi giờ gửi bản tin hằng ngày, tạm dừng hoặc bật lại bản tin |
| `/unlink`, `/help` | Hủy liên kết Telegram (không xóa dữ liệu web) hoặc xem trợ giúp |
