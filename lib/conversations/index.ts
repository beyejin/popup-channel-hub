// 상대 목록과 상대별 대화. PRD 6-3절과 ADR 0010을 따른다.
import type { LinkPreview, Message, MessageStore, Participant, SourceChannel } from "../messages";
import { compareLatestFirst } from "../messages";
import { decodeHtmlEntities, slackPlainText, stripCssRules } from "../plain-text";
import { splitQuotedText } from "../quotes";

/** 사용자가 보는 사람. 여러 채널의 신원을 사용자가 직접 합칠 수 있다. */
export interface Contact {
  id: string;
  displayName: string;
  identityIds: string[];
}

/** 상대 목록의 한 줄. 그룹 DM과 채널은 사람이 아니라 대화방 항목이다. */
export interface ConversationListItem {
  kind: "contact" | "room";
  id: string;
  title: string;
  lastMessageAt: string;
  /** 마지막 메시지 본문(없으면 제목)을 한 줄로 줄인 것 */
  preview: string;
  /** 이 항목에서 대화한 채널. 알파벳순 */
  channels: SourceChannel[];
}

export interface ChatMessage {
  id: string;
  channel: SourceChannel;
  isMine: boolean;
  /** 상대는 `이름 (채널)`, 내가 보낸 메시지는 `나` */
  senderLabel: string;
  sentAt: string;
  subject?: string;
  bodyText?: string;
  ccNames: string[];
  /** 첨부 파일 이름. 내용은 읽지 않는다(PRD 가정 A-11) */
  attachmentNames: string[];
  linkPreviews?: LinkPreview[];
  /** 슬랙 스레드의 답글이면 true. 스레드 원글은 false다 */
  isThreadReply: boolean;
}

export const CHANNEL_LABELS: Record<SourceChannel, string> = {
  gmail: "Gmail",
  slack: "슬랙",
  kakao: "카카오톡",
  instagram: "인스타그램",
};

function isRoomMessage(store: MessageStore, message: Message): boolean {
  const conversation = store.conversations.find((item) => item.id === message.conversationId);
  return conversation?.kind === "group" || conversation?.kind === "channel";
}

function idsWithRole(message: Message, role: Participant["role"]): string[] {
  return message.participants.filter((p) => p.role === role).map((p) => p.identityId);
}

// 받은 메시지는 보낸 사람이 상대다. 내가 보낸 메시지는 직접 받는 사람(To)이 상대이고, 참조인(CC)은 넣지 않는다.
// 받는 사람이 없는 DM(슬랙 등)은 대화방 구성원 중 나를 뺀 사람, To 없이 숨은 참조만 있는 메일은 숨은 참조가 상대다.
// 나만 있는 DM(슬랙의 나와의 DM)은 나 자신이 상대다. 나에게 보낸 메일이 내 상대로 보이는 것과 같다.
function counterpartIds(store: MessageStore, message: Message): string[] {
  if (message.direction !== "sent") return idsWithRole(message, "sender");
  const to = idsWithRole(message, "to");
  if (to.length > 0) return to;
  const conversation = store.conversations.find((item) => item.id === message.conversationId);
  if (conversation?.kind === "direct" && conversation.memberIdentityIds) {
    const mine = new Set(idsWithRole(message, "sender"));
    const others = conversation.memberIdentityIds.filter((id) => !mine.has(id));
    return others.length > 0 ? others : [...mine];
  }
  return idsWithRole(message, "bcc");
}

function personalMessages(store: MessageStore): Message[] {
  return store.messages.filter((message) => !isRoomMessage(store, message));
}

/** 합치기 전의 기본 상대 목록. 채널별 신원마다 상대 하나를 만든다. */
export function defaultContacts(store: MessageStore): Contact[] {
  const identityIds = new Set(
    personalMessages(store).flatMap((message) => counterpartIds(store, message)),
  );
  return store.identities
    .filter((identity) => identityIds.has(identity.id))
    .map((identity) => ({
      id: `contact:${identity.id}`,
      displayName: identity.displayName,
      identityIds: [identity.id],
    }));
}

function previewOf(store: MessageStore, message: Message): string {
  const body = message.bodyText === undefined ? undefined : splitQuotedText(message.bodyText).body;
  const text =
    body === undefined
      ? (message.subject ?? "")
      : message.channel === "slack"
        ? slackPlainText(body, slackNameOf(store, message))
        : decodeHtmlEntities(stripCssRules(body));
  return text.replace(/\s+/g, " ").trim();
}

/** 슬랙 사용자 ID로 같은 워크스페이스 신원의 표시 이름을 찾는다(TC-S84). */
export function slackNameOf(
  store: MessageStore,
  message: Message,
): (userId: string) => string | undefined {
  const connectionId = store.conversations.find(
    (conversation) => conversation.id === message.conversationId,
  )?.connectionId;
  return (userId) =>
    store.identities.find(
      (identity) =>
        identity.channel === "slack" &&
        identity.externalId === userId &&
        (connectionId === undefined || identity.connectionId === connectionId),
    )?.displayName;
}

function channelsOf(messages: Message[]): SourceChannel[] {
  return [...new Set(messages.map((message) => message.channel))].sort();
}

function messagesOf(store: MessageStore, contact: Contact): Message[] {
  return personalMessages(store)
    .filter((message) =>
      counterpartIds(store, message).some((id) => contact.identityIds.includes(id)),
    )
    .sort(compareLatestFirst);
}

export interface ConversationLocation {
  kind: "contact" | "room";
  id: string;
}

/** 메시지가 보이는 상대 대화와 대화방. 받는 사람이 여럿인 메일은 여러 곳에 보인다. */
export function messageLocations(
  store: MessageStore,
  contacts: Contact[],
  message: Message,
): ConversationLocation[] {
  if (isRoomMessage(store, message)) return [{ kind: "room", id: message.conversationId }];
  const ids = counterpartIds(store, message);
  return contacts
    .filter((contact) => contact.identityIds.some((id) => ids.includes(id)))
    .map((contact) => ({ kind: "contact", id: contact.id }));
}

/** 상대와 대화방을 마지막 메시지 시각 내림차순으로 돌려준다. */
export function listConversations(
  store: MessageStore,
  contacts: Contact[],
): ConversationListItem[] {
  const contactItems = contacts.flatMap((contact): ConversationListItem[] => {
    const messages = messagesOf(store, contact);
    const latest = messages.at(0);
    return latest
      ? [
          {
            kind: "contact",
            id: contact.id,
            title: contact.displayName,
            lastMessageAt: latest.sentAt,
            preview: previewOf(store, latest),
            channels: channelsOf(messages),
          },
        ]
      : [];
  });
  const roomItems = store.conversations
    .filter((conversation) => conversation.kind === "group" || conversation.kind === "channel")
    .flatMap((conversation): ConversationListItem[] => {
      const messages = store.messages
        .filter((message) => message.conversationId === conversation.id)
        .sort(compareLatestFirst);
      const latest = messages.at(0);
      return latest
        ? [
            {
              kind: "room",
              id: conversation.id,
              title: conversation.title ?? conversation.externalId,
              lastMessageAt: latest.sentAt,
              preview: previewOf(store, latest),
              channels: [conversation.channel],
            },
          ]
        : [];
    });
  return [...contactItems, ...roomItems].sort(
    (a, b) => Date.parse(b.lastMessageAt) - Date.parse(a.lastMessageAt) || b.id.localeCompare(a.id),
  );
}

function identityName(store: MessageStore, identityId: string | undefined): string {
  return (
    store.identities.find((identity) => identity.id === identityId)?.displayName ?? "알 수 없음"
  );
}

function toChatMessage(store: MessageStore, message: Message): ChatMessage {
  const isMine = message.direction === "sent";
  const senderId = message.participants.find((p) => p.role === "sender")?.identityId;
  return {
    id: message.id,
    channel: message.channel,
    isMine,
    senderLabel: isMine
      ? "나"
      : `${identityName(store, senderId)} (${CHANNEL_LABELS[message.channel]})`,
    sentAt: message.sentAt,
    subject: message.subject,
    bodyText: message.bodyText,
    linkPreviews: message.linkPreviews,
    ccNames: message.participants
      .filter((p) => p.role === "cc")
      .map((p) => identityName(store, p.identityId)),
    attachmentNames: (message.attachments ?? []).map((attachment) => attachment.name),
    // 슬랙은 원글에도 thread_ts(=자기 ts)를 붙이므로 다른 메시지를 가리킬 때만 답글이다.
    isThreadReply:
      message.channel === "slack" &&
      message.sourceThreadId !== undefined &&
      message.sourceThreadId !== message.externalId,
  };
}

/** 한 상대의 대화를 보낸 시각 최신순으로 돌려준다. 없는 상대면 빈 배열이다. */
export function contactMessages(
  store: MessageStore,
  contacts: Contact[],
  contactId: string,
): ChatMessage[] {
  const contact = contacts.find((item) => item.id === contactId);
  return contact ? messagesOf(store, contact).map((message) => toChatMessage(store, message)) : [];
}

/** 그룹 DM·채널의 대화를 보낸 시각 최신순으로 돌려준다. 방이 아니면 빈 배열이다. */
export function roomMessages(store: MessageStore, conversationId: string): ChatMessage[] {
  return store.messages
    .filter((message) => message.conversationId === conversationId)
    .filter((message) => isRoomMessage(store, message))
    .sort(compareLatestFirst)
    .map((message) => toChatMessage(store, message));
}

/**
 * 그룹 DM·채널 헤더에 보여 줄 참여자 이름. 그룹·채널이 아니거나 보여 줄 이름이 없으면 undefined다.
 * 구성원 정보(`memberIdentityIds`)가 있으면 그 이름들이고 `isComplete`가 true다.
 * 없으면(카카오톡 등) 불러온 메시지의 발신자만 최신 발언 순으로 돌려주고 `isComplete`는 false다.
 */
export function roomParticipants(
  store: MessageStore,
  conversationId: string,
): { names: string[]; isComplete: boolean } | undefined {
  const conversation = store.conversations.find((item) => item.id === conversationId);
  if (conversation?.kind !== "group" && conversation?.kind !== "channel") return undefined;
  const nameOf = (id: string) => store.identities.find((item) => item.id === id)?.displayName;
  const unique = (ids: string[]) =>
    [...new Set(ids)].flatMap((id) => {
      const name = nameOf(id);
      return name ? [name] : [];
    });
  // 카카오톡은 접근성 트리에서 보인 발신자만 memberIdentityIds에 넣으므로 전체 구성원으로 보지 않는다.
  const members =
    conversation.channel === "kakao" ? [] : unique(conversation.memberIdentityIds ?? []);
  if (members.length > 0) return { names: members, isComplete: true };
  const senders = unique(
    store.messages
      .filter((message) => message.conversationId === conversationId)
      .sort(compareLatestFirst)
      .flatMap((message) => idsWithRole(message, "sender")),
  );
  return senders.length > 0 ? { names: senders, isComplete: false } : undefined;
}

/** 이름이 많을 때 앞의 `limit`개만 보이고 나머지 수를 알려 준다. `expanded`면 모두 보인다. */
export function foldNames(
  names: string[],
  limit: number,
  expanded = false,
): { shown: string[]; hiddenCount: number } {
  if (expanded || names.length <= limit) return { shown: names, hiddenCount: 0 };
  return { shown: names.slice(0, limit), hiddenCount: names.length - limit };
}

/** 사용자가 같은 사람이라고 고른 두 상대를 합친다. 이름은 대상 상대의 것을 유지한다. */
export function mergeContacts(contacts: Contact[], targetId: string, sourceId: string): Contact[] {
  const target = contacts.find((contact) => contact.id === targetId);
  const source = contacts.find((contact) => contact.id === sourceId);
  if (!target || !source || target === source) return contacts;
  return contacts
    .filter((contact) => contact !== source)
    .map((contact) =>
      contact === target
        ? { ...target, identityIds: [...target.identityIds, ...source.identityIds] }
        : contact,
    );
}

/** 상대에 묶인 채널별 신원. 화면에서 되돌릴 신원을 고를 때 쓴다. 없는 상대면 빈 배열이다. */
export function contactIdentities(
  store: MessageStore,
  contacts: Contact[],
  contactId: string,
): { identityId: string; label: string }[] {
  const contact = contacts.find((item) => item.id === contactId);
  if (!contact) return [];
  return contact.identityIds.flatMap((identityId) => {
    const identity = store.identities.find((item) => item.id === identityId);
    return identity
      ? [{ identityId, label: `${identity.displayName} (${CHANNEL_LABELS[identity.channel]})` }]
      : [];
  });
}

/** 합친 상대에서 신원 하나를 떼어 원래 이름의 상대로 되돌린다. 남은 상대의 ID와 이름은 유지한다. */
export function splitContact(
  store: MessageStore,
  contacts: Contact[],
  contactId: string,
  identityId: string,
): Contact[] {
  const contact = contacts.find((item) => item.id === contactId);
  const splitId = `contact:${identityId}`;
  if (
    !contact ||
    contact.identityIds.length < 2 ||
    !contact.identityIds.includes(identityId) ||
    contacts.some((item) => item.id === splitId)
  ) {
    return contacts;
  }
  return contacts.flatMap((item) =>
    item === contact
      ? [
          { ...item, identityIds: item.identityIds.filter((id) => id !== identityId) },
          { id: splitId, displayName: identityName(store, identityId), identityIds: [identityId] },
        ]
      : [item],
  );
}

/** 사용자가 대화방을 넣은 상대. 방 하나는 한 상대에만 속한다. `roomId`는 화면에서 쓰는 방 ID다. */
export interface RoomAssignment {
  roomId: string;
  contactId: string;
}

/** 상대 안에 넣은 방을 뺀 상대 목록. 넣은 방은 목록에 따로 나오지 않는다(PRD 6-3). */
export function withoutAssignedRooms(
  items: ConversationListItem[],
  assignments: RoomAssignment[],
): ConversationListItem[] {
  const assigned = new Set(assignments.map((assignment) => assignment.roomId));
  return items.filter((item) => item.kind !== "room" || !assigned.has(item.id));
}

/** 한 상대 안에 넣은 대화방. 1:1 대화와 섞이지 않게 따로 돌려준다. */
export function roomsOfContact(
  items: ConversationListItem[],
  assignments: RoomAssignment[],
  contactId: string,
): ConversationListItem[] {
  const ids = new Set(
    assignments
      .filter((assignment) => assignment.contactId === contactId)
      .map((assignment) => assignment.roomId),
  );
  return items.filter((item) => item.kind === "room" && ids.has(item.id));
}

/** 방을 상대에 넣은 결과를 반영한다. 이미 다른 상대에 있던 방은 새 상대로 옮기지 않고 그대로 둔다. */
export function assignRoom(
  assignments: RoomAssignment[],
  roomId: string,
  contactId: string,
): RoomAssignment[] {
  return assignments.some((assignment) => assignment.roomId === roomId)
    ? assignments
    : [...assignments, { roomId, contactId }];
}

/** 방을 상대에서 뺀 결과를 반영한다. */
export function unassignRoom(assignments: RoomAssignment[], roomId: string): RoomAssignment[] {
  return assignments.filter((assignment) => assignment.roomId !== roomId);
}
