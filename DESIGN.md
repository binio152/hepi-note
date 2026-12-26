# Hepi Note · Design direction

## Sản phẩm và nguyên tắc

Hepi Note là sổ tay cá nhân, ưu tiên ghi điều muốn nhớ và tìm lại nhanh. Giao diện **mobile-first**, desktop dùng được nhưng không là điểm tập trung. Note và journal là hai sản phẩm riêng; không thêm mạng xã hội, countdown, tích hợp đăng nhập bắt buộc hay gamification.

- Tác vụ chính: tạo note một chạm, văn bản/checklist/nét vẽ; chỉnh sửa tự lưu, đóng rồi trở về danh sách. Không ép chọn bộ/nhãn.
- Nhóm điều hướng: ghi chú, nhắc việc, lưu trữ, thùng rác; label chips truy cập nhanh khi cần. Icon vector có accessible label; nhãn khi dễ nhầm.
- Màu sắc và trạng thái: token chung; badge, lỗi, sync chỉ khi có ích. Loading skeleton gọn, không làm giật bố cục. Không tự ghi đè khi xung đột revision.
- Trải nghiệm 320/360/390/412px trước, safe area và bàn phím, vùng chạm 44px+, dark mode, 200% text khi khả thi và focus keyboard. Desktop nhất quán.

## Ngôn ngữ hình ảnh

4 style toàn app chốt: Sketch Atelier (nét chì/sổ tay), Washi Desk (giấy nhiều lớp và tape nhẹ), Bento Studio (module gọn), Origami Fold (góc giấy gấp). Mỗi style khác cấu trúc/bo viền/nhịp, không chỉ đổi màu. Palette mặc định theo style hoặc preset/custom RGB, tối đa bốn màu tự lưu; logo sổ+bút với dấu H Hepi theo accent. Static PWA icon xanh Hepi. Giấy note có 10 kiểu và màu/pin riêng, không bị đổi khi đổi app style. Hình concept không phải tài nguyên runtime.

Quy trình tinh chỉnh theo ba nguồn UI được chọn trong thiết kế: tạo cá tính theo brief (Taste Skill), ưu tiên chức năng và tinh gọn (Impeccable), kiểm tra responsive, tương phản, trạng thái và vùng chạm (UI UX Pro Max). Không nhúng code skill bên thứ ba vào sản phẩm.
