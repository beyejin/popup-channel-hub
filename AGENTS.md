# 작업 규칙 (Claude Code·Codex 공통)

- 한국어와 존댓말을 사용합니다.
- 시작 전에 `ARCHITECTURE.md`를 읽고, 맡은 기능의 폴더만 수정합니다. 다른 기능의 폴더나 `lib/types.ts`를 바꿔야 하면 멈추고 사용자에게 확인합니다.
- 다른 기능이 아직 없으면 `lib/fixtures/sample.ts`의 가짜 데이터로 개발합니다.
- 실제 대화 파일은 `data/private/`에만 두고 커밋하지 않습니다. 샘플 데이터에 실명·연락처를 넣지 않습니다.
- `ANTHROPIC_API_KEY`는 `.env.local`에만 둡니다. Claude API 호출은 서버 코드(`lib/summary/`, `app/api/`)에서만 합니다.
- 완료라고 말하기 전에 `npm run typecheck`와 `npm run build`가 통과하는지 확인합니다.
- 기능 브랜치(`feat/1-parser` 같은 이름)에서 작업하고, main에 합치기 전에 `git pull --rebase origin main`으로 최신 상태를 받습니다.
- 커밋 메시지: `type: 한국어 변경 내용` (예: `feat: 카톡 내보내기 파서 추가`)

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
