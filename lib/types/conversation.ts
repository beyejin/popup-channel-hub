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

/** 이 앱을 쓰는 사람(나)의 채널별 신원. 묶기와 요약에서 나와 상대를 구분할 때 씁니다 */
export interface Me {
  aliases: ContactAlias[];
}
