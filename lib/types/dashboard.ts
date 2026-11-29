/** 대시보드에 놓을 수 있는 블록 */
export type BlockId =
  | "decided" // 정한 것
  | "myPromises" // 내 약속
  | "openQuestions" // 미답 질문
  | "deadlines" // 일정·마감
  | "recentMessages"; // 채널별 최근 메시지 원문

/** 온보딩 결과로 정해지는 대시보드 구성 (5번 온보딩의 출력, 4번 화면의 입력) */
export interface DashboardConfig {
  /** 화면에 보여 줄 순서대로 */
  blocks: BlockId[];
}

/** 온보딩 질문 하나와 선택지. 선택지마다 추천 블록이 연결됩니다 */
export interface OnboardingQuestion {
  id: string;
  text: string;
  options: { id: string; label: string; blocks: BlockId[] }[];
}

/** 질문 ID → 고른 선택지 ID */
export type OnboardingAnswers = Record<string, string>;
