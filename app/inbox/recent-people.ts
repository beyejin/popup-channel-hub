import type { ConversationListItem } from "../../lib/conversations";

/** 연결 가능한 사람만 최근 대화순으로 표시한다. TC-S85. */
export function recentPeople(
  items: ConversationListItem[],
  allowedIds: string[],
  search: string,
): ConversationListItem[] {
  const allowed = new Set(allowedIds);
  const query = search.trim().toLocaleLowerCase();
  return items
    .filter((item) => item.kind === "contact" && allowed.has(item.id))
    .filter((item) => item.title.toLocaleLowerCase().includes(query))
    .sort((left, right) => right.lastMessageAt.localeCompare(left.lastMessageAt));
}
