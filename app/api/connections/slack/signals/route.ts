import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { getSlackForUser } from "@/lib/db/slack";
import { readSlackSignals } from "@/lib/db/slack-signals";

/**
 * 열린 받은편지함이 새 슬랙 메시지가 있는 대화를 묻는다. 로그인한 사용자의 신호만 돌려주고
 * 본문은 담지 않는다. `after`가 없으면 지금 위치만 알려 준다(ADR 0018, TC-S68).
 */
export async function GET(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "로그인이 필요합니다" }, { status: 401 });
  if (!(await getSlackForUser(session.user.id))) {
    return Response.json({ error: "슬랙이 연결되지 않았습니다." }, { status: 404 });
  }
  const value = request.nextUrl.searchParams.get("after");
  const after = value !== null && /^\d{1,15}$/.test(value) ? Number(value) : undefined;
  const signals = await readSlackSignals(session.user.id, after);
  return Response.json(signals, { headers: { "Cache-Control": "no-store" } });
}
