// Instagram 연결 라우트들이 함께 쓰는 쿠키 이름과 설정값.
import { NextResponse, type NextRequest } from "next/server";

export const STATE_COOKIE = "instagram_oauth_state";

export const COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
} as const;

export function redirectUri(request: NextRequest): string {
  return (
    process.env.INSTAGRAM_REDIRECT_URI ??
    `${request.nextUrl.origin}/api/connections/instagram/callback`
  );
}

export function instagramClient():
  { clientId: string; clientSecret: string; configId: string } | undefined {
  const clientId = process.env.INSTAGRAM_CLIENT_ID;
  const clientSecret = process.env.INSTAGRAM_CLIENT_SECRET;
  const configId = process.env.INSTAGRAM_CONFIG_ID;
  return clientId && clientSecret && configId ? { clientId, clientSecret, configId } : undefined;
}

/** 연결 화면으로 돌아가 결과를 보여 준다. `unsupported`는 프로페셔널이 아닌 계정이다. 남은 state 쿠키는 지운다. */
export function backToConnections(
  request: NextRequest,
  result: "connected" | "denied" | "failed" | "unsupported",
): NextResponse {
  const url = new URL("/connections", request.url);
  url.searchParams.set("instagram", result);
  const response = NextResponse.redirect(url);
  response.cookies.delete(STATE_COOKIE);
  return response;
}
