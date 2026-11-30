// Gmail 연결 OAuth(ADR 0004, TSD 4-1). 로그인과 별개로 gmail.readonly 하나만 요청한다.
// 로그인 계정과 다른 Gmail 계정도 고를 수 있게 계정 선택 화면을 띄운다.

export const GMAIL_SCOPE = "https://www.googleapis.com/auth/gmail.readonly";
export const STATE_COOKIE = "gmail_oauth_state";

export function redirectUri(): string {
  return new URL("/api/connections/gmail/callback", process.env.BETTER_AUTH_URL).toString();
}

export function buildAuthUrl(state: string): string {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID ?? "",
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: GMAIL_SCOPE,
    // 새 메일 동기화에 refresh token이 필요하다. 이미 허용한 계정도 다시 받으려면 consent가 필요하다.
    access_type: "offline",
    prompt: "consent select_account",
    state,
  }).toString();
  return url.toString();
}

export interface GmailTokens {
  accessToken: string;
  refreshToken?: string;
  scope: string;
}

export class GmailOAuthError extends Error {
  constructor(
    readonly status: number,
    readonly reason?: string,
  ) {
    super(`Google 토큰 갱신 실패: ${String(status)}`);
    this.name = "GmailOAuthError";
  }
}

export async function exchangeCode(code: string): Promise<GmailTokens> {
  const response = await postToken({
    code,
    redirect_uri: redirectUri(),
    grant_type: "authorization_code",
  });
  // 응답 본문에 토큰이 있을 수 있으므로 오류에도 상태 코드만 남긴다.
  if (!response.ok) throw new Error(`Google 토큰 교환 실패: ${String(response.status)}`);
  const body = (await response.json()) as {
    access_token: string;
    refresh_token?: string;
    scope: string;
  };
  return { accessToken: body.access_token, refreshToken: body.refresh_token, scope: body.scope };
}

/** 연결한 Gmail 주소. 로그인 계정과 다를 수 있다 */
export async function fetchGmailAddress(accessToken: string): Promise<string> {
  const response = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/profile", {
    headers: { authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) throw new Error(`Gmail 프로필 조회 실패: ${String(response.status)}`);
  const body = (await response.json()) as { emailAddress: string };
  return body.emailAddress;
}

async function postToken(params: Record<string, string>): Promise<Response> {
  return fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    // 응답이 없으면 크론 전체가 멈추지 않게 끊는다.
    signal: AbortSignal.timeout(15_000),
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID ?? "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "",
      ...params,
    }),
  });
}

/** 저장한 refresh token으로 새 접근 토큰을 받는다. 사용자가 권한을 거두면 실패한다 */
export async function refreshAccessToken(refreshToken: string): Promise<string> {
  const response = await postToken({ grant_type: "refresh_token", refresh_token: refreshToken });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    throw new GmailOAuthError(response.status, body.error);
  }
  return ((await response.json()) as { access_token: string }).access_token;
}

export async function revokeToken(token: string): Promise<void> {
  const response = await fetch("https://oauth2.googleapis.com/revoke", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token }),
  });
  if (!response.ok) throw new Error(`Google 토큰 취소 실패: ${String(response.status)}`);
}
