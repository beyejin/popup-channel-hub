// 채널마다 가져온 메시지를 바꿔 담는 공통 형식. docs/DATABASE.md의 테이블 구조를 따른다.
// NOTE: 사용자 구분은 DB 저장소(D 작업)에서 넣는다. connectionId는 지금은 선택 값이다.

export type SourceChannel = "gmail" | "slack" | "kakao" | "instagram";

/** 채널별 상대 신원. 메일 주소, 슬랙 사용자 ID 등 */
export interface Identity {
  id: string;
  channel: SourceChannel;
  /** 이 신원을 가져온 연결(계정·워크스페이스). 슬랙 사용자 ID는 워크스페이스마다 따로라 구분에 쓴다 */
  connectionId?: string;
  externalId: string;
  displayName: string;
  /** 연동 서비스가 준 프로필 사진 주소(https). 없으면 화면에서 이름 첫 글자를 쓴다 */
  avatarUrl?: string;
}

/** 원본 채널의 대화 또는 방 */
export interface Conversation {
  id: string;
  channel: SourceChannel;
  connectionId?: string;
  externalId: string;
  kind: "direct" | "group" | "channel" | "email_thread";
  title?: string;
  /**
   * 대화방 구성원(나 포함). 슬랙 DM처럼 메시지에 받는 사람이 없는 채널은 `direct` 대화방에 꼭 채운다.
   * 상대별 대화는 내가 보낸 DM의 상대를 이 값에서 찾는다.
   */
  memberIdentityIds?: string[];
}

export interface Participant {
  identityId: string;
  /** 메일의 To·CC·BCC. 슬랙·카톡 메시지는 보통 `sender`만 있다 */
  role: "sender" | "to" | "cc" | "bcc";
}

/** 첨부파일. 1차에서는 이름만 보여 주고 내용은 읽지 않는다(PRD 가정 A-11) */
export interface Attachment {
  name: string;
}

export interface LinkPreview {
  url: string;
  title?: string;
  description?: string;
}

export interface Message {
  id: string;
  channel: SourceChannel;
  /** 원본 채널의 메시지 ID */
  externalId: string;
  conversationId: string;
  /** 슬랙 스레드처럼 원본 채널의 스레드 ID */
  sourceThreadId?: string;
  /** 내 신원을 알 수 없으면 `unknown`. 받은 메시지로 단정하지 않는다 */
  direction: "sent" | "received" | "unknown";
  participants: Participant[];
  subject?: string;
  bodyText?: string;
  /** 처음 화면을 빨리 열려고 본문 앞부분만 보냈으면 true. 전체 본문은 대화를 열 때 따로 받는다 */
  bodyTruncated?: boolean;
  attachments?: Attachment[];
  linkPreviews?: LinkPreview[];
  /** 원래 앱에서 이 메시지를 여는 주소 */
  sourceUrl?: string;
  /** 오프셋이 포함된 ISO 8601 문자열 */
  sentAt: string;
  /** 광고·알림 메일(Gmail 프로모션·소셜·업데이트 분류 또는 수신 거부 헤더). 없으면 일반 메시지 */
  isBulk?: boolean;
}

/** 본문이 `limit`자보다 길면 앞부분만 남기고 `bodyTruncated`를 표시한다. 짧은 메시지는 그대로 둔다 */
export function truncateBodies(messages: Message[], limit: number): Message[] {
  return messages.map((message) =>
    message.channel === "gmail" && message.bodyText === ""
      ? { ...message, bodyTruncated: true }
      : message.bodyText !== undefined && message.bodyText.length > limit
        ? { ...message, bodyText: message.bodyText.slice(0, limit), bodyTruncated: true }
        : message,
  );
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

/**
 * 새로 가져온 메시지를 더한다. 같은 원본 메시지는 새 값으로 바꾸고 한 번만 저장한다.
 * 메시지의 conversationId는 이미 저장된 대화방의 내부 ID여야 한다. 연결 결과를 넣을 때는 mergeImport를 쓴다.
 */
export function addMessages(store: MessageStore, incoming: Message[]): MessageStore {
  const byKey = new Map(store.messages.map((message) => [sourceKey(message), message]));
  for (const message of incoming) {
    const existing = byKey.get(sourceKey(message));
    byKey.set(sourceKey(message), existing ? { ...message, id: existing.id } : message);
  }
  return { ...store, messages: [...byKey.values()] };
}

/** 한 번 가져온 결과. 연결은 신원·대화방·메시지를 함께 넘긴다 */
export interface ImportBatch {
  identities: Identity[];
  conversations: Conversation[];
  messages: Message[];
}

interface Origin {
  id: string;
  channel: SourceChannel;
  connectionId?: string;
  externalId: string;
}

function originKey(item: Origin): string {
  return `${item.channel}\u0000${item.connectionId ?? ""}\u0000${item.externalId}`;
}

// 원본 키가 같은 기존 항목이 있으면 그 내부 ID를 쓰고, 새 ID → 기존 ID 바꿈표를 돌려준다.
function mergeByOrigin<T extends Origin>(
  existing: T[],
  incoming: T[],
): { items: T[]; idMap: Map<string, string> } {
  const byKey = new Map(existing.map((item) => [originKey(item), item]));
  const idMap = new Map<string, string>();
  for (const item of incoming) {
    const key = originKey(item);
    const current = byKey.get(key);
    const id = current?.id ?? item.id;
    idMap.set(item.id, id);
    byKey.set(key, { ...item, id });
  }
  return { items: [...byKey.values()], idMap };
}

/**
 * 가져온 신원·대화방·메시지를 함께 더한다. 다시 가져오면서 연결이 새 내부 ID를 만들어도
 * 원본 ID(채널·연결·외부 ID)가 같으면 기존 항목으로 합치고, 메시지가 가리키는 ID도 기존 것으로 바꾼다.
 */
export function mergeImport(store: MessageStore, batch: ImportBatch): MessageStore {
  const identities = mergeByOrigin(store.identities, batch.identities);
  const conversations = mergeByOrigin(store.conversations, batch.conversations);
  const remapIdentity = (id: string) => identities.idMap.get(id) ?? id;
  const merged: MessageStore = {
    identities: identities.items,
    conversations: conversations.items.map((conversation) =>
      conversation.memberIdentityIds
        ? { ...conversation, memberIdentityIds: conversation.memberIdentityIds.map(remapIdentity) }
        : conversation,
    ),
    messages: store.messages,
  };
  return addMessages(
    merged,
    batch.messages.map((message) => ({
      ...message,
      conversationId: conversations.idMap.get(message.conversationId) ?? message.conversationId,
      participants: message.participants.map((p) => ({
        ...p,
        identityId: remapIdentity(p.identityId),
      })),
    })),
  );
}

export function sentAtTime(message: Message): number {
  return Date.parse(message.sentAt);
}

/** 보낸 시각 최신순. 같은 시각이면 ID로 순서를 고정한다. */
export function compareLatestFirst(a: Message, b: Message): number {
  return sentAtTime(b) - sentAtTime(a) || b.id.localeCompare(a.id);
}
