import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { buildAuthUrl, STATE_COOKIE } from "@/lib/connections/gmail/oauth";

// Gmail 연결 시작: 로그인한 사용자를 Google 동의 화면으로 보낸다.
export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (session === null) return NextResponse.json({ error: "로그인이 필요합니다" }, { status: 401 });

  const state = randomBytes(16).toString("base64url");
  const response = NextResponse.redirect(buildAuthUrl(state));
  response.cookies.set(STATE_COOKIE, state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/connections/gmail",
    maxAge: 600,
  });
  return response;
}
