// 담당: 5번 온보딩
import type { DashboardConfig, OnboardingAnswers, OnboardingQuestion } from "../types";

/**
 * 온보딩 질문 목록입니다. 질문은 고객 인터뷰를 겸하므로 실제 행동을 묻습니다.
 * 아래 두 개는 예시이며 5번 담당이 다듬습니다.
 */
export const onboardingQuestions: OnboardingQuestion[] = [
  {
    id: "first-check",
    text: "답장하기 전에 가장 먼저 확인하는 것은 무엇인가요?",
    options: [
      { id: "decided", label: "지난번에 정한 금액·수량", blocks: ["decided"] },
      { id: "promise", label: "내가 하기로 한 일", blocks: ["myPromises"] },
      { id: "question", label: "상대가 물어본 것", blocks: ["openQuestions"] },
    ],
  },
  {
    id: "missed",
    text: "최근에 놓치거나 다시 확인한 적이 있는 것은 무엇인가요?",
    options: [
      { id: "deadline", label: "일정·마감", blocks: ["deadlines"] },
      { id: "original", label: "어느 채널에서 한 말인지", blocks: ["recentMessages"] },
      { id: "none", label: "없음", blocks: [] },
    ],
  },
];

/**
 * 온보딩 답변으로 대시보드 구성을 정합니다.
 * - 고른 선택지의 블록을 질문 순서대로 모으고 중복을 뺍니다.
 * - 아무 블록도 없으면 기본 구성(decided, myPromises, openQuestions)을 씁니다.
 */
export function buildDashboardConfig(answers: OnboardingAnswers): DashboardConfig {
  void answers;
  throw new Error("TODO(5번 온보딩): buildDashboardConfig 구현");
}
