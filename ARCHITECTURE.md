# 기존 데모 구조 안내

제품 문제, MVP 요구사항과 새 구조 초안은 [PRD](docs/prd.md)를 봅니다. 아래는 현재 실행되는 기존 데모와 기능별 담당 범위입니다. 새 구조는 아직 구현이나 팀 합의가 완료되지 않았습니다.

현재 흐름: 카톡 TXT·슬랙 JSON → `lib/parsers/` → `lib/grouping/` → `lib/summary/`와 `app/api/summary/` → `app/` 화면. `lib/onboarding/`과 `app/onboarding/`은 화면의 블록 구성을 정합니다. 공통 타입은 `lib/types/`에서 대화·요약·대시보드로 나누고 `lib/types.ts`에서 기존 경로로 내보냅니다. 샘플은 `lib/fixtures/sample.ts`에 있습니다. 화면 전용 업로드와 대화 컴포넌트는 `app/_components/`에 있습니다.

| 기존 기능 | 담당 경로                            |
| --------- | ------------------------------------ |
| 파서      | `lib/parsers/`                       |
| 상대 묶기 | `lib/grouping/`                      |
| 요약      | `lib/summary/`, `app/api/summary/`   |
| 화면      | `app/` (`api/`, `onboarding/` 제외)  |
| 온보딩    | `lib/onboarding/`, `app/onboarding/` |

## 공통 타입 변경

`lib/types.ts`와 `lib/types/`의 타입은 모든 기능이 함께 씁니다. 필드 추가는 선택 필드(`?`)로만 하고 기존 이름과 의미는 바꾸지 않습니다. 꼭 바꿔야 하면 팀 채팅에 먼저 알리고 타입 변경만 별도 커밋합니다. 이때 `lib/fixtures/sample.ts`도 같은 커밋에서 맞춥니다.

기존 데모는 원래 채널로 답장 보내기, 실시간 연동과 로그인, DB 저장을 포함하지 않습니다. 새 제품의 목표와 구분합니다.
