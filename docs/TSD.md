# 팝업 채널 허브 기술 설계 (TSD)

- 상태: `proposed` · 팀 합의 전
- 대상 버전: 1차 MVP
- 관련 문서: [제품 요구사항(PRD)](prd.md), [DB 설계](DATABASE.md), [테스트 케이스](test-case.md), [설계 결정(ADR)](adr/)

PRD가 정한 동작을 어떻게 만들지 정한다. 아래 내용은 구현 전 설계이며 현재 코드의 구현 상태가 아니다. 정하지 않은 것은 마지막 절에 모은다.

## 1. 기술 스택

| 영역 | 선택 | 상태 |
| --- | --- | --- |
| 앱 | Next.js(App Router) + TypeScript | 현재 데모에서 사용 중 |
| UI | Astryx 디자인 시스템(`@astryxdesign/core`) | 현재 데모에서 사용 중 |
| AI | Claude API(`@anthropic-ai/sdk`, 모델 `claude-opus-5-5`), 구조화 출력 | 현재 데모에서 사용 중. 새 MVP 유지 여부 미정(11절) |
| 배포 | Vercel | 현재 데모 기준 |
| 채널 연결 | Gmail API, Slack Web API·Events API | 제안([ADR 0004](adr/0004-Gmail-데이터-입력-방식.md), [ADR 0005](adr/0005-슬랙-데이터-입력-방식.md)) |
| 로그인 | Google 계정 | 가정(PRD 9.2 A-02) |
| 저장소 | PostgreSQL | 예진 선택, 팀 검토 전([ADR 0007](adr/0007-데이터베이스-저장-방식.md)) |
| 자동 테스트 | Vitest | 예진 선택, 설치·설정 전([ADR 0008](adr/0008-테스트-도구.md)) |
| API 직접 확인 | IntelliJ HTTP Client | API 요청·응답 확인 |
| 작업 실행 | 미정 | 11절 |

## 2. 개발 환경

- 설치: `npm install`
- 설정: `.env.example`을 `.env.local`로 복사해 값을 채운다. `.env.local`은 커밋하지 않는다.
- 개발 서버: `npm run dev`
- 확인: `npm run typecheck`, `npm run build`. 완료라고 말하기 전에 둘 다 통과해야 한다.
- Vitest 설치와 `npm test` 스크립트는 아직 설정하지 않았다. 설정한 뒤 자동 테스트를 실행한다. IntelliJ HTTP Client로 API 요청·응답을 확인한다.

설정값:

| 이름 | 용도 | 상태 |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | 기존 데모 요약 API 호출; MVP의 분류 모델은 미정 | 사용 중 |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google 로그인·Gmail 연결 | 예정 |
| `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET`, `SLACK_SIGNING_SECRET` | 슬랙 연결·이벤트 검증 | 예정 |
| `TOKEN_ENCRYPTION_KEY` | 채널 토큰 암호화 | 예정 |

## 3. 구성

```text
브라우저(화면)
      |
  app/ 화면과 API 라우트
      |
  lib/ 기능 모듈 ── 분류 방식 미정
      |
   PostgreSQL(설계, 구축 전)
      ^
  lib/connections/ ── Gmail · 슬랙 · 카카오톡 · 인스타그램 DM
```

데이터 흐름:

```text
Gmail·슬랙·카카오톡·인스타그램 DM 연결 → 메시지 → 상대별 대화 → 주제 분류·검색 → 화면
```

폴더 구조([ADR 0003](adr/0003-기능별-패키지-구조.md)):

```text
app/                    화면과 API 라우트
lib/connections/gmail/  Gmail 연결, 가져오기, 공통 메시지 변환
lib/connections/slack/  슬랙 연결, 가져오기, 이벤트 수신, 공통 메시지 변환
lib/connections/kakao/  카카오톡 연결과 가져오기 (방식 미정)
lib/connections/instagram/ 인스타그램 DM 연결과 가져오기 (방식 미정)
lib/messages/           메시지 저장·조회, 원본 ID로 중복 방지
lib/conversations/      상대 목록과 상대별 대화
lib/topics/             대표 주제 분류와 수정
lib/search/             검색
lib/preferences/        온보딩과 사용자 설정
```

- 의존 방향: `app → 기능`, `connections → messages`, `conversations → messages`, `topics·search → messages와 conversations의 공개 진입점`. 순환 의존을 만들지 않는다.
- 기능 사이에는 공개 진입점(`index.ts`)만 쓴다. 다른 기능의 내부 파일을 직접 가져오지 않는다.
- 빈 계층이나 쓰지 않는 인터페이스를 미리 만들지 않는다. 폴더는 찾기 위한 기준이며 내부 파일과 인터페이스는 필요한 만큼만 만든다.
- 다른 기능의 데이터가 필요하면 그때 전달할 값과 호출 방법을 작게 정한다. 메시지, 상대와 주제 사이의 데이터는 기능 구현 전에 함께 맞춘다.

## 4. 채널 연결

### Gmail

- OAuth로 `gmail.readonly` 권한 하나만 요청한다.
- 처음 연결하면 `messages.list`에 기간 검색어를 붙여 최근 3개월의 받은·보낸 메일을 가져온다.
- 이후에는 마지막 `historyId`부터 `history.list`로 바뀐 것만 가져온다.
- 새 메일 확인은 주기적으로 한다(PRD 9.2 A-08). 사용자가 늘면 `users.watch`와 Pub/Sub 알림으로 바꾼다.
- Google 앱은 테스트 상태로 운영하고 테스트 사용자로 시연한다. 공개 출시 전에 제한 범위 검증을 받는다.

### 슬랙

- 슬랙 앱을 사용자 토큰(OAuth)으로 설치한다. DM, 그룹 DM, 공개·비공개 채널을 읽는 범위만 요청한다.
- 처음 연결할 때만 `conversations.history`·`conversations.replies`로 기록을 가져온다(PRD 9.2 A-07).
- 이후 새 메시지는 Events API로 받는다. 이벤트 요청은 `SLACK_SIGNING_SECRET`으로 검증한다.
- 마켓플레이스 밖 앱의 기록 읽기 한도와 API 약관의 저장 조항을 구현 전에 확인한다(ADR 0005).

### 카카오톡과 인스타그램 DM

- 두 채널 모두 1차 MVP 범위다. 카카오톡의 수집·갱신 방식과 인스타그램 DM의 지원 계정·연결 방식은 미정이다. 각각 [ADR 0001](adr/0001-카톡-데이터-입력-방식.md), [ADR 0006](adr/0006-인스타-DM-데이터-입력-방식.md)을 따른다.
- 실제 연결 경로가 결정되기 전에는 API 경로, 동기화 방식과 원본 ID의 안정성을 확정하지 않는다.

### 공통

- 각 연결은 확보할 수 있는 원본 메시지 ID와 출처를 보존한다. 안정적 ID가 있는 메시지는 채널별 유일 범위를 확인해 중복을 막는다. ID가 없는 경우의 처리 방식은 미정이다.
- 채널마다 공통 메시지 형식으로 바꾼 뒤 `lib/messages/`에 넘긴다. 다른 기능은 채널을 몰라도 된다. 슬랙에 없는 이메일 전용 값(제목, 참조인)은 강제하지 않는다.
- 연결 상태는 `연결 중`, `가져오는 중`, `완료`, `실패`로 기록하고 화면에 보여 준다.

회의에서 원문 우선과 최신순을 정리했다. 주제 분류와 카톡·인스타그램의 연결 방식은 재검토 중이므로 아래 설계는 관련 범위가 확정된 뜻이 아니다([PRD 9절](prd.md#9-결정-사항-및-가정)).

카카오톡과 인스타그램 DM도 1차 범위다. 두 채널의 수집 경로·인증·지원 계정과 갱신 방식은 미정이며 각각 [ADR 0001](adr/0001-카톡-데이터-입력-방식.md), [ADR 0006](adr/0006-인스타-DM-데이터-입력-방식.md)에서 검토한다. 아래 API와 데이터 모델은 Gmail·슬랙 중심의 기존 초안이다.

## 5. 데이터 모델(개념)

아래는 개념이며 TypeScript 타입을 확정한 것이 아니다. 현재 `lib/types.ts`는 기존 데모용이며, 새 타입은 공통 타입 변경 규칙([ARCHITECTURE](../ARCHITECTURE.md))에 따라 별도 커밋으로 추가한다. [DB 설계 초안](DATABASE.md)에 원문 저장과 사람 연결 테이블을 정리한다. PostgreSQL은 예진이 선택했으며 호스팅과 운영은 팀 검토 전이다.

| 개념 | 주요 값 |
| --- | --- |
| 사용자 | 사용자 ID, Google 계정, 설정(분류 시점) |
| 연결 | 사용자 ID, 채널, 계정·워크스페이스, 암호화한 토큰, 상태, 마지막 동기화 위치 |
| 메시지 | 사용자 ID, 채널, 원본 ID, 스레드 ID, 보낸 사람, 받는 사람, 참조인, 제목(메일), 본문, 보낸 시각, 내가 보냈는지 |
| 상대 | 사용자 ID, 표시 이름, 채널별 신원(메일 주소, 슬랙 사용자 ID), 수동 연결 여부 |
| 대화방 | 슬랙 그룹 DM·채널(PRD 9.2 A-06) |
| 주제 | 상대 ID, 이름, 메시지 ID 목록, 분류 상태, 사용자 수정 여부 |

## 6. API 설계(초안)

모든 경로는 로그인한 사용자의 데이터만 다룬다. JSON 요청·응답을 쓴다.

| 메서드 | 경로 | 동작 |
| --- | --- | --- |
| `GET` | `/api/connections` | 연결 목록과 상태 |
| `GET` | `/api/connections/gmail/start` | Gmail 권한 동의 화면으로 이동 |
| `GET` | `/api/connections/gmail/callback` | 동의 결과를 받아 연결 저장, 처음 가져오기 시작 |
| `GET` | `/api/connections/slack/start` | 슬랙 앱 설치 화면으로 이동 |
| `GET` | `/api/connections/slack/callback` | 설치 결과를 받아 연결 저장, 처음 가져오기 시작 |
| `POST` | `/api/connections/slack/events` | 슬랙 새 메시지 이벤트 수신 |
| `DELETE` | `/api/connections/{channel}` | 연결 해제와 그 채널 데이터 삭제 |
| `GET` | `/api/contacts` | 상대 목록(마지막 메시지 시각 내림차순) |
| `POST` | `/api/contacts/{id}/merge` | 다른 상대를 같은 사람으로 수동 연결 |
| `GET` | `/api/contacts/{id}/topics` | 상대의 주제 목록과 분류 상태 |
| `GET` | `/api/contacts/{id}/messages?topicId=` | 상대(또는 주제)의 대화, 보낸 시각 최신순 |
| `PATCH` | `/api/messages/{id}/topic` | 대표 주제 직접 수정 |
| `GET` | `/api/search?q=&limit=&offset=` | 검색 |
| `GET`, `PUT` | `/api/preferences` | 온보딩 설정 조회·저장 |

### 입력 규칙과 오류

- 검색어는 앞뒤 공백을 제거하고 1~100자다. 비어 있으면 `400`을 돌려준다.
- `limit`은 1~50, 기본 20이다. `offset`은 0 이상, 기본 0이다.
- 로그인하지 않았으면 `401`을 돌려준다.
- 없는 리소스와 다른 사용자의 리소스는 모두 `404`를 돌려준다. 다른 사용자의 데이터가 있는지 드러내지 않는다.
- 외부 API(Gmail, 슬랙, Claude) 오류는 `502`를 돌려준다. 오류 본문에 토큰, 원문, 스택 트레이스를 넣지 않는다.

## 7. 주제 분류

- 분류는 분류 시점 설정을 따른다. "열 때 분류"면 상대 대화를 열 때 미분류 메시지만 분류한다.
- 사용자가 직접 바꾼 주제는 다시 분류하지 않는다.
- AI 분류를 사용한다면 그 상대의 분류 대상 메시지만 보낸다. 다른 상대의 메시지를 섞지 않는다.

## 8. 보안

- 채널 토큰은 `TOKEN_ENCRYPTION_KEY`로 암호화해 서버 저장소에만 둔다. 브라우저 응답에 넣지 않는다.
- 모든 조회 쿼리에 사용자 ID 조건을 붙인다.
- 로그에 메시지 본문과 토큰을 남기지 않는다.
- 연결 해제하면 채널의 토큰을 취소하고 그 채널의 메시지와 분류를 삭제한다.
- 실제 대화와 자격 증명은 저장소에 커밋하지 않는다. 실제 내보내기 파일은 `data/private/`에만 둔다.

## 9. 검증 계획

- [테스트 케이스](test-case.md)의 TC를 기준으로 검증한다. 자동 테스트 이름에 TC ID를 붙인다.
- 테스트는 가짜 데이터로 한다. 실명과 연락처를 넣지 않는다.
- Gmail·슬랙 호출은 테스트에서 가짜 응답으로 바꾼다. 실제 계정 연결은 테스트 계정으로 수동 확인한다.
- AI 분류를 구현하면 자동 테스트에서 호출을 가짜 응답으로 바꾸고 분류 동작을 검증한다.

## 10. 기존 데모 코드 처리

| 현재 코드 | 처리 |
| --- | --- |
| `lib/parsers/` | 보류. 슬랙 연결 방식이 정해지면 재사용 여부를 정한다 |
| `lib/grouping/` | 재설계. 이름 기준이라 메일 주소, 받는 사람, 참조인을 표현하지 못한다 |
| `lib/summary/`, `app/api/summary/` | 기존 데모 요약 코드. MVP 범위에서 제외한다 |
| `app/page.tsx`, `app/dashboard.css` | 상대 목록, 채팅, 근거 강조 화면을 참고한다 |
| `lib/onboarding/`, `app/onboarding/` | 재설계. 분류 시점을 표현해야 한다 |
| `lib/types.ts`, `lib/fixtures/` | 재설계. 공통 타입 변경 규칙을 따른다 |

기존 코드의 삭제와 이동은 아직 하지 않는다.

## 11. 아직 정하지 않은 것

- 채널 연결을 우리 서버가 직접 하는지(4절, ADR 0004·0005), 공식 MCP로 하는지([연결 확인 기록](연결-확인-기록.md))
- PostgreSQL의 호스팅 위치, 암호화 방식과 보관 기간 결정([ADR 0007](adr/0007-데이터베이스-저장-방식.md))
- AI 공급자. 현재 데모는 Claude API를 쓰며, 새 MVP에서 유지할지는 확정하지 않았다([ADR 0002](adr/0002-사용자-AI와-MCP-기반-구조.md) 재검토와 함께 정한다)
- 동기화와 분류 작업을 실행하는 방법(서버리스 예약 작업, 작업 큐 등)과 재시도
