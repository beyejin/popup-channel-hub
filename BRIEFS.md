# 세션 브리프

팀원마다 아래 브리프 하나를 Claude Code 세션 첫 메시지로 붙여 넣습니다. 담당 배정은 임시안이며 팀에서 바꿔도 됩니다.

| 담당 (GitHub) | 기능 | 브랜치 |
| --- | --- | --- |
| `yunsnng` | 1번 파서 + 2번 상대 묶기 | `feat/1-2-parser-grouping` |
| `beyejin` | 3번 맥락 요약 | `feat/3-summary` |
| `song6788` | 4번 블록 화면 | `feat/4-dashboard` |
| `W0ongDang` | 5번 온보딩 | `feat/5-onboarding` |

공통 시작 순서:

```bash
git clone https://github.com/beyejin/popup-channel-hub.git
cd popup-channel-hub
npm install
git switch -c <브랜치 이름>
```

---

## 1번 파서 + 2번 상대 묶기

```text
popup-channel-hub 저장소에서 1번 파서와 2번 상대 묶기를 맡았습니다. CLAUDE.md와 ARCHITECTURE.md를 먼저 읽어 주세요.

할 일
1. lib/parsers/kakao.ts의 parseKakaoExport: 카톡 대화 내보내기 .txt를 Message[]로 바꿉니다. 여러 줄 메시지는 합치고, 날짜 구분선·입장/퇴장 같은 시스템 줄은 버립니다.
2. lib/parsers/slack.ts의 parseSlackExport: 슬랙 내보내기의 채널 하루치 .json을 Message[]로 바꿉니다. subtype이 있는 시스템 메시지는 버립니다.
3. lib/grouping/index.ts의 groupByContact: 메시지를 상대별 ContactThread[]로 묶습니다. 카톡 이름과 슬랙 표시 이름이 같으면 같은 사람으로 보고, 나중에 수동 연결을 붙일 수 있게 합니다.

범위: lib/parsers/, lib/grouping/만 수정합니다. 테스트용 가짜 내보내기 파일은 lib/parsers/__fixtures__/에 만들고 실명·연락처는 넣지 않습니다. lib/types.ts를 바꿔야 하면 멈추고 알려 주세요.

완료 기준: 가짜 카톡·슬랙 파일을 넣으면 sentAt 순서의 Message[]가 나오고, 같은 상대가 두 채널에 걸쳐 한 ContactThread로 묶입니다. npm run typecheck와 npm run build가 통과합니다.
```

## 3번 맥락 요약

```text
popup-channel-hub 저장소에서 3번 맥락 요약을 맡았습니다. CLAUDE.md와 ARCHITECTURE.md를 먼저 읽어 주세요.

할 일
1. lib/summary/index.ts의 summarizeThread: ContactThread 하나를 Claude API(@anthropic-ai/sdk, 모델 claude-opus-5-5)로 한 번 호출해 ContactSummary를 만듭니다. 구조화 출력(output_config.format)으로 decided, myPromises, openQuestions, deadlines를 받습니다.
2. 모든 항목에 근거 messageIds를 붙이고, 대화에 없는 ID가 오면 그 ID를 버립니다. 근거가 하나도 남지 않은 항목은 뺍니다.
3. me.aliases로 내 메시지와 상대 메시지를 구분해서, myPromises에는 내가 한 약속만, openQuestions에는 상대가 묻고 내가 아직 답하지 않은 것만 들어가게 합니다.
4. app/api/summary/route.ts는 잘못된 요청이면 400, API 오류면 502를 돌려주게 다듬습니다.

범위: lib/summary/, app/api/summary/만 수정합니다. ANTHROPIC_API_KEY는 .env.local에만 둡니다.

완료 기준: lib/fixtures/sample.ts의 sampleThreads[0]으로 /api/summary를 호출하면 sampleSummary와 비슷한 구조의 결과가 나오고, 모든 messageIds가 실제 메시지 ID입니다. npm run typecheck와 npm run build가 통과합니다.
```

## 4번 블록 화면

```text
popup-channel-hub 저장소에서 4번 화면을 맡았습니다. CLAUDE.md와 ARCHITECTURE.md를 먼저 읽어 주세요. UI는 @astryxdesign/core 컴포넌트로 만듭니다.

할 일
1. 파일 업로드 화면: 카톡 .txt와 슬랙 .json을 여러 개 올릴 수 있게 합니다. 1번이 끝나기 전에는 업로드 후 sampleThreads를 보여 줍니다.
2. 상대 목록과 상대별 대화 보기: 채널 표시와 시간을 함께 보여 줍니다.
3. 답장 전 요약 패널: DashboardConfig.blocks 순서대로 블록 5종(decided, myPromises, openQuestions, deadlines, recentMessages)을 그립니다. 블록 항목을 누르면 대화 보기에서 근거 메시지로 이동합니다.
4. 설정은 localStorage의 DashboardConfig를 읽고, 없으면 sampleDashboardConfig를 씁니다. 요약은 3번이 끝나기 전까지 sampleSummary를 씁니다.

범위: app/ 아래에서 api/, onboarding/을 제외한 곳만 수정합니다. 블록 컴포넌트는 app/components/blocks/에 둡니다.

완료 기준: 샘플 데이터로 상대 선택 → 대화 보기 → 설정 순서대로 블록 표시 → 항목 클릭 시 근거 메시지 강조가 동작합니다. 휴대폰 폭에서도 깨지지 않습니다. npm run typecheck와 npm run build가 통과합니다.
```

## 5번 온보딩

```text
popup-channel-hub 저장소에서 5번 온보딩을 맡았습니다. CLAUDE.md와 ARCHITECTURE.md를 먼저 읽어 주세요. UI는 @astryxdesign/core 컴포넌트로 만듭니다.

할 일
1. lib/onboarding/index.ts의 onboardingQuestions를 3~5개로 다듬습니다. 질문은 고객 인터뷰를 겸하므로 의견이 아니라 실제 행동을 묻습니다(예: "최근에 놓치거나 다시 확인한 것은?").
2. buildDashboardConfig: 고른 선택지의 블록을 질문 순서대로 모으고 중복을 뺍니다. 아무 블록도 없으면 decided, myPromises, openQuestions를 기본으로 씁니다.
3. app/onboarding/page.tsx: 질문에 답하면 DashboardConfig를 localStorage에 저장하고 메인 화면(/)으로 이동합니다. localStorage 접근은 try/catch로 감쌉니다.
4. 답변 원본(OnboardingAnswers)도 localStorage에 남겨, 나중에 고객 인터뷰 기록으로 쓸 수 있게 합니다.

범위: lib/onboarding/, app/onboarding/만 수정합니다. 새 블록이 필요하면 멈추고 알려 주세요(BlockId 변경은 공통 타입 변경입니다).

완료 기준: 온보딩을 마치면 메인 화면이 고른 순서대로 블록을 보여 줄 수 있는 DashboardConfig가 저장됩니다(4번이 끝나기 전에는 저장값만 확인). npm run typecheck와 npm run build가 통과합니다.
```
