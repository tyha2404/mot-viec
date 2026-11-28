# Phát triển Một Việc

Dành cho người chạy từ mã nguồn, đóng góp hoặc phát hành app. Người dùng chỉ cần
[hướng dẫn cài đặt và sử dụng](../README.md). Ghi chú cho agent nằm trong [AGENTS.md](../AGENTS.md).

## Chuẩn bị môi trường

Cần Node.js 20+ (CI dùng 22) và Rust stable qua rustup.

- **macOS:** `xcode-select --install`.
- **Ubuntu:** các gói build của Tauri:

  ```sh
  sudo apt install -y build-essential pkg-config curl wget file libxdo-dev libssl-dev \
    libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev libdbus-1-dev
  ```

## Lệnh thường dùng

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

`cargo build` một mình tạo ra binary đọc giao diện từ dev server. Muốn có app chạy độc lập thì dùng
`npm run tauri build`.

### Chế độ mock

`npm run mock` chạy giao diện trong trình duyệt với một backend giả trong `src/mock.ts`, không cần Rust.
Các cờ trên URL:

| Cờ | Ý nghĩa |
| --- | --- |
| `page=now\|tasks\|thoughts\|review\|settings` | Mở sẵn một trang |
| `focus=1`, `over=1`, `break=1` | Đang tập trung, đang làm quá giờ, đang nghỉ |
| `mini=1` | Phiên đang chạy nhưng màn tập trung đã thu nhỏ |
| `empty=1`, `noplan=1` | Chưa có dữ liệu; chưa lên kế hoạch hôm nay |
| `bad=1` | Đang bật "Hôm nay khó khăn" |
| `sel=<id>` | Chọn sẵn một việc ở trang Việc |
| `update=1`, `update=manual` | Có bản mới; có bản mới nhưng app không tự cài được |
| `linux=1` | Giao diện như trên Ubuntu |

Thêm `#pill` hoặc `#capture` vào URL để xem khung nổi hoặc ô ghi nhanh.

### Kiểm tra bản Ubuntu trên máy Mac

Build trong container `ubuntu:22.04` có các gói ở trên cùng Node và Rust, rồi chạy
`npx tauri build --bundles deb` và cài thử bằng `apt install ./src-tauri/target/release/bundle/deb/*.deb`.
Đừng mount `node_modules` của máy Mac vào container, vì một số gói có binary riêng cho từng hệ điều hành.

## Dữ liệu và quyền

- Dữ liệu: SQLite `mot-viec.db` trong thư mục dữ liệu của app
  (`~/Library/Application Support/app.mot-viec.desktop/` hoặc `~/.local/share/app.mot-viec.desktop/`).
- Bộ chặn trang web: helper `src-tauri/resources/mot-viec-hosts`, cài vào `/usr/local/libexec` cùng một
  quy tắc trong `/etc/sudoers.d/mot-viec` chỉ cho người dùng hiện tại chạy đúng helper này, không cần mật
  khẩu. Helper chỉ ghi đè khối có đánh dấu trong `/etc/hosts`. Vì nó chạy với quyền root, giữ phần kiểm tra
  tên miền chặt chẽ, và giữ `settings::valid_host` khớp với nó.
- AI chia nhỏ việc gọi `claude -p` với `--tools ""` và `--strict-mcp-config`: Claude không có công cụ nào,
  chỉ trả về chữ.

## Phát hành

### Chuẩn bị một lần

1. Repo GitHub `tyha2404/mot-viec` phải **public**: app và script cài tải bản phát hành mà không đăng nhập.
   Dùng repo khác thì sửa `endpoints` trong `src-tauri/tauri.conf.json` và `REPO` trong `scripts/install.sh`.
2. Khoá ký cập nhật nằm ở `~/.tauri/mot-viec.key` (không đặt mật khẩu), khoá công khai đã có trong
   `src-tauri/tauri.conf.json` (`plugins.updater.pubkey`). Thêm nội dung file khoá bí mật vào
   **Settings → Secrets and variables → Actions** của repo với tên `TAURI_SIGNING_PRIVATE_KEY`.
   Nếu sau này tạo khoá có mật khẩu, thêm cả `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.

Giữ bản sao an toàn của `~/.tauri/mot-viec.key`. Mất khoá này thì các bản đã cài không tự cập nhật được
nữa: phải tạo khoá mới, đổi `pubkey`, và người dùng cài lại một lần bằng lệnh cài.

### Mỗi lần phát hành

Commit hết thay đổi, rồi:

```sh
./scripts/release.sh 0.2.0
git push --follow-tags
```

Muốn có mục **Có gì mới** (hiện trong hộp cập nhật của app và trên GitHub Release), viết ghi chú vào một
file ngoài repo, mỗi dòng một ý, rồi chạy `NOTES_FILE=/tmp/ghi-chu.md ./scripts/release.sh 0.2.0`.

`release.sh` đổi phiên bản trong `package.json`, `src-tauri/tauri.conf.json` và `src-tauri/Cargo.toml`,
commit rồi tạo tag `v0.2.0`. Push tag sẽ chạy [release.yml](../.github/workflows/release.yml): chạy test,
build bản macOS universal (trên `macos-latest`) và bản Ubuntu (trên `ubuntu-22.04`, nên cài được trên
22.04 trở lên), ký file, rồi tạo GitHub Release gồm:

- `Mot-Viec_X.Y.Z_macos-universal.tar.gz`: app macOS.
- `mot-viec_X.Y.Z_amd64.deb`: gói Ubuntu/Debian.
- `latest.json`: phiên bản, ghi chú và chữ ký của cả hai gói. App đọc file này qua
  `releases/latest/download/latest.json`. Không có secret thì file này không được tạo, và app không tự
  cập nhật lên bản đó.
- `install.sh`.

Build bản universal trên máy mình: `./scripts/package-macos.sh` (ra `target/publish/`).

### Cách app tự cập nhật

- `src/update.ts` kiểm tra lúc mở app, sau mỗi 6 giờ và khi bấm **Kiểm tra cập nhật**. Nó gọi lệnh Rust
  `check_update` (`src-tauri/src/update.rs`), lệnh này đọc `latest.json`. Nếu updater không chạy được, hook
  hỏi GitHub API `releases/latest` để vẫn biết có bản mới, và Cài đặt hiện lệnh cài để chép.
- `install_update` tải gói, kiểm tra chữ ký bằng `pubkey`, cài rồi khởi động lại app. Lệnh này từ chối khi
  đang có phiên tập trung.

### Ảnh trong README

Ảnh trong `docs/images/` được chụp từ chế độ mock ở cửa sổ 1060×720, tỉ lệ 2x. Khi giao diện đổi, chụp lại
cùng URL (ví dụ `?page=tasks`, `?page=now&break=1`, `?focus=1#pill`) để ảnh khớp với app.
