# Hepi Note ✎

Một ứng dụng ghi chú cá nhân với giao diện sổ tay vẽ tay nhẹ nhàng. Inspired by the useful, simple organization of Google Keep, without coupling to Google services.

## Công nghệ

- Client: React + TypeScript + Vite.
- API: Node.js + Express + MongoDB.
- Ảnh: Cloudinary; MongoDB chỉ giữ metadata tham chiếu của ảnh.
- Xác thực tài khoản riêng, không bắt kết nối Google.

## Chạy thử trên máy

Chuẩn bị Node.js 24+ và một MongoDB cluster hỗ trợ replica set. Backend dùng chung cho Hepi Note và Hepi Daily, với hai database riêng `hepi_note` và `hepi_daily`.

```bash
npm run setup
```

Tạo file `server/.env` từ `server/.env.example`:

```powershell
Copy-Item server/.env.example server/.env
```

Điền thông tin MongoDB cho cả hai app (không dùng database Hepi English), cùng `NOTE_CLIENT_ORIGIN` và `DAILY_CLIENT_ORIGIN`. Điền thông tin Cloudinary khi cần tải ảnh. Không lưu key hoặc mật khẩu thật vào Git.

```bash
npm run dev
```

Mở địa chỉ Vite được in ra terminal (thường là http://localhost:5173). Client gọi API qua Vite proxy `/api`. Backend dùng chung mặc định http://localhost:3001. Hepi Daily chạy frontend độc lập từ [repo Hepi Daily](https://github.com/binio152/hepi-daily), cổng 5174.

## Kiểm thử và build

```bash
npm test
npm run build
npm start
```

Môi trường production phải có quyền truy cập MongoDB, secret được cấu hình trên server và HTTPS. API health chung: `GET /api/health`. Note dùng `/api/*`, Daily dùng `/api/daily/*` từ backend. Hai frontend vẫn gọi `/api/*` thông qua proxy riêng. Xem hướng dẫn deployment và giới hạn kiểm chứng bên dưới.

## Bảo mật và dữ liệu

- Không commit `.env`, credential, key, dữ liệu cá nhân hoặc file ảnh.
- MongoDB lưu tài khoản, phiên, nội dung và metadata Cloudinary theo từng người dùng.
- Cloudinary lưu file ảnh; frontend không chứa secret. Không có tích hợp OAuth Google hoặc chia sẻ công khai bắt buộc.
- Nhắc việc hỗ trợ Web Push tùy chọn; không cam kết thông báo đúng hạn khi backend ngủ hoặc thiết bị không cấp quyền.
- Source được bàn giao trên GitHub; chưa kết nối hosting hoặc tài khoản production.

### MongoDB local (tùy chọn)

Nếu chưa muốn tạo database trên Atlas, có thể dùng Docker Compose cho môi trường phát triển:

```bash
docker compose up -d --wait
```

Đặt URI riêng trong `server/.env`:

```dotenv
MONGODB_URI=mongodb://localhost:27017/hepi_note?replicaSet=rs0&directConnection=true
```

Compose chỉ bind cổng vào localhost và không bật xác thực MongoDB; dùng trên máy cá nhân để dev/test, không đưa cấu hình này lên production. Khi ngừng dev: `docker compose down` (giữ volume dữ liệu).

## Tính năng
- Ghi chú văn bản, checklist có thể đổi thứ tự, bản vẽ vector có thể sửa lại.
- Chọn bút/nét, độ đậm và màu, highlighter, tẩy, undo/redo.
- Mười loại giấy theo từng ghi chú, palette phù hợp mỗi loại giấy, ghim có cách trang trí riêng.
- 4 phong cách giao diện: Sketch Atelier, Washi Desk, Bento Studio và Origami Fold. Độc lập với giấy ghi chú; palette theo style, tám preset và tối đa bốn màu tùy chỉnh.
- Sáng/tối/theo thiết bị, lưới/danh sách, nhãn và tìm kiếm tiếng Việt không phân biệt dấu.
- Tự lưu có kiểm tra revision, giữ bản nháp khi lỗi mạng/xung đột, ghim, lưu trữ, thùng rác/khôi phục/xóa vĩnh viễn.
- Cloudinary riêng ảnh, backup/restore JSON, thời hạn nhắc việc và PWA. Không có chức năng countdown timer.

## Bật Web Push (tùy chọn)

Trong thư mục server, tạo cặp khóa một lần bằng:

```bash
npx web-push generate-vapid-keys
```

Điền VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY và VAPID_SUBJECT (ví dụ `mailto:you@example.com`) vào server/.env. Giữ lại cặp khóa này cho các bản deploy tiếp theo; không commit private key. PWA cần HTTPS và người dùng tự chọn bật thông báo trong Cài đặt. Nếu quyền đã bị chặn, người dùng phải cấp lại trong cài đặt trình duyệt/hệ điều hành. Web Push best-effort; backend ngủ có thể làm thông báo trễ.

Xem [docs/DEPLOY.md](docs/DEPLOY.md), [docs/API.md](docs/API.md) và [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
