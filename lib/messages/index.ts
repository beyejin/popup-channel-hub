// 채널마다 가져온 메시지를 바꿔 담는 공통 형식. docs/DATABASE.md의 테이블 구조를 따른다.
// NOTE: 연결(connections)과 사용자 구분은 로그인·DB 결정 전이라 아직 넣지 않았다.

export type SourceChannel = "gmail" | "slack" | "kakao" | "instagram";

/** 채널별 상대 신원. 메일 주소, 슬랙 사용자 ID 등 */
export interface Identity {
  id: string;
  channel: SourceChannel;
  externalId: string;
  displayName: string;
}

/** 원본 채널의 대화 또는 방 */
export interface Conversation {
  id: string;
  channel: SourceChannel;
  externalId: string;
  kind: "direct" | "group" | "channel" | "email_thread";
  title?: string;
}

export interface Participant {
  identityId: string;
  role: "sender" | "to" | "cc";
}

export interface Message {
  id: string;
  channel: SourceChannel;
  /** 원본 채널의 메시지 ID */
  externalId: string;
  conversationId: string;
  /** 슬랙 스레드처럼 원본 채널의 스레드 ID */
  sourceThreadId?: string;
  direction: "sent" | "received" | "unknown";
  participants: Participant[];
  subject?: string;
  bodyText?: string;
  /** 오프셋이 포함된 ISO 8601 문자열 */
  sentAt: string;
}

export interface MessageStore {
  identities: Identity[];
  conversations: Conversation[];
  messages: Message[];
}

// 원본 ID가 방 안에서만 유일한 채널(슬랙)이 있어 대화방 ID도 키에 넣는다.
function sourceKey(message: Message): string {
  return `${message.channel}\u0000${message.conversationId}\u0000${message.externalId}`;
}

/** 새로 가져온 메시지를 더한다. 같은 원본 메시지는 새 값으로 바꾸고 한 번만 저장한다. */
export function addMessages(store: MessageStore, incoming: Message[]): MessageStore {
  const byKey = new Map(store.messages.map((message) => [sourceKey(message), message]));
  for (const message of incoming) {
    const existing = byKey.get(sourceKey(message));
    byKey.set(sourceKey(message), existing ? { ...message, id: existing.id } : message);
  }
  return { ...store, messages: [...byKey.values()] };
}

export function sentAtTime(message: Message): number {
  return Date.parse(message.sentAt);
}

/** 보낸 시각 최신순. 같은 시각이면 ID로 순서를 고정한다. */
export function compareLatestFirst(a: Message, b: Message): number {
  return sentAtTime(b) - sentAtTime(a) || b.id.localeCompare(a.id);
}
