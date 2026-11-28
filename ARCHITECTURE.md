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
  ContactSummary ──────────┐
                           │  4번 화면        app/
 온보딩 답변               ▼
   │  5번 온보딩  ──►  DashboardConfig  ──►  상대 목록 · 대화 보기 · 블록으로 구성한 요약 패널
   lib/onboarding/
```

## 대시보드 방식 (조합형)

고객마다 시스템을 새로 만들지 않습니다. 미리 만든 블록 몇 개를 두고, 온보딩 답변으로 **어떤 블록을 어떤 순서로 보여 줄지**만 정합니다. 온보딩 질문은 고객 인터뷰를 겸하므로, 고객이 고른 블록 자체가 검증 데이터가 됩니다.

| 블록 ID | 보여 주는 것 | 데이터 출처 |
| --- | --- | --- |
| `decided` | 서로 정한 것 (금액·일정·수량) | `ContactSummary.decided` |
| `myPromises` | 내가 하기로 한 일 | `ContactSummary.myPromises` |
| `openQuestions` | 아직 답하지 않은 상대의 질문 | `ContactSummary.openQuestions` |
| `deadlines` | 대화에 나온 일정·마감 | `ContactSummary.deadlines` |
| `recentMessages` | 채널별 최근 메시지 원문 | `ContactThread.messages` |

- 모든 블록 항목은 근거 메시지로 이동할 수 있어야 합니다.
- 블록을 새로 추가하려면 `BlockId`에 값을 더하고, 데이터가 필요하면 `ContactSummary`에 선택 필드로 추가합니다(아래 "공통 타입 변경" 규칙).
- 데모에서는 `DashboardConfig`를 브라우저 `localStorage`에 저장합니다.

## 기능별 담당 범위

| 번호 | 기능 | 수정하는 곳 | 진입 함수 | 완료 기준 |
| --- | --- | --- | --- | --- |
| 1 | 파서 | `lib/parsers/` | `parseKakaoExport`, `parseSlackExport` | 샘플 내보내기 파일을 넣으면 `Message[]`가 sentAt 순서로 나온다 |
| 2 | 상대 묶기 | `lib/grouping/` | `groupByContact` | 카톡과 슬랙의 같은 상대가 한 `ContactThread`로 묶인다 |
| 3 | 맥락 요약 | `lib/summary/`, `app/api/summary/` | `summarizeThread` | `sampleThreads[0]`을 넣으면 모든 항목에 실제 존재하는 messageIds가 붙은 `ContactSummary`가 나온다 |
| 3 | 맥락 요약 (추가) | 위와 같음 | `summarizeThread` | `deadlines`도 채운다 |
| 4 | 화면 | `app/` (api·onboarding 제외) | `app/page.tsx` | 파일 업로드 → 상대 목록 → 대화 보기 → `DashboardConfig` 순서대로 블록 표시, 블록 항목에서 근거 메시지로 이동 |
| 5 | 온보딩 | `lib/onboarding/`, `app/onboarding/` | `onboardingQuestions`, `buildDashboardConfig` | 질문에 답하면 `DashboardConfig`가 만들어져 저장되고, 4번 화면이 그 순서로 블록을 보여 준다 |

- 2·3·4·5번은 1번을 기다리지 않고 `lib/fixtures/sample.ts`의 가짜 데이터로 개발합니다.
- 4번은 3번이 끝나기 전까지 `sampleSummary`를, 5번이 끝나기 전까지 `sampleDashboardConfig`를 씁니다.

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
