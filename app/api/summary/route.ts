import { summarizeThread } from "@/lib/summary";
import type { ContactThread, Me } from "@/lib/types";

function isAlias(value: any): boolean {
  return value && (value.channel === "kakao" || value.channel === "slack") && typeof value.senderName === "string" &&
    (value.senderId === undefined || typeof value.senderId === "string");
}

export async function POST(request: Request) {
  let body: any;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "올바른 JSON 요청이 필요합니다." }, { status: 400 });
  }
  const { thread, me } = body ?? {};
  if (!thread || !thread.contact || typeof thread.contact.id !== "string" ||
      typeof thread.contact.displayName !== "string" || !Array.isArray(thread.contact.aliases) || !thread.contact.aliases.every(isAlias) ||
      !Array.isArray(thread.messages) || !thread.messages.every((message: any) =>
        isAlias(message) && typeof message.id === "string" && typeof message.conversationId === "string" &&
        typeof message.text === "string" && typeof message.sentAt === "string" && !Number.isNaN(Date.parse(message.sentAt))) ||
      !me || !Array.isArray(me.aliases) || !me.aliases.every(isAlias)) {
    return Response.json({ error: "대화와 내 신원 정보를 확인해 주세요." }, { status: 400 });
  }
  try {
    return Response.json(await summarizeThread(thread as ContactThread, me as Me));
  } catch (error) {
    console.error("요약 생성 실패", error);
    return Response.json({ error: "요약을 생성하지 못했습니다." }, { status: 502 });
  }
}
