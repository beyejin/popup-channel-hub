import type { Message } from "../types";

/** 슬랙 채널의 하루치 내보내기를 시간순 메시지로 변환합니다. */
export function parseSlackExport(json: unknown, conversationId: string): Message[] {
  if (!Array.isArray(json)) throw new TypeError("슬랙 내보내기는 메시지 배열이어야 합니다.");
  const messages: Message[] = [];
  for (const entry of json as unknown[]) {
    if (
      !entry ||
      typeof entry !== "object" ||
      !("user" in entry) ||
      !("text" in entry) ||
      !("ts" in entry) ||
      ("subtype" in entry && entry.subtype != null) ||
      typeof entry.user !== "string" ||
      typeof entry.text !== "string" ||
      typeof entry.ts !== "string"
    )
      continue;
    const timestamp = Number(entry.ts) * 1000;
    if (!Number.isFinite(timestamp) || !Number.isFinite(new Date(timestamp).getTime())) continue;
    const senderName =
      "display_name" in entry && typeof entry.display_name === "string" && entry.display_name
        ? entry.display_name
        : "username" in entry && typeof entry.username === "string" && entry.username
          ? entry.username
          : entry.user;
    messages.push({
      id: `slack:${conversationId}:${entry.ts}`,
      channel: "slack",
      conversationId,
      senderId: entry.user,
      senderName,
      text: entry.text,
      sentAt: new Date(timestamp).toISOString(),
    });
  }
  return messages.sort((a, b) => Date.parse(a.sentAt) - Date.parse(b.sentAt));
}
