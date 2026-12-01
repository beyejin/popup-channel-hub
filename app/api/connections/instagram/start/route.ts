import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { encryptToken } from "@/lib/db/tokens";
import { buildInstagramAuthorizeUrl } from "@/lib/connections/instagram";
import {
  COOKIE_OPTIONS,
  STATE_COOKIE,
  backToConnections,
  instagramClient,
  redirectUri,
} from "../_shared";

/** Instagram 로그인·동의 화면으로 보낸다. 콜백에서 state를 비교해 위조된 요청을 막는다. */
export async function GET(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "로그인이 필요합니다" }, { status: 401 });
  const client = instagramClient();
  // 앱 설정이 없으면 오류 JSON 화면에 멈추지 않도록 연결 화면으로 돌려보낸다.
  if (!client) return backToConnections(request, "failed");
  const state = randomBytes(16).toString("hex");
  const response = NextResponse.redirect(
    buildInstagramAuthorizeUrl({
      clientId: client.clientId,
      configId: client.configId,
      redirectUri: redirectUri(request),
      state,
    }),
  );
  response.cookies.set(
    STATE_COOKIE,
    encryptToken(JSON.stringify({ state, userId: session.user.id })),
    { ...COOKIE_OPTIONS, maxAge: 10 * 60 },
  );
  return response;
}
