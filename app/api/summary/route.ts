import { summarizeThread } from "@/lib/summary";
import type { ContactAlias, ContactThread, Me, Message } from "@/lib/types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object";
}

function isAlias(value: unknown): value is ContactAlias {
  return (
    isRecord(value) &&
    (value.channel === "kakao" || value.channel === "slack") &&
    typeof value.senderName === "string" &&
    (value.senderId === undefined || typeof value.senderId === "string")
  );
}

function isMessage(value: unknown): value is Message {
  return (
    isRecord(value) &&
    isAlias(value) &&
    typeof value.id === "string" &&
    typeof value.conversationId === "string" &&
    typeof value.text === "string" &&
    typeof value.sentAt === "string" &&
    !Number.isNaN(Date.parse(value.sentAt))
  );
}

function isThread(value: unknown): value is ContactThread {
  return (
    isRecord(value) &&
    isRecord(value.contact) &&
    typeof value.contact.id === "string" &&
    typeof value.contact.displayName === "string" &&
    Array.isArray(value.contact.aliases) &&
    value.contact.aliases.every(isAlias) &&
    Array.isArray(value.messages) &&
    value.messages.every(isMessage)
  );
}

function isMe(value: unknown): value is Me {
  return isRecord(value) && Array.isArray(value.aliases) && value.aliases.every(isAlias);
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "올바른 JSON 요청이 필요합니다." }, { status: 400 });
  }
  if (!isRecord(body) || !isThread(body.thread) || !isMe(body.me)) {
    return Response.json({ error: "대화와 내 신원 정보를 확인해 주세요." }, { status: 400 });
  }
  try {
    return Response.json(await summarizeThread(body.thread, body.me));
  } catch (error) {
    console.error("요약 생성 실패", error);
    return Response.json({ error: "요약을 생성하지 못했습니다." }, { status: 502 });
  }
}
