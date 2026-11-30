# 작업 규칙 (Claude Code·Codex·Antigravity 공통)

- 한국어와 존댓말을 사용합니다.
- 시작 전에 `docs/prd.md`, `docs/TSD.md`, `docs/TEST_CASE.md`와 `ARCHITECTURE.md`를 읽고, 맡은 기능의 폴더만 수정합니다. 다른 기능의 폴더나 `lib/types.ts`를 바꿔야 하면 멈추고 사용자에게 확인합니다.
- 다른 기능이 아직 없으면 `lib/fixtures/sample.ts`의 가짜 데이터로 개발합니다.
- 실제 대화 파일은 `data/private/`에만 두고 커밋하지 않습니다. 샘플 데이터에 실명·연락처를 넣지 않습니다.
- `ANTHROPIC_API_KEY`는 `.env.local`에만 둡니다. Claude API 호출은 서버 코드(`lib/summary/`, `app/api/`)에서만 합니다.
- 완료라고 말하기 전에 `npm run typecheck`와 `npm run build`가 통과하는지 확인합니다.
- Vercel 배포용 커밋 이메일은 Vercel에 연결된 GitHub 계정의 인증된 주소 또는 해당 계정의 GitHub ID 기반 `noreply` 주소를 씁니다. 커밋 전 `git config user.email`을 확인하고 `.local` 주소는 사용하지 않습니다.
- 브랜치를 만들지 않고 `main`에서 바로 작업합니다. 시작 전과 푸시 전에 `git pull --rebase origin main`으로 최신 상태를 받고, 커밋한 뒤 바로 푸시합니다.
- 여러 명이 동시에 `main`에 올리므로 맡은 기능 폴더만 바꾸고 커밋은 작게 나눕니다. 충돌이 나면 다른 사람의 변경을 지우지 말고 멈춰서 사용자에게 확인합니다.
- 커밋 메시지: `type: 한국어 변경 내용` (예: `feat: 카톡 내보내기 파서 추가`). type과 나머지 규칙은 `docs/CONVENTIONS.md`를 따릅니다.
- 기능 하나씩 명세 → 구현 → 확인 → 수정 순서로 진행합니다. 작업 및 실패 처리 방법은 `docs/작업-검증-루프.md`를 따릅니다. 테스트가 필요한 기능은 기대 동작을 먼저 테스트로 표현합니다.
- 자동 테스트 이름에는 `docs/TEST_CASE.md`의 TC ID를 붙입니다. 동작이나 설계가 바뀌면 PRD·TSD·테스트 케이스를 같은 커밋에서 맞춥니다.
- 설계 결정(대안 중 무엇을 왜 골랐는지)은 `docs/adr/`에 남깁니다. 팀 합의 전에는 상태를 `proposed`로 둡니다.
- 미완료 작업·검증 과제·팀 결정은 GitHub Issues를 기준으로 관리하고, 상태와 인수인계를 해당 이슈에 갱신합니다. README에는 작업 목록을 복제하지 않고 이슈 추적 링크만 둡니다.
- 이 파일은 항상 적용되는 짧은 규칙만 둡니다. 자세한 설명은 `ARCHITECTURE.md`·`docs/`로 연결하고, 규칙은 실제로 반복된 실수가 생겼을 때 한 줄씩 추가합니다.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
