import type { Message } from "../types";

/** 카카오톡 텍스트 내보내기를 시간순 메시지로 변환합니다. */
export function parseKakaoExport(raw: string, conversationId: string): Message[] {
  const messages: Message[] = [];
  let date = "";
  let current: Message | undefined;
  const lines = raw
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .split("\n");

  for (const [index, line] of lines.entries()) {
    const dateLine = /^-+\s*(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일.*-+$/.exec(line);
    if (dateLine) {
      date = `${dateLine[1]}-${dateLine[2].padStart(2, "0")}-${dateLine[3].padStart(2, "0")}`;
      current = undefined;
      continue;
    }
    const mobile = /^(.+?),\s*(오전|오후)\s*(\d{1,2}):(\d{2})\s*:\s?(.*)$/.exec(line);
    const desktop = /^\[(.+?)\]\s*\[(오전|오후)\s*(\d{1,2}):(\d{2})\]\s?(.*)$/.exec(line);
    const full =
      /^(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일\s*(오전|오후)\s*(\d{1,2}):(\d{2}),\s*(.+?)\s*:\s?(.*)$/.exec(
        line,
      );
    const match = mobile ?? desktop;
    if (full || (match && date)) {
      const senderName = full ? full[7] : (match?.[1] ?? "");
      const period = full ? full[4] : match?.[2];
      const hour = (Number(full ? full[5] : match?.[3]) % 12) + (period === "오후" ? 12 : 0);
      const minute = full ? full[6] : (match?.[4] ?? "");
      const day = full
        ? `${full[1]}-${full[2].padStart(2, "0")}-${full[3].padStart(2, "0")}`
        : date;
      current = {
        id: `kakao:${conversationId}:${String(messages.length + 1)}`,
        channel: "kakao",
        conversationId,
        senderName,
        text: full ? full[8] : (match?.[5] ?? ""),
        sentAt: `${day}T${String(hour).padStart(2, "0")}:${minute}:00+09:00`,
      };
      messages.push(current);
    } else if (
      /^(?:.*님이 (?:들어왔습니다|나갔습니다|퇴장하셨습니다)|.*님을 초대했습니다)\.?$/.test(line)
    ) {
      current = undefined;
    } else if (current && (line || index < lines.length - 1)) {
      current.text += `\n${line}`;
    }
  }
  return messages.sort((a, b) => Date.parse(a.sentAt) - Date.parse(b.sentAt));
}
