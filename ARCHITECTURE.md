# 구조와 담당 범위

제품 문제와 MVP 요구사항은 [PRD](docs/prd.md), 설계와 폴더 의존 방향은 [TSD 구성](docs/TSD.md#3-구성), 담당별 할 일은 [브리프](docs/BRIEFS.md)를 봅니다.

## 1차 MVP

흐름: 채널 연결(`lib/connections/*`) → `mergeImport`로 공통 메시지 저장(`lib/messages/`) → 상대별 대화(`lib/conversations/`)·검색(`lib/search/`) → `app/` 화면과 API.

| 기능                  | 담당 경로                                                                                                 | 담당 |
| --------------------- | --------------------------------------------------------------------------------------------------------- | ---- |
| 로그인·DB             | `lib/auth/`, `lib/db/`                                                                                    | 예진 |
| Gmail 연결            | `lib/connections/gmail/`, `app/api/connections/gmail/`                                                    | 예진 |
| 공통 메시지·저장소    | `lib/messages/`                                                                                           | 예진 |
| 상대별 대화·검색, API | `lib/conversations/`, `lib/search/`, `app/api/` (슬랙 경로 제외)                                          | 예진 |
| 슬랙 연결             | `lib/connections/slack/`, `app/api/connections/slack/`                                                    | 태웅 |
| 화면                  | `app/inbox/`, `app/connections/`, `app/login/`, `lib/quotes/`                                             | 태웅 |
| 카톡 Mac 읽기         | `lib/connections/kakao/`, `tools/kakao-reader/`, `app/inbox/kakao.ts`                                     | 예진 |
| 카톡·인스타 조사      | `docs/adr/channels/0001-카톡-데이터-입력-방식.md`, `docs/adr/channels/0006-인스타-DM-데이터-입력-방식.md` | 태웅 |

## 공통 메시지 형식

채널을 가리지 않고 함께 쓰는 형식은 `lib/messages/index.ts`입니다(`Message`, `Identity`, `Conversation`, `MessageStore`). 필드 추가는 선택 필드(`?`)로만 하고 기존 이름과 의미는 바꾸지 않습니다. 꼭 바꿔야 하면 상대 담당에게 먼저 알리고 형식 변경만 별도 커밋합니다. 이때 `tests/fixtures/mvp.ts`와 `lib/fixtures/messages.ts`도 같은 커밋에서 맞춥니다.

`lib/types.ts`와 `lib/types/`는 기존 데모 전용입니다. 이름이 같은 `Message`가 있으니 MVP 코드에서는 `@/lib/messages`에서 가져옵니다.

## 기존 데모

`/demo` 화면에서만 씁니다. MVP 기능 폴더로 옮기거나 지우는 일은 [TSD 기존 데모 코드 처리](docs/TSD.md#10-기존-데모-코드-처리)를 따릅니다.

흐름: 카톡 TXT·슬랙 JSON → `lib/parsers/` → `lib/grouping/` → `lib/summary/`와 `app/api/summary/` → `app/demo/`, `app/_components/`. `lib/onboarding/`과 `app/onboarding/`은 요약 블록 구성을 정하며 MVP에서 제외했습니다. 샘플은 `lib/fixtures/sample.ts`에 있습니다.

기존 데모는 원래 채널로 답장 보내기, 실시간 연동과 로그인, DB 저장을 포함하지 않습니다.
