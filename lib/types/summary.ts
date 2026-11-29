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
