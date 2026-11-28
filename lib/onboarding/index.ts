import type { BlockId, DashboardConfig, OnboardingAnswers, OnboardingQuestion } from "../types";

/** 고객이 실제로 확인하거나 놓친 경험을 묻는 질문입니다. */
export const onboardingQuestions: OnboardingQuestion[] = [
  {
    id: "first-check",
    text: "최근 답장하기 전에 가장 먼저 다시 확인한 것은 무엇인가요?",
    options: [
      { id: "decided", label: "지난번에 정한 금액이나 수량", blocks: ["decided"] },
      { id: "promise", label: "내가 하기로 한 일", blocks: ["myPromises"] },
      { id: "question", label: "상대가 물어본 내용", blocks: ["openQuestions"] },
      { id: "none", label: "다시 확인한 것이 없어요", blocks: [] },
    ],
  },
  {
    id: "missed",
    text: "최근 대화에서 놓치거나 다시 확인한 적이 있는 것은 무엇인가요?",
    options: [
      { id: "deadline", label: "일정이나 마감", blocks: ["deadlines"] },
      { id: "original", label: "어느 채널에서 한 말인지", blocks: ["recentMessages"] },
      { id: "promise", label: "내가 하기로 한 일", blocks: ["myPromises"] },
      { id: "none", label: "없어요", blocks: [] },
    ],
  },
  {
    id: "search",
    text: "최근 대화를 다시 찾아볼 때 주로 무엇을 찾았나요?",
    options: [
      { id: "question", label: "답하지 않은 상대의 질문", blocks: ["openQuestions"] },
      { id: "decided", label: "서로 합의한 내용", blocks: ["decided"] },
      { id: "original", label: "이전에 주고받은 메시지", blocks: ["recentMessages"] },
      { id: "none", label: "찾아본 적 없어요", blocks: [] },
    ],
  },
];

/** 질문 순서대로 선택한 블록을 모으고 중복을 제거합니다. */
export function buildDashboardConfig(answers: OnboardingAnswers): DashboardConfig {
  const blocks: BlockId[] = [];
  for (const question of onboardingQuestions) {
    const option = question.options.find((item) => item.id === answers[question.id]);
    for (const block of option?.blocks ?? []) {
      if (!blocks.includes(block)) blocks.push(block);
    }
  }
  return { blocks: blocks.length ? blocks : ["decided", "myPromises", "openQuestions"] };
}
