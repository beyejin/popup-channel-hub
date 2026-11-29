import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { buildSlackAuthorizeUrl } from "@/lib/connections/slack";
import { COOKIE_OPTIONS, STATE_COOKIE, redirectUri, slackClient } from "../_shared";

/** 슬랙 앱 설치·동의 화면으로 보낸다. 콜백에서 state를 비교해 위조된 요청을 막는다. */
export function GET(request: NextRequest) {
  const client = slackClient();
  if (!client) {
    return Response.json({ error: "슬랙 연결 설정이 없습니다." }, { status: 503 });
  }
  const state = randomBytes(16).toString("hex");
  const response = NextResponse.redirect(
    buildSlackAuthorizeUrl({ clientId: client.clientId, redirectUri: redirectUri(request), state }),
  );
  response.cookies.set(STATE_COOKIE, state, { ...COOKIE_OPTIONS, maxAge: 10 * 60 });
  return response;
}
