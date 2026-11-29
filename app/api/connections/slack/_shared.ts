// 슬랙 연결 라우트들이 함께 쓰는 쿠키 이름과 설정값.
import type { NextRequest } from "next/server";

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
