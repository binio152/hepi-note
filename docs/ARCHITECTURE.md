# Hepi Note — kiến trúc và phạm vi

## Luồng dữ liệu

```text
Hepi Note FE ──── /api/* ───────┐
                               ▼
                        Shared Express API ── one MongoDB connection pool
                               │               ├─ hepi_note database
Hepi Daily FE ─ /api/daily/* ────┘               └─ hepi_daily database
                               └── Cloudinary (private app-specific prefixes)
```

Ảnh được validate ở backend trước khi upload; URL/ID lưu trữ chỉ do backend quyết định. Frontend dùng đường dẫn ảnh của API, không nhận Cloudinary API secret. Không cấu hình Cloudinary thì vẫn sử dụng được ghi chú văn bản, checklist, nhãn, ghim, lưu trữ, thùng rác, vẽ, tìm kiếm và nhắc việc nội bộ; tải ảnh mới không khả dụng cho tới khi cấu hình.

## Cách làm việc an toàn

- Một MongoDB cluster, hai database độc lập cho Note/Daily; không trộn dữ liệu Hepi English.
- Cấu hình secrets qua `server/.env` khi dev hoặc environment variables ở hosting khi deploy.
- Tất cả ghi chú/nhãn/file thuộc tài khoản đã đăng nhập; không cho truy cập ngoài tài khoản.
- Sử dụng HTTPS và cùng origin trong production. Với Vercel + Render, thiết lập reverse proxy cùng origin `/api` ở cả hai frontend để tránh sự cố third-party cookie.
- Không chạy với database thật khi test; bộ test tạo môi trường MongoDB tạm.
- Cloudinary credential thật chưa được cấp trong lúc phát triển; luồng upload sẽ được test bằng mock storage, cần kiểm tra một lần với tài khoản thật sau khi cấu hình.

## Giấy và nét vẽ

Mỗi ghi chú có `paperStyle` và `color` độc lập. Mười kiểu giấy: plain, ruled, grid, dotted, sticky, index, kraft, spiral, torn, washi. CSS của client quyết định chất liệu, bảng màu phù hợp và cách hiển thị ghim riêng của từng kiểu. Ghi chú vẽ giữ dữ liệu vector stroke (màu, độ rộng, điểm, opacity khi có) để mở lại và tiếp tục sửa; ảnh đính kèm có luồng lưu trữ khác.

Timer đếm ngược không thuộc phạm vi bản này theo phạm vi thiết kế. Ngày nhắc việc là dữ liệu deadline, không phải timer.

## Chủ đề giao diện

4 global themes (Sketch Atelier, Washi Desk, Bento Studio, Origami Fold) độc lập với dữ liệu giấy, màu và ghim của từng note. Theme sáng/tối/theo máy, lựa chọn style, palette và bố cục được lưu trên thiết bị. Màu logo và chrome lấy từ token palette với kiểm tra tương phản; màu giấy và pin giữ nguyên. Demo concept là tài liệu thiết kế, không là asset runtime.
