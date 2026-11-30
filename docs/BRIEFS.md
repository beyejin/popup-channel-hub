# 세션 브리프

1차 MVP 기준 담당 브리프입니다. 각자 자기 브리프를 Claude Code 세션 첫 메시지로 붙여 넣습니다. 담당은 2026-11-30에 정했습니다. 기존 데모 기준 브리프(2026-11-28)는 Git 기록에 남아 있습니다.

| 담당 (GitHub)      | 맡는 일                                                                          |
| ------------------ | -------------------------------------------------------------------------------- |
| 예진 (`han-yejin`) | A. 로그인과 DB 기반 · B. Gmail 연결 · D. API와 저장소                            |
| 태웅 (`W0ongDang`) | C. 슬랙 연결 · E. 화면 마무리 · 기존 답변 상태 기능 정리 · 카톡·인스타 연결 조사 |

## 순서와 의존 관계

1. A를 먼저 시작합니다. B·C·E는 그동안 가짜 데이터로 진행합니다.
2. 채널 변환 결과는 모두 `lib/messages/index.ts`의 `Message[]`입니다. 이 형식을 바꿔야 하면 멈추고 상대에게 확인합니다.
3. A가 끝나면 D에서 메모리 `MessageStore`를 DB 저장소로 바꾸고, B·C의 토큰 저장과 E의 화면을 실제 API에 연결합니다.

공통 시작 순서:

```bash
git clone https://github.com/beyejin/popup-channel-hub.git
cd popup-channel-hub
npm install
```

---

## 예진: A. 로그인과 DB 기반 · B. Gmail 연결 · D. API와 저장소

```text
popup-channel-hub 저장소에서 로그인·DB, Gmail 연결, API와 저장소를 맡았습니다. AGENTS.md, docs/prd.md, docs/TSD.md, docs/TEST_CASE.md, docs/DATABASE.md를 먼저 읽어 주세요.

A. 로그인과 DB 기반 (ADR 0007, 0011)
1. Better Auth가 Next.js 16에서 동작하는지 확인합니다. 안 되면 멈추고 ADR 0011을 다시 봅니다.
2. Supabase 서울 리전 프로젝트를 만들고 DATABASE.md를 바탕으로 스키마와 마이그레이션을 작성합니다.
3. Better Auth Google 로그인을 붙이고 세션은 PostgreSQL에 저장합니다. 로그인할 때는 이메일과 이름만 요청합니다. /login 버튼을 실제 로그인에 연결합니다.
4. 채널 토큰은 TOKEN_ENCRYPTION_KEY로 암호화해 저장하는 함수를 만듭니다. 태웅의 슬랙 연결도 이 함수를 씁니다.

B. Gmail 연결 (ADR 0004, TSD 4-1)
1. /api/connections/gmail/start·callback: Gmail 연결을 누를 때 gmail.readonly를 따로 요청합니다. 로그인 계정과 다른 Gmail도 연결할 수 있어야 합니다.
2. 처음 연결하면 최근 3개월을 가져와 Message[]로 바꿉니다. 원본 ID로 중복을 막습니다.
3. 새 메일 동기화와 연결 해제(토큰 취소, Gmail 메시지 삭제, 다른 채널 보존)를 만듭니다.

D. API와 저장소 (TSD 6장)
1. lib/messages의 메모리 MessageStore를 DB 저장소로 바꿉니다. 모든 조회에 사용자 ID 조건을 붙입니다.
2. /api/contacts, /api/contacts/{id}/messages, 합치기·나누기·대화방 넣기, /api/search, /api/connections를 만듭니다.
3. 로그인하지 않으면 401, 다른 사용자의 리소스는 404, 외부 API 오류는 502를 돌려줍니다.

범위: lib/auth/, lib/db/(새로 만듦), lib/connections/gmail/, lib/messages/, lib/conversations/, lib/search/, app/api/ 중 슬랙 경로를 뺀 곳. 슬랙·화면 폴더는 건드리지 않습니다.

완료 기준: TC-S01, S02, S18, S19, S23, F03, F04, F05를 확인합니다. Gmail 호출은 테스트에서 가짜 응답을 씁니다. npm run typecheck와 npm run build가 통과합니다.
```

## 태웅: C. 슬랙 연결 · E. 화면 마무리 · 기존 답변 상태 기능 정리 · 카톡·인스타 연결 조사

```text
popup-channel-hub 저장소에서 슬랙 연결, 화면 마무리, 카톡·인스타 연결 조사를 맡았습니다. AGENTS.md, docs/prd.md, docs/TSD.md, docs/TEST_CASE.md를 먼저 읽어 주세요. UI는 @astryxdesign/core 컴포넌트로 만듭니다.

C. 슬랙 연결 (ADR 0005, TSD 4-2)
1. 구현 전에 슬랙 API 약관에서 메시지 저장 조항과 필요한 권한(scope)을 확인해 ADR 0005에 적습니다. 저장이 막히면 멈추고 예진에게 알립니다.
2. /api/connections/slack/start·callback: 슬랙 앱 설치와 연결을 만듭니다. 토큰은 예진이 만드는 암호화 저장 함수를 씁니다. 그 전에는 메모리에 둡니다.
3. 처음 연결하면 최근 60일의 DM·그룹 DM·채널·스레드 답글을 가져와 Message[]로 바꿉니다. 끊기면 이어서 가져옵니다.
4. /api/connections/slack/events: 새 메시지 이벤트를 받고, 서명이 맞지 않는 요청은 거절합니다.

E. 화면 마무리
1. /inbox: 합친 결과 저장(예진의 합치기 API가 생기면 연결), Outlook·네이버 메일 인용 형식 접기, 실제 휴대폰 기기 확인.
2. /connections: Gmail·슬랙 버튼을 실제 연결 경로(/api/connections/*/start)와 /api/connections 상태에 연결합니다.
3. Beeper 대화 화면 참고(2026-11-30 예진 요청):
   - 날짜 구분선과 시각 묶기: 날짜가 바뀌면 "목요일", "11월 20일" 같은 구분선을 넣습니다. 같은 사람이 잇달아 보낸 메시지는 마지막 말풍선에만 시각을 보여 줍니다. 목록 시각도 오늘은 시각, 어제는 "어제", 이번 주는 요일, 그 전은 날짜로 보여 줍니다. 바로 할 수 있습니다.
   - 링크 미리보기 카드: 썸네일, 제목, 설명, 도메인을 카드로 보여 줍니다. 슬랙은 메시지의 unfurl 정보(attachments)를 쓰고, 메일은 서버에서 링크 페이지를 대신 가져와야 합니다. 서버가 임의 주소에 접속하는 문제(내부망 주소 차단, 시간 제한, 크기 제한)가 있으니 메일 쪽은 방식을 ADR proposed로 먼저 정리합니다.
   - 이미지 첨부 미리보기: 첨부 이미지를 대화 안에 보여 줍니다. 첨부파일 처리 방식(README 미결)이 정해진 뒤에 합니다. 그 전에는 가짜 데이터로 화면만 만듭니다.
   - Message에 링크·첨부 필드가 필요하면 공통 형식 변경이므로 멈추고 예진에게 확인합니다.
   - 답장 입력창("Message ... on Slack")은 1차에서 답장을 빼므로 넣지 않습니다.

기존 답변 상태 기능 정리 (이슈 #1)
- 2026-11-30 결정으로 문의별 답변 상태와 후속 작업은 제품 범위에서 제외합니다.
- 기존 `lib/inquiries` 로직과 `/inbox` 상태 표시·필터, 관련 API 응답 및 테스트는 별도 코드 정리 대상으로 남아 있습니다.

카톡·인스타 연결 조사 (ADR 0006, TSD 4-3)
- 카카오톡과 인스타그램 DM을 가져올 수 있는 공식 방법, 필요한 승인, 제약을 조사해 ADR에 proposed로 정리합니다. 코드는 쓰지 않습니다.

범위: lib/connections/slack/, app/api/connections/slack/, lib/inquiries/, lib/quotes/, app/inbox/, app/connections/, docs/adr/0005·0006. Message 형식(lib/messages/index.ts)을 바꿔야 하면 멈추고 예진에게 확인합니다.

완료 기준: TC-S03, S09, S31, F09, S28을 확인합니다. 날짜 구분선·시각 묶기는 가짜 데이터로 브라우저에서 확인합니다. 슬랙 호출은 테스트에서 가짜 응답을 씁니다. npm run typecheck와 npm run build가 통과합니다.
```
