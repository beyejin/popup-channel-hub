// 슬랙 연결 라우트들이 함께 쓰는 쿠키 이름과 설정값.
import { NextResponse, type NextRequest } from "next/server";

export const STATE_COOKIE = "slack_oauth_state";

export const COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
} as const;

export function redirectUri(request: NextRequest): string {
  return (
    process.env.SLACK_REDIRECT_URI ?? `${request.nextUrl.origin}/api/connections/slack/callback`
  );
}

export function slackClient(): { clientId: string; clientSecret: string } | undefined {
  const clientId = process.env.SLACK_CLIENT_ID;
  const clientSecret = process.env.SLACK_CLIENT_SECRET;
  return clientId && clientSecret ? { clientId, clientSecret } : undefined;
}

/** 연결 화면으로 돌아가 결과를 보여 준다. 남은 state 쿠키는 지운다. */
export function backToConnections(
  request: NextRequest,
  result: "connected" | "denied" | "failed",
): NextResponse {
  const url = new URL("/connections", request.url);
  url.searchParams.set("slack", result);
  const response = NextResponse.redirect(url);
  response.cookies.delete(STATE_COOKIE);
  return response;
}
