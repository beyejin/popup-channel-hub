# 팝업 채널 허브 테스트 케이스

- 상태: `accepted` (2026-11-30 예진 검토 완료)
- 관련 문서: [제품 요구사항(PRD)](prd.md), [기술 설계(TSD)](TSD.md)

## 문서 해석

- 각 케이스는 검증할 동작을 적는다. `제안`은 미구현 설계다. 일부만 구현되거나 자동 테스트가 일부만 확인하는 경우 검증 범위를 적는다.
- 상대 목록·대화·검색 API의 구현 범위는 저장된 Gmail(`coverage: ["gmail"]`)이다. `/inbox`는 샘플과 불러온 슬랙 데이터로 동작한다. Gmail 조회 API, 받은편지함 화면, 실제 계정 연동은 각각 검증한다.
- 주제 분류는 1차에서 하지 않는다. 주제 분류 케이스(TC-S10·S11·S17·F07)는 지웠고, 사람별 대화 안의 필터로 넣을 때 다시 쓴다. 요약은 MVP에서 제외한다.

## 공통 기준

- 모든 케이스는 가짜 데이터로 실행한다. 실명, 실제 메일 주소, 연락처를 쓰지 않는다. 메일 주소는 `example.com` 도메인을 쓴다.
- 각 케이스는 서로 독립적으로 실행한다. 필요한 사용자, 연결, 메시지는 케이스마다 준비한다.
- Gmail·슬랙 호출은 자동 테스트에서 가짜 응답으로 바꾼다. `수동` 표시가 있는 케이스는 업무 대화가 없는 테스트 계정과 합성 메시지로 직접 확인한다.
- 자동 기능 테스트는 Vitest로 작성하고, IntelliJ HTTP Client로 API 요청·응답을 직접 확인한다. 실행 방법은 [TSD 개발 환경](TSD.md#2-개발-환경)을 따른다.
- 자동 테스트 이름에 TC ID를 붙인다. 예: `TC-S13 검색 결과에서 대화로 이동한다`
- API 경로와 오류 코드는 [TSD API 설계](TSD.md#6-api-설계초안)를 따른다.
- 시각 비교는 UTC 저장값과 한국 시간 표시를 함께 확인한다.

기본 준비 데이터:

| 이름                  | 채널        | 신원                                 |
| --------------------- | ----------- | ------------------------------------ |
| 나                    | Gmail, 슬랙 | `me@example.com`, 슬랙 사용자 `U_ME` |
| 상대 A(가나 스튜디오) | Gmail       | `pm-a@example.com`                   |
| 상대 A                | 슬랙        | 슬랙 사용자 `U_A`                    |
| 상대 B                | Gmail       | `artist-b@example.com`               |
| 참조인 C              | Gmail       | `cc-c@example.com`                   |

카카오톡 C안과 인스타그램 D안은 상세 설계 후 실제 연결 테스트를 보완한다. 현재 준비 상태와 채널 선택은 TC-S44·S45에서 확인한다.

## 범위에서 제외한 테스트

- 2026-11-30 결정에 따라 문의별 답변 상태와 후속 작업 관리는 제품 범위에서 제외한다. 대화 이력을 모아 표시하고 검색하는 동작을 검증한다.
- TC-S32, TC-S33, TC-S37은 더 이상 활성 테스트 케이스가 아니다. 관련 답변 상태 계산·표시 기능과 자동 테스트를 제거했다. 번호는 다른 케이스에 재사용하지 않는다.

## 성공 케이스

### TC-S01 — Gmail 처음 연결 시 최근 3개월 가져오기

- [ ] **Endpoint:** `GET /api/connections/gmail/callback`, `GET /api/connections`
- [ ] **Request:** 로그인한 사용자가 OAuth를 승인하고 유효한 `code`와 `state`로 돌아온다.

- [ ] **근거:** [PRD Gmail 연결](prd.md#6-1-gmail-연결), [PRD 정한 것](prd.md#9-1-정한-것)
- [ ] **준비:** 가짜 Gmail 응답에 오늘 기준 1개월 전, 2개월 전, 4개월 전 메일을 하나씩 둔다. 받은 메일과 보낸 메일을 섞는다.
- [ ] **행동:** Gmail 연결 콜백을 처리한다.
- [ ] **Expected response:** 콜백이 `/connections?gmail=connected`로 리디렉션한다. 백그라운드 가져오기에서 1개월·2개월 전의 받은·보낸 메일만 저장되고, 연결 목록 응답의 상태가 `importing`을 거쳐 `done`이 된다.
- [ ] **화면 검증:** 연결 화면에서 진행·완료 상태가 보이는지 별도로 확인한다. 현재 화면은 `importing`·`done`을 연결 상태로 처리하지 않는다.

### TC-S02 — 같은 메일을 다시 가져와도 한 번만 저장

- [ ] **Endpoint:** `GET /api/cron/gmail-sync` (로직 검증은 `lib/messages`의 `mergeImport` 또는 DB 저장소)
- [ ] **Request:** 같은 원본 메일 ID가 포함된 변경분을 다시 수집.

- [ ] **근거:** [PRD Gmail 연결](prd.md#6-1-gmail-연결)
- [ ] **준비:** TC-S01을 마친 상태
- [ ] **행동:** 같은 원본 메일 ID가 포함된 변경분을 다시 가져온다.
- [ ] **Expected response:** 메시지 수가 늘지 않는다.

### TC-S03 — 슬랙 DM, 채널, 스레드 답글 가져오기

- [ ] **Endpoint:** `POST /api/connections/slack/messages` (로직은 `lib/connections/slack`의 `loadSlackMessages`)
- [ ] **Request:** 슬랙을 연결한 뒤 본문 없이 요청.

- [ ] **근거:** [PRD 슬랙 연결](prd.md#6-2-슬랙-연결)
- [ ] **준비:** 가짜 슬랙 응답에 `U_A`와의 DM, 공개 채널 하나와 그 안의 스레드 답글 두 개, 채널 입장 알림, 70일 전 메시지 하나를 둔다.
- [ ] **행동:** 슬랙 메시지를 불러온다.
- [ ] **Expected response:** DM, 채널 메시지, 스레드 답글이 응답에 나오고 70일 전 메시지와 입장 알림은 나오지 않는다. 스레드 답글은 원래 메시지와 같은 스레드 정보를 가진다. DM은 `direct` 대화방으로 나와 상대가 구성원에 있다. 서버에는 메시지가 남지 않는다.

### TC-S04 — 상대 목록 정렬

- [ ] **Endpoint:** `GET /api/contacts`
- [ ] **Request:** 로그인한 사용자로 목록 요청. 본문 없음.

- [ ] **근거:** [PRD 상대별 대화](prd.md#6-3-상대별-대화)
- [ ] **준비:** 상대 A의 마지막 메시지는 어제, 상대 B는 오늘
- [ ] **행동:** `GET /api/contacts`
- [ ] **Expected response:** `200`. 상대 B, 상대 A 순서다. `coverage`는 `["gmail"]`이며 항목에 답변 상태 필드가 없다.

### TC-S05 — 참조인은 상대 묶음에 넣지 않음

- [ ] **Endpoint:** `GET /api/contacts`, `GET /api/contacts/{id}/messages`
- [ ] **Request:** 로그인 후 목록과 A의 대화를 조회한다.

- [ ] **근거:** [PRD 상대별 대화](prd.md#6-3-상대별-대화)
- [ ] **준비:** 받는 사람 상대 A, 참조인 C인 메일 하나
- [ ] **행동:** 상대 목록을 조회하고 A의 대화 응답에서 메일의 `cc`를 확인한다. 샘플 대화 화면에서 `참조된 사람 보기`도 확인한다.
- [ ] **Expected response:** 상대 목록에 C가 없다. 메일의 `cc`와 샘플 대화의 참조인 목록에 C가 있다.

### TC-S06 — 받는 사람이 여럿인 메일

- [ ] **Endpoint:** `GET /api/contacts/{id}/messages`
- [ ] **Request:** A와 B의 ID로 각각 조회. 본문 없음.

- [ ] **근거:** [PRD 상대별 대화](prd.md#6-3-상대별-대화)
- [ ] **준비:** 받는 사람이 상대 A와 상대 B인 보낸 메일 하나
- [ ] **행동:** 상대 A와 상대 B의 대화를 각각 조회한다.
- [ ] **Expected response:** 두 대화에 같은 메일이 나온다. 저장된 메일은 하나다.

### TC-S07 — 채팅 형태 대화 보기

- [ ] **Endpoint:** `GET /api/contacts/{id}/messages`, 화면 `/inbox`
- [ ] **Request:** 로그인 후 A의 대화 조회. 본문 없음.

- [ ] **근거:** [PRD 상대별 대화](prd.md#6-3-상대별-대화)
- [ ] **준비:** 상대 A와 주고받은 메일 세 개(받음, 보냄, 받음)
- [ ] **행동:** A의 ID로 대화 API를 조회한다. 화면은 샘플 대화에서 별도로 확인한다.
- [ ] **Expected response:** API는 `200`과 보낸 시각 최신순의 메시지를 반환한다. 각 메시지에 방향, 채널, 보낸 시각과 본문이 있다. 화면은 받음·보냄을 구분하고 상대의 발신자 이름 옆에 채널을 괄호로 표시한다.

### TC-S08 — 채널마다 다른 상대 계정을 같은 사람으로 직접 합치기

- [ ] **Endpoint:** `/inbox`의 직접 합치기. Gmail과 Slack 신원 혼합 연결은 현재 화면 상태에만 둔다.

- [ ] **근거:** [PRD 상대별 대화](prd.md#6-3-상대별-대화)
- [ ] **준비:** Gmail 상대 A(`pm-a@example.com`)와 슬랙 상대 A(`U_A`)가 따로 있다.
- [ ] **행동:** `/inbox`에서 Gmail 상대 A와 Slack 상대 A를 한 사람으로 연결한다.
- [ ] **Expected response:** 현재 화면에서 상대 목록에 A가 하나만 나오고 메일과 Slack 메시지가 시간순으로 보인다. 화면을 닫으면 Slack 신원 연결은 사라진다. 저장된 Gmail 상대의 합치기 API 검증은 TC-S47을 따른다.

### TC-S09 — 슬랙 채널은 대화방 단위로 표시

- [ ] **Endpoint:** 로그인한 받은편지함 `/inbox`의 Slack 불러오기 결과
- [ ] **Request:** Slack 채널 메시지를 화면에 불러온다.

- [ ] **근거:** [PRD 상대별 대화](prd.md#6-3-상대별-대화)
- [ ] **준비:** 나, 상대 A, 다른 사람 둘이 있는 슬랙 채널 하나
- [ ] **행동:** `/inbox`에서 Slack 채널 메시지를 불러온 뒤 대화 목록을 확인한다.
- [ ] **Expected response:** 채널이 대화방 항목 하나로 나온다. 채널 메시지는 상대 A의 DM 대화에 섞이지 않는다.

### TC-S12 — 본문 부분 일치 검색

- [ ] **Endpoint:** `GET /api/search?q=%20단가%20`
- [ ] **Request:** 로그인 후 부분 일치 검색. 본문 없음.

- [ ] **근거:** [PRD 검색](prd.md#6-5-검색)
- [ ] **준비:** 본문에 "단가 조정"이 있는 메일 하나
- [ ] **행동:** `GET /api/search?q=%20단가%20`
- [ ] **Expected response:** `200`. 검색어 앞뒤 공백을 지우고 그 메일이 `items`에 나온다. `coverage`는 `["gmail"]`이다.

### TC-S13 — 검색 결과에서 대화로 이동

- [ ] **Endpoint:** `GET /api/search`, 화면 `/inbox`의 검색
- [ ] **Request:** 조회 API에서 결과의 `locations`를 확인한다. 화면에서의 검색과 이동은 샘플 메시지로 별도 확인한다.

- [ ] **근거:** [PRD 검색](prd.md#6-5-검색)
- [ ] **준비:** TC-S12의 결과
- [ ] **행동:** 화면에서 결과를 누른다.
- [ ] **Expected response:** API 결과의 `locations`에 상대 A의 ID가 나온다. 화면에서 결과를 누르면 상대 A의 대화가 열리고 해당 메시지가 강조된다.

### TC-S18 — 연결 해제 시 데이터 삭제

- [ ] **Endpoint:** `DELETE /api/connections/gmail`
- [ ] **Request:** 로그인한 사용자의 Gmail 연결을 해제한다.

- [ ] **근거:** [PRD 사용자와 권한](prd.md#4-사용자와-권한)
- [ ] **준비:** Gmail 연결과 저장된 Gmail 메시지가 있다.
- [ ] **행동:** `DELETE /api/connections/gmail`
- [ ] **Expected response:** `204`. Gmail 토큰 취소를 시도하고 Gmail 연결과 관련 메시지를 삭제한다. 토큰 취소 실패 시에도 서비스의 Gmail 데이터를 삭제한다.

### TC-S19 — 실제 계정 연결 (수동)

- [ ] **Endpoint:** Gmail·슬랙의 실제 OAuth 시작 및 콜백
- [ ] **Request:** 시험 계정으로 읽기 권한에 동의하고 연결 화면으로 돌아온다.

- [ ] **근거:** [PRD 완료 기준](prd.md#8-완료-기준)
- [ ] **준비:** 테스트 Google 계정과 테스트 슬랙 워크스페이스. 실제 업무 대화가 없는 계정을 쓴다.
- [ ] **행동:** 화면에서 Gmail과 슬랙을 연결한다.
- [ ] **Expected response:** 채널별 OAuth 동의 후 연결 정보가 현재 사용자에 저장되고 연결 상태를 조회할 수 있다. 메시지 표시까지는 TC-S20에서 확인한다.
- [ ] **검증 범위:** Gmail 계정 연결 기록은 [연결 확인 기록](연결-확인-기록.md)에 있다. 가짜 슬랙 콜백 테스트는 실제 워크스페이스 승인과 읽기 검증을 대신하지 않는다.

### TC-S20 — 네 채널 실제 메시지 가져오기 (수동)

- [ ] **Endpoint:** Gmail·슬랙 실제 연결 경로. 카카오톡·인스타그램은 연동 후 검증.
- [ ] **Request:** 각 시험 계정으로 연결하고 메시지 수집. 카톡·인스타 요청과 응답 형식은 미정.

- [ ] **근거:** [PRD 범위](prd.md#3-범위), [PRD 완료 기준](prd.md#8-완료-기준)
- [ ] **준비:** Gmail, 슬랙, 카카오톡, 인스타그램 DM의 시험용 계정과 대화. 카톡과 인스타 화면 읽기 가능성과 각 채널의 지원 조건을 먼저 확인한다.
- [ ] **행동:** 각 채널을 연결해 메시지를 가져온다.
- [ ] **Expected response:** 로그인한 `/inbox`에 Gmail·Slack 시험 메시지가 나타나고 본문 원문과 출처 채널을 확인할 수 있다. Slack 미연결이면 연결 안내, 불러오기에 실패하면 오류 상태를 보여 준다. Slack 메시지는 화면을 연 동안만 보인다.
- [ ] **검증 범위:** Gmail DB 저장·조회 및 `/inbox` 연결 코드는 있고, Slack 단독 연결·최근 60일 읽기·받은편지함 표시는 로컬 테스트 워크스페이스에서 확인했다([기록](연결-확인-기록.md#테스트-워크스페이스-slack-연결읽기해제-확인-2026-11-30)). 두 채널을 한 로그인 계정에서 함께 표시하고 같은 사람으로 연결하는 시험은 남아 있다. 카카오톡·인스타그램은 별도 검증이며, 카카오톡 내보내기 파서의 자동 테스트는 기존 데모의 파일 읽기만 확인한다.

### TC-S21 — 같은 원문을 여러 상대에 표시

- [ ] **Endpoint:** `GET /api/contacts/{id}/messages`
- [ ] **Request:** A와 B의 대화를 각각 조회하고 각 메일의 `cc`를 확인한다.

- [ ] **준비:** 발신자 나, 수신자 A와 B, 참조인 C인 가짜 메일 한 건을 가져온다.
- [ ] **행동:** A와 B의 대화를 조회하고 해당 메일의 참조인을 본다.
- [ ] **Expected response:** A와 B에 동일한 원본 메시지가 표시되고 DB 원문은 한 건이다. C는 참조인에만 나온다.

### TC-S22 — 같은 사람의 채널별 신원 연결

- [ ] **Endpoint:** `/inbox`의 직접 합치기. 저장된 상대끼리는 `POST /api/contacts/{id}/merge`로 영구 저장하고, Slack 신원과의 연결은 화면 상태에만 둔다.
- [ ] **Request:** 없음

- [ ] **준비:** 한 사용자의 Gmail 상대 A와 슬랙 상대 A, 각 채널 메시지가 있다.
- [ ] **행동:** 사용자가 두 신원을 한 사람으로 합친 뒤 다른 대화를 보고 돌아온다. 이어서 슬랙 불러오기 결과가 추가되는 경우를 확인한다.
- [ ] **Expected response:** Gmail 상대와 Slack 상대를 합치면 현재 화면에서 두 채널 메시지가 최신순으로 보이고, Slack 메시지를 추가로 불러와도 해당 화면의 연결은 유지된다. Slack 상대 연결은 화면을 닫으면 사라진다고 안내한다.
- [ ] **검증 범위:** 저장된 상대끼리의 합치기·나누기와 새로고침 후 복원은 TC-S47·S48에서 확인한다. Slack 신원 연결의 서버 저장은 정책·설치 조직 승인 전까지 범위에 넣지 않는다.

### TC-S23 — 연결 해제 시 다른 채널 보존

- [ ] **Endpoint:** `DELETE /api/connections/gmail`, `GET /api/connections/slack`
- [ ] **Request:** Gmail 연결을 해제한 뒤 슬랙의 연결 상태와 세션 데이터 범위를 확인한다.

- [ ] **준비:** 같은 사용자에 Gmail·슬랙 연결이 있고 Gmail 메시지, 신원, 대화방을 저장해 둔다.
- [ ] **행동:** Gmail 연결을 해제한다.
- [ ] **Expected response:** `204`. Gmail 연결과 그 연결의 메시지·신원·대화방을 지운 뒤에도 슬랙 연결은 유지된다. 슬랙 메시지는 연결된 워크스페이스에서 계속 불러올 수 있다.

### TC-S24 — 저장된 상대의 합칠 후보를 확인해 같은 사람으로 합치기

- [ ] **Endpoint:** `GET /api/contacts/{id}/merge-candidates`, `POST /api/contacts/{id}/merge`
- [ ] **Request:** 후보 목록을 조회하고 저장된 후보 하나를 합친다. 후보 API와 합치기 API는 구현되어 있다.

- [ ] **근거:** [PRD 상대별 대화](prd.md#6-3-상대별-대화), [ADR 0010](adr/0010-상대-묶기와-동일인-합치기.md)
- [ ] **준비:** 같은 사용자 DB에 서로 다른 ID로 저장된 Gmail 상대 두 명과 각각의 메시지가 있다. 두 상대의 표시 이름이 같아 합치기 후보가 된다.
- [ ] **행동:** 한 상대의 후보 API를 조회한 뒤 확인한 상대를 합치기 API로 합친다.
- [ ] **Expected response:** 후보 응답에 일치 근거가 표시된다. 합치기 응답은 `200`이며 두 신원과 메시지를 가진 상대 하나가 저장된다. Slack 신원은 저장 후보 API 대상이 아니며 TC-S08·S22에서 화면 연결을 확인한다.

### TC-S25 — 대화방 항목을 사람 안에 넣기

- [ ] **Endpoint:** `POST /api/contacts/{id}/rooms`, `GET /api/contacts` (제안)
- [ ] **Request:** 슬랙 채널 대화방을 상대 A 안에 넣고 상대 목록 조회. 요청 필드와 성공 코드는 미정.

- [ ] **근거:** [PRD 상대별 대화](prd.md#6-3-상대별-대화), [ADR 0010](adr/0010-상대-묶기와-동일인-합치기.md)
- [ ] **준비:** TC-S09의 슬랙 채널 대화방과 상대 A
- [ ] **행동:** 채널 대화방을 상대 A 안에 넣은 뒤 상대 목록과 상대 A를 조회한다.
- [ ] **Expected response:** 상대 목록에 채널 대화방이 따로 나오지 않는다. 상대 A 안에서 채널 대화방 메시지를 볼 수 있다. 채널 메시지 원본은 그대로다.

### TC-S26 — 거절한 저장 상대 후보는 다시 나오지 않음

- [ ] **Endpoint:** `POST /api/contacts/{id}/merge-candidates/{candidateId}/reject`, `GET /api/contacts/{id}/merge-candidates`
- [ ] **Request:** 저장된 후보 하나를 거절하고 후보 목록을 다시 조회한다. 거절 API는 `204`를 반환한다.

- [ ] **근거:** [PRD 상대별 대화](prd.md#6-3-상대별-대화), [ADR 0010](adr/0010-상대-묶기와-동일인-합치기.md)
- [ ] **준비:** TC-S24의 준비 상태(표시 이름이 같은 저장된 Gmail 상대 두 명)
- [ ] **행동:** 후보를 거절한 뒤 후보 목록을 다시 조회한다.
- [ ] **Expected response:** 거절한 상대는 후보 목록에서 빠지고 기존 두 상대는 별도로 남아 있다. Slack 신원 연결은 저장 후보 거절 기능과 별개다.

### TC-S28 — 답장 인용 접기와 전달 원문 표시

- [ ] **범위:** `lib/quotes` 표시용 본문 분리와 받은편지함 대화 화면.
- [ ] **근거:** [PRD 상대별 대화](prd.md#6-3-상대별-대화)
- [ ] **준비:** 합성 Outlook 답장에는 밑줄 구분선과 빈 줄, 영문 `From:/Sent:/To:/Cc:/Subject:` 또는 한국어 머리글을 넣는다. 합성 네이버 답장에는 `-----Original Message-----`와 한·영 머리글을 넣고 CRLF 줄바꿈, 날짜 구분 콜론 바로 뒤에 값이 붙는 사례도 확인한다.
- [ ] **회귀 사례:** 본문 중간의 `>`·`From:` 한 줄, 본문 없는 인용, Gmail 답장 머리줄과 끝의 `>` 인용, Gmail 전달 구분선. Outlook·네이버 전달 메일에는 제목 접두어와 함께 이전 답장 이력인 `On … wrote:` 또는 `>` 인용을 넣는다. 네이버 답장의 이전 메일에 Gmail 전달 구분선이 들어간 사례도 준비한다.
- [ ] **기대 결과:** 답장의 새 본문은 펼쳐지고 이전 메일은 구분선부터 접힌다. 답장 안의 Gmail 전달 이력은 바깥 인용과 함께 접힌다. `FW:`·`Fwd:`·`전달:` 또는 대괄호형 전달 제목과 Gmail의 바깥쪽 전달 구분선은 이전 답장 이력까지 펼친다. 단독 머리줄, 본문 중간의 `>`·`From:` 줄과 인용만 있는 메일은 전체가 보인다. 저장된 원문은 유지된다.
- [ ] **검증 자료:** 공개 사례의 머리글 구조를 참고해 입력을 합성했다. 직접 송수신은 미검증이다. [Microsoft Outlook 도움말](https://support.microsoft.com/en-us/outlook/create-reply-to-or-forward-email-messages-in-outlook-on-the-web) · [Outlook 머리글 공개 사례](https://learn.microsoft.com/en-us/answers/questions/4731546/new-outlook-from-sent-to-subject-header-in-replies) · [네이버 머리글 공개 사례](https://github.com/commerce-api-naver/commerce-api/discussions/2216)

### TC-S29 — 같은 사람 합치기 되돌리기

- [ ] **Endpoint:** `POST /api/contacts/{id}/split`, `GET /api/contacts`, `GET /api/contacts/{id}/messages`
- [ ] **Request:** `{ "identityId": "<분리할 신원 ID>" }`

- [ ] **근거:** [PRD 상대별 대화](prd.md#6-3-상대별-대화), [ADR 0010](adr/0010-상대-묶기와-동일인-합치기.md)
- [ ] **준비:** 저장된 대화가 있는 서로 다른 두 채널의 상대를 합쳐 둔다. Slack 메시지는 저장하지 않으므로 예시는 Gmail 상대 두 명으로 구성한다.
- [ ] **행동:** 합친 상대에서 신원 하나를 분리하고, 목록과 두 대화를 다시 조회한다.
- [ ] **Expected response:** 목록에 두 상대가 다시 나오고 각 대화에는 해당 신원의 메시지만 보인다. 남은 상대의 이름과 ID는 그대로다. 변경된 UI 상태가 아니라 DB 재조회 결과가 적용된다.

### TC-S30 — 넣은 대화방 빼기

- [ ] **Endpoint:** `DELETE /api/contacts/{id}/rooms/{roomId}`, `GET /api/contacts` (제안)
- [ ] **Request:** 상대 A 안에 넣은 채널 대화방을 뺌. 성공 코드는 미정.

- [ ] **근거:** [PRD 상대별 대화](prd.md#6-3-상대별-대화), [ADR 0010](adr/0010-상대-묶기와-동일인-합치기.md)
- [ ] **준비:** TC-S25를 마친 상태
- [ ] **행동:** 채널 대화방을 상대 A에서 뺀다.
- [ ] **Expected response:** 채널 대화방이 상대 목록에 다시 따로 나온다. 상대 A 안에는 더 이상 보이지 않는다.

### TC-S31 — 슬랙 불러오기가 한도에 걸려도 이어서 불러오기

- [ ] **Endpoint:** `POST /api/connections/slack/messages` (로직은 `loadSlackMessages`)
- [ ] **Request:** 첫 요청은 본문 없이, 다음 요청은 첫 응답의 `{ resume }`. 가짜 슬랙 응답이 중간에 한도 초과(`429`)를 돌려준 뒤 다시 정상 응답.

- [ ] **근거:** [PRD 슬랙 연결](prd.md#6-2-슬랙-연결), [ADR 0005](adr/0005-슬랙-데이터-입력-방식.md)
- [ ] **준비:** DM 하나와 채널 하나. 각 대화방에 여러 페이지의 메시지가 있다.
- [ ] **행동:** 메시지를 불러온다. 채널을 불러오는 중 한도 초과가 난다. 받은 `resume`으로 다시 요청한다.
- [ ] **Expected response:** 첫 응답에 DM이 모두 나오고 채널 메시지는 없으며, `resume`, 기다릴 초, 진행 상태(불러온 대화방 1 / 전체 2)가 있다. 다시 요청하면 채널 메시지만 이어서 나오고 `resume`이 없다. 두 응답을 합쳐도 같은 메시지가 두 번 나오지 않고, 이미 읽은 DM 쪽을 다시 읽지 않는다.

### TC-S34 — 다시 가져와도 신원과 대화방은 하나

- [ ] **Endpoint:** 동기화 실행 경로 미정 (로직은 `lib/messages`의 `mergeImport`)
- [ ] **Request:** 같은 원본 신원·대화방·메시지를 새 내부 ID로 다시 가져옴.

- [ ] **근거:** [PRD 슬랙 연결](prd.md#6-2-슬랙-연결), [TSD 채널 연결 공통](TSD.md#4-4-공통)
- [ ] **준비:** 같은 워크스페이스의 슬랙 DM과 메시지를 한 번 가져온 상태. 비교용으로 같은 사용자 ID를 쓰는 다른 워크스페이스 신원.
- [ ] **행동:** 같은 DM과 메시지를 다른 내부 ID로 다시 가져온다.
- [ ] **Expected response:** 신원, 대화방, 메시지가 하나씩만 있고 처음 내부 ID를 유지한다. 메시지는 처음 대화방과 신원을 가리킨다. 다른 워크스페이스의 신원은 따로 있다.

### TC-S35 — 받는 사람이 없는 내 슬랙 DM

- [ ] **Endpoint:** 받은편지함 `/inbox` (로직은 `lib/conversations`의 `contactMessages`)
- [ ] **Request:** 없음

- [ ] **근거:** [PRD 상대별 대화](prd.md#6-3-상대별-대화)
- [ ] **준비:** 나와 상대 A가 구성원인 슬랙 DM. 내가 보낸 메시지에는 보낸 사람만 있고 받는 사람은 없다.
- [ ] **행동:** 상대 A의 대화를 연다.
- [ ] **Expected response:** 내가 보낸 메시지가 상대 A의 대화에 나온다.

### TC-S57 — 나와의 슬랙 DM

- [ ] **Endpoint:** 받은편지함 `/inbox` (로직은 `lib/conversations`의 `defaultContacts`, `listConversations`)
- [ ] **Request:** 없음

- [ ] **근거:** [이슈 #21](https://github.com/beyejin/popup-channel-hub/issues/21)
- [ ] **준비:** 구성원이 나뿐인 슬랙 DM(나와의 DM)에 내가 보낸 메시지 하나.
- [ ] **행동:** 받은편지함 목록과 그 대화를 연다.
- [ ] **Expected response:** 목록에 "나" 항목이 나오고, 열면 내가 보낸 메시지가 보인다.

### TC-S58 — 슬랙 스레드 답글 구분

- [ ] **Endpoint:** 받은편지함 `/inbox` (로직은 `lib/conversations`의 `roomMessages`)
- [ ] **Request:** 없음

- [ ] **근거:** [이슈 #22](https://github.com/beyejin/popup-channel-hub/issues/22)
- [ ] **준비:** 같은 채널에 스레드 원글, 그 답글, 스레드가 없는 메시지를 하나씩 둔다. 슬랙은 원글에도 자기 `ts`를 `thread_ts`로 붙인다.
- [ ] **행동:** 채널 대화를 연다.
- [ ] **Expected response:** 답글만 "↳ 스레드 답글" 표시와 들여쓰기로 구분되고, 원글과 일반 메시지는 그대로 보인다.

### TC-S36 — 숨은 참조만 있는 보낸 메일

- [ ] **Endpoint:** `GET /api/contacts/{id}/messages` (로직은 `lib/conversations`)
- [ ] **Request:** 상대 B의 대화를 조회.

- [ ] **근거:** [PRD 상대별 대화](prd.md#6-3-상대별-대화)
- [ ] **준비:** 받는 사람(To) 없이 상대 B를 숨은 참조로만 넣어 내가 보낸 메일.
- [ ] **행동:** 상대 B의 대화를 연다.
- [ ] **Expected response:** 그 메일이 상대 B의 대화에 나온다.

### TC-S38 — 채널 토큰 암호화

- [ ] **Endpoint:** 없음 (로직은 `lib/db/tokens.ts`)
- [ ] **Request:** 없음

- [ ] **근거:** [DATABASE 안전과 운영](DATABASE.md#5-안전과-운영), [TSD 보안](TSD.md)
- [ ] **준비:** 32바이트 키
- [ ] **행동:** 토큰을 암호화한 뒤 같은 키로 되돌린다.
- [ ] **Expected response:** 저장 값에 원래 토큰이 보이지 않고, 같은 토큰도 매번 다른 값이 된다. 되돌리면 원래 토큰이 나온다.

### TC-S39 — Gmail 새 메일 동기화

- [ ] **Endpoint:** `GET /api/cron/gmail-sync` (로직은 `lib/connections/gmail/sync.ts`)
- [ ] **Request:** 크론 비밀값을 담아 호출

- [ ] **근거:** [PRD Gmail 연결](prd.md#6-1-gmail-연결), [TSD Gmail](TSD.md#4-1-gmail)
- [ ] **준비:** 처음 가져오기를 마쳐 시작점이 저장된 연결. 가짜 Gmail 변경 기록에 새 메일 하나와 그 사이 지워진 메일 하나가 있다.
- [ ] **행동:** 동기화를 실행한다.
- [ ] **Expected response:** 새 메일만 더해지고 지워진 메일은 건너뛴다. 연결 상태는 `완료`이고 시작점이 새 값으로 바뀐다.

### TC-S40 — 동기화 시작점이 만료됨

- [ ] **Endpoint:** `GET /api/cron/gmail-sync`
- [ ] **Request:** 크론 비밀값을 담아 호출

- [ ] **준비:** 가짜 Gmail이 오래된 시작점에 404를 돌려준다.
- [ ] **행동:** 동기화를 실행한다.
- [ ] **Expected response:** 최근 3개월을 다시 가져온다. 이미 있는 메일은 한 번만 저장된다.

### TC-S41 — Gmail 사용량 한도 초과 후 다시 시도

- [ ] **Endpoint:** 없음 (로직은 `lib/connections/gmail/api.ts`)
- [ ] **Request:** 없음

- [ ] **근거:** 2026-11-30 실제 학교 계정 가져오기에서 사용자당 분당 한도 초과(403 `rateLimitExceeded`) 발생
- [ ] **준비:** 가짜 Gmail이 여섯 번 한도 초과를 돌려준 뒤 정상 응답한다.
- [ ] **행동:** Gmail API를 부른다.
- [ ] **Expected response:** 1, 2, 4, 8, 16, 32초 기다린 뒤 정상 결과를 돌려준다.

### TC-S42 — Gmail 처음 가져오기를 저장한 페이지부터 재개한다

- [ ] **Endpoint:** `GET /api/cron/gmail-sync` (로직은 `lib/connections/gmail/import.ts`)
- [ ] **Request:** 크론 비밀값을 담아 호출
- [ ] **준비:** 페이지가 둘 이상인 Gmail 결과, 첫 페이지 저장 후 실행 중단, 페이지 토큰과 기준 시각이 남아 있는 `importing` 연결
- [ ] **행동:** `importing` 상태로 마지막 갱신된 지 15분 이내와 15분이 지난 뒤 각각 크론을 호출한다.
- [ ] **Expected response:** 갱신 후 15분이 지난 연결이 재개 대상이다. 저장된 다음 페이지 토큰부터 가져오고, 처음 저장한 3개월 기준 시각을 유지하며, 앞 페이지의 메일을 중복 저장하지 않는다.
- [ ] **검증 범위:** 가져오기 로직 자동 테스트는 저장 위치부터의 재개와 Gmail 페이지 요청을 확인한다. 크론의 대상 선정과 배포 환경에서의 중단 재개는 별도로 확인한다.

### TC-S43 — 첨부 파일 이름 표시

- [ ] **Endpoint:** 없음 (화면 `/inbox`, 로직은 `lib/conversations`와 `app/inbox/attachments.ts`)
- [ ] **Request:** 없음

- [ ] **근거:** [PRD 가정](prd.md#9-3-가정)
- [ ] **준비:** 첨부 `견적서.pdf`, `도면.PNG`가 있는 메일과 첨부 없는 메일.
- [ ] **행동:** 상대의 대화를 연다.
- [ ] **Expected response:** 첨부가 있는 말풍선 아래에 `파일 · 견적서.pdf`, `이미지 · 도면.PNG`가 나온다. 종류는 확장자로만 나누고 첨부 내용은 읽거나 내려받지 않는다. 첨부 없는 메일에는 아무것도 나오지 않는다.

### TC-S44 — 카카오톡과 인스타그램 연동 창 (수동)

- [ ] **준비:** `/preview/channels`를 연다.
- [ ] **행동:** 카카오톡과 인스타그램을 각각 선택하고 창을 닫는다.
- [ ] **기대 결과:** 선택한 채널의 연동 창이 열리고 연결할 수 없다는 안내와 비활성화된 계속 버튼이 보인다. 닫은 뒤 다른 채널을 선택할 수 있다.

### TC-S45 — 채널별 연동과 계속 (수동)

- [ ] **준비:** `/preview/channels`를 연다.
- [ ] **행동:** Gmail을 선택하고 창에서 계속을 누른 뒤 슬랙을 선택한다. 창을 닫고 계정 연동 화면에서 계속을 누른다.
- [ ] **기대 결과:** 채널마다 개별 창이 열리고, 창을 닫으면 계정 연동 화면으로 돌아간다. 미리보기의 창에서는 실제 계정이 연결되지 않고, 계정 연동 화면의 계속은 받은편지함 미리보기로 이동한다.
- [ ] **브라우저 로그인 (수동):** 각 채널의 연동 창에서 브라우저 로그인 링크가 해당 서비스의 로그인 주소를 새 탭으로 열고, 앱의 연결 상태를 변경하지 않는지 확인한다.
- [ ] **실제 OAuth (수동):** 로그인한 `/connections`에서 Gmail 창의 계속을 눌러 OAuth 동의를 완료한다. 콜백 후 계정 연동 화면에 확인된 연결 상태가 표시되고 다른 채널을 선택할 수 있다. 권한 거부와 실패는 연결 완료로 표시되지 않는다.

### TC-S51 — Google 로그인·로그아웃과 안내 링크 (수동)

- [x] **준비:** 인증이 설정된 환경에서 로그아웃한 테스트 Google 계정을 준비한다.
- [x] **행동:** `/login`에서 Google 로그인을 마치고 `/connections`를 새로고침한다. 로그아웃한 뒤 `/connections`에 다시 접속하고, 로그인 화면의 개인정보 처리 및 서비스 이용 안내 링크를 각각 연다.
- [x] **기대 결과:** OAuth 콜백은 `/connections`로 돌아오고 새로고침 후에도 로그인 상태가 유지된다. 로그아웃하면 세션이 종료되고 `/login`으로 이동하며, 로그아웃 상태에서 `/connections`에 접속해도 `/login`으로 이동한다. 두 안내 링크는 사용자가 읽을 수 있는 안내 페이지를 연다.

### TC-S46 — 날짜 구분선과 시각 묶기

- [ ] **Endpoint:** 없음 (화면 `/inbox`, 로직은 `app/inbox/time.ts`)
- [ ] **Request:** 없음

- [ ] **근거:** [PRD 상대별 대화](prd.md#6-3-상대별-대화), [PRD 가정](prd.md#9-3-가정)
- [ ] **준비:** 한국 시간 2026-11-30을 기준으로 오늘, 어제, 4일 전, 6일 전, 7일 전, 작년 메시지. 오늘 같은 사람이 4분 간격으로 보낸 메시지 둘과 11분 간격으로 보낸 메시지 둘, 사이에 다른 사람이 보낸 메시지.
- [ ] **행동:** 대화와 상대 목록을 본다.
- [ ] **Expected response:** 한국 시간 자정을 기준으로 `오늘`, `어제`, `목요일`, `화요일`, `11월 23일`, `2025년 12월 31일` 구분선이 나온다. 4분 간격 메시지는 가장 최근 것에만 시각이 보이고, 11분 간격이나 다른 사람이 끼면 따로 보인다. 목록은 오늘은 시각, 어제는 `어제`, 2~6일 전은 요일, 7일 전부터는 날짜를 표시한다. 서버 렌더와 하이드레이션 중에는 날짜만 표시한다.

### TC-S52 — 메일 링크 칩

- [ ] **Endpoint:** 없음 (화면 `/inbox`, 로직은 `app/inbox/links.ts`)
- [ ] **Request:** 없음

- [ ] **근거:** [PRD 상대별 대화](prd.md#6-3-상대별-대화), [ADR 0013](adr/0013-메일-링크-미리보기-방식.md)
- [ ] **준비:** 본문에 `https://www.example.com/files/plan?id=7`, 문장부호가 붙은 링크, 짝이 맞는 괄호가 든 링크, 꺾쇠로 감싼 링크, 같은 링크의 반복, `javascript:`·`ftp:`·`mailto:` 주소, 사용자 이름이 든 링크(`https://bank.test@evil.test/login`), 한글 조사가 바로 붙은 링크, 링크 8개가 있는 메일.
- [ ] **행동:** 상대의 대화를 연다.
- [ ] **Expected response:** 본문 아래에 `example.com`과 `/files/plan`이 나오는 칩이 생기고 쿼리는 보이지 않는다. 문장 끝 문장부호, 짝 없는 닫는 괄호, 뒤에 붙은 한글은 링크에서 빠지고 짝이 맞는 괄호는 남는다. 같은 링크나 `www` 유무·쿼리만 달라 도메인과 경로가 같은 링크는 첫 링크 하나만 칩이 되고, 칩은 가로로 늘어서며 5개까지 나온다. `http`·`https`가 아닌 주소는 칩이 되지 않는다. 사용자 이름이 든 링크는 실제 도메인 `evil.test`를 보여 준다. 링크가 없으면 칩 영역이 없다. 칩을 누르면 새 탭에서 원래 링크가 열리고, 대화를 여는 동안 링크 주소로 나가는 네트워크 요청은 없다(수동). 슬랙 메시지와 접힌 이전 인용에는 칩을 만들지 않는다.

## 실패 케이스

### TC-F01 — 빈 검색어

- [ ] **Endpoint:** `GET /api/search?q=%20%20`
- [ ] **Request:** 로그인 후 공백만 포함한 검색어로 요청.

- [ ] **근거:** [PRD 검색](prd.md#6-5-검색), [TSD API 설계](TSD.md#6-api-설계초안)
- [ ] **행동:** `GET /api/search?q=%20%20`
- [ ] **Expected response:** API는 `400 INVALID_REQUEST`를 반환한다. 화면에서는 공백만 있는 검색어로 검색하지 않는다.

### TC-F02 — 검색 결과 없음

- [ ] **Endpoint:** `GET /api/search?q=없는검색어`
- [ ] **Request:** 로그인 후 일치 항목이 없는 검색어로 요청.

- [ ] **근거:** [PRD 검색](prd.md#6-5-검색)
- [ ] **행동:** 어느 메시지에도 없는 단어로 검색한다.
- [ ] **Expected response:** API는 `200`, `items: []`를 반환한다. 화면에서는 샘플 대화에 없는 검색어로 `결과 없음` 표시를 별도 확인한다.

### TC-S46 — 가져온 신원에 기본 상대 연결을 저장

- [ ] **Endpoint:** Gmail 가져오기 저장 경로
- [ ] **준비:** 아직 없는 Gmail 발신자·수신자와 기존에 가져온 메일을 준비한다.
- [ ] **행동:** 처음 가져온 뒤 같은 메일을 다시 가져오고 상대 목록을 조회한다.
- [ ] **Expected response:** 신원마다 기본 상대 연결이 한 번만 생긴다. 같은 원문 메시지는 중복되지 않고 각 상대의 메시지 연결도 유지된다.

### TC-S47 — 상대 합치기를 재조회 후에도 유지

- [ ] **Endpoint:** `/inbox`, `POST /api/contacts/{id}/merge`, `GET /api/contacts`
- [ ] **준비:** 로그인한 테스트 계정에 저장된 Gmail 메시지가 있는 두 상대
- [ ] **행동:** `/inbox`에서 한 상대를 선택해 다른 상대와 합친 뒤 페이지를 새로고침한다.
- [ ] **Expected response:** 목록에 대상 상대 하나만 나오고 두 신원과 메시지가 연결돼 있다. 새로고침 후에도 합치기가 유지된다.

### TC-S48 — 상대에서 신원 하나를 나눠 원래 대화를 복원

- [ ] **Endpoint:** `/inbox`, `POST /api/contacts/{id}/split`, `GET /api/contacts`
- [ ] **준비:** 두 신원을 합친 상대와 각각의 메시지
- [ ] **행동:** `/inbox`에서 합친 상대의 신원 하나를 나눈 뒤 페이지를 새로고침한다.
- [ ] **Expected response:** 두 상대가 다시 나오며 각 대화에는 해당 신원의 메시지만 보인다. 원래 남은 상대의 ID와 이름은 유지된다.

### TC-S49 — 거절한 합치기 후보를 다시 보여 주지 않음

- [ ] **Endpoint:** `POST /api/contacts/{id}/merge-candidates/{candidateId}/reject`, `GET /api/contacts/{id}/merge-candidates`
- [ ] **준비:** 메일 주소나 표시 이름이 같은 다른 채널 신원을 가진 후보
- [ ] **행동:** 후보를 거절한 뒤 후보 목록을 다시 조회한다.
- [ ] **Expected response:** 거절한 상대는 후보에서 빠지고 별도 상대 상태로 남는다.

### TC-S50 — Gmail 3개월 경계일 계산

- [ ] **Endpoint:** 없음 (로직은 `lib/connections/gmail/import.ts`의 `importSince`)
- [ ] **준비:** 기준 시각은 `2026-05-31T12:30:00Z`다.
- [ ] **행동:** 최근 3개월의 시작 시각을 계산한다.
- [ ] **Expected response:** 기준 시각을 유지하며 대상 달의 마지막 날인 `2026-02-28T12:30:00Z`가 된다.

### TC-S52 — Gmail 가져오기 기간 변경과 기존 메일 보존

- [ ] **Endpoint:** `PATCH /api/connections/gmail`, `GET /api/connections`, `GET /api/cron/gmail-sync`
- [ ] **Request:** 로그인 사용자가 `{ "connectionId": "<Gmail 연결 ID>", "periodMonths": 6 }`을 보낸다.
- [ ] **근거:** [PRD Gmail 연결](prd.md#6-1-gmail-연결), [ADR 0015](adr/0015-Gmail-가져오기-재개와-예약-동기화.md)
- [ ] **준비:** 최근 3개월을 가져와 완료했고 4개월 전 메일은 저장되지 않은 연결.
- [ ] **행동:** 6개월로 늘린 뒤 크론을 실행하고, 이후 1개월로 줄여 다시 실행한다.
- [ ] **Expected response:** 두 변경 모두 `200`이며 연결 목록에 기간이 남는다. 6개월 가져오기는 4개월 전 메일을 추가한다. 1개월로 줄여도 기존 4개월 전 메일은 삭제되지 않고 계속 조회된다.

### TC-S53 — Gmail 연결별 부분 실패와 자동 재시도

- [ ] **Endpoint:** `GET /api/cron/gmail-sync` (로직은 `lib/connections/gmail/run.ts`)
- [ ] **Request:** 크론 비밀값을 담아 호출.
- [ ] **근거:** [PRD Gmail 연결](prd.md#6-1-gmail-연결), [ADR 0015](adr/0015-Gmail-가져오기-재개와-예약-동기화.md)
- [ ] **준비:** Gmail 연결 두 개. 하나는 첫 페이지 저장 후 일시 오류, 다른 하나는 정상 응답한다.
- [ ] **행동:** 크론을 실행한 뒤 5분 후 다시 실행한다. 일시 오류를 반복해 세 번째 실패도 재현한다.
- [ ] **Expected response:** 첫 연결의 성공한 페이지와 체크포인트가 유지되고 두 번째 연결은 첫 호출에서 완료된다. 첫 연결은 5분 뒤 저장 위치부터 자동 재시도하며, 세 번 실패하면 `retry_exhausted`가 되어 자동 대상에서 빠진다.

### TC-S54 — 자동 재시도 소진 후 사용자가 다시 시도

- [ ] **Endpoint:** `POST /api/connections/gmail`, `GET /api/cron/gmail-sync`
- [ ] **Request:** 로그인 사용자가 `{ "connectionId": "<Gmail 연결 ID>" }`을 보낸다.
- [ ] **근거:** [PRD Gmail 연결](prd.md#6-1-gmail-연결), [ADR 0015](adr/0015-Gmail-가져오기-재개와-예약-동기화.md)
- [ ] **준비:** `retry_exhausted` 연결.
- [ ] **행동:** 다시 시도를 요청한 뒤 크론을 실행한다.
- [ ] **Expected response:** API는 `202`를 반환하고 다음 크론 실행에서 저장된 체크포인트부터 재개한다. 메시지는 원본 ID upsert로 중복되지 않는다.

### TC-S55 — macOS 접근성에서 카카오톡 텍스트 접근 가능성 (수동)

- [ ] **Endpoint:** 없음. macOS 접근성 트리에서 카카오톡 화면을 읽는 로컬 시험 도구
- [ ] **준비:** 기본은 당사자 동의를 받은 전용 시험 계정과 메시지다. 예진의 2026-12-01 허용에 따라 예진·태웅이 참여한 기존 그룹 대화 한 곳을 제한된 예외로 사용할 수 있다. 그 밖의 운영 대화는 사용하지 않는다. 1:1·그룹방의 받은/보낸 텍스트, 날짜가 바뀌는 메시지, 링크, 이미지와 파일 첨부를 준비한다.
- [ ] **행동:** 개인정보 보호 및 보안 > 손쉬운 사용에서 승인된 로컬 도구에 필요한 권한을 허용한 뒤, 화면의 표시 텍스트·발신자·방향·시각·첨부 표기와 과거 메시지 스크롤을 접근성 트리에서 확인한다. 테스트 후 권한을 철회한다.
- [ ] **Expected response:** 각 필드가 1:1·그룹방에서 반복 재현되는지, 첨부가 파일명만 보이는지 또는 전혀 노출되지 않는지 구분해 기록한다. 대화 본문은 테스트 결과물에 복사하지 않는다.
- [ ] **정책 확인:** 접근성 읽기와 상대방 대화 데이터 사용에 대한 카카오 정책 및 시험 참여자의 동의를 확인하기 전에는 제품 구현이나 수집 범위를 확정하지 않는다. [ADR 0001](adr/0001-카톡-데이터-입력-방식.md)

### TC-S56 — 슬랙 연결 상태에 워크스페이스 이름 표시

- [ ] **Endpoint:** `GET /api/connections/slack/callback`, `GET /api/connections/slack`
- [ ] **Request:** 슬랙 동의 후 연결 상태를 조회한다.

- [ ] **근거:** [이슈 #24](https://github.com/beyejin/popup-channel-hub/issues/24)
- [ ] **준비:** OAuth 응답에 `team.name`이 있는 슬랙 연결
- [ ] **행동:** 연결을 저장한 뒤 상태를 조회한다.
- [ ] **Expected response:** 워크스페이스 이름은 토큰과 함께 암호화해 저장하고, 상태 응답의 `teamName`으로 돌려준다. 이름이 없던 기존 연결은 다시 연결하면 채워진다.

### TC-S59 — 받은편지함 Gmail 가져오기 상태

- [ ] **Endpoint:** 받은편지함 `/inbox`, `GET /api/connections`
- [ ] **Request:** Gmail을 연결한 직후 또는 가져오는 중에 받은편지함을 연다.

- [ ] **근거:** [이슈 #12](https://github.com/beyejin/popup-channel-hub/issues/12) 로딩·빈 결과·연결 오류 상태
- [ ] **행동:** 가져오기가 시작 대기·진행 중인 동안 화면을 열어 둔다.
- [ ] **Expected response:** "곧 시작"·"가져오는 중"을 보여 주고 10초마다 상태를 다시 확인한다. 화면을 연 동안 끝나면 "모두 가져왔습니다"와 목록 새로고침 버튼을 보여 준다. 연결이 없거나 이미 다 가져온 상태면 아무 줄도 보이지 않는다. 연결 목록 응답의 다른 값(주소 등)은 상태에 쓰지 않는다.

### TC-F17 — 다른 사용자 상대 변경과 잘못된 합치기 거부

- [ ] **Endpoint:** `POST /api/contacts/{id}/merge`, `POST /api/contacts/{id}/split`, `POST /api/contacts/{id}/merge-candidates/{candidateId}/reject`
- [ ] **행동:** 다른 사용자의 상대·후보·신원 ID, 자기 자신, 상대에 속하지 않은 신원, 신원이 하나뿐인 상대를 변경한다.
- [ ] **Expected response:** 다른 사용자 데이터는 `404 NOT_FOUND`, 현재 상태와 맞지 않는 합치기·나누기는 `409 CONFLICT`다. 거절은 로그인 사용자의 상대만 기록하며 저장 상태는 사용자 범위 밖에서 바뀌지 않는다.

### TC-F18 — Gmail 재인증 실패는 자동 다시 시도하지 않음

- [ ] **Endpoint:** `GET /api/cron/gmail-sync`, `POST /api/connections/gmail`
- [ ] **준비:** Gmail 토큰 갱신이 `invalid_grant`를 반환하거나 메시지 조회가 권한 오류를 반환한다.
- [ ] **행동:** 크론을 실행하고, 이후 자동 재시도와 사용자의 수동 다시 시도를 각각 요청한다.
- [ ] **Expected response:** 연결 목록의 실패 종류가 `reauth_required`다. 다음 크론 대상에서 제외되고 수동 다시 시도는 `409 REAUTH_REQUIRED`를 반환한다. Gmail 재연결 후 다시 가져올 수 있다.

### TC-F19 — 잘못된 Gmail 기간과 가져오기 중 변경 거부

- [ ] **Endpoint:** `PATCH /api/connections/gmail`
- [ ] **Request:** `periodMonths`가 1~120 범위 밖이거나 정수가 아닌 요청, 또는 현재 `importing` 상태인 연결.
- [ ] **행동:** 잘못된 기간으로 변경하거나 진행 중인 가져오기의 기간을 바꾼다.
- [ ] **Expected response:** 잘못된 기간은 `400 INVALID_REQUEST`, 가져오기 중 변경은 `409 IMPORT_IN_PROGRESS`다. 설정과 현재 체크포인트는 바뀌지 않는다.

### TC-F03 — 로그인하지 않은 요청

- [ ] **Endpoint:** `GET /api/contacts`
- [ ] **Request:** 인증 정보 없이 요청.

- [ ] **근거:** [PRD 사용자와 권한](prd.md#4-사용자와-권한), [TSD API 설계](TSD.md#6-api-설계초안)
- [ ] **행동:** 로그인 없이 `GET /api/contacts`
- [ ] **Expected response:** `401`

### TC-F04 — 다른 사용자의 데이터

- [ ] **Endpoint:** `GET /api/contacts/{id}/messages`
- [ ] **Request:** 사용자 1의 인증으로 사용자 2 리소스 요청.

- [ ] **근거:** [PRD 사용자와 권한](prd.md#4-사용자와-권한), [PRD 품질 요구사항](prd.md#7-품질-요구사항)
- [ ] **준비:** 사용자 1과 사용자 2가 각자 상대를 가진다.
- [ ] **행동:** 사용자 1로 사용자 2의 상대 ID로 대화를 요청한다.
- [ ] **Expected response:** 모두 `404`. 응답에 사용자 2의 데이터가 없다.

### TC-F05 — Gmail 가져오기 실패

- [ ] **Endpoint:** `GET /api/connections/gmail/callback` 및 `GET /api/connections`
- [ ] **Request:** OAuth 콜백 성공 뒤 시작한 백그라운드 가져오기에서 Gmail 오류를 발생시키고 연결 상태를 조회한다.

- [ ] **근거:** [PRD Gmail 연결](prd.md#6-1-gmail-연결), [PRD 품질 요구사항](prd.md#7-품질-요구사항)
- [ ] **준비:** 가짜 Gmail 응답이 오류를 돌려준다.
- [ ] **행동:** 처음 가져오기를 실행한다.
- [ ] **Expected response:** 연결 목록 API의 상태가 `failed`다. 응답과 가져오기 로그에 토큰과 메일 본문이 없다.
- [ ] **화면 검증:** 연결 화면에서 가져오기 실패가 표시되어야 한다. 현재 화면은 OAuth 콜백의 실패와 API 조회 실패를 표시하며, DB의 가져오기 실패는 표시하지 않는다.

### TC-F09 — 위조된 슬랙 이벤트

- [ ] **Endpoint:** `POST /api/connections/slack/events`
- [ ] **Request:** 서명이 잘못되었거나 5분보다 오래된 Slack 이벤트 요청. 거부 응답은 `401`.

- [ ] **근거:** [TSD 슬랙](TSD.md#4-2-슬랙)
- [ ] **행동:** 서명이 틀린 요청을 `POST /api/connections/slack/events`로 보낸다.
- [ ] **Expected response:** 거부되고 메시지가 저장되지 않는다.

### TC-F10 — 카카오톡 연결 실패 (수동)

- [ ] **Endpoint:** 미정. 맥 화면 직접 읽기 모듈과 웹 앱의 연동 설계 후 확정한다.
- [ ] **Request:** 테스트 환경에서 접근성 권한을 거부하거나 카카오톡을 종료한 뒤 가져오기를 요청한다.
- [ ] **Expected response:** 실패 상태를 사용자에게 표시하고 기존 데이터는 유지한다. HTTP 상태 코드와 응답 형식은 미정이다.

### TC-F11 — 인스타그램 DM 연결 실패 (수동)

- [ ] **Endpoint:** 미정. 인스타그램 화면 직접 읽기 모듈과 웹 앱의 연동 설계 후 확정한다.
- [ ] **Request:** 허가된 시험 계정 환경에서 Instagram 로그아웃·계정 전환, 접근 권한 철회, 화면 구조 변경을 각각 재현한 뒤 갱신한다.
- [ ] **Expected response:** 실패 이유에 따라 재로그인·권한 확인·다시 시도를 안내한다. 직전 동기화 결과는 유지하고 실패한 읽기에서 새 데이터를 반영하지 않는다. 상태 코드와 응답 형식은 미정이다.
- [ ] **현재 확인:** 비로그인 웹에서 받은편지함 주소가 Instagram 로그인 화면으로 이동했다. 연결 모듈과 시험 계정에서 실패·복구 흐름의 확인이 남아 있다. [ADR 0006](adr/0006-인스타-DM-데이터-입력-방식.md#d안-1차-검증-2026-11-30)

### TC-F12 — 되돌릴 수 없는 합치기 되돌리기

- [ ] **Endpoint:** 미정 (로직은 `lib/conversations`의 `splitContact`)
- [ ] **Request:** 미정

- [ ] **행동:** 신원이 하나뿐인 상대, 없는 상대, 그 상대에 없는 신원을 떼어 내려고 한다.
- [ ] **Expected response:** 상대 목록이 바뀌지 않는다.

### TC-F13 — 채널 토큰 복호화 실패

- [ ] **Endpoint:** 없음 (로직은 `lib/db/tokens.ts`)
- [ ] **Request:** 없음

- [ ] **행동:** 다른 키로 되돌리기, 바뀐 저장 값 되돌리기, 암호화하지 않은 값 되돌리기, 32바이트가 아닌 키로 암호화를 시도한다.
- [ ] **Expected response:** 모두 오류가 난다. 틀린 토큰을 돌려주지 않는다.

### TC-F14 — 허용되지 않은 동기화 호출

- [ ] **Endpoint:** `GET /api/cron/gmail-sync`
- [ ] **Request:** `Authorization` 헤더 없이, 또는 다른 비밀값으로 호출

- [ ] **행동:** 크론 비밀값 없이 동기화를 부른다. 서버에 비밀값이 설정되지 않은 경우도 확인한다.
- [ ] **Expected response:** `401`. 동기화가 실행되지 않는다.

### TC-F15 — Gmail 권한 오류와 계속되는 한도 초과

- [ ] **Endpoint:** 없음 (로직은 `lib/connections/gmail/api.ts`)
- [ ] **Request:** 없음

- [ ] **행동:** 한도 초과가 아닌 403과, 계속 한도 초과인 응답으로 Gmail API를 부른다.
- [ ] **Expected response:** 권한 오류는 바로 실패한다. 한도 초과는 1, 2, 4, 8, 16, 32, 64초를 기다린 뒤에도 계속되면 실패한다.

### TC-F20 — 슬랙 연결 시작·동의 실패 복구

- [ ] **Endpoint:** `GET /api/connections/slack/start`, `GET /api/connections/slack/callback`
- [ ] **Request:** 슬랙 앱 설정(`SLACK_CLIENT_ID`·`SLACK_CLIENT_SECRET`) 없이 연결을 시작하거나, 동의 화면에서 취소해 `error=access_denied`로 돌아온다.

- [ ] **근거:** [이슈 #9](https://github.com/beyejin/popup-channel-hub/issues/9) 실패·복구 흐름 점검
- [ ] **Expected response:** 오류 JSON 화면에 멈추지 않고 `/connections`로 돌아간다. 설정이 없으면 `slack=failed`, 취소하면 `slack=denied`로 표시하며 토큰을 교환하지 않는다. 취소는 "연결을 취소했습니다", 실패는 "연결을 완료하지 못했습니다"로 문구를 나눈다.

### TC-F21 — 슬랙 불러오기 실패 원인과 복구 안내

- [ ] **Endpoint:** `POST /api/connections/slack/messages`
- [ ] **Request:** 슬랙이 토큰 취소·만료·권한 부족(`invalid_auth`, `token_revoked`, `missing_scope` 등)을 돌려주거나, 네트워크·서버 오류로 응답을 받지 못한다.

- [ ] **근거:** [이슈 #23](https://github.com/beyejin/popup-channel-hub/issues/23)
- [ ] **Expected response:** `502`와 함께 `reason`을 돌려준다. 다시 연결해야 하는 오류는 `reconnect`, 그 밖의 오류는 `retry`다. 받은편지함은 `reconnect`(연결이 사라진 `404` 포함)면 계정 연동으로 가는 링크를, `retry`면 처음부터 다시 불러오는 "다시 시도" 버튼을 보여 준다.

### TC-F22 — 받은편지함 Gmail 가져오기 실패 안내

- [ ] **Endpoint:** 받은편지함 `/inbox`, `POST /api/connections/gmail`
- [ ] **Request:** Gmail 연결이 `failed` 상태다.

- [ ] **근거:** [이슈 #12](https://github.com/beyejin/popup-channel-hub/issues/12), TC-F18, TC-S54
- [ ] **Expected response:** `reauth_required`면 계정 연동 링크, `retry_exhausted`면 "다시 시도" 버튼(다음 크론에 다시 가져오기 예약), `retryable`이면 자동 재시도 안내만 보여 주고 상태를 계속 확인한다.

### TC-F16 — 잘못된 페이지 범위

- [ ] **Endpoint:** `GET /api/contacts?limit=51`
- [ ] **Request:** 로그인 후 범위를 벗어난 `limit`이나 음수·정수가 아닌 `offset`으로 요청한다.
- [ ] **Expected response:** `400 INVALID_REQUEST`. 목록 조회를 수행하지 않는다.
