# 아키텍처

데이터는 한 방향으로만 흐릅니다. 각 단계는 `lib/types.ts`의 타입으로만 연결됩니다.

```
카톡 .txt / 슬랙 .json
        │  1번 파서        lib/parsers/
        ▼
    Message[]
        │  2번 상대 묶기   lib/grouping/
        ▼
  ContactThread[]
        │  3번 맥락 요약   lib/summary/  ←  POST /api/summary
        ▼
  ContactSummary
        │  4번 화면        app/
        ▼
 상대 목록 · 대화 보기 · 답장 전 요약 패널
```

## 기능별 담당 범위

| 번호 | 기능 | 수정하는 곳 | 진입 함수 | 완료 기준 |
| --- | --- | --- | --- | --- |
| 1 | 파서 | `lib/parsers/` | `parseKakaoExport`, `parseSlackExport` | 샘플 내보내기 파일을 넣으면 `Message[]`가 sentAt 순서로 나온다 |
| 2 | 상대 묶기 | `lib/grouping/` | `groupByContact` | 카톡과 슬랙의 같은 상대가 한 `ContactThread`로 묶인다 |
| 3 | 맥락 요약 | `lib/summary/`, `app/api/summary/` | `summarizeThread` | `sampleThreads[0]`을 넣으면 모든 항목에 실제 존재하는 messageIds가 붙은 `ContactSummary`가 나온다 |
| 4 | 화면 | `app/` (api 제외) | `app/page.tsx` | 파일 업로드 → 상대 목록 → 대화 보기 → 요약 패널, 요약 항목에서 근거 메시지로 이동 |

- 2·3·4번은 1번을 기다리지 않고 `lib/fixtures/sample.ts`의 가짜 데이터로 개발합니다.
- 4번은 3번이 끝나기 전까지 `sampleSummary`를 그대로 보여 줍니다.

## API

`POST /api/summary`

- 요청: `{ "thread": ContactThread, "me": Me }`
- 응답: `ContactSummary`

## 공통 타입 변경

`lib/types.ts`는 모든 기능이 함께 씁니다.

1. 필드 추가는 선택 필드(`?`)로만 합니다. 기존 필드의 이름·의미는 바꾸지 않습니다.
2. 꼭 바꿔야 하면 팀 채팅에 먼저 알리고, 타입 변경만 담은 커밋을 따로 올립니다.
3. 타입을 바꾸면 `lib/fixtures/sample.ts`도 같은 커밋에서 맞춥니다.

## 하지 않는 것 (데모 범위 밖)

- 원래 채널로 답장 보내기
- 슬랙·카톡 실시간 연동과 로그인
- DB 저장
