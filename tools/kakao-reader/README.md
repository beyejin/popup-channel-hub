# kakao-reader

Mac의 KakaoTalk 대화방을 접근성 트리에서 읽어 `/inbox`로 전달하는 로컬 도구입니다([ADR 0021](../../docs/adr/channels/0021-카카오톡-보조-프로그램-전달-방식.md), 제안 상태). 메시지를 보내거나 화면을 조작하지 않고, 읽은 본문은 서버로 보내지 않습니다.

## 설치

1. `chrome://extensions`에서 개발자 모드를 켜고 `extension` 폴더를 "압축해제된 확장 프로그램"으로 불러옵니다. 표시되는 확장 ID를 복사합니다. 확장은 `http://localhost:3000`과 `https://localhost:3000`(`next dev --experimental-https`)에서만 동작합니다. 운영 도메인은 카카오 서면 확인(#37) 전까지 넣지 않습니다. 다른 주소에서 쓰려면 `extension/manifest.json`의 `matches`에 그 주소를 정확히 추가합니다.
2. `./install.sh <확장 ID>`를 실행합니다. 빌드한 실행 파일을 `~/Library/Application Support/PopupChannelHub/`에 두고 Chrome의 Native Messaging 호스트로 등록합니다.
3. 시스템 설정 > 개인정보 보호 및 보안 > 손쉬운 사용에서 `kakao-reader`를 허용합니다. Chrome에 허용해야 할 수도 있으며 확인이 필요합니다. 시험이 끝나면 권한을 철회합니다.

## 사용

KakaoTalk에서 읽을 대화방을 직접 연 뒤 `/inbox`의 카카오톡 항목에서 `KakaoTalk 읽기`를 누릅니다.

## 실제 구조 점검(TC-S55·S71)

접근성 행 구조는 아직 실제 KakaoTalk으로 확인하지 않았습니다. 허용된 시험 대화를 열고 아래를 실행하면 역할과 개수만 출력하고 텍스트는 출력하지 않습니다.

```sh
swift run --package-path tools/kakao-reader kakao-reader --structure
```

결과로 행(`AXRow`)과 텍스트 요소의 구조가 `main.swift`의 가정과 다른지 확인하고 고칩니다.
