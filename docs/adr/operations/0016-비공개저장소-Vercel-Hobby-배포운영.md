# ADR 0016. 비공개 저장소의 Vercel Hobby 배포 운영

- 상태: `proposed` · 팀 합의 전
- 제안일: 2026-12-01
- 관련: [공통 작업 규칙](../../../AGENTS.md), [검증 workflow](../../../.github/workflows/verify.yml), [코드 품질 검사](../engineering/0009-코드-품질-검사.md)

## 배경

GitHub Actions의 `verify`와 Vercel 배포는 별도 검사다. 현재 workflow는 `main` 푸시와 PR에서 `verify`와 빌드를 실행한다. Vercel Hobby는 비공개 저장소에서 협업자 커밋을 배포하지 않고, Hobby 팀 소유자가 작성한 커밋만 배포한다([Vercel 협업 문제 해결](https://vercel.com/docs/deployments/troubleshoot-project-collaboration#hobby-teams)).

그래서 협업자 커밋은 GitHub Actions가 통과해도 Vercel에서 `Deployment was blocked`가 될 수 있다. 확인 기록상 소유자 작성 커밋 `5c7eb63`은 Vercel Production 배포가 완료됐고, 뒤이은 협업자 작성 커밋 `8f5949a`는 배포가 차단됐다. 문서 작성 시점의 최신 `main` 커밋 `fbbec4c`는 소유자 작성 커밋이며, 이 작업에서는 해당 커밋의 Vercel 상태를 확인하지 않았다.

## 제안

저장소는 비공개로 유지하고 Vercel Hobby를 사용한다. 협업자의 실제 커밋 작성자를 소유자로 바꾸거나 과거 커밋을 다시 쓰지 않는다.

협업자는 변경을 제안하고, 소유자가 검토·통합한 뒤 소유자 계정으로 `main`에 통합 커밋을 올린다. 실제로 함께 작성한 작업은 `Co-authored-by` trailer로 기여자를 표시한다. Vercel Production은 이 소유자 작성 커밋을 기준으로 배포한다.

코드 검증의 기준은 GitHub Actions `verify`다. Vercel의 `Deployment Blocked`는 테스트 실패가 아니라 배포 작성자 제한으로 구분한다. 협업자 작성 커밋의 기존 Vercel 실패 상태는 과거 기록으로 남으며, 후속 소유자 배포가 이를 소급해 바꾸지는 않는다.

현재 [공통 작업 규칙](../../../AGENTS.md)은 브랜치를 만들지 않고 여러 사람이 `main`에 직접 커밋하도록 한다. 이 규칙은 위 통합 흐름과 맞지 않으므로, 팀이 이 제안에 동의하면 PR 기반 기여 절차를 별도로 합의하고 `AGENTS.md`를 함께 수정한다. 팀 합의 전에는 기존 작업 규칙을 바꾸지 않는다.

## 대안

- Vercel Pro로 전환해 비공개 저장소의 팀 배포를 지원한다. 요금과 팀 좌석 비용이 발생할 수 있다.
- 저장소를 공개해 Hobby의 공개 저장소 협업을 이용한다. 전체 코드, Git 기록, Actions 로그와 팀 논의가 공개되므로 선택하지 않는다.
- Deploy Hook으로 별도 배포 흐름을 만든다. Hook URL을 가진 누구나 배포할 수 있어 비밀 값처럼 보관해야 하며, 현재 owner-authored Git 연동보다 설정과 권한 관리가 늘어나므로 도입하지 않는다([Deploy Hook 보안](https://vercel.com/docs/deploy-hooks#security)).

## 결과와 한계

- 저장소 비공개와 현재 요금제를 유지한다.
- 소유자가 통합·배포를 승인하므로 배포 권한이 한 사람에게 집중된다.
- Hobby에서 협업자 커밋의 Preview 배포는 기대하지 않는다.
- 팀원이 `main`에 직접 커밋하는 현재 절차를 유지하면 해당 커밋의 Vercel 상태는 계속 차단될 수 있다. 모든 `main` 커밋의 Vercel 상태를 성공으로 만들려면 통합 절차에 대한 팀 합의가 필요하다.
- 팀원이 각자 Preview 배포를 해야 하거나 협업자 커밋의 배포 상태가 필수라면 Pro 전환을 다시 검토한다.

## 배포 확인 순서

1. 배포할 최신 `main` 커밋의 GitHub Actions `verify`가 성공했는지 확인한다.
2. 소유자 로컬의 `git config user.email`이 Vercel에 연결된 GitHub 계정의 인증 주소 또는 ID 기반 `noreply`인지 확인한다.
3. 소유자 작성 통합 커밋을 `main`에 올린다.
4. 해당 커밋의 Vercel 상태가 `Deployment has completed`인지와 Production 배포가 대상 커밋을 포함하는지 확인한다.

Actions 성공만으로 Vercel 배포 완료라고 기록하지 않는다. 배포 차단 시 같은 협업자 커밋을 반복 푸시하지 말고 작성자와 Vercel 계정 연결 상태를 확인한다.
