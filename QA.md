# Kiểm tra bản Hepi Note

## Đã xác minh trên máy cloud, dữ liệu test tổng hợp

- `npm ci` riêng client/server; TypeScript, Vite production build, backend syntax check.
- Frontend test: autosave debounce, tránh ghi đè khi request chậm, queue riêng từng note, retry khi offline, conflict giữ bản nháp, session reset, tìm kiếm tiếng Việt, preset/custom palette; bộ thử màu RGB trên sáng/tối và trường hợp biên.
- Backend MongoDB replica set thật tạm: auth và owner isolation, revision CAS, 10 paper styles, checklist, stroke opacity, archive/trash/restore, Cloudinary adapter giả (ảnh không công khai), upload race và cleanup, backup có ảnh và thiếu cấu hình.
- Web Push test: xác thực VAPID, endpoint allowlist, auth/owner scope/CSRF, lease chống gửi trùng, retry/revoke, Service Worker chỉ mở app cùng origin, không cache dữ liệu ghi chú.
- E2E trình duyệt thực với Express + MongoDB tạm, ảnh Cloudinary giả: đăng ký, tự lưu màu/giấy/ghim, checklist, vẽ pen+highlighter, ảnh riêng, reload/tìm kiếm, backup và owner isolation; **40 tổ hợp** 4 style × sáng/tối × 320/360/390/412/1440, không tràn trang hoặc lỗi JS/API. Kiểm tra UI độc lập 48 tổ hợp palette/layout gồm style default và màu xanh.
- Production smoke dùng MongoDB tạm: health 200, phục vụ client build, cookie Secure/HttpOnly, không expose source và .env.

## Chưa xác minh trên môi trường thật

- Cloudinary thật: cần API key và một lượt upload/read/delete ở tài khoản của chủ app.
- Hệ điều hành Android/iOS và Web Push thật: cần website HTTPS, VAPID credentials, thiết bị thật và quyền thông báo. Browser tests mô phỏng trạng thái push và dùng fake transport.
- Tốc độ/khả năng chịu tải production, máy chủ ngủ và thời điểm push phụ thuộc hạ tầng thực. Không hứa thông báo đúng giây.

Không dùng cơ sở dữ liệu hoặc dữ liệu cá nhân thật; chưa deploy hosting.

- Mobile QA cuối: 40 tổ hợp với chữ 100%/200% và 320/360/390/412/844-landscape; không tràn ngang/header overlap, hỗ trợ thao tác cảm ứng pen, highlighter, undo/redo, keyboard focus và resize viewport. Không có thiết bị vật lý.

- Shared API: 8/8 bộ kiểm thử backend đạt trên MongoDB tạm. Hai origin proxy, cookie độc lập, riêng DB/ảnh, backup, health và start production đã kiểm. Kiểm thử 20 tài khoản giả lập (10/app), song song 20 tạo + 20 sửa + 60 đọc; p95 local lần cuối tạo 185 ms, sửa 121 ms và đọc 360 ms. Hai truy vấn theo owner chỉ quét đúng 31 document/31 index key cho 31 kết quả. Đây là kiểm thử môi trường cloud nội bộ, không phải cam kết latency Render/Mongo Atlas thật.

- Performance stress 600 ghi chú tổng hợp trên Chromium mobile (cùng fixture và môi trường): initial render 600→120 card (60 ghim + 60 thường); DOM 18.712→3.548 (-81%); SVG stroke 2.400→40; ready 5,65 s→0,83 s; trung vị 6 lần nhập 562→50 ms. Tìm kiếm và mở rộng đủ 600 ID không trùng/thiếu, không overflow, một autosave PATCH thay vì ba. Đây là benchmark stress local, không phải phần trăm tăng tốc mọi thiết bị; 19/19 test client và regression các thao tác thông thường đạt.
