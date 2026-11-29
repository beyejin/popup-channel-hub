# 팝업 채널 허브

팝업 업무 관계자가 여러 채널에 흩어진 대화의 맥락을 찾도록 돕는 서비스입니다. 개인 대상 구독형 SaaS를 방향으로 두고, 첫 MVP는 Gmail, 슬랙, 카카오톡, 인스타그램 DM을 모두 연결하는 범위입니다. 현재 방향은 예진과의 논의를 반영한 초안이며 팀 합의 전입니다.

## 첫 MVP 방향

회의에서 대화를 사람별로 묶고 최신순으로 보여 주며, 메시지에 채널을 표시하고 본문 원문을 우선하기로 정리했습니다. 요약 기능은 MVP에서 제외하며, 주제 분류는 재검토합니다([PRD 11-29 회의 방향](docs/prd.md#9-2-2026-11-29-회의에서-정리한-우선-방향)).

슬랙은 DM·그룹 DM·채널과 스레드 답글을 함께 가져오는 방향입니다. 실제 연결에 필요한 권한과 승인 방식은 확인이 필요합니다.

제품 전체 방향에는 서비스에서 답장 보내기도 포함합니다. 1차 MVP는 대화를 모아 보는 데 집중하며, 답장 기능은 1차에서 제외하는 것으로 가정합니다([PRD 범위](docs/prd.md#3-범위), 팀 검토 전).

- [제품 요구사항(PRD)](docs/prd.md): 무엇을 만드는지, 범위, 결정 사항과 가정
- [기술 설계(TSD)](docs/TSD.md): 구조, 채널 연결, API, 보안, 검증 계획
- [DB 설계 초안](docs/DATABASE.md): 데이터와 저장 방식 제안
- [테스트 케이스](docs/TEST_CASE.md): PRD 동작을 확인할 성공·실패 케이스
- [공식 MCP 연결 확인 기록](docs/연결-확인-기록.md)

## 현재 코드 상태

현재 코드는 Gmail MVP가 아니라 기존 데모입니다. 카톡 TXT와 슬랙 JSON 업로드, 상대별 묶기, 요약 API, 화면과 온보딩 코드가 있습니다. 실제 데이터에 대한 동작 검증이나 Gmail 연결 완료를 뜻하지 않습니다. 대화 데이터는 현재 화면 메모리에서 처리하고, 대시보드 설정은 브라우저에 저장합니다.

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
- [자동 검증](.github/workflows/verify.yml): main 푸시와 PR에서 린트, 서식, 타입 검사, Vitest와 빌드를 실행합니다. `npm install` 후 커밋 전 훅도 빌드를 제외한 같은 검사를 실행합니다([결정 기록](docs/adr/0009-코드-품질-검사.md)). 서식 검사는 Git이 추적하는 파일을 대상으로 합니다.
- [기존 데모 구조](ARCHITECTURE.md) · [기존 담당 브리프](docs/BRIEFS.md): 현재 코드와 담당 범위
- [설계 결정](docs/adr/): 사용자 AI와 MCP 기반 구조는 이전 제안이며 SaaS 방향에서 재검토 필요

## 할 일과 남은 문제

- [x] PRD에 MVP 명세와 기능별 구조 초안 통합
- [x] 주제 분류: 1차 제외, 나중에 사람별 대화 안의 필터로 넣기로 결정
- [ ] 첨부파일 처리 결정
- [ ] 사람별 묶기·최신순·채널 표시·원문 보기 구현 소요 시간 추정
- [ ] 기능별 미정 사항 결정 및 팀 합의
- [x] 문서를 PRD·TSD·테스트 케이스로 나누고 PRD의 미정 사항을 가정으로 정리 (team-todo-codex 구성 참고)
- [ ] [PRD 가정 표](docs/prd.md#9-3-가정)와 TSD·테스트 케이스 팀 검토
- [ ] 새 ADR 팀 검토: [0010 상대 묶기와 동일인 합치기](docs/adr/0010-상대-묶기와-동일인-합치기.md), [0011 Google 계정 로그인](docs/adr/0011-Google-계정-로그인.md). [ADR 0002](docs/adr/0002-사용자-AI와-MCP-기반-구조.md)는 재검토 중
- [ ] 네 채널의 연결 방식과 권한, 사용자 인증, 데이터 저장과 AI 처리 방식 결정 ([PRD 아직 정하지 않은 것](docs/prd.md#9-4-아직-정하지-않은-것))
- [x] DB와 저장 방식 설계 초안 작성
- [x] PostgreSQL과 Vitest 선택(예진 결정, 팀 검토 전)
- [ ] PostgreSQL 호스팅 위치, 운영 방식과 설계 초안 팀 검토
- [x] Vitest 설치와 테스트 스크립트 설정
- [x] IntelliJ HTTP Client로 API 확인 ([summary.http](app/api/summary/summary.http): 잘못된 요청 400 확인, 정상 요청은 API 키가 없어 502까지만 확인)
- [x] 기존 린트 및 서식 오류 정리와 CI에 린트, 서식, 테스트 검사 추가
- [x] 로컬 훅과 CI의 공통 검증 명령 및 작업 루프 정리 (팀 검토 전)
- [ ] ESLint 10에 대한 Next.js 하위 플러그인들의 공식 지원과 설치 경고 재확인 (2026-11-30 확인: `eslint-plugin-import` 2.32.0, `eslint-plugin-jsx-a11y` 6.10.2, `eslint-plugin-react` 7.37.5가 최신이지만 여전히 ESLint 9까지만 명시. 린트 동작은 정상)
- [ ] 테스트용 Google OAuth와 프로젝트용 Slack 앱으로 실제 읽기 연결 검증 (OAuth 설정과 열린 Slack 앱 상태를 확인했으나 실제 읽기는 미검증, [확인 결과](docs/연결-확인-기록.md))
- [x] 기존 데모의 화면 컴포넌트와 공유 타입을 책임별로 분리 (기존 타입 경로 유지)
- [ ] MVP 구조 초안 팀 검토 후 채널 연결 방식, 공통 메시지 타입과 기존 담당 범위 확정
- [x] Claude·Codex·Gemini 공통 규칙과 타입 검사·빌드 CI 연결
- [ ] 팀 협업 컨벤션 결정 (초안: [CONVENTIONS](docs/CONVENTIONS.md), 팀 검토 전)
- [ ] 1차 MVP 구현과 기능별 검증
  - [x] 메시지·상대별 대화·검색의 순수 로직 (`lib/messages`, `lib/conversations`, `lib/search`). 가짜 데이터로 TC-S02(로직), S04~S09, S12, S13(이동 위치), S21, S22, F01, F02를 Vitest로 확인. 새 공통 메시지 형식은 `lib/messages/index.ts`에 있으며 팀 검토 전
  - [ ] API 라우트(`/api/contacts`, `/api/search` 등): 로그인(ADR 0011)과 저장소(ADR 0007) 결정 후. 지금 로직은 메모리의 `MessageStore`를 받는다
  - [ ] 채널 연결(Gmail·슬랙): 직접 API와 MCP 중 연결 방식 결정과 실제 연결 검증 후
  - [ ] 화면: 새 로직을 쓰는 상대 목록·대화·검색 화면
- [ ] 구독 요금, 결제 범위와 실제 사용 검증

현재 코드는 Next.js, TypeScript, Astryx UI와 서버 측 Claude API를 사용합니다. 새 MVP의 기술과 운영 방식은 아키텍처 설계에서 확정합니다.
