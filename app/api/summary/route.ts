// 3번 요약과 4번 화면의 연결 지점입니다. 요청·응답 형식은 ARCHITECTURE.md를 따릅니다.
import { summarizeThread } from "@/lib/summary";
import type { ContactThread, Me } from "@/lib/types";

export async function POST(request: Request) {
  const { thread, me } = (await request.json()) as { thread: ContactThread; me: Me };
  const summary = await summarizeThread(thread, me);
  return Response.json(summary);
}
