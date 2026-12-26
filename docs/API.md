# API nhanh

API tương đối `/api`, JSON mặc định. Gọi từ cùng origin; các lệnh ghi dữ liệu phải có Origin đúng; cookie phiên được backend thiết lập khi đăng ký/đăng nhập. Không gửi secret tới client. Các route dữ liệu đều yêu cầu tài khoản đang đăng nhập.

| Method | Path (sau /api) | Mục đích |
| --- | --- | --- |
| GET | /health | Trạng thái API/MongoDB |
| GET | /auth/me | Kiểm tra phiên |
| POST | /auth/register | Tạo tài khoản |
| POST | /auth/login | Đăng nhập |
| POST | /auth/logout | Thu hồi phiên hiện tại |
| GET | /notes | Lấy ghi chú và nhãn tài khoản |
| POST | /notes | Tạo note văn bản, checklist, vẽ |
| PATCH | /notes/:id | Cập nhật nội dung/style/ghim/nhãn/archive/trash/reminder; gửi expectedRevision để phát hiện cập nhật đồng thời |
| DELETE | /notes/:id | Xóa vĩnh viễn ghi chú đã đưa vào thùng rác |
| POST | /labels | Tạo nhãn |
| PATCH | /labels/:id | Đổi tên nhãn |
| DELETE | /labels/:id | Xóa nhãn, không xóa note |
| POST | /notes/:id/attachments | Tải ảnh base64 sau validate; cần cấu hình Cloudinary |
| DELETE | /notes/:id/attachments/:attachmentId | Xóa ảnh khỏi note |
| GET | /attachments/:id | Backend proxy file ảnh của chính tài khoản |
| GET | /backup | Export backup JSON gồm dữ liệu và bytes ảnh đã mã hóa base64 |
| POST | /backup/import | Nhập thêm bản sao dữ liệu, remap ID, giữ note cũ |
| GET | /push/config | Trạng thái cấu hình và public key VAPID |
| POST | /push/status | Trạng thái đăng ký thiết bị |
| POST | /push/subscribe | Bật push cho thiết bị/phiên |
| POST | /push/unsubscribe | Tắt đăng ký thiết bị |

Kiểu dữ liệu và validation chi tiết xem `client/src/model.ts` và `server/src/validation.js`. Thay đổi ghi chú được bảo vệ theo revision. Khi lưu bị xung đột, client giữ bản nháp và cho chọn giữ bản nháp hoặc dùng bản máy chủ, không tự ghi đè mù.

Backup có giới hạn 32 MiB và bao gồm dữ liệu riêng tư, cất ở nơi an toàn. Import append/remap chứ không xóa dữ liệu hiện tại. Với backup có ảnh, cần Cloudinary được cấu hình; không bỏ ảnh im lặng.
