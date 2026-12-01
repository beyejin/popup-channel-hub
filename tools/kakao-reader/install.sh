#!/bin/sh
# kakao-reader를 빌드해 설치하고 로그인할 때마다 자동으로 실행되게 등록한다. 사용법: ./install.sh [허용할 출처 ...]
# 브라우저 확장은 필요 없다. 보조 프로그램은 127.0.0.1에서만 받고 허용한 출처(기본 localhost:3000)의 요청만 처리한다.
set -eu

DIR="$(cd "$(dirname "$0")" && pwd)"
INSTALL_DIR="$HOME/Library/Application Support/PopupChannelHub"
PLIST="$HOME/Library/LaunchAgents/com.popup_channel_hub.kakao_reader.plist"
LABEL="com.popup_channel_hub.kakao_reader"

ORIGIN_ARGS=""
for origin in "$@"; do
  ORIGIN_ARGS="$ORIGIN_ARGS
    <string>--origin</string><string>$origin</string>"
done

(cd "$DIR" && swift build -c release)
mkdir -p "$INSTALL_DIR" "$(dirname "$PLIST")"
cp "$DIR/.build/release/kakao-reader" "$INSTALL_DIR/kakao-reader"

cat > "$PLIST" <<PLIST_EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array>
    <string>$INSTALL_DIR/kakao-reader</string><string>--serve</string>$ORIGIN_ARGS
  </array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
</dict></plist>
PLIST_EOF

launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"

echo "설치하고 실행했습니다: $INSTALL_DIR/kakao-reader"
echo "시스템 설정 > 개인정보 보호 및 보안 > 손쉬운 사용에서 kakao-reader를 허용해야 읽을 수 있습니다."
echo "제거: launchctl bootout gui/$(id -u)/$LABEL && rm \"$PLIST\""
