import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

// 로그인 쿠키가 없으면 로그인 화면으로 보낸다. 쿠키만 보는 빠른 확인이고,
// 실제 세션 확인은 API에서 한다(Next.js 인증 가이드의 optimistic check).
export function proxy(request: NextRequest) {
  if (getSessionCookie(request) === null) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/inbox/:path*", "/connections/:path*"],
};
