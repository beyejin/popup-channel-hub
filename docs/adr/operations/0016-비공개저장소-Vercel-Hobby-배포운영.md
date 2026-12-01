# ADR 0016. Vercel Hobby 배포 운영

- 상태: `proposed` · 팀 합의 전
- 제안일: 2026-12-01
- 관련: [공통 작업 규칙](../../../AGENTS.md), [검증 workflow](../../../.github/workflows/verify.yml), [코드 품질 검사](../engineering/0009-코드-품질-검사.md)

## 배경

GitHub Actions의 `verify`와 Vercel 배포는 별도 절차다. 현재 workflow는 `main` 푸시와 PR에서 `verify`와 빌드를 실행한다. Vercel 공식 문서에 따르면 Hobby 팀의 프로젝트에 배포할 커밋 작성자는 해당 팀 소유자여야 하며, Git 제공자 계정 연결과 커밋 이메일 확인도 필요하다([Vercel 협업 문제 해결](https://vercel.com/docs/deployments/troubleshoot-project-collaboration#hobby-teams)).

2026-12-01 확인한 최근 Production 배포 12건 중 소유자 작성 커밋 11건은 `READY`, 협업자 작성 커밋 `3297673` 1건은 `BLOCKED`였다([이슈 #26의 배포 확인 기록](https://github.com/beyejin/popup-channel-hub/issues/26)). 한 사례만으로 모든 협업자 커밋이 차단된다고 볼 수는 없으며, 해당 작성자의 Vercel 계정 연결과 이메일 확인 여부도 아직 확인하지 않았다.

## 제안

팀 합의 전까지 현재 GitHub 연동과 Vercel Hobby를 유지한다. 협업자의 실제 커밋 작성자를 소유자로 바꾸거나 과거 커밋을 다시 쓰지 않는다. 배포가 필요한 변경이 차단되면 원인을 확인하고, 임시로 소유자 작성 통합 커밋을 사용한다. 실제 공동 작성은 `Co-authored-by` trailer로 표시한다.

코드 검증은 GitHub Actions `verify`, 배포 완료는 Vercel의 `READY` 상태로 각각 확인한다. `Deployment Blocked`는 Actions 테스트 실패와 구분한다. 협업자 커밋 차단이 반복되는지와 작성자 계정 연결이 정상인지 확인한 뒤, 직접 `main` 푸시 규칙과 통합 절차를 팀이 결정한다. 합의 전에는 [공통 작업 규칙](../../../AGENTS.md)을 바꾸지 않는다.

## 대안

- Vercel Pro 팀에 기여자를 추가해 팀원별 배포를 지원한다. 요금과 팀 좌석 비용이 발생할 수 있다.
- Deploy Hook으로 별도 배포 흐름을 만든다. Hook URL을 가진 누구나 배포할 수 있어 비밀 값처럼 보관해야 하며, 현재 owner-authored Git 연동보다 설정과 권한 관리가 늘어나므로 도입하지 않는다([Deploy Hook 보안](https://vercel.com/docs/deploy-hooks#security)).

## 결과와 한계

- 임시 통합 흐름을 유지하면 배포 권한과 통합 작업이 소유자에게 집중된다.
- Hobby 팀에서 협업자 작성 커밋이 배포되는지와 Preview 배포를 만들 수 있는지는 현재 사례만으로 확정하지 않는다.
- 직접 `main` 푸시를 유지할지 통합 절차를 바꿀지는 팀 합의가 필요하다.
- 팀원이 각자 Preview 배포를 해야 하거나 협업자 커밋의 배포 상태가 필수라면 Pro 전환을 다시 검토한다.

## 배포 확인 순서

1. 배포할 최신 `main` 커밋의 GitHub Actions `verify`가 성공했는지 확인한다.
2. 차단된 커밋의 작성자와 Vercel·Git 제공자 계정 연결 및 커밋 이메일을 확인한다.
3. 배포가 막히면 원인을 기록하고, 필요할 때만 소유자 작성 통합 커밋을 임시 대안으로 사용한다.
4. Vercel 상태가 `READY`인지와 Production 배포가 대상 커밋을 포함하는지 확인한다.

Actions 성공만으로 Vercel 배포 완료라고 기록하지 않는다. 배포 차단 시 같은 협업자 커밋을 반복 푸시하지 말고 작성자 정보와 계정 연결 상태부터 확인한다.
