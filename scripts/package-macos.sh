#!/usr/bin/env bash
# Build bản macOS universal (Apple Silicon + Intel) và đóng gói thành
# target/publish/Mot-Viec_<version>_macos-universal.tar.gz (cho install.sh và
# cập nhật trong app) cùng Mot-Viec_<version>_universal.dmg (tải trực tiếp).
# Chạy trong GitHub Actions (release.yml) hoặc trên máy Mac: ./scripts/package-macos.sh
set -euo pipefail
cd "$(dirname "$0")/.."

info() { printf '\033[1;34m==>\033[0m \033[1m%s\033[0m\n' "$*"; }
die() { printf '\033[31mLỗi:\033[0m %s\n' "$*" >&2; exit 1; }

[ "$(uname -s)" = Darwin ] || die "Chỉ build được trên máy Mac."

VERSION="$(sed -n 's/^  "version": "\(.*\)",$/\1/p' src-tauri/tauri.conf.json | head -1)"
APP_NAME="Một Việc"
ASSET="Mot-Viec_${VERSION}_macos-universal.tar.gz"
DMG_ASSET="Mot-Viec_${VERSION}_universal.dmg"
BUNDLE_DIR="src-tauri/target/universal-apple-darwin/release/bundle"
OUT="$BUNDLE_DIR/macos"

info "Chuẩn bị Rust cho cả Apple Silicon và Intel"
[ -f "$HOME/.cargo/env" ] && . "$HOME/.cargo/env"
command -v rustup >/dev/null || die "Cần rustup: curl https://sh.rustup.rs -sSf | sh"
rustup target add aarch64-apple-darwin x86_64-apple-darwin >/dev/null

info "Build $APP_NAME $VERSION (universal)"
npm ci --no-audit --no-fund
npx tauri build --target universal-apple-darwin --bundles app,dmg

[ -d "$OUT/$APP_NAME.app" ] || die "Không thấy $OUT/$APP_NAME.app"
mkdir -p target/publish
tar -czf "target/publish/$ASSET" -C "$OUT" "$APP_NAME.app"
DMG_SRC="$(ls -t "$BUNDLE_DIR"/dmg/*.dmg 2>/dev/null | head -1 || true)"
if [ -n "$DMG_SRC" ]; then
  cp "$DMG_SRC" "target/publish/$DMG_ASSET"
  info "Đã đóng gói target/publish/$ASSET và target/publish/$DMG_ASSET"
else
  info "Đã đóng gói target/publish/$ASSET"
fi
