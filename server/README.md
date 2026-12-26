# Hepi Shared Backend (Note + Daily)

Một tiến trình Node.js 24 + Express, một MongoDB Atlas URI (replica set), một pool kết nối (tối đa 20). Backend tự sử dụng **hepi_note** và **hepi_daily**, mỗi app có collection, tài khoản, cookie và Cloudinary prefix riêng. Không dùng chung ghi chú/nhật ký hoặc mật khẩu; tên đăng nhập có thể giống nhau nhưng tài khoản độc lập.

## Chạy local

```bash
cd server
npm ci
cp .env.example .env
# Điền MONGODB_URI, NOTE_CLIENT_ORIGIN, DAILY_CLIENT_ORIGIN
npm run dev
```

API cổng 3001. Note Vite thường ở 5173; Daily ở 5174. Nếu cổng thực khác, sửa origin cho khớp. Daily frontend proxy /api tới backend /api/daily (không cần backend thứ hai).

## Triển khai (chưa thực hiện)

Chỉ deploy backend này một lần, ví dụ ở Render. Root Directory: server, Build Command: npm ci, Start Command: npm start, Health Check: /api/health. Hai frontend deploy riêng (ví dụ Vercel). Thiết lập rewrite **cùng origin** trên mỗi frontend:

- Note: đường dẫn FE /api/:path* -> https://YOUR_BACKEND/api/:path*
- Daily: đường dẫn FE /api/:path* -> https://YOUR_BACKEND/api/daily/:path*

Frontend vẫn gọi /api và URL ảnh riêng tư /api/attachments/... trên chính domain của nó. Cookie HttpOnly SameSite=Lax, tên riêng mỗi app, Path=/api; production sử dụng Secure nên cần HTTPS. Bắt buộc đặt NODE_ENV=production và hai origin thật trên backend. Không đặt CORS wildcard. /api/health kiểm tra cả hai DB; /api/daily/health kiểm tra Daily. Không cần thay đổi URL API trong code frontend.

## Biến môi trường

- MONGODB_URI: bắt buộc, tài khoản DB cần quyền đọc/ghi và tạo index ở hai database hepi_note/hepi_daily. URI không cần chỉ một database cụ thể; app tự chọn đúng hai database.
- PORT: mặc định 3001.
- NOTE_CLIENT_ORIGIN: đúng origin Note (chỉ https://domain, không đường dẫn); CLIENT_ORIGIN cũ làm fallback cho Note.
- DAILY_CLIENT_ORIGIN: đúng origin Daily.
- NODE_ENV=production, TRUST_PROXY=1 chỉ nếu có đúng một proxy đáng tin.
- CLOUDINARY_URL: tùy chọn, dùng chung tài khoản nhưng ảnh Note có prefix hepi-note/ và Daily hepi-daily/. Credential chỉ trên backend. Cloudinary giữ ảnh authenticated; Mongo lưu metadata/tham chiếu. JPG/PNG/WebP/GIF tối đa 2 MiB, 5 ảnh/mục. Không có URL => chức năng chữ vẫn dùng được, upload ảnh báo chưa cấu hình.
- VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT: tùy chọn, chỉ Note có Web Push nhắc hẹn (cần quyền trình duyệt). Không có countdown, Daily không có push.

Không commit .env hoặc secret. Không cấu hình Cloudinary/MongoDB/VAPID trong biến công khai của Vite.

## Tính nhất quán và sao lưu

Note lưu từng ghi chú, nhãn, checklist, nét vẽ; Daily lưu một nhật ký mỗi ngày lịch YYYY-MM-DD. Cả hai dùng kiểm tra chủ sở hữu, giao dịch MongoDB, revision để chống ghi đè, xóa vĩnh viễn chỉ khi đã đưa vào thùng rác. Truy vấn danh sách theo ownerId/index, đọc lean; media cleanup retry. Hai dạng backup hepi-note-backup và hepi-daily-backup khác nhau, bao gồm ảnh base64, tối đa 32 MiB. Note nhập nối dữ liệu; Daily nhập theo conflictPolicy reject/skip, không ghi đè ngày đã tồn tại.

## Kiểm thử

```bash
npm run check
npm test
```

Test tạo MongoDB replica set 7.0.24 tạm (có thể đặt MONGOMS_SYSTEM_BINARY trỏ binary local) và mock Cloudinary/Web Push. Có test độc lập từng ứng dụng, test tích hợp chung hai FE reverse-proxy/DB/cookie/ảnh riêng tư. Không gửi ảnh hoặc thông báo thật.
