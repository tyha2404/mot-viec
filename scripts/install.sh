#!/usr/bin/env bash
# Cài hoặc cập nhật Một Việc trên macOS hoặc Ubuntu/Debian.
#
# Không cần clone source (bản build sẵn từ GitHub Releases):
#   curl -fsSL https://raw.githubusercontent.com/tyha2404/mot-viec/HEAD/scripts/install.sh | bash
#   ... | bash -s -- --version 0.2.0
#   ... | bash -s -- --uninstall
#
# Từ thư mục source:
#   ./scripts/install.sh               build từ source rồi cài
#   ./scripts/install.sh --prebuilt    tải bản build sẵn thay vì build
#
# Tuỳ chọn khác: --force (cài lại dù đã là bản mới nhất), --help.
# Bản fork: đặt MOTVIEC_REPO=<chủ>/<repo> để tải từ repo GitHub khác.
#
# Viết cho bash 3.2 (bash mặc định của macOS): không dùng tính năng bash 4.
set -euo pipefail

REPO="${MOTVIEC_REPO:-tyha2404/mot-viec}"
APP_NAME="Một Việc"
APP_ID="app.mot-viec.desktop"
PACKAGE="mot-viec"
OS="$(uname -s)"

info() { printf '\033[1;34m==>\033[0m \033[1m%s\033[0m\n' "$*"; }
note() { printf '    %s\n' "$*"; }
warn() { printf '\033[33m%s\033[0m\n' "$*" >&2; }
die() { printf '\033[31mLỗi:\033[0m %s\n' "$*" >&2; exit 1; }

usage() {
  cat <<'USAGE'
Cài hoặc cập nhật Một Việc (macOS, Ubuntu/Debian).

  --version X.Y.Z   cài đúng phiên bản này (mặc định: bản mới nhất)
  --force           cài lại dù đã là bản mới nhất
  --uninstall       gỡ app (giữ dữ liệu)
  --prebuilt        trong thư mục source: tải bản build sẵn thay vì build
  --from-source     luôn build từ mã nguồn

Bản fork: đặt MOTVIEC_REPO=<chủ>/<repo>.
USAGE
}

case "$OS" in Darwin|Linux) ;; *) die "Chưa hỗ trợ $OS (chỉ macOS và Ubuntu/Debian)." ;; esac

ACTION=install
SOURCE=auto         # auto | prebuilt | source
WANT_VERSION=""
FORCE=0
while [ $# -gt 0 ]; do
  case "$1" in
    --uninstall) ACTION=uninstall ;;
    --prebuilt) SOURCE=prebuilt ;;
    --from-source) SOURCE=source ;;
    --version) [ $# -ge 2 ] || die "--version cần một số phiên bản, ví dụ 0.2.0"; WANT_VERSION="${2#v}"; shift ;;
    --version=*) WANT_VERSION="${1#--version=}"; WANT_VERSION="${WANT_VERSION#v}" ;;
    --force) FORCE=1 ;;
    -h|--help) usage; exit 0 ;;
    *) die "Tham số không hợp lệ: $1 (xem --help)" ;;
  esac
  shift
done

# Chạy từ thư mục source khi file script nằm trong repo; chạy qua
# `curl | bash` thì BASH_SOURCE rỗng.
SRC_DIR=""
script_path="${BASH_SOURCE[0]:-}"
if [ -n "$script_path" ] && [ -f "$script_path" ]; then
  candidate="$(cd "$(dirname "$script_path")/.." && pwd)"
  [ -f "$candidate/src-tauri/tauri.conf.json" ] && SRC_DIR="$candidate"
fi
if [ "$SOURCE" = auto ]; then
  if [ -n "$SRC_DIR" ]; then SOURCE=source; else SOURCE=prebuilt; fi
fi

# --- Nơi cài ------------------------------------------------------------------

app_dir() {
  if [ -w /Applications ]; then echo /Applications; else mkdir -p "$HOME/Applications" && echo "$HOME/Applications"; fi
}

installed_app() {
  local dir
  for dir in /Applications "$HOME/Applications"; do
    [ -d "$dir/$APP_NAME.app" ] && { echo "$dir/$APP_NAME.app"; return 0; }
  done
  return 1
}

installed_version() {
  if [ "$OS" = Linux ]; then
    if command -v dpkg-query >/dev/null 2>&1; then
      dpkg-query -W -f='${Version}' "$PACKAGE" 2>/dev/null
    fi
    return
  fi
  local app
  app="$(installed_app)" || return 1
  defaults read "$app/Contents/Info" CFBundleShortVersionString 2>/dev/null
}

quit_app() {
  if [ "$OS" = Linux ]; then
    pkill -x "$PACKAGE" 2>/dev/null || true
  else
    osascript -e "quit app id \"$APP_ID\"" >/dev/null 2>&1 || true
  fi
}

uninstall() {
  local app
  if [ "$OS" = Linux ]; then
    if command -v dpkg >/dev/null 2>&1 && dpkg -s "$PACKAGE" >/dev/null 2>&1; then
      quit_app
      sudo apt-get remove -y "$PACKAGE" && info "Đã gỡ gói $PACKAGE"
    elif [ -e "$HOME/.local/bin/$PACKAGE" ]; then
      quit_app
      rm -f "$HOME/.local/bin/$PACKAGE"
      info "Đã gỡ $HOME/.local/bin/$PACKAGE"
    else
      note "Chưa thấy $APP_NAME được cài."
    fi
  elif app="$(installed_app)"; then
    quit_app
    rm -rf "$app"
    info "Đã gỡ $app"
  else
    note "Không thấy $APP_NAME.app trong /Applications hay ~/Applications."
  fi
  echo "Dữ liệu (việc, điểm, cài đặt) vẫn được giữ, xoá tay nếu muốn:"
  if [ "$OS" = Linux ]; then note "~/.local/share/$APP_ID"; else note "~/Library/Application Support/$APP_ID"; fi
  if [ -e /usr/local/libexec/mot-viec-hosts ]; then
    echo "Bộ chặn trang web vẫn còn, gỡ bằng:"
    note "sudo /usr/local/libexec/mot-viec-hosts off"
    note "sudo rm /etc/sudoers.d/mot-viec /usr/local/libexec/mot-viec-hosts"
  fi
}

install_bundle() {
  local app="$1" dest
  dest="$(app_dir)"
  quit_app
  rm -rf "$dest/$APP_NAME.app"
  ditto "$app" "$dest/$APP_NAME.app"
  xattr -dr com.apple.quarantine "$dest/$APP_NAME.app" 2>/dev/null || true
  info "Đã cài $dest/$APP_NAME.app"
  note "Mở bằng Launchpad/Spotlight, hoặc: open \"$dest/$APP_NAME.app\""
}

install_deb() {
  local deb="$1"
  case "$deb" in /*) ;; *) deb="./$deb" ;; esac
  command -v apt-get >/dev/null 2>&1 || die "Cần apt-get để cài gói .deb."
  quit_app
  sudo apt-get install -y "$deb"
  info "Đã cài $(basename "$deb")"
  note "Mở từ danh sách ứng dụng (tìm \"$APP_NAME\"), hoặc chạy: $PACKAGE"
}

# --- Bản build sẵn ------------------------------------------------------------

TMP=""
cleanup() { [ -n "$TMP" ] && rm -rf "$TMP"; return 0; }
trap cleanup EXIT
make_tmp() { [ -n "$TMP" ] || TMP="$(mktemp -d "${TMPDIR:-/tmp}/mot-viec.XXXXXX")"; }

gh_curl() { curl -fsSL --retry 2 "$@"; }

latest_version() {
  local tag
  tag="$(gh_curl "https://api.github.com/repos/$REPO/releases/latest" 2>/dev/null \
    | sed -n 's/.*"tag_name": *"\([^"]*\)".*/\1/p' | head -1)" || return 1
  [ -n "$tag" ] || return 1
  printf '%s' "${tag#v}"
}

# Tên file trong GitHub Release cho máy này; lỗi nếu không có bản build sẵn.
prebuilt_asset() {
  if [ "$OS" = Darwin ]; then
    printf 'Mot-Viec_%s_macos-universal.tar.gz' "$1"
  elif command -v dpkg >/dev/null 2>&1; then
    printf '%s_%s_%s.deb' "$PACKAGE" "$1" "$(dpkg --print-architecture)"
  else
    [ "$(uname -m)" = x86_64 ] || return 1
    printf 'Mot-Viec_%s_amd64.AppImage' "$1"
  fi
}

# Trả về 0 nếu đã cài xong, 1 nếu không tải được bản build sẵn.
install_prebuilt() {
  local version="$1" asset
  asset="$(prebuilt_asset "$version")" || return 1
  make_tmp
  info "Tải $asset"
  gh_curl -o "$TMP/$asset" "https://github.com/$REPO/releases/download/v$version/$asset" 2>/dev/null || return 1
  if [ "$OS" = Linux ]; then
    case "$asset" in
      *.deb) install_deb "$TMP/$asset" ;;
      *.AppImage)
        mkdir -p "$HOME/.local/bin"
        quit_app
        mv "$TMP/$asset" "$HOME/.local/bin/$PACKAGE"
        chmod +x "$HOME/.local/bin/$PACKAGE"
        info "Đã cài $HOME/.local/bin/$PACKAGE"
        note "Chạy bằng: $HOME/.local/bin/$PACKAGE (thêm ~/.local/bin vào PATH nếu chưa có)"
        ;;
    esac
    return
  fi
  tar -xzf "$TMP/$asset" -C "$TMP"
  [ -d "$TMP/$APP_NAME.app" ] || die "File tải về không chứa $APP_NAME.app"
  install_bundle "$TMP/$APP_NAME.app"
}

# --- Build từ source ----------------------------------------------------------

ensure_linux_deps() {
  command -v apt-get >/dev/null 2>&1 || die "Script hỗ trợ Ubuntu/Debian (apt). Distro khác: cài các gói build của Tauri rồi chạy npm run tauri build."
  local pkgs="build-essential pkg-config curl wget file libxdo-dev libssl-dev libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev libdbus-1-dev"
  local missing="" p
  for p in $pkgs; do dpkg -s "$p" >/dev/null 2>&1 || missing="$missing $p"; done
  if [ -n "$missing" ]; then
    info "Cài gói hệ thống cần để build:$missing"
    sudo apt-get update
    # shellcheck disable=SC2086
    sudo apt-get install -y $missing
  fi
}

build_in() {
  local dir="$1"
  if [ "$OS" = Linux ]; then
    ensure_linux_deps
    command -v npm >/dev/null 2>&1 || die "Cần Node.js 20 trở lên: https://nodejs.org (hoặc nvm)"
  else
    xcode-select -p >/dev/null 2>&1 || die "Cần Xcode Command Line Tools: xcode-select --install"
    command -v npm >/dev/null 2>&1 || die "Cần Node.js 20 trở lên: brew install node"
  fi
  [ "$(node -p 'process.versions.node.split(".")[0]')" -ge 20 ] || die "Node.js quá cũ, cần 20 trở lên."
  [ -f "$HOME/.cargo/env" ] && . "$HOME/.cargo/env"
  if ! command -v cargo >/dev/null 2>&1; then
    info "Cài Rust (rustup)"
    curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal
    . "$HOME/.cargo/env"
  fi
  cd "$dir"
  info "Cài thư viện frontend"
  npm ci --no-audit --no-fund
  info "Build bản release (lần đầu mất vài phút)"
  if [ "$OS" = Linux ]; then
    npx tauri build --bundles deb
    local deb
    deb="$(ls -t "$dir"/src-tauri/target/release/bundle/deb/*.deb 2>/dev/null | head -1)"
    [ -n "$deb" ] || die "Không thấy file .deb trong src-tauri/target/release/bundle/deb"
    install_deb "$deb"
  else
    npx tauri build --bundles app
    install_bundle "$dir/src-tauri/target/release/bundle/macos/$APP_NAME.app"
  fi
}

# Không có thư mục source: tải mã nguồn của phiên bản (không cần git).
fetch_source() {
  local version="$1" ref="HEAD"
  make_tmp
  [ -n "$version" ] && ref="refs/tags/v$version"
  info "Tải mã nguồn ${version:+v$version }từ GitHub ($REPO)"
  gh_curl -o "$TMP/source.tar.gz" "https://github.com/$REPO/archive/$ref.tar.gz" \
    || die "Không tải được mã nguồn từ https://github.com/$REPO."
  mkdir -p "$TMP/src"
  tar -xzf "$TMP/source.tar.gz" -C "$TMP/src" --strip-components=1
}

check_claude() {
  if command -v claude >/dev/null 2>&1; then
    note "Đã có Claude Code cho tính năng AI chia nhỏ việc."
  else
    warn "Chưa có Claude Code (chỉ cần cho AI chia nhỏ việc): curl -fsSL https://claude.ai/install.sh | bash"
  fi
}

# --- Chạy ---------------------------------------------------------------------

if [ "$ACTION" = uninstall ]; then uninstall; exit 0; fi

if [ "$SOURCE" = source ] && [ -n "$SRC_DIR" ]; then
  build_in "$SRC_DIR"
  check_claude
  exit 0
fi

current="$(installed_version || true)"
version="$WANT_VERSION"
[ -n "$version" ] || version="$(latest_version || true)"

if [ -n "$version" ]; then
  if [ "$current" = "$version" ] && [ "$FORCE" = 0 ]; then
    info "$APP_NAME $version đã được cài, là bản mới nhất."
    note "Cài lại: thêm --force"
    exit 0
  fi
  if [ -n "$current" ]; then info "Cập nhật $APP_NAME $current → $version"; else info "Cài $APP_NAME $version"; fi
  if install_prebuilt "$version"; then
    check_claude
    exit 0
  fi
  warn "Không tải được bản build sẵn v$version. Chuyển sang build từ mã nguồn."
else
  warn "Chưa có bản phát hành nào trên GitHub. Build từ mã nguồn mới nhất."
fi

fetch_source "$version"
build_in "$TMP/src"
check_claude
