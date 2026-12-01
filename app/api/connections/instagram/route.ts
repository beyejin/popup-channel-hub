import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { deleteInstagramForUser, getInstagramForUser } from "@/lib/db/instagram";

/** Instagram 연결 상태. 로그인 사용자 소유의 연결만 찾고 토큰은 반환하지 않는다. */
export async function GET(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "로그인이 필요합니다" }, { status: 401 });
  const connection = await getInstagramForUser(session.user.id);
  return Response.json(
    connection ? { connected: true, username: connection.username } : { connected: false },
    { headers: { "Cache-Control": "no-store" } },
  );
}

/** 연결 정보를 지운다. Instagram은 토큰 취소 API가 없고 서버에 메시지도 없다. */
export async function DELETE(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "로그인이 필요합니다" }, { status: 401 });
  await deleteInstagramForUser(session.user.id);
  return new NextResponse(null, { status: 204 });
}
