# 팝업 채널 허브

팝업 업무 관계자가 여러 채널에 흩어진 대화 이력을 한곳에서 보고 검색하도록 돕는 서비스입니다. 문의별 답변 상태와 후속 작업 관리는 제공하지 않습니다. 개인 대상 구독형 SaaS를 방향으로 두고, 첫 MVP는 Gmail, 슬랙, 카카오톡, 인스타그램 DM을 다룹니다.

## 첫 MVP 방향

대화 이력이 채널마다 흩어져 있어 다시 찾기 어렵습니다. 첫 MVP는 채널별 메시지를 상대별·대화방별로 모아 보여 주고 검색하는 데 집중합니다. 문의 처리, 답변 상태, 후속 작업은 제품 범위에서 제외했습니다([이슈 #1](https://github.com/beyejin/popup-channel-hub/issues/1)).

대화는 사람별로 묶고 최신순으로 보여 주며, 메시지에 채널을 표시하고 본문 원문을 우선합니다. 요약과 주제 분류는 1차 MVP에서 제외합니다([PRD 범위](docs/prd.md#3-범위)).

슬랙은 메시지를 저장하지 않고 내부 테스트 워크스페이스에서 화면을 열 때 불러오는 방향에 예진이 동의했습니다. 설치 승인과 신원 ID의 최소 보관 조건을 태웅·예진이 확인하기 전까지 외부 조직·유료·공개 배포는 보류합니다([ADR 0005](docs/adr/0005-슬랙-데이터-입력-방식.md#정책-확인과-팀-검토안-8-2026-11-30)).

제품 전체 방향에는 서비스에서 답장 보내기도 포함합니다. 1차 MVP는 대화를 모아 보는 데 집중하며, 답장 기능은 1차에서 제외하는 것으로 가정합니다([PRD 범위](docs/prd.md#3-범위), 팀 검토 전).

- [제품 요구사항(PRD)](docs/prd.md): 무엇을 만드는지, 범위, 결정 사항과 가정
- [기술 설계(TSD)](docs/TSD.md): 구조, 채널 연결, API, 보안, 검증 계획
- [DB 설계 초안](docs/DATABASE.md): 데이터와 저장 방식 제안
- [테스트 케이스](docs/TEST_CASE.md): PRD 동작을 확인할 성공·실패 케이스
- [서비스 연결 확인 기록](docs/연결-확인-기록.md)

## 현재 코드 상태

실제 `/inbox`는 로그인 사용자의 DB에 저장된 Gmail 메시지를 보여 주고, Slack이 연결되어 있으면 최근 60일 메시지를 화면을 연 동안 불러와 날짜·발신자·방향·채널·스레드 답글이 구분되는 채팅 타임라인으로 표시합니다. Slack 메시지는 서버에 저장하지 않으며, Events API로 열린 화면을 갱신하는 실시간 전달은 아직 구현되지 않았습니다. 미리보기 경로(`/preview`)는 샘플 데이터를 사용합니다. Gmail 로컬 OAuth와 실제 받은편지함 표시를 확인했고, Slack은 테스트 워크스페이스에서 로컬·배포본 연결과 읽기를 확인했습니다. Gmail과 Slack을 같은 로그인 계정에서 함께 보는 시험은 남아 있습니다([확인 기록](docs/연결-확인-기록.md)).

## 기존 데모 실행

```bash
npm install
cp .env.example .env.local
npm run dev
```

요약 API를 사용하려면 `.env.local`에 `ANTHROPIC_API_KEY`가 필요합니다. 실제 대화 파일은 `data/private/`에만 두고 커밋하지 않습니다.

## 문서와 작업 규칙

- [공통 작업 규칙](AGENTS.md): Codex가 읽는 기준이며, [Claude 지침](CLAUDE.md)과 [Gemini 지침](GEMINI.md)도 같은 기준을 참조합니다.
- [작업 검증 루프](docs/작업-검증-루프.md): 작업 단위, 실패 처리와 인수인계 방법
- [자동 검증](.github/workflows/verify.yml): 커밋 전 훅은 `npm run verify`, 푸시 전 훅은 추적 파일의 미커밋 변경을 막고 `npm run build`를 실행하며 CI도 두 명령을 실행합니다([결정 기록](docs/adr/0009-코드-품질-검사.md)). 서식 검사는 Git이 추적하는 파일을 대상으로 합니다. 2026-12-01 확인 기준 GitHub `main`은 보호되지 않고 필수 상태 검사가 없어 CI가 푸시를 원격에서 막지는 않습니다.
- Vercel 배포용 커밋은 연결된 GitHub 계정의 인증된 이메일 또는 그 계정의 GitHub `noreply` 주소를 사용합니다([상세 규칙](AGENTS.md)).
- [구조와 담당 범위](ARCHITECTURE.md) · [담당 브리프](docs/BRIEFS.md): 1차 MVP 폴더별 담당(예진·태웅)과 기존 데모 구조
- [설계 결정](docs/adr/): 현재 제품 범위는 대화 이력 보기·검색이며 AI 기능과 공급자는 정하지 않음. 사용자 AI·MCP는 채택되지 않은 이전 제안([ADR 0002](docs/adr/0002-사용자-AI와-MCP-기반-구조.md))
- [Vercel Hobby 배포 운영 제안](docs/adr/0016-비공개저장소-Vercel-Hobby-배포운영.md): 비공개 저장소를 유지하고 소유자 작성 통합 커밋으로 배포하는 흐름(팀 합의 전)

## 할 일과 남은 문제

- [x] PRD에 MVP 명세와 기능별 구조 초안 통합
- [x] 주제 분류: 1차 제외, 나중에 사람별 대화 안의 필터로 넣기로 결정
- [ ] 첨부파일 처리 결정
- [x] 사람별 묶기·최신순·채널 표시·원문 보기 구현 소요 시간 추정 및 팀 공유 ([추정](docs/구현-시간-추정.md))
- [x] 문의별 답변 상태·후속 작업을 제외하고 대화 이력 표시 중심으로 범위 결정 ([이슈 #1](https://github.com/beyejin/popup-channel-hub/issues/1))
- [ ] 기능별 미정 사항 결정 및 팀 합의
- [x] 문서를 PRD·TSD·테스트 케이스로 나누고 PRD의 미정 사항을 가정으로 정리 (team-todo-codex 구성 참고)
- [x] PRD·TSD·테스트 케이스 정합성 검토 ([#3](https://github.com/beyejin/popup-channel-hub/issues/3)). 구현 상태와 팀 확인이 필요한 결정을 [TSD 검토표](docs/TSD.md#prdtsd테스트-케이스-정합성-검토)에 기록함.
- [ ] Slack 정책 확인([#8](https://github.com/beyejin/popup-channel-hub/issues/8)): 공식 문서상 기본은 멤버 앱 설치이며 워크스페이스 오너가 앱 승인을 요구할 수 있다. Gachon Cocone School에서는 현재 계정에 관리자 메뉴가 보이지 않아 실제 승인 설정과 앱 범위를 확인하지 못했다. API Terms상 앱 운영 조직 밖에서 쓸 때 설치 조직의 API 데이터 사용·처리·저장 승인이 필요하며, OAuth 범위 동의만으로 조직 승인을 충족한다고 단정하지 않는다. 태웅은 내부 설치 승인과 앱 범위를, 예진은 외부 조직 승인 권한과 최소 ID 보관 허용 범위를 확인해야 한다. 운영안은 `proposed`다. Gmail 가져오기 기간 설정 화면은 별도 미완료 항목이다.
- [ ] Slack 열린 뷰어 실시간 갱신: Events API 이벤트를 화면에 전달할 임시 통신 경로 또는 열린 화면의 Web API 재조회 방식을 결정한다. 현재 화면은 진입·새로 고침 때만 최신 메시지를 불러온다([ADR 0005](docs/adr/0005-슬랙-데이터-입력-방식.md)).
- [x] ADR 0005의 슬랙 60일 조회 범위, ADR 0007(DB 운영), 0010(상대 묶기), 0011(Google 로그인) 결정. ADR 0005의 비저장·메타데이터 운영안은 별도 제안 상태다. AI 기능은 현재 범위에서 제외하며 공급자·MCP를 선택하지 않음([ADR 0002](docs/adr/0002-사용자-AI와-MCP-기반-구조.md), [#4](https://github.com/beyejin/popup-channel-hub/issues/4))
- [ ] 카카오톡·인스타그램의 지원 범위와 연결·저장 방식 결정 ([PRD 아직 정하지 않은 것](docs/prd.md#9-4-아직-정하지-않은-것))
- [x] DB와 저장 방식 설계 초안 작성
- [x] PostgreSQL과 Vitest 선택(예진 결정, 팀 검토 전)
- [x] PostgreSQL 호스팅과 운영 방식 결정: Supabase 서울 리전, 연결된 동안 보관, 토큰만 앱 암호화 ([ADR 0007](docs/adr/0007-데이터베이스-저장-방식.md))
- [x] 슬랙 API 약관 적용 범위 재확인: 장기 저장 금지는 Data Access·Real-Time Search API 조항이며 현재 코드는 Web API를 사용한다. 외부 조직 API Data(메타데이터 포함)는 조직 승인과 최소 보관이 필요하다. 연결 표에는 워크스페이스·사용자 ID가 저장돼 있어 보관 허용 여부와 삭제 시점의 팀 확인이 남았다([ADR 0005](docs/adr/0005-슬랙-데이터-입력-방식.md#정책-확인과-팀-검토안-8-2026-11-30))
- [x] 배포 환경 설정: Vercel에 GitHub 저장소 연결·Production 배포, Supabase Cron 5분 호출 설정 및 실제 실행 확인
- [x] Vercel 커밋 이메일: 이 checkout에 GitHub ID 기반 `noreply`를 설정하고 `.local` 주소 금지 규칙을 [AGENTS.md](AGENTS.md)에 기록
- [x] Vercel 배포 사례 기록: 소유자 작성 `5c7eb63` Production 완료, 협업자 작성 `8f5949a` 배포 차단
- [ ] 최신 앱 코드 커밋 (`fbbec4c`) Vercel 배포 상태 재확인 및 Hobby 배포 작성자 운영안 팀 검토 ([ADR 0016](docs/adr/0016-비공개저장소-Vercel-Hobby-배포운영.md))
- [x] Supabase Free 플랜의 일시 중지 조건 확인: 7일 동안 DB 활동이 낮으면 자동 중지될 수 있음. 5분 Gmail 크론이 DB를 주기적으로 조회·갱신하지만 중지 제외를 보장하진 않으므로 소유자 경고 메일 확인 필요 ([공식 안내](https://supabase.com/docs/guides/platform/free-project-pausing))
- [x] Vitest 설치와 테스트 스크립트 설정
- [x] IntelliJ HTTP Client로 API 확인 ([summary.http](app/api/summary/summary.http): 잘못된 요청 400 확인, 정상 요청은 API 키가 없어 502까지만 확인)
- [x] 기존 린트 및 서식 오류 정리와 CI에 린트, 서식, 테스트 검사 추가
- [x] 로컬 훅과 CI의 공통 검증 명령 및 작업 루프 정리 (팀 검토 전)
- [x] ESLint 10 설치 경고 확인 ([#6](https://github.com/beyejin/popup-channel-hub/issues/6)). Next.js 16.4.6의 `eslint-plugin-import` 2.32.0·`eslint-plugin-jsx-a11y` 6.10.2는 ESLint 9까지, `eslint-plugin-react` 7.37.5는 9.7.0 이상 10 미만까지 peer 범위를 선언한다. Node 24.20.0·npm 11.19.0의 격리 환경에서 `npm ci`가 세 peer 경고와 함께 성공했고 `npm run lint`와 세 플러그인의 대표 규칙 실행을 확인했다. ESLint 9는 지원이 종료됐고 Next.js 16.4는 10을 지원하므로 ESLint 10.16.0을 유지한다. [Next.js 지원 안내](https://nextjs.org/docs/app/guides/upgrading/version-16#installation-fails-after-upgrading-eslint) · [ESLint 지원 일정](https://eslint.org/version-support/)
- [x] Gmail API 학교 계정 읽기 확인 (받은·보낸 메일 목록과 기본 정보, [확인 결과](docs/연결-확인-기록.md))
- [x] Gmail API 본문 데이터·스레드 소속·변경 이력 조회 확인 ([결과](docs/연결-확인-기록.md))
- [x] 다른 계정에서 보낸 시험 메일의 학교 Gmail 수신과 변경 이력 감지 확인 ([결과](docs/연결-확인-기록.md))
- [x] Gmail 실제 3개월 가져오기와 수동 동기화 후 시험 메일 DB 저장 확인
- [x] Gmail 자동 크론 실행 확인(2026-11-30 10:20·10:25 KST): Supabase Cron 두 차례 연속 성공, API 200(`done: 1`, `failed: 0`), `last_synced_at` 갱신
- [x] 새 Gmail 메일의 자동 DB 저장 확인(2026-11-30 10:25 KST): 본인 계정 테스트 메일 1건이 수동 동기화 없이 저장됨(298→299)
- [x] Gmail 실제 답장 스레드 검증(2026-11-30): DB에서 보냄·받음 메시지가 함께 있는 스레드 34개, 메시지 3개 이상인 스레드 6개 확인
- [x] Slack 앱 실제 읽기 검증([#9](https://github.com/beyejin/popup-channel-hub/issues/9), 2026-11-30 태웅): 테스트 워크스페이스에서 로컬 https로 동의 취소·연결·빈 결과·채널·스레드·DM 읽기·해제를 확인했다([기록](docs/연결-확인-기록.md#테스트-워크스페이스-slack-연결읽기해제-확인-2026-11-30)). 앱 설정이 없을 때와 동의 취소 시 연결 화면으로 돌아가게 고쳤다(TC-F18).
  - [x] 배포본 Slack 연결(2026-11-30): Vercel Production에 Slack 값 세 개를 넣고 재배포한 뒤 `popup-channel-hub.vercel.app`에서 연결·읽기·해제를 확인했다
  - [x] 테스트용 Slack 앱의 Client Secret·Signing Secret 재발급 후 Vercel·로컬 값 교체, 배포본 재연결 확인, 예전 Client Secret 폐기(2026-12-01)
  - [x] 후속 이슈 #21 나와의 DM 표시, #22 스레드 답글 구분, #23 취소·실패 문구 분리와 불러오기 실패 재연결·다시 시도 안내, #24 워크스페이스 이름 저장(2026-12-01, 자동 테스트로 확인)
  - [ ] 남은 확인: 배포본에서 위 네 가지 화면 직접 확인, 기존 연결은 다시 연결해야 워크스페이스 이름이 채워짐, 다른 사람과의 DM은 두 번째 테스트 계정으로 확인 필요
- [ ] 이전 기록에서 노출된 데스크톱 OAuth 클라이언트 비밀번호 상태 재확인 및 폐기·교체. [연결 확인 기록](docs/연결-확인-기록.md)에는 노출된 새 비밀번호가 사용 설정 상태라고 적혀 있어 현재 콘솔 확인이 필요함
- [x] 기존 데모의 화면 컴포넌트와 공유 타입을 책임별로 분리 (기존 타입 경로 유지)
- [x] MVP 구조와 담당 범위 정리: [ARCHITECTURE](ARCHITECTURE.md)에 MVP 폴더별 담당 표, 공통 메시지 형식은 `lib/messages`로 확정. 빈 `lib/summaries`·`lib/preferences` 삭제, 온보딩은 MVP 제외
- [x] 공통 메시지 형식 보강: `mergeImport`(다시 가져와도 신원·대화방 하나), `connectionId`, 슬랙 DM 대화방 구성원, 숨은 참조, 첨부 이름, 원문 링크 (TC-S34~S36). 예진 확인 필요
- [x] 문의 답변 상태 기능 제거: `lib/inquiries`, `/api/contacts`, `/inbox`와 관련 테스트 정리
- [ ] 슬랙·Gmail 연결 구현 시 `mergeImport`와 DM `memberIdentityIds` 채우기, 받는 사람 없는 메시지의 `direction` 확인
- [x] Claude·Codex·Gemini 공통 규칙과 타입 검사·빌드 CI 연결
- [ ] 팀 협업 컨벤션 결정 (초안: [CONVENTIONS](docs/CONVENTIONS.md), 팀 검토 전)
- [x] 1차 MVP 담당 분담: 예진(로그인·DB, Gmail, API·저장소), 태웅(슬랙, 화면, 카톡·인스타 조사) ([브리프](docs/BRIEFS.md))
- [ ] 1차 MVP 구현과 기능별 검증
  - [x] 메시지·상대별 대화·검색의 순수 로직 (`lib/messages`, `lib/conversations`, `lib/search`). 가짜 데이터로 TC-S02(로직), S04~S09, S12, S13(이동 위치), S21, S22, F01, F02를 Vitest로 확인. 새 공통 메시지 형식은 `lib/messages/index.ts`에 있으며 팀 검토 전
  - [x] Google 로그인(Better Auth 1.7, ADR 0011): Supabase 서울 프로젝트에 로그인 표 생성([0001_auth.sql](lib/db/migrations/0001_auth.sql)), `/login` 버튼 연결, 로컬에서 학교 계정 로그인과 세션 저장 확인. 같은 Google 프로젝트에서 전에 허용한 `gmail.readonly`가 로그인 토큰에 섞여 와서 로그인 토큰은 저장하지 않음. DB 연결은 Supabase CA 인증서(`lib/db/supabase-ca.ts`, 2031-04 만료)로 검증
  - [x] 로그인 필요 화면 보호(`proxy.ts`, 쿠키만 보는 빠른 확인), 채널 토큰 암호화(`lib/db/tokens.ts`, TC-S38·F13)
  - [x] Gmail 연결 시작·콜백(`/api/connections/gmail/start`·`callback`): `gmail.readonly`만 요청하고 계정 선택 화면을 띄움. 학교 계정으로 연결해 `connections`에 주소와 암호화된 refresh token 저장 확인.
  - [x] Gmail 처음 3개월 가져오기: 연결 직후 응답을 보낸 뒤(`after`) 받은·보낸 메일을 공통 형식으로 바꿔 DB에 저장. 가짜 Gmail 응답으로 TC-S01·S02·F05 확인, 실제 DB 저장소는 가짜 데이터로 중복 방지와 연결 삭제 시 함께 삭제를 확인. 학교 계정 297개를 약 134초에 가져와 저장하고 상태와 동기화 시작점을 확인함. 새 페이지 체크포인트로 시간 초과 뒤에도 이어서 가져옴(TC-S42)
    - [x] Gmail 기간 설정·실패 복구 API: 1~120개월 기간을 저장하고, 기간 축소 때 기존 메일을 보존함. 일시 오류는 최대 3회 자동 재시도하고 권한 오류는 재연결이 필요함([ADR 0015](docs/adr/0015-Gmail-가져오기-재개와-예약-동기화.md), TC-S52~S54, F18~F19)
    - [ ] `/connections` 화면에서 가져오기 기간을 선택하고 변경 API에 연결
  - [x] Gmail 새 메일 동기화(`/api/cron/gmail-sync`, TC-S39·S40·F14): refresh token으로 접근 토큰을 갱신하고 `history.list`로 바뀐 것만 가져옴. 시작점이 만료되면 3개월을 다시 가져옴. 실제 학교 계정 토큰 갱신 확인. Supabase Cron 5분 호출과 실제 실행 성공 확인(2026-11-30)
  - [x] 연결 목록 `GET /api/connections`(토큰 제외), Gmail 연결 해제 `DELETE /api/connections/gmail`(토큰 취소 후 삭제, TC-S18). 임시 사용자로 Gmail만 지워지고 슬랙은 남는 것 확인(TC-S23)
  - 남은 것: `/connections`의 `?gmail=` 결과 안내 문구 확인. 학교 계정 시험 메일의 수동 동기화 후 DB 저장은 완료함.
  - [x] `/connections` 로그아웃 버튼: Better Auth 세션을 종료하고 `/login`으로 이동한다. 실제 세션 종료와 로그아웃 후 보호 경로 재접속은 TC-S51에서 확인
  - [ ] API 라우트(`/api/contacts`, `/api/search` 등): [상세 명세](docs/API-상세-명세.md)
    - [x] 0005 사람 묶음 마이그레이션 초안, 가져오기 시 기본 상대·메시지 연결 저장, 합치기·나누기·후보 거절 API(TC-S46~S49·F17)
    - [x] 0005 DB 마이그레이션과 실제 PostgreSQL 통합 흐름 확인
    - [x] 로그인 세션 사용자 범위 확인과 `/inbox` 합치기·나누기 API 연결(TC-S47·S48)
    - [ ] Slack 신원 메타데이터 저장 여부는 정책 합의 후 처리
  - [x] 실제 Gmail OAuth·받은편지함 표시 및 Slack 테스트 워크스페이스 연결·읽기 검증([기록](docs/연결-확인-기록.md))
  - [ ] Gmail과 Slack을 같은 로그인 계정에서 함께 표시하고, 연결 대상으로 선택한 워크스페이스에서 시험([TC-S19](docs/TEST_CASE.md#tc-s19-gmail과-슬랙-실제-연결-통합-시험-수동))
  - [x] 화면 `/inbox`: 가짜 데이터(`lib/fixtures/messages.ts`)로 상대·대화방 목록, 최신순 대화, 이름 옆 채널, 참조인 보기, 같은 사람 합치기, 검색과 결과 이동·강조, `결과 없음`을 브라우저에서 확인. 기존 업로드·요약 데모는 `/demo`로 옮김
  - [x] Beeper 참고 화면 개선: 아바타, 목록 미리보기와 채널 표시, 채널 필터, ⌘K 검색, ⌥↑↓ 대화 이동 (브라우저 확인)
  - [x] 채널 연결 화면 `/connections`(2026-11-30 태웅): Gmail·슬랙 버튼을 실제 `/api/connections/*/start`에 연결. Gmail 상태는 `GET /api/connections`, 슬랙 상태는 `GET /api/connections/slack`으로 보여 주고, 둘 다 한 번 더 확인한 뒤 해제(Gmail은 메일 삭제 안내). 실제 로그인 브라우저에서 Gmail 연결과 받은편지함 표시도 확인함(2026-12-01, [기록](docs/연결-확인-기록.md)). 카톡·인스타는 준비 상태로 비활성
  - [x] 로그인 화면 `/login`: 학교 계정 Google OAuth 콜백으로 `/connections`에 도착하고, 새로고침 후 세션 유지, 로그아웃, 보호 경로 리디렉션을 TC-S51에서 확인했다. 개인정보 처리 안내와 서비스 이용 안내는 `/guide`에서 연다. `/`는 `/login`으로 이동
  - [x] 로컬 Google OAuth 재확인: 올바른 로컬 웹 OAuth 자격 증명으로 Google 기본 프로필·이메일 동의 후 `/connections`까지 로그인 확인.
  - [x] 긴 메일 인용문 접기(A-13, TC-S28), 합친 사람 나누기(TC-S29, TC-F12), 휴대폰 폭(390px) 확인: 받은편지함은 768px 이하에서 목록과 대화를 한 화면씩 보여 줌
  - [x] 슬랙 연결(2026-11-30 태웅): 메시지를 저장하지 않고 화면을 열 때 최근 60일을 불러오는 `loadSlackMessages`와 `/api/connections/slack/`(start·callback·messages·events·해제). 가짜 응답으로 TC-S03, S31, F09 확인. 토큰은 로그인 사용자별 암호화 저장함. 테스트 워크스페이스의 로컬·배포본 연결과 읽기는 확인했으며, 이번 추가 시험의 대상 워크스페이스 선택과 Gmail 병행 시험은 남음. 기존 메모리 연결은 다시 연결해야 함([ADR 0005](docs/adr/0005-슬랙-데이터-입력-방식.md), [ADR 0014](docs/adr/0014-슬랙-연결-소유권.md))
  - [x] 카톡·인스타 연결 조사(2026-11-30 태웅, `proposed`): 카톡은 개인 대화를 읽는 공식 API가 없어 1차 접근으로 macOS 접근성 읽기(C안)를 선택했으나 지원 범위·정책 허용은 미확인([ADR 0001](docs/adr/0001-카톡-데이터-입력-방식.md)). 인스타는 프로페셔널 계정만 공식 API로 가능, 대화마다 최근 20개 제한, 고급 권한 앱 심사 필요([ADR 0006](docs/adr/0006-인스타-DM-데이터-입력-방식.md#공식-api-재확인-2026-11-30)).
  - [x] Outlook·네이버 메일 인용 접기 검증 ([#20](https://github.com/beyejin/popup-channel-hub/issues/20), TC-S28): 공개 머리글 형식으로 합성한 답장·전달 사례를 추가했다. 답장은 새 글 아래의 인용을 접고, 전달은 중첩된 답장 이력까지 펼친다. 직접 송수신은 미검증이며 목록 미리보기에는 현재 제목이 전달되지 않는다.
  - [x] 날짜 구분선과 시각 묶기(2026-11-30 태웅, TC-S46): 오늘·어제·요일·날짜 구분선, 같은 사람 10분 안 연속 메시지는 최근 말풍선에만 시각, 목록 시각 상대 표기. 가짜 데이터로 브라우저 확인(로그인 보호 때문에 localhost에서 가짜 세션 쿠키로 확인)
  - [x] `/inbox` 슬랙 불러오기(2026-11-30 태웅): 슬랙이 연결되어 있으면 열 때 최근 60일을 불러오며(`mergeImport`), 한도에 걸리면 기다렸다 이어서 불러오고 진행 상태를 보여 줌. 저장된 상대 합치기와 Slack 임시 연결의 범위는 [TC-S22](docs/TEST_CASE.md#tc-s22-같은-사람의-채널별-신원-연결)에 구분함. 테스트 워크스페이스의 실제 표시 확인은 완료했고, 이번 시험 대상 워크스페이스와 Gmail 병행 확인은 남음.
  - [x] 메일 링크 미리보기 방식 정리(2026-11-30 태웅 제안, 팀 합의로 `accepted`): 1차는 접속하지 않는 링크 칩만, 썸네일·제목 카드는 1차 이후 사용자가 누를 때만 서버가 안전 규칙(내부 주소 차단, IP 고정, 리다이렉트 재검사, 3초·512KB 제한, 일회용 링크 제외)으로 가져옴. 슬랙은 unfurl 정보 사용(`Message` 필드는 예진과 협의) ([ADR 0013](docs/adr/0013-메일-링크-미리보기-방식.md))
  - [x] 링크 칩 화면(2026-11-30 태웅, TC-S52): `/inbox` 메일 본문 링크를 도메인·경로 칩으로 최대 5개 표시, 누르면 새 탭. 미리 접속하지 않음. 슬랙 unfurl 카드와 1차 이후 사용자 요청 미리보기는 남음
  - [x] 첨부 파일 이름 칩(2026-11-30 태웅, TC-S43): 말풍선 아래에 `이미지 · 이름`, `파일 · 이름`으로 표시(PRD 가정 A-11, 내용은 읽지 않음). `ChatMessage.attachmentNames`를 더하고 가짜 데이터 두 메시지에 첨부 이름 추가(예진 파일, 선택 필드만). 실제 썸네일은 첨부 처리 결정 뒤
  - [ ] 화면 남은 것: `/inbox` 실제 로그인 계정에서 합치기·나누기 후 새로고침 수동 확인(TC-S47·S48), 실제 휴대폰 기기 확인. DB/API 통합 흐름은 `contact-groups-db.integration.test.ts`에서 확인
- [ ] 구독 요금, 결제 범위와 실제 사용 검증

## 채널 검증이 남은 항목

- [ ] 카카오톡 C안 검증 ([#17](https://github.com/beyejin/popup-channel-hub/issues/17)): 허용된 엄태웅 포함 그룹 대화 한 곳에서 접근성 트리의 메시지 행 21개, 일부 발신자와 시각, 스크롤 위치 변화를 확인했다. 본문은 기록하지 않았다. 본인 발신 구분, 1:1, 날짜 경계, 첨부, 과거 기록 로딩, 정책 및 참여자 동의는 미확인이다. [TC-S55](docs/TEST_CASE.md#tc-s55-macos-접근성에서-카카오톡-텍스트-접근-가능성-수동), [시험 기록](docs/연결-확인-기록.md#카카오톡-접근성-텍스트-접근-확인-2026-12-01), [ADR 0001](docs/adr/0001-카톡-데이터-입력-방식.md)
- [ ] 인스타그램 DM D안 검증 ([#18](https://github.com/beyejin/popup-channel-hub/issues/18)): 비로그인 웹의 로그인 이동과 자동화 관련 이용약관을 확인했다. Meta 허가 범위와 시험 계정이 확인되면 로그인 후 DM 필드와 계정·메시지별 지원을 검증한다. [ADR 0006 검증 결과](docs/adr/0006-인스타-DM-데이터-입력-방식.md#d안-1차-검증-2026-11-30)

### 우진 담당 QA 진행 (2026-12-01)

- [x] #16 모바일 합성 데이터 검증 및 320px 헤더·낮은 화면 필터 잘림 수정(TC-S60). 전체 자동 검사 134개, 실제 DB 합치기·나누기 통합 테스트, 타입 검사·빌드 통과.
- [ ] #16 로그인 모바일 `/inbox`의 합치기·나누기 후 새로고침 수동 통합 확인. 미리보기와 DB 테스트는 각각 확인했으며 하나의 실제 로그인 흐름으로 연결한 확인이 남음.
- [ ] #14 시험용 Gmail 계정·Slack 워크스페이스 확인 후 실제 OAuth 동의·취소·권한 거부·해제 및 받은편지함 접근 검증. 현재 배포본 로그인 세션은 Slack 연결됨, Gmail 미연결. 계정 동의는 사용자 직접 진행 필요. 상세는 [QA 기록](docs/연결-확인-기록.md#우진-담당-qa-진행-2026-12-01-1416).
