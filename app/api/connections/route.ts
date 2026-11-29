import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { listConnections } from "@/lib/db/connections";

// 연결 목록과 상태(TSD 6장). 토큰은 응답에 넣지 않는다.
export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (session === null) return NextResponse.json({ error: "로그인이 필요합니다" }, { status: 401 });
  return NextResponse.json({ connections: await listConnections(session.user.id) });
}
