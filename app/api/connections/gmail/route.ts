import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { disconnectGmail } from "@/lib/connections/gmail/disconnect";
import { revokeToken } from "@/lib/connections/gmail/oauth";
import { deleteConnections, refreshTokensFor } from "@/lib/db/connections";

// Gmail 연결 해제와 Gmail 데이터 삭제(TC-S18, TC-S23). 다른 채널은 남는다.
export async function DELETE(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (session === null) return NextResponse.json({ error: "로그인이 필요합니다" }, { status: 401 });
  const userId = session.user.id;
  await disconnectGmail({
    refreshTokens: await refreshTokensFor(userId, "gmail"),
    revoke: revokeToken,
    deleteConnections: () => deleteConnections(userId, "gmail"),
  });
  return new NextResponse(null, { status: 204 });
}
