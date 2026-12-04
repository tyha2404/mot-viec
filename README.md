# Một Việc

App tập trung tối giản cho người ADHD trên **macOS** và **Ubuntu/Linux**: mỗi lúc chỉ hiện **một việc** và **bước tiếp theo**, đếm giờ bằng đĩa thời gian co dần, không phạt khi quá giờ hay bỏ dở.

[![GitHub Release](https://img.shields.io/github/v/release/tyha2404/mot-viec?label=Release)](https://github.com/tyha2404/mot-viec/releases/latest)
[![Platform](https://img.shields.io/badge/platform-macOS%20%7C%20Linux-blue)](#cài-đặt)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](#giấy-phép)

![Trang Bây giờ: một việc, bước tiếp theo và đĩa thời gian](docs/images/now.png)

## Tính năng chính

- **Một việc mỗi lúc** — Giấu bớt danh sách dài, chỉ hiện việc đang làm, bước tiếp theo và nút bắt đầu.
- **Đĩa thời gian co dần** — Thang tối thiểu 60 phút để một phiên 10–15 phút trông nhẹ và dễ bắt đầu.
- **Không cắt ngang** — Hết giờ chỉ phát âm báo nhẹ (tắt được) và nhắc nhẹ, đang vào guồng cứ làm tiếp.
- **Khung nổi & Toàn cửa sổ** — Bắt đầu phiên, cửa sổ chính ẩn đi để nhường chỗ cho khung nổi gọn nhẹ (hoặc màn tập trung toàn cửa sổ).
- **Chia nhỏ việc bằng AI** — Tự tách việc lớn thành các bước nhỏ qua [Claude Code](https://claude.ai/code), không cần API key.
- **Ghi nhanh ý nghĩ** — Bấm phím tắt ở bất kỳ app nào để ghi lại ý vừa nảy ra rồi quay về việc ngay.
- **Chặn xao nhãng** — Chặn trang web trong lúc tập trung (và tự ẩn app gây xao nhãng trên macOS).
- **Nhìn lại không áp lực** — Điểm, chuỗi ngày và mục tiêu *Hôm nay khó khăn* (hạ xuống 1 phiên 10 phút).
- **Riêng tư hoàn toàn** — Dữ liệu lưu cục bộ bằng SQLite trên máy bạn, giao diện Times New Roman trên nền giấy dịu mắt, hỗ trợ sáng/tối theo hệ thống.

## Cài đặt

### Cách 1: Tải trực tiếp (khuyên dùng)

Tải bản cài đặt mới nhất tại [**GitHub Releases**](https://github.com/tyha2404/mot-viec/releases/latest):

| Hệ điều hành | File tải về | Cách cài |
| --- | --- | --- |
| **macOS** (Apple Silicon & Intel) | `Mot-Viec_*_universal.dmg` | Mở `.dmg`, kéo **Một Việc** vào **Applications** |
| **Ubuntu / Debian** (`x86_64`) | `mot-viec_*_amd64.deb` | `sudo apt install ./mot-viec_*_amd64.deb` |
| **Linux khác** (`x86_64`) | `Mot-Viec_*_amd64.AppImage` | `chmod +x Mot-Viec_*_amd64.AppImage` rồi mở |

> **Lưu ý trên macOS:** Nếu macOS báo ứng dụng chưa được ký khi mở lần đầu, chạy lệnh sau trong Terminal:
> ```sh
> xattr -cr "/Applications/Một Việc.app"
> ```

### Cách 2: Cài nhanh qua Terminal

Hỗ trợ tự tải bản build sẵn cho **macOS** và **Linux** (Ubuntu/Debian cài gói `.deb`, distro khác tải `.AppImage` vào `~/.local/bin/mot-viec`):

```sh
curl -fsSL https://raw.githubusercontent.com/tyha2404/mot-viec/HEAD/scripts/install.sh | bash
```

### Tuỳ chọn: AI chia nhỏ việc

Cài và đăng nhập [Claude Code](https://claude.ai/code) (không cần cấu hình API key):

```sh
curl -fsSL https://claude.ai/install.sh | bash
```

## Giao diện & Cách dùng

### 1. Chọn việc & Chia thành bước nhỏ

Mở app và chọn một việc cho hôm nay. Trong trang **Việc**, bạn có thể chia việc theo **Hôm nay**, **Để sau**, **Lặp lại**, **Đã xong gần đây**, thêm từng bước nhỏ hoặc bấm **Chia nhỏ bằng AI** / **Chia lại**.

![Trang Việc: việc lớn chia thành các bước](docs/images/tasks.png)

### 2. Tập trung với Khung nổi

Chọn mốc phút (10, 15, 25, 45 — tuỳ chỉnh được), kéo quanh đĩa hoặc bấm trực tiếp vào số phút rồi nhấn **Bắt đầu tập trung** (<kbd>Space</kbd>). Khung nổi nằm gọn trên mọi cửa sổ, tự thu nhỏ khi không rê chuột vào.

![Khung nổi: giờ còn lại, bước đang làm và các nút Xong bước, Tạm dừng, Mở app](docs/images/pill.png)

Nếu muốn tập trung toàn màn hình, bật **Dùng màn tập trung toàn cửa sổ thay cho khung nổi** trong **Cài đặt** (hoặc chuyển nhanh từ nút trên giao diện).

### 3. Nghỉ ngơi & Ghi nhanh ý nghĩ

- **Nghỉ ngơi:** Khi dừng hoặc hết phiên, app gợi ý nghỉ ngắn với nhịp hít thở nhẹ nhàng và nhắc bạn sẽ quay lại bước nào.
- **Ghi nhanh ý nghĩ:** Bấm <kbd>⌥</kbd> <kbd>⇧</kbd> <kbd>Space</kbd> (hoặc <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>Space</kbd> trên Linux) ở bất kỳ đâu để ghi nhanh một dòng rồi quay lại làm việc. Cuối ngày mở trang **Ý nghĩ** để chuyển thành việc hoặc bỏ qua.

![Ô ghi nhanh ý nghĩ](docs/images/capture.png)

### 4. Nhìn lại & Chặn xao nhãng

- **Nhìn lại:** Ghi nhận những việc đã xong trong ngày và biểu đồ tập trung 7 ngày qua.
- **Chặn xao nhãng:** Cấu hình danh sách trang web cần chặn (và app cần ẩn trên macOS) trong **Cài đặt** trong lúc tập trung.
- **Giao diện tối:** Tự động chuyển theo chế độ sáng/tối của hệ thống.

## Phím tắt

| Phím | Phạm vi | Tác dụng |
| --- | --- | --- |
| <kbd>⌥</kbd> <kbd>⇧</kbd> <kbd>Space</kbd> | Toàn hệ thống | Mở ô ghi nhanh ý nghĩ (đổi được trong Cài đặt) |
| <kbd>Space</kbd> | Trang Bây giờ | Bắt đầu tập trung |
| <kbd>←</kbd> <kbd>→</kbd> <kbd>↑</kbd> <kbd>↓</kbd> | Đĩa thời gian | Bớt hoặc thêm phút |
| <kbd>Space</kbd> | Màn tập trung | Tạm dừng / Tiếp tục |
| <kbd>Enter</kbd> | Màn tập trung | Xong bước này |

## Lưu ý trên Linux

- **Biểu tượng thanh trên cùng:** Ubuntu đã có sẵn AppIndicator. Nếu dùng GNOME thuần, cài thêm [AppIndicator Support](https://extensions.gnome.org/extension/615/appindicator-support/) để mở lại cửa sổ chính khi đã thu nhỏ.
- **Phím tắt toàn hệ thống:** Chạy trên phiên **Xorg**. Nếu đang dùng **Wayland**, dùng mục **Ghi nhanh ý nghĩ…** từ menu trên thanh trên cùng.
- **Khung nổi:** Mặc định chạy qua XWayland để khung nổi luôn nằm trên và nhớ vị trí. Có thể đặt `GDK_BACKEND=wayland` nếu muốn chạy Wayland thuần.

## Cập nhật & Gỡ cài đặt

- **Cập nhật:** App tự kiểm tra bản mới (hoặc kiểm tra thủ công trong **Cài đặt → Phiên bản**).
- **Gỡ cài đặt:** Mở **Cài đặt → Tuỳ chọn khác → Gỡ cài đặt → Gỡ Một Việc…** để gỡ sạch app (tuỳ chọn giữ hoặc xoá dữ liệu và bộ chặn), hoặc chạy:
  ```sh
  curl -fsSL https://raw.githubusercontent.com/tyha2404/mot-viec/HEAD/scripts/install.sh | bash -s -- --uninstall
  ```

## Dữ liệu & Quyền riêng tư

- Dữ liệu lưu hoàn toàn trên máy tại `~/Library/Application Support/app.mot-viec.desktop/` (macOS) hoặc `~/.local/share/app.mot-viec.desktop/` (Linux).
- Khi dùng **Chia nhỏ bằng AI**, chỉ tên việc được gửi tới Claude Code trên máy bạn.
- Bộ chặn trang web chỉ sửa một khối có đánh dấu riêng trong `/etc/hosts` trong lúc phiên tập trung đang chạy.

## Phát triển từ mã nguồn

Yêu cầu: **Node.js 20+**, **Rust** và các thư viện hệ thống của [Tauri 2](https://v2.tauri.app/start/prerequisites/).

```sh
git clone https://github.com/tyha2404/mot-viec.git
cd mot-viec
npm install
npm run tauri dev   # Chạy app đầy đủ (Rust + React)
npm run mock        # Chạy nhanh giao diện trên trình duyệt (không cần Rust)
```

Xem chi tiết kiến trúc, test và quy trình phát hành tại [docs/development.md](docs/development.md).

## Giấy phép

MIT.
