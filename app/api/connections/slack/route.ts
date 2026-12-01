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
    try {
      await deleteSlackForUser(session.user.id, connection);
    } catch (error) {
      // 연결 행과 신호는 함께 되돌려졌으므로 다시 해제하면 된다.
      console.error(`슬랙 연결 해제 실패: ${error instanceof Error ? error.name : "unknown"}`);
      return Response.json({ error: "연결을 해제하지 못했습니다." }, { status: 500 });
    }
  }
  return new NextResponse(null, { status: 204 });
}
