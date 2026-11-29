# ADR 0004. Gmail 데이터 입력 방식

- 날짜: 2026-11-29
- 상태: `proposed` (팀 합의 전)
- 관련: [PRD](../prd.md), [PRD "Gmail 연결"](../prd.md#gmail-연결), [PRD 7절](../prd.md#7-구현-참고-데이터-흐름과-폴더), [ADR 0002](0002-사용자-AI와-MCP-기반-구조.md)

## 배경

- 첫 MVP 흐름은 **Gmail 연결 → 사람별 → 주제별 → 채팅 형태로 보기**입니다(PRD).
- PRD가 요구하는 것: 받은 메일과 보낸 메일, 최근 3개월 기본, 기간 변경, 새 메일 자동 반영, 발신자·수신자·제목·시각·본문·답장 묶음 정보.
- 분류·검색·요약에 본문이 필요하므로 **제목만 읽는 권한으로는 부족합니다.**
- 사용자에게 귀찮은 행동을 시키지 않는다는 원칙이 있습니다.
- PRD는 개인 구독형 SaaS 방향을 검토하고 있고, ADR 0002(사용자 AI와 MCP)는 그 방향에 맞춰 다시 검토해야 하는 상태입니다.

## 선택지

| 방식 | 하는 일 | 장점 | 단점 |
| --- | --- | --- | --- |
| A. Gmail API + Google 로그인(OAuth) | 사용자가 Google 계정으로 동의하면 우리 서버가 메일을 읽음 | 공식 방식. 받은·보낸 메일, 답장 묶음(`threadId`), 변경 내역(`history`) 모두 제공. 새 메일 알림(`watch`) 가능 | 본문을 읽는 권한(`gmail.readonly`)은 Google의 **제한 범위**라 공개 출시 전 앱 검증과 연 1회 보안 평가가 필요함 |
| B. IMAP + 앱 비밀번호 | 사용자가 앱 비밀번호를 만들어 입력 | Gmail 외 메일에도 같은 방식 적용 가능 | 2단계 인증과 앱 비밀번호 생성이 필요해 사용자 수고가 큼. 우리가 비밀번호를 보관해야 함. 답장 묶음 정보가 약함 |
| C. Google 테이크아웃(mbox) 업로드 | 사용자가 메일 보관 파일을 내려받아 올림 | 검증 절차 없이 바로 가능 | 실시간이 아님. 파일이 크고 준비에 시간이 걸림. 사용자 수고가 큼 |
| D. 자동 전달 주소 | 사용자가 Gmail 전달 규칙으로 우리 주소에 메일을 보냄 | 연결이 단순함 | **보낸 메일이 안 들어옴.** 지난 메일도 안 들어옴 |
| E. 사용자 AI의 Gmail MCP | 사용자가 쓰는 AI 클라이언트가 Gmail 커넥터로 읽음(ADR 0002) | 우리가 Google 검증을 받지 않아도 됨 | 우리 화면에서 상대별·주제별로 미리 정리해 두기 어려움. SaaS 방향과 맞는지 재검토 중 |

## 결정(제안)

- **MVP:** A로 갑니다. 권한은 `gmail.readonly` 하나로 시작합니다. 답장 기능을 넣을 때 보내기 권한을 따로 추가합니다.
  - 처음 연결 때 최근 3개월을 가져오고(`messages.list` + 기간 검색어), 이후에는 `history.list`로 바뀐 것만 가져옵니다. PRD의 "새 메일 중심 갱신"과 맞습니다.
  - 새 메일 알림(`users.watch` + Pub/Sub)은 주기적 확인으로 먼저 만들고, 사용자가 늘면 바꿉니다.
- **검증 전 운영:** Google Cloud 앱을 "테스트" 상태로 두고 테스트 사용자(최대 100명)로 데모와 인터뷰를 합니다. 테스트 상태에서는 로그인 토큰이 7일마다 만료되는 것으로 알려져 있어(재확인 필요) 재연결 안내가 필요합니다.
- **공개 출시 전:** 제한 범위 앱 검증과 보안 평가(CASA)를 받습니다. 비용과 기간은 확인해야 합니다.
- **제외:**
  - B는 사용자 수고와 비밀번호 보관 위험 때문에 제외합니다. Gmail 외 메일을 지원할 때 다시 봅니다.
  - D는 보낸 메일이 빠져서 "주고받은 메일을 함께 보기"를 만족하지 못합니다.
- **보조 후보:** C는 검증 전에 테스트 사용자 수를 넘겨야 할 때 임시 방법으로 남깁니다.
- **E와의 관계:** ADR 0002를 재검토하면서 정합니다. 이 ADR은 우리 서버가 직접 읽는 경우를 기준으로 씁니다.

## 근거

- Google은 `gmail.readonly`를 제한 범위로 분류합니다. 제한 범위 데이터를 서버에 저장하거나 전송하는 앱은 보안 평가를 받아야 하고, 평가는 매년 갱신합니다.
- 보안 평가 면제 조건(공유하지 않는 개인용, 100계정 미만, 테스트 상태 등)은 자료마다 표현이 달라 Google 원문으로 다시 확인해야 합니다.
- 메일을 사용자 기기에서만 처리하고 결과만 서버로 보내면 보안 평가를 피할 수 있는지 묻는 개발자 질문이 있지만 답이 없습니다.

출처:

- [Gmail API 권한 범위](https://developers.google.com/workspace/gmail/api/auth/scopes)
- [Google 제한 범위 검증](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification)
- [Google Cloud 도움말: 제한 범위](https://support.google.com/cloud/answer/13464325)
- [Nylas: Google 검증과 보안 평가 안내](https://developer.nylas.com/docs/provider-guides/google/google-verification-security-assessment-guide/)
- [Google 개발자 포럼: 기기 내 처리와 CASA](https://discuss.google.dev/t/gmail-restricted-scope-is-the-casa-assessment-required-when-mail-is-processed-on-device-and-only-a-derived-subscription-list-reaches-our-server/398372)

## 결과와 남은 확인

- `connections/gmail`은 Google 로그인, 처음 가져오기, 변경분 가져오기, 공통 메시지 변환을 맡습니다([PRD 7절](../prd.md#7-구현-참고-데이터-흐름과-폴더)).
- 메일 본문을 서버에 저장하므로 저장 위치·보관 기간·삭제·토큰 보호를 먼저 정해야 합니다([PRD 6절](../prd.md#6-제약과-남은-결정)).
- 미확인:
  - 보안 평가 비용·기간과 면제 조건의 현재 문구
  - 테스트 상태 토큰 만료 기간
  - 최근 3개월 가져오기에 걸리는 시간과 API 사용량 한도
  - Google Workspace(회사 계정) 사용자가 관리자 승인을 받아야 하는지

## 변경 이력

| 날짜 | 변경 | 근거 |
| --- | --- | --- |
| 2026-11-29 | 최초 작성(`proposed`) | PRD의 Gmail 요구사항, Google 권한 정책 웹 확인 |
