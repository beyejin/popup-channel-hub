import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { createSlackApi } from "@/lib/connections/slack";
import { deleteSlackForUser, getSlackForUser } from "@/lib/db/slack";

/** 슬랙 연결 상태. 로그인 사용자 소유의 연결만 찾고 토큰은 반환하지 않는다. */
export async function GET(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "로그인이 필요합니다" }, { status: 401 });
  const connection = await getSlackForUser(session.user.id);
  return Response.json(
    connection ? { connected: true, teamName: connection.teamName } : { connected: false },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function DELETE(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "로그인이 필요합니다" }, { status: 401 });
  const connection = await getSlackForUser(session.user.id);
  if (connection) {
    try {
      await createSlackApi(connection.token)("auth.revoke", {});
    } catch {
      // 취소에 실패해도 우리 쪽 연결은 지운다.
    }
    await deleteSlackForUser(session.user.id, connection);
  }
  return new NextResponse(null, { status: 204 });
}
