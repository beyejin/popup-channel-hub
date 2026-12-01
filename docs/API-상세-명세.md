# 상대와 검색 API 상세 명세

- 상태: `proposed` · 기존 PRD와 TSD의 구현 제안. 구현 완료를 뜻하지 않는다.
- 관련: [TSD 6장](TSD.md#6-api-설계초안), [테스트](TEST_CASE.md), [상대 묶기 결정](adr/data-identity/0010-상대-묶기와-동일인-합치기.md)

## 공통 계약

모든 API는 로그인 세션의 사용자만 대상으로 한다. 사용자 ID는 요청에서 받지 않는다. JSON 응답과 `Cache-Control: no-store`를 사용한다. 시각은 오프셋이 포함된 ISO 8601 문자열이며 ID는 클라이언트가 해석하지 않는 문자열이다. 선택 값이 없는 경우 `null`, 목록이 없으면 `[]`를 반환한다. 응답의 원문과 토큰을 로그에 남기지 않는다.

오류는 `{ "error": { "code": "...", "message": "..." } }`다. `400 INVALID_REQUEST`는 형식이나 범위가 잘못된 요청, `401 UNAUTHENTICATED`는 세션 없음, `404 NOT_FOUND`는 없거나 다른 사용자 소유인 항목, `409 CONFLICT`는 현재 상태와 양립하지 않는 요청, `502 UPSTREAM_ERROR`는 외부 채널 오류, `500 INTERNAL_ERROR`는 그 밖의 서버 오류다. 외부 오류에는 토큰·원문·스택을 넣지 않는다. 기존에 구현된 연결 API의 오류 형태는 이 계약의 적용 대상이 아니다.

목록의 `limit`은 1~50 정수(기본 20), `offset`은 0 이상 정수(기본 0)다. 범위를 벗어나거나 정수가 아니면 400이다. 목록 응답은 `{ "items": [...], "limit": 20, "offset": 0, "hasMore": false }`이며 `hasMore`는 다음 항목의 존재를 뜻한다. 동시 데이터 변경 중 offset 방식은 항목 중복·누락이 생길 수 있다.

## 공통 객체

- `channel`: `gmail`, `slack`, `kakao`, `instagram` 중 하나. 실제 지원 채널만 반환한다.
- `Identity`: `{ "id": "...", "channel": "gmail", "displayName": "..." }`. ID는 신원을 합치고 나눌 때 쓴다.
- `Message`: `{ "id": "...", "channel": "gmail", "conversationId": "...", "direction": "sent|received|unknown", "sender": { "id": "...", "displayName": "..." } | null, "sentAt": "...", "subject": null, "bodyText": null, "cc": [{ "id": "...", "displayName": "..." }], "attachments": [{ "name": "..." }], "sourceUrl": null, "sourceThreadId": null }`. `subject`, `bodyText`, `sourceUrl`, `sourceThreadId`는 문자열 또는 null이다. `cc`는 상대 목록을 만들지 않는다.
- `Location`: `{ "kind": "contact|room", "id": "..." }`. 검색된 메시지가 보이는 위치. 여러 수신자에게 보이는 메일은 여러 위치가 될 수 있다.
- 메시지의 정렬은 `sentAt` 내림차순, 동시각이면 `id` 내림차순이다.

## 조회

### `GET /api/contacts?limit=&offset=`

현재 구현은 저장된 Gmail만 조회한다. 응답에 `"coverage": ["gmail"]`을 넣어 슬랙이 포함되지 않았음을 알린다. 상대 ID는 저장된 `contacts.id`이며 합치기 정보가 반영된다. 방 연결은 아직 반영하지 않는다.

`items`에는 `{ "kind": "contact|room", "id": "...", "title": "...", "lastMessageAt": "...", "preview": "...", "channels": ["gmail"] }`을 반환한다. 마지막 메시지 시각 내림차순, 같으면 ID 내림차순이다. 연결이 없거나 메시지가 없으면 빈 목록이다. 사용자가 상대 안에 넣은 방은 독립 목록에서 제외한다. TC-S04, S05, S09.

### `GET /api/contacts/{id}/messages?limit=&offset=`

현재 구현은 저장된 Gmail만 조회하며 응답에 `"coverage": ["gmail"]`을 포함한다. 상대 ID는 저장된 `contacts.id`이며 합치기 정보가 반영된다. 방 연결은 아직 반영하지 않는다.

`{ "contact": { "id": "...", "displayName": "...", "identities": [Identity] }, "items": [Message], "rooms": [{ "id": "...", "title": "...", "channel": "slack" }], "limit": 20, "offset": 0, "hasMore": false }`를 반환한다. `items`는 개인 대화만 포함하고 넣은 방은 `rooms`에서 구분한다. 없는 상대는 404다. 메일의 To가 여럿이면 각 상대에서 같은 메시지 ID를 반환하고 CC만 있는 사람은 상대가 되지 않는다. TC-S05~S07, S25.

### `GET /api/rooms/{id}/messages?limit=&offset=`

`{ "room": { "id": "...", "title": "...", "channel": "slack", "members": [Identity] }, "items": [Message], "limit": 20, "offset": 0, "hasMore": false }`를 반환한다. 없는 방은 404다. 개인 대화와 방 메시지는 섞지 않는다. TC-S09, S25.

### `GET /api/search?q=&limit=&offset=`

`q` 앞뒤 공백을 제거한 뒤 1~100자여야 한다. 상대 이름, 메일 제목, 메시지 본문을 영문 대소문자 구분 없이 부분 일치한다. `{ "items": [{ "messageId": "...", "channel": "gmail", "sentAt": "...", "subject": null, "bodyText": null, "locations": [Location] }], "limit": 20, "offset": 0, "hasMore": false }`를 반환한다. 메시지별 결과는 한 번이며 최신순이다. 슬랙은 현재 불러온 메시지에서 검색한다. 현재 구현은 Gmail만 검색하며 `"coverage": ["gmail"]`을 반환한다. TC-S12, S13, F01, F02.

## 상대 변경

변경 요청은 `Content-Type: application/json`을 사용하며 요청 본문이 잘못되면 400이다. 없는 ID 또는 다른 사용자 소유 ID는 404다. 변경은 원본 메시지를 바꾸지 않는다.

- `GET /api/contacts/{id}/merge-candidates?limit=&offset=`: 목록 `items`는 `{ "contact": { "id": "...", "displayName": "...", "identities": [Identity] }, "matchedBy": ["email" | "displayName"] }`. 다른 채널 신원 중 표시 이름 완전 일치 또는 같은 이메일 주소인 상대만 제안한다. 거절한 후보는 제외한다. 조회만으로 합치지 않는다. 현재 저장된 Gmail 기준이다. TC-S24, S49.
- `POST /api/contacts/{id}/merge`: 요청 `{ "contactId": "..." }`, 성공 200 `{ "contact": { "id": "...", "displayName": "...", "identities": [Identity] } }`. 경로의 상대를 유지하고 본문의 상대를 합친다. 자기 자신과 합치면 409다. 현재 DB에 저장된 신원만 합친다. TC-S08, S24, S47.
- `POST /api/contacts/{id}/split`: 요청 `{ "identityId": "..." }`, 성공 200 `{ "contact": { "id": "...", "displayName": "...", "identities": [Identity] }, "splitContact": { "id": "...", "displayName": "...", "identities": [Identity] } }`. 상대에 속한 신원 하나를 분리한다. 하나뿐인 신원을 분리하거나 그 신원이 해당 상대에 없으면 409다. TC-S29, S48, F12.
- `POST /api/contacts/{id}/merge-candidates/{candidateId}/reject`: 본문 없음, 성공 204. 두 상대의 신원 쌍을 저장해 다시 제안하지 않는다. 이미 거절한 요청도 204다. TC-S26, S49.
- `POST /api/contacts/{id}/rooms`: 요청 `{ "roomId": "...", "title"?: "...", "kind"?: "group|channel" }`. 슬랙 방(`slack:팀:conv:채널`)은 저장된 방이 없으므로 `title`(1~200자)과 `kind`가 필요하고, 사용자의 해당 워크스페이스 연결에 제목·종류·외부 ID만 가진 행을 만든다. 저장된 방은 `roomId`(UUID)만 보낸다. 대상은 DB에 저장된 상대(UUID)뿐이다. 성공 204. 방 하나는 한 상대에게만 넣을 수 있다. 이미 다른 상대에 있으면 409, 같은 상대에 있으면 204다. TC-S25.
- `DELETE /api/contacts/{id}/rooms/{roomId}`: 본문 없음, 성공 204. 해당 상대에 속하지 않는 방은 404다. 방을 상대 목록으로 돌린다. TC-S30.

## 구현 순서와 검증

1. 사용자별 DB 조회와 상대 ID의 저장 계약을 만든다. 0005 마이그레이션으로 기존 Gmail 신원을 기본 상대에 연결하고, 가져온 메시지와 상대 연결을 사용자 범위로 저장한다(TC-S46). 사용자 격리 테스트를 먼저 작성한다.
2. 상대 목록과 개인 대화 조회를 TC-S04~S07로 검증한다. 슬랙은 저장하지 않는 경로와 통합 계약을 정한 뒤 포함한다.
3. 검색을 TC-S12, S13, F01, F02로 검증한다.
4. 상대 합치기·분리와 후보 거절 API는 구현했다. DB 마이그레이션을 적용한 뒤 TC-S47~S49와 F17로 저장 후 재조회, 잘못된 변경, 사용자 격리를 확인한다.
5. 방 넣기·빼기와 방 조회를 TC-S09, S25, S30으로 검증한다.
6. 각 단계에서 명세·테스트·구현을 같은 변경에 맞추고 전체 검사와 빌드를 실행한다. 화면 연결은 화면 담당 범위와 별도로 조율한다.

## 확인이 필요한 통합 경계

현재 슬랙은 로그인 사용자별로 암호화한 연결 정보만 DB에 두고, 메시지는 브라우저에서 기존 가짜 데이터와 합친다. Gmail 메시지와 사람별 매핑은 사용자별 DB에 저장한다. Slack 메시지 저장 없이도 채널별 사람 합치기와 거절 기록을 재접속 후 복원하려면 Slack 신원·방 식별자 등 메타데이터의 보관 가능 범위와 조직 승인을 먼저 확인해야 한다. 현재 Slack 로더는 프로필 이메일도 반환하지 않으므로 이메일 일치 후보를 만들 근거가 없다. 이 부분은 정책 확인 후 구현한다.
