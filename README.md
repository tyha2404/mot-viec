# Một Việc

App tập trung cho người ADHD trên macOS và Ubuntu: mỗi lúc chỉ cho bạn thấy **một việc** và **bước tiếp
theo**, đếm giờ bằng một chiếc đĩa co dần, và không phạt khi bạn làm quá giờ hay bỏ dở.

![Trang Bây giờ: một việc, bước tiếp theo và đĩa thời gian](docs/images/now.png)

## Vì sao lại là một việc

Một danh sách dài hai mươi việc làm người ADHD đứng hình: chọn việc nào, bắt đầu từ đâu? Một Việc giấu phần
còn lại đi. Bạn chỉ thấy việc đang làm, chia thành những bước đủ nhỏ để bắt đầu ngay, cùng một phiên ngắn
10 hay 15 phút. Ý khác nảy ra giữa chừng thì ghi một dòng rồi quay lại. Cuối ngày, app chỉ cho bạn xem những
gì đã làm được.

## Tính năng

- **Một việc mỗi lúc.** Trang Bây giờ chỉ có việc chính, bước tiếp theo và nút bắt đầu.
- **Đĩa thời gian co dần.** Thang tối thiểu 60 phút, nên một phiên 10 phút trông nhỏ và dễ bắt đầu.
- **Không cắt ngang lúc đang vào guồng.** Hết giờ, app nhắc nhẹ rồi để bạn làm tiếp.
- **Khung nổi.** Bắt đầu tập trung thì cửa sổ chính ẩn đi. Một khung nhỏ luôn nằm trên mọi app, hiện giờ
  còn lại và bước đang làm.
- **Chia nhỏ việc bằng AI** qua Claude Code bạn đã đăng nhập. Không cần API key.
- **Ghi nhanh ý nghĩ** bằng một phím tắt ở bất kỳ app nào.
- **Chặn xao nhãng** trong lúc tập trung: chặn trang web, và trên macOS ẩn các app bạn chọn.
- **Điểm và chuỗi ngày** để có cảm giác tiến lên, cùng trang **Nhìn lại** chỉ ghi những gì đã xong.
- **Hôm nay khó khăn:** một công tắc hạ mục tiêu xuống 1 phiên 10 phút, cho những ngày mọi thứ đều nặng.
- Giao diện sáng và tối theo hệ thống. Dữ liệu nằm trên máy bạn.

## Cài đặt

Mở Terminal và chạy:

```sh
curl -fsSL https://raw.githubusercontent.com/tyha2404/mot-viec/HEAD/scripts/install.sh | bash
```

| Hệ điều hành | Yêu cầu | Cài vào |
| --- | --- | --- |
| macOS | 11 trở lên, Apple Silicon hoặc Intel | `/Applications` (hoặc `~/Applications`) |
| Ubuntu / Debian | 22.04 trở lên, x86_64 | Gói `.deb` qua `apt` (hỏi mật khẩu `sudo`) |

Sau đó mở **Một Việc** từ Launchpad, Spotlight hoặc danh sách ứng dụng. Nếu không có bản build sẵn cho máy
bạn, script tự build từ mã nguồn (cần Node.js 20+, và Xcode Command Line Tools trên macOS).

Muốn dùng **AI chia nhỏ việc**, cài và đăng nhập [Claude Code](https://claude.ai/code):

```sh
curl -fsSL https://claude.ai/install.sh | bash
```

## Cách dùng

### 1. Chọn việc cho hôm nay

Lần đầu mở app, trang **Bây giờ** hỏi "Làm gì tiếp?". Gõ một việc rồi bấm **Làm việc này**. Những việc khác
nằm ở trang **Việc**, chia thành **Hôm nay**, **Để sau** và **Lặp lại**. Việc lặp lại (uống thuốc, đọc sách…)
tự có mặt vào những ngày bạn chọn; bỏ lỡ thì thôi, không dồn lại.

### 2. Chia thành những bước nhỏ

Ở trang **Việc**, chọn một việc rồi thêm từng bước, kèm số phút nếu muốn. Bí quá thì bấm **Chia nhỏ bằng
AI**: Claude đề xuất vài bước, bước đầu chỉ mất vài phút. Chỉ tên việc được gửi đi.

![Trang Việc: việc lớn chia thành các bước](docs/images/tasks.png)

### 3. Bắt đầu tập trung

Chọn số phút (10, 15, 25, 45), hoặc kéo quanh đĩa để chỉnh. Bấm **Bắt đầu tập trung**, hoặc phím
<kbd>Space</kbd>. Cửa sổ chính ẩn đi và khung nổi hiện ra:

![Khung nổi: giờ còn lại, bước đang làm và các nút Xong bước, Tạm dừng, Mở app](docs/images/pill.png)

Mỗi phiên khung nằm ở góc phải trên màn hình, kéo đi đâu cũng được. Bấm ✓ khi xong một bước, khung chuyển sang
bước kế. Không muốn thấy khung thì bấm ✕ để ẩn tới phiên sau (hiện lại bằng **Ẩn hoặc hiện khung nổi** trên
thanh menu), hoặc tắt hẳn trong Cài đặt. Khi không dùng tới, khung gọn lại chỉ còn đồng hồ và giờ
đếm ngược; rê chuột vào thì tên việc và các nút trượt ra (tắt được trong Cài đặt). Biểu tượng trên thanh menu cũng có **Xong bước này** và **Tạm dừng**. Hết giờ, app gửi một lời nhắc
nhẹ; đang vào guồng thì cứ làm tiếp.

Học bằng sách giấy, hay muốn cả màn hình chỉ có đồng hồ? Bật **màn tập trung toàn cửa sổ** trong Cài đặt.

### 4. Nghỉ một chút

Dừng phiên thì app gợi ý nghỉ vài phút. Màn nghỉ có nhịp hít thở và nhắc bạn sẽ quay lại bước nào.

![Màn nghỉ với nhịp hít thở](docs/images/break.png)

### 5. Ghi nhanh ý vừa nảy ra

Đang làm mà nhớ ra phải mua quà sinh nhật? Bấm <kbd>⌥</kbd> <kbd>⇧</kbd> <kbd>Space</kbd>
(Alt+Shift+Space trên Ubuntu) ở bất kỳ app nào, gõ một dòng, <kbd>Enter</kbd>, rồi quay lại việc.

![Ô ghi nhanh ý nghĩ](docs/images/capture.png)

Lúc nghỉ hoặc cuối ngày, mở trang **Ý nghĩ** để biến ý thành việc, hoặc bỏ đi.

![Trang Ý nghĩ](docs/images/thoughts.png)

### 6. Nhìn lại

Trang **Nhìn lại** chỉ liệt kê những gì đã làm được hôm nay, cùng số phút tập trung trong 7 ngày qua.
Mỗi phút tập trung được +1 điểm, mỗi bước +10, mỗi việc +25.

![Trang Nhìn lại](docs/images/review.png)

### Chặn xao nhãng

Trong **Cài đặt → Chặn xao nhãng**, nhập các trang web muốn chặn (mỗi dòng một trang) rồi bấm **Cài bộ
chặn**. Máy hỏi mật khẩu quản trị một lần. Từ đó, các trang này chỉ bị chặn trong lúc tập trung, hết phiên
là mở lại. Trên macOS, bạn còn có thể chọn các app sẽ tự ẩn đi khi được mở trong lúc tập trung.

![Cài đặt phiên tập trung và chặn xao nhãng](docs/images/settings.png)

### Giao diện tối

App theo chế độ sáng hoặc tối của hệ thống.

![Trang Bây giờ ở giao diện tối](docs/images/now-dark.png)

## Phím tắt

| Phím | Ở đâu | Tác dụng |
| --- | --- | --- |
| <kbd>⌥</kbd> <kbd>⇧</kbd> <kbd>Space</kbd> | Mọi app | Ghi nhanh ý nghĩ (đổi được trong Cài đặt) |
| <kbd>Space</kbd> | Trang Bây giờ | Bắt đầu tập trung |
| <kbd>←</kbd> <kbd>→</kbd> <kbd>↑</kbd> <kbd>↓</kbd> | Đĩa thời gian | Bớt hoặc thêm phút |
| <kbd>Space</kbd> | Màn tập trung | Tạm dừng hoặc tiếp tục |
| <kbd>Enter</kbd> | Màn tập trung | Xong bước này |

## Cập nhật

App tự kiểm tra bản mới lúc mở và sau mỗi 6 giờ. Khi có bản mới, một thông báo nhỏ hiện lên và thanh bên có
ô **Có bản X.Y.Z**. Bấm vào đó để xem có gì mới, rồi bấm **Cập nhật và mở lại**. App tải bản mới, kiểm tra
chữ ký, cài rồi tự mở lại. Việc, điểm và cài đặt vẫn giữ nguyên.

![Hộp thoại cập nhật](docs/images/update.png)

Muốn tự kiểm tra: **Cài đặt → Phiên bản → Kiểm tra cập nhật**. Trong lúc đang tập trung, app không cập nhật
để khỏi cắt ngang phiên. Nếu app không tự cài được, chạy lại lệnh cài ở trên: script chỉ tải khi có bản mới
hơn.

## Trên Ubuntu

- Đồng hồ và menu nằm ở biểu tượng trên thanh trên cùng. Ubuntu có sẵn phần mở rộng AppIndicator. Trên GNOME
  thuần, cài [AppIndicator Support](https://extensions.gnome.org/extension/615/appindicator-support/),
  không thì đóng cửa sổ chính xong sẽ không mở lại được.
- Phím ghi nhanh toàn cục chỉ chạy ở phiên đăng nhập **Xorg**. Ở phiên Wayland (mặc định), dùng mục
  **Ghi nhanh ý nghĩ…** trên biểu tượng ở thanh trên cùng.
- Ẩn app gây xao nhãng chỉ có trên macOS. Chặn trang web vẫn chạy bình thường.
- App chạy qua XWayland để khung nổi luôn nằm trên và đặt được vị trí. Muốn chạy Wayland thuần thì đặt
  `GDK_BACKEND=wayland` trước khi mở app.

## Dữ liệu và quyền riêng tư

- Việc, ý nghĩ, điểm và cài đặt nằm trong một file SQLite trên máy bạn:
  `~/Library/Application Support/app.mot-viec.desktop/` (macOS) hoặc `~/.local/share/app.mot-viec.desktop/`
  (Ubuntu). App không có tài khoản và không gửi dữ liệu đi đâu.
- Khi bạn bấm **Chia nhỏ bằng AI**, chỉ tên việc được gửi tới Claude qua Claude Code trên máy. Claude không
  được cấp công cụ nào, chỉ trả về danh sách bước.
- Bộ chặn trang web chỉ sửa một khối có đánh dấu riêng trong `/etc/hosts`, và chỉ trong lúc tập trung.

## Gỡ cài đặt

```sh
curl -fsSL https://raw.githubusercontent.com/tyha2404/mot-viec/HEAD/scripts/install.sh | bash -s -- --uninstall
```

Dữ liệu vẫn được giữ ở thư mục nói trên, xoá tay nếu muốn. Gỡ bộ chặn trang web trong **Cài đặt → Tuỳ chọn
khác → Gỡ bộ chặn**, hoặc bằng tay:

```sh
sudo /usr/local/libexec/mot-viec-hosts off
sudo rm /etc/sudoers.d/mot-viec /usr/local/libexec/mot-viec-hosts
```

## Phát triển

Một Việc dùng [Tauri 2](https://tauri.app) (Rust) và React. Cách chạy từ mã nguồn, chế độ mock, test và
phát hành bản mới nằm trong [docs/development.md](docs/development.md).

## Giấy phép

MIT.
