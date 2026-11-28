// 모든 기능이 공유하는 데이터 타입입니다.
// 바꿀 때는 ARCHITECTURE.md의 "공통 타입 변경" 규칙을 따릅니다.

export type Channel = "kakao" | "slack";

/** 채널과 상관없이 정규화한 메시지 한 개 (1번 파서의 출력) */
export interface Message {
  /** 채널 안에서 유일한 ID. 형식: `${channel}:${conversationId}:${순번 또는 원본 ID}` */
  id: string;
  channel: Channel;
  /** 카톡 대화방 이름 또는 슬랙 채널 ID */
  conversationId: string;
  /** 채널에 표시된 보낸 사람 이름 */
  senderName: string;
  /** 슬랙 user ID처럼 채널이 주는 고유 ID. 카톡은 없음 */
  senderId?: string;
  text: string;
  /** ISO 8601 (예: 2026-11-28T14:03:00+09:00) */
  sentAt: string;
}

/** 채널별 신원 하나 (예: 카톡의 "김OO", 슬랙의 U123) */
export interface ContactAlias {
  channel: Channel;
  senderName: string;
  senderId?: string;
}

/** 여러 채널의 신원을 묶은 상대 한 명 */
export interface Contact {
  id: string;
  displayName: string;
  aliases: ContactAlias[];
}

/** 상대 한 명과의 대화 흐름 (2번 묶기의 출력) */
export interface ContactThread {
  contact: Contact;
  /** 내 메시지와 상대 메시지를 모두 포함하고 sentAt 오름차순으로 정렬 */
  messages: Message[];
}

/** 요약 항목 하나. 근거 메시지 ID가 반드시 1개 이상 있어야 합니다 */
export interface SummaryItem {
  text: string;
  messageIds: string[];
}

/** 답장 전에 보여 줄 맥락 요약 (3번 요약의 출력) */
export interface ContactSummary {
  contactId: string;
  /** 서로 정한 것 (금액·일정·수량 등) */
  decided: SummaryItem[];
  /** 내가 하기로 한 것 */
  myPromises: SummaryItem[];
  /** 아직 답하지 않은 상대의 질문 */
  openQuestions: SummaryItem[];
  /** 대화에 나온 일정·마감 (deadlines 블록용) */
  deadlines?: DeadlineItem[];
  generatedAt: string;
}

/** 일정·마감 항목. 날짜를 특정할 수 없으면 dueAt을 비워 둡니다 */
export interface DeadlineItem extends SummaryItem {
  /** ISO 8601 */
  dueAt?: string;
}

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

/** 이 앱을 쓰는 사람(나)의 채널별 신원. 묶기와 요약에서 나와 상대를 구분할 때 씁니다 */
export interface Me {
  aliases: ContactAlias[];
}
