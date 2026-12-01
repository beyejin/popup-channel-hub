// 상대 이름, 메일 제목과 본문 검색. PRD 6-5절과 TSD 6-1절을 따른다.
import type { Contact, ConversationLocation } from "../conversations";
import { messageLocations } from "../conversations";
import type { MessageStore, SourceChannel } from "../messages";
import { compareLatestFirst } from "../messages";

const MAX_QUERY_LENGTH = 100;

export type ParsedQuery = { ok: true; query: string } | { ok: false; reason: "empty" | "too_long" };

/** 앞뒤 공백을 지우고 1~100자인지 확인한다. */
export function parseSearchQuery(raw: string): ParsedQuery {
  const query = raw.trim();
  if (query.length === 0) return { ok: false, reason: "empty" };
  if (query.length > MAX_QUERY_LENGTH) return { ok: false, reason: "too_long" };
  return { ok: true, query };
}

export interface SearchResult {
  messageId: string;
  channel: SourceChannel;
  sentAt: string;
  subject?: string;
  bodyText?: string;
  /** 결과를 고르면 이동할 곳 */
  locations: ConversationLocation[];
}

function includesIgnoringCase(text: string | undefined, query: string): boolean {
  return text?.toLowerCase().includes(query) ?? false;
}

/**
 * 부분 일치, 영문 대소문자 무시. 결과는 보낸 시각 최신순이다.
 * `matchedIds`는 본문을 일부만 가진 메시지를 서버가 전체 본문으로 찾아 준 ID로, 글자가 맞지 않아도 결과에 넣는다.
 */
export function searchMessages(
  store: MessageStore,
  contacts: Contact[],
  query: string,
  matchedIds?: ReadonlySet<string>,
): SearchResult[] {
  const needle = query.toLowerCase();
  return [...store.messages].sort(compareLatestFirst).flatMap((message): SearchResult[] => {
    const locations = messageLocations(store, contacts, message);
    const senderNames = message.participants
      .filter((p) => p.role === "sender")
      .map((p) => store.identities.find((identity) => identity.id === p.identityId)?.displayName);
    const contactNames = contacts
      .filter((contact) => locations.some((l) => l.kind === "contact" && l.id === contact.id))
      .map((contact) => contact.displayName);
    const isMatch =
      matchedIds?.has(message.id) === true ||
      [message.subject, message.bodyText, ...senderNames, ...contactNames].some((text) =>
        includesIgnoringCase(text, needle),
      );
    return isMatch
      ? [
          {
            messageId: message.id,
            channel: message.channel,
            sentAt: message.sentAt,
            subject: message.subject,
            bodyText: message.bodyText,
            locations,
          },
        ]
      : [];
  });
}
