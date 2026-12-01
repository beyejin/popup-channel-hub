#!/bin/sh
# kakao-reader를 빌드해 Chrome의 Native Messaging 호스트로 등록한다. 사용법: ./install.sh <확장 ID>
# 확장 ID는 chrome://extensions에서 `extension` 폴더를 "압축해제된 확장 프로그램"으로 불러오면 보인다.
set -eu

if [ $# -ne 1 ]; then
  echo "사용법: $0 <확장 ID>" >&2
  exit 1
fi
EXTENSION_ID="$1"
case "$EXTENSION_ID" in
  *[!a-p]* | "") echo "확장 ID는 a~p 소문자 32자입니다." >&2; exit 1 ;;
esac

DIR="$(cd "$(dirname "$0")" && pwd)"
INSTALL_DIR="$HOME/Library/Application Support/PopupChannelHub"
HOST_DIR="$HOME/Library/Application Support/Google/Chrome/NativeMessagingHosts"
HOST_NAME="com.popup_channel_hub.kakao_reader"

(cd "$DIR" && swift build -c release)
mkdir -p "$INSTALL_DIR" "$HOST_DIR"
cp "$DIR/.build/release/kakao-reader" "$INSTALL_DIR/kakao-reader"

cat > "$HOST_DIR/$HOST_NAME.json" <<EOF
{
  "name": "$HOST_NAME",
  "description": "팝업 채널 허브 KakaoTalk 읽기",
  "path": "$INSTALL_DIR/kakao-reader",
  "type": "stdio",
  "allowed_origins": ["chrome-extension://$EXTENSION_ID/"]
}
EOF

echo "설치했습니다: $INSTALL_DIR/kakao-reader"
echo "시스템 설정 > 개인정보 보호 및 보안 > 손쉬운 사용에서 이 파일(또는 Chrome)을 허용해야 읽을 수 있습니다."
