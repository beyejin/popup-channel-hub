# kakao-reader

Mac의 KakaoTalk 대화방을 접근성 트리에서 읽어 `/inbox`로 전달하는 로컬 보조 프로그램입니다([ADR 0021](../../docs/adr/channels/0021-카카오톡-보조-프로그램-전달-방식.md), 제안 상태). 메시지를 보내거나 화면을 조작하지 않고, 읽은 본문은 서버로 보내지 않습니다. 브라우저 확장은 필요 없습니다.

## 설치

1. `./install.sh`를 실행합니다. 빌드한 실행 파일을 `~/Library/Application Support/PopupChannelHub/`에 두고 로그인할 때마다 자동으로 실행되게 등록합니다. 다른 주소(예: 개발 서버의 다른 포트)에서 쓰려면 `./install.sh http://localhost:3001`처럼 출처를 인자로 줍니다. 기본 허용은 `http(s)://localhost:3000`이며 운영 도메인은 카카오 서면 확인(#37) 전까지 넣지 않습니다.
2. 시스템 설정 > 개인정보 보호 및 보안 > 손쉬운 사용에서 `kakao-reader`를 허용합니다. macOS가 사용자에게만 받는 허용이라 대신할 수 없습니다. 시험이 끝나면 권한을 철회합니다.

제거: `launchctl bootout gui/$(id -u)/com.popup_channel_hub.kakao_reader` 후 `~/Library/LaunchAgents/com.popup_channel_hub.kakao_reader.plist`를 지웁니다.

## 사용

KakaoTalk에서 읽을 대화방을 직접 연 뒤 `/inbox`의 카카오톡 항목에서 `KakaoTalk 읽기`를 누릅니다.

## 보안

`--serve`는 `127.0.0.1:47831`에서만 받고 허용한 출처의 요청만 처리합니다. `GET /ping`은 실행 여부만, `POST /read`는 열려 있는 대화방을 한 번 읽습니다. 허용 밖 출처이거나 `X-Popup-Read: 1` 헤더가 없으면 `403`입니다. **`POST /read`를 직접 호출하면 지금 열려 있는 실제 대화가 응답으로 나옵니다.** 시험할 때는 허용된 시험 대화만 열어 두세요.

## 실제 구조 점검(TC-S55·S71)

허용된 시험 대화를 열고 아래를 실행하면 역할과 개수만 출력하고 텍스트는 출력하지 않습니다.

```sh
swift run --package-path tools/kakao-reader kakao-reader --structure
```
