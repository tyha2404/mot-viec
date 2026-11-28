# Một Việc

App desktop cho macOS và Ubuntu, giúp người ADHD tập trung vào **một việc tại một thời điểm**.
Tauri 2 (Rust) + React.

## Cài đặt

Mở Terminal và chạy cùng một lệnh trên cả hai hệ điều hành:

```sh
curl -fsSL https://raw.githubusercontent.com/tyha2404/mot-viec/HEAD/scripts/install.sh | bash
```

Lệnh này tải bản mới nhất từ GitHub Releases rồi cài:

- **macOS** 11 trở lên (Apple Silicon và Intel): vào `/Applications` (hoặc `~/Applications` nếu không có
  quyền ghi). Mở **Một Việc** bằng Launchpad hoặc Spotlight.
- **Ubuntu 22.04 trở lên / Debian** (x86_64): cài gói `.deb` qua `apt`, nên sẽ hỏi mật khẩu `sudo`. Mở
  **Một Việc** từ danh sách ứng dụng, hoặc chạy `mot-viec`.

Tuỳ chọn:

```sh
curl -fsSL .../install.sh | bash -s -- --version 0.2.0   # cài đúng một phiên bản
curl -fsSL .../install.sh | bash -s -- --force           # cài lại dù đã là bản mới nhất
```

Nếu chưa có bản build sẵn cho máy (chưa có bản phát hành nào, hoặc Ubuntu chạy ARM), script tự build từ
mã nguồn. Cần Node.js 20+, cùng Xcode Command Line Tools trên macOS. Rust và các gói hệ thống cần cho
Ubuntu được cài tự động.

Những thứ cài thêm khi cần:

- **AI chia nhỏ việc** cần [Claude Code](https://claude.ai/code) đã đăng nhập:
  `curl -fsSL https://claude.ai/install.sh | bash`. App không cần API key riêng.
- **Chặn trang web**: bật trong Cài đặt rồi bấm **Cài bộ chặn**. Máy hỏi mật khẩu quản trị một lần
  (trên Ubuntu qua hộp thoại của polkit).

### Khác biệt trên Ubuntu

- Đồng hồ đếm ngược và menu nằm ở biểu tượng trên thanh trên cùng. Ubuntu có sẵn phần mở rộng
  AppIndicator. Trên GNOME thuần, cần cài
  [AppIndicator Support](https://extensions.gnome.org/extension/615/appindicator-support/), không thì
  đóng cửa sổ chính xong sẽ không mở lại được.
- **Ẩn app gây xao nhãng** chỉ có trên macOS. Chặn trang web vẫn chạy bình thường.
- Phím ghi nhanh toàn cục (⌥⇧Space, tức Alt+Shift+Space) chỉ chạy ở phiên đăng nhập **Xorg**. Ở phiên
  Wayland (mặc định của Ubuntu), dùng mục **Ghi nhanh ý nghĩ…** trên biểu tượng ở thanh trên cùng.
- App tự chạy qua XWayland để khung nổi luôn nằm trên và nhớ được vị trí. Muốn chạy Wayland thuần thì
  đặt `GDK_BACKEND=wayland` trước khi mở app.

## Cập nhật

App tự kiểm tra bản mới lúc mở và sau mỗi 6 giờ. Khi có bản mới:

- Một thông báo nhỏ hiện ở cuối cửa sổ (mỗi phiên bản một lần). Bấm **Cập nhật** để mở hộp thoại cập
  nhật, có phần "Có gì mới" và nút **Cập nhật và mở lại**.
- Thanh bên trái có ô **Có bản X.Y.Z** cho tới khi bạn cập nhật. Bấm vào ô này cũng mở hộp thoại đó.

App tải bản mới, kiểm tra chữ ký rồi tự mở lại. Việc, điểm và cài đặt vẫn giữ nguyên.

Muốn tự kiểm tra: **Cài đặt → Phiên bản → Kiểm tra cập nhật**. Mục này cho biết đang là bản nào, lần kiểm
tra gần nhất, và có nút **Cập nhật lên X.Y.Z** khi có bản mới.

Nếu app không tự cài được (mất mạng giữa chừng, bản phát hành chưa được ký), app vẫn hỏi GitHub để biết có
bản mới. Khi đó ô ở thanh bên ghi "Xem cách cập nhật" và mở Cài đặt, nơi có lệnh cài để chép.

Trong lúc đang tập trung, app không cho cập nhật để khỏi cắt ngang phiên. Xong phiên rồi hãy bấm.
Trên Ubuntu, máy hỏi mật khẩu quản trị khi cài gói mới.

Cách khác: chạy lại lệnh cài ở trên. Script nhận ra bản đang cài và chỉ tải khi có bản mới hơn.

## Gỡ cài đặt

```sh
curl -fsSL https://raw.githubusercontent.com/tyha2404/mot-viec/HEAD/scripts/install.sh | bash -s -- --uninstall
```

Dữ liệu (SQLite, `mot-viec.db`) vẫn được giữ, xoá tay nếu muốn: trên macOS ở
`~/Library/Application Support/app.mot-viec.desktop/`, trên Ubuntu ở `~/.local/share/app.mot-viec.desktop/`. Gỡ bộ chặn trang web trong **Cài đặt → Tuỳ chọn khác → Gỡ bộ chặn**, hoặc bằng tay:

```sh
sudo /usr/local/libexec/mot-viec-hosts off
sudo rm /etc/sudoers.d/mot-viec /usr/local/libexec/mot-viec-hosts
```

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

## Phát triển

Cần Node.js 20+ và Rust stable (rustup). Trên macOS cần thêm Xcode Command Line Tools
(`xcode-select --install`). Trên Ubuntu cần các gói build của Tauri:

```sh
sudo apt install -y build-essential pkg-config curl wget file libxdo-dev libssl-dev \
  libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev libdbus-1-dev
```

```sh
npm install
npm run tauri dev                       # chạy app khi phát triển
npm run mock                            # xem UI trong trình duyệt: http://localhost:1430/?page=now&focus=1
npm run build                           # kiểm tra kiểu TypeScript và build frontend
npm run tauri build -- --bundles app    # macOS: src-tauri/target/release/bundle/macos/Một Việc.app
npm run tauri build -- --bundles deb    # Ubuntu: src-tauri/target/release/bundle/deb/*.deb
./scripts/install.sh                    # build từ thư mục source rồi cài vào máy
npm run icons                           # vẽ lại icon từ scripts/make-icon.mjs
cd src-tauri && cargo test              # test Rust
cargo test real_breakdown -- --ignored  # gọi Claude thật (tốn quota)
```

Các cờ của mock: `page=now|tasks|thoughts|review|settings`, `focus=1`, `over=1`,
`break=1`, `empty=1`, `bad=1`, `mini=1` (phiên đang chạy nhưng màn tập trung đã thu nhỏ), `noplan=1` (chưa lên kế hoạch hôm nay), `sel=<id>` (chọn sẵn một việc ở trang Việc), `update=1` (giả lập có bản mới 0.2.0), `update=manual` (có bản mới nhưng app không tự cài được), `linux=1` (giao diện như trên Ubuntu).

## Phát hành bản mới

### Chuẩn bị một lần

1. Repo GitHub `tyha2404/mot-viec` phải **public**: app và script cài tải bản phát hành mà không đăng nhập.
   Dùng repo khác thì sửa `endpoints` trong `src-tauri/tauri.conf.json` và `REPO` trong `scripts/install.sh`.
2. Khoá ký cập nhật nằm ở `~/.tauri/mot-viec.key` (không đặt mật khẩu), khoá công khai đã có trong
   `src-tauri/tauri.conf.json` (`plugins.updater.pubkey`). Thêm nội dung file khoá bí mật vào
   **Settings → Secrets and variables → Actions** của repo với tên `TAURI_SIGNING_PRIVATE_KEY`.
   Nếu sau này tạo khoá có mật khẩu, thêm cả `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.

Giữ bản sao an toàn của `~/.tauri/mot-viec.key`. Mất khoá này thì các bản đã cài không tự cập nhật
được nữa: phải tạo khoá mới, đổi `pubkey`, và người dùng cài lại một lần bằng lệnh cài.

### Mỗi lần phát hành

Commit hết thay đổi, rồi:

```sh
./scripts/release.sh 0.2.0
git push --follow-tags
```

Muốn có mục **Có gì mới** (hiện trong Cài đặt của app và trên GitHub Release), viết ghi chú vào một file
ngoài repo, mỗi dòng một ý, rồi chạy `NOTES_FILE=/tmp/ghi-chu.md ./scripts/release.sh 0.2.0`.

`release.sh` đổi phiên bản trong `package.json`, `src-tauri/tauri.conf.json` và `src-tauri/Cargo.toml`,
commit rồi tạo tag `v0.2.0`. Push tag sẽ chạy [release.yml](.github/workflows/release.yml): chạy test,
build bản macOS universal (trên `macos-latest`) và bản Ubuntu (trên `ubuntu-22.04`, nên cài được trên
22.04 trở lên), ký file, rồi tạo GitHub Release gồm:

- `Mot-Viec_X.Y.Z_macos-universal.tar.gz`: app macOS.
- `mot-viec_X.Y.Z_amd64.deb`: gói Ubuntu/Debian.
- `latest.json`: phiên bản, ghi chú và chữ ký của cả hai gói. App đọc file này qua
  `releases/latest/download/latest.json`. Không có secret thì file này không được tạo, và app không
  tự cập nhật lên bản đó.
- `install.sh`.

Build bản universal trên máy mình: `./scripts/package-macos.sh` (ra `target/publish/`).
