# Deploy Hepi Note + Hepi Daily

Một Render backend, hai Vercel frontend. Source chưa được triển khai và không chứa secret thật.

## 1. Render (chỉ một web service)

- Repo: `binio152/hepi-note`, root directory: `server`.
- Build command: `npm ci`.
- Start command: `npm start`.
- Health check: `/api/health`.
- Environment variables: xem `server/.env.example`. `NODE_ENV=production`, `MONGODB_URI` (một MongoDB cluster replica set), `NOTE_CLIENT_ORIGIN` và `DAILY_CLIENT_ORIGIN` là hai URL HTTPS chính xác của frontend. Render tự cấp PORT. Chỉ đặt `TRUST_PROXY` theo cấu hình reverse proxy đã xác minh.
- Hai database riêng `hepi_note` và `hepi_daily`; không dùng database Hepi English.

## 2. Vercel frontend (hai project)

Tạo hai project từ hai repo `binio152/hepi-note` / `binio152/hepi-daily`.

- Root directory: `client`, framework Vite, install `npm ci`, build `npm run build`, output `dist`.
- Mỗi repo có `client/vercel.json`. Thay `https://your-hepi-backend.onrender.com` bằng URL Render vừa tạo trước khi deploy. Giữ nguyên đuôi đường dẫn.
- Note: `/api/:path*` → `<backend>/api/:path*`.
- Daily: `/api/:path*` → `<backend>/api/daily/:path*`.
- Giữ proxy cùng origin để cookie HttpOnly và ảnh xác thực hoạt động; không thay `fetch('/api/...')` bằng URL cross-origin trên trình duyệt.
- Đặt đúng hai URL Vercel vào env Render và redeploy backend nếu cần. Test health, login/logout, reload và ảnh trên từng origin.

## 3. Cloudinary

Dùng một `CLOUDINARY_URL` từ dashboard Cloudinary trên Render. Không commit API key/secret. Hai app dùng prefix riêng, ảnh upload có access authenticated; client tải ảnh qua API được xác thực, không lộ key hoặc URL công khai mặc định.

Test đã dùng adapter giả lập; sau khi nhập credential thật, thử upload/read/delete bằng ảnh thử không nhạy cảm trên cả hai app. MongoDB chỉ giữ metadata.

## 4. Web Push của Hepi Note (tùy chọn)

Cần HTTPS, Service Worker, quyền thông báo và VAPID keys. Tạo key một lần trong server: `npx web-push generate-vapid-keys`. Điền `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`. Giữ private key ngoài Git. Không cấu hình vẫn sử dụng ghi chú và ngày nhắc bình thường. Delivery best-effort, backend ngủ có thể làm nhắc trễ. Daily không cần Web Push.
