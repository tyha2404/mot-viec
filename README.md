# Một Việc

App desktop macOS giúp người ADHD tập trung vào **một việc tại một thời điểm**.
Tauri 2 (Rust) + React. Dữ liệu nằm trong SQLite ở
`~/Library/Application Support/app.mot-viec.desktop/mot-viec.db`.

## Tính năng

- **Bây giờ**: chỉ hiện một việc và bước tiếp theo, kèm đĩa thời gian co dần
  (thang tối thiểu 60 phút nên phiên 10 phút trông nhỏ, dễ bắt đầu).
  Hết giờ thì app nhắc nhẹ chứ không dừng phiên (hợp với lúc đang hyperfocus).
  Đồng hồ cũng hiện trên menu bar.
- **Khung nổi khi tập trung**: bấm Bắt đầu thì cửa sổ chính ẩn đi, một khung nhỏ luôn nằm trên mọi app
  hiện giờ còn lại, bước đang làm và nút Xong bước, Tạm dừng, Mở app. Mỗi màn hình có một khung (tắt được trong Cài đặt), kéo đi đâu cũng được, app nhớ vị trí theo từng màn hình.
  Menu bar cũng có mục Xong bước này và Tạm dừng. Màn toàn cửa sổ dùng cho lúc nghỉ (có hướng dẫn hít thở),
  hoặc bật trong Cài đặt nếu bạn học bằng sách giấy.
- **Việc**: việc lớn chia thành các bước, sửa và sắp xếp lại được.
  **AI chia nhỏ việc** gọi `claude -p` (Claude Code đã đăng nhập, không cần API key,
  không cấp tool nào cho Claude).
- **Ý nghĩ**: phím tắt toàn cục (mặc định ⌥⇧Space) mở một ô nhỏ để ghi nhanh
  ý vừa nảy ra, rồi quay lại việc.
- **Chặn xao nhãng** khi đang tập trung:
  - Trang web: helper `src-tauri/resources/mot-viec-hosts`, cài một lần vào
    `/usr/local/libexec` cùng một quy tắc sudoers chỉ cho phép đúng helper này.
    Helper chỉ ghi đè khối có đánh dấu trong `/etc/hosts`.
  - App: các app trong danh sách bị ẩn đi mỗi 2 giây.
- **Phần thưởng**: +1 điểm cho mỗi phút tập trung, +10 mỗi bước, +25 mỗi việc;
  có chuỗi ngày liên tiếp và hiệu ứng khi xong việc.
  **Nhìn lại** chỉ liệt kê những gì đã làm được.
- **Hôm nay khó khăn**: hạ mục tiêu xuống 1 phiên, mỗi phiên 10 phút.

## Lệnh

```sh
npm install
npm run tauri dev                       # chạy app khi phát triển
npm run mock                            # xem UI trong trình duyệt: http://localhost:1430/?page=now&focus=1
npm run tauri build -- --bundles app    # đóng gói src-tauri/target/release/bundle/macos/Một Việc.app
npm run icons                           # vẽ lại icon từ scripts/make-icon.mjs
cd src-tauri && cargo test              # test Rust
cargo test real_breakdown -- --ignored  # gọi Claude thật (tốn quota)
```

Các cờ của mock: `page=now|tasks|thoughts|review|settings`, `focus=1`, `over=1`,
`break=1`, `empty=1`, `bad=1`, `mini=1` (phiên đang chạy nhưng màn tập trung đã thu nhỏ), `noplan=1` (chưa lên kế hoạch hôm nay), `sel=<id>` (chọn sẵn một việc ở trang Việc).

## Gỡ bộ chặn web bằng tay

```sh
sudo /usr/local/libexec/mot-viec-hosts off
sudo rm /etc/sudoers.d/mot-viec /usr/local/libexec/mot-viec-hosts
```
