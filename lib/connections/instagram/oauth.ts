// Instagram Login OAuth. 프로페셔널 계정(비즈니스·크리에이터)만 연결한다(ADR 0019).
import { InstagramApiError, createInstagramApi } from "./api";

/** DM 읽기에 필요한 권한만 요청한다. 댓글·게시 권한은 요청하지 않는다 */
export const INSTAGRAM_SCOPES = [
  "instagram_business_basic",
  "instagram_business_manage_messages",
] as const;

export interface AuthorizeOptions {
  clientId: string;
  redirectUri: string;
  state: string;
}

export function buildInstagramAuthorizeUrl({
  clientId,
  redirectUri,
  state,
}: AuthorizeOptions): string {
  const url = new URL("https://www.instagram.com/oauth/authorize");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", INSTAGRAM_SCOPES.join(","));
  url.searchParams.set("state", state);
  return url.toString();
}

/** 연결한 프로페셔널 계정. 토큰은 서버에만 둔다 */
export interface InstagramConnection {
  /** Instagram 계정(프로페셔널) ID */
  userId: string;
  username?: string;
  /** 장기 토큰. 60일 뒤 만료되며 갱신하지 않으면 다시 연결해야 한다 */
  token: string;
  /** 토큰 만료 시각(ISO 8601) */
  expiresAt?: string;
}

/** 프로페셔널이 아니라서 연결할 수 없는 계정 */
export class InstagramUnsupportedAccountError extends Error {
  constructor() {
    super("프로페셔널 계정만 연결할 수 있습니다.");
    this.name = "InstagramUnsupportedAccountError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object";
}

/** Instagram 계정 종류가 개인이면 거절한다. 값이 없으면 막지 않는다(공식 문서의 필드가 확정되지 않았다). */
function isPersonalAccount(accountType: unknown): boolean {
  return typeof accountType === "string" && accountType.toUpperCase() === "PERSONAL";
}

/** 콜백의 code를 장기 토큰으로 바꾸고 계정을 확인한다. 토큰·code는 오류에 넣지 않는다. */
export async function exchangeInstagramCode(
  options: { clientId: string; clientSecret: string; code: string; redirectUri: string },
  fetchImpl: typeof fetch = fetch,
  now: () => Date = () => new Date(),
): Promise<InstagramConnection> {
  const shortResponse = await fetchImpl("https://api.instagram.com/oauth/access_token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: options.clientId,
      client_secret: options.clientSecret,
      grant_type: "authorization_code",
      redirect_uri: options.redirectUri,
      code: options.code,
    }),
    cache: "no-store",
  });
  if (!shortResponse.ok) throw new InstagramApiError(`http_${String(shortResponse.status)}`);
  const short: unknown = await shortResponse.json();
  if (!isRecord(short) || typeof short.access_token !== "string")
    throw new InstagramApiError("missing_token");

  const longUrl = new URL("https://graph.instagram.com/access_token");
  longUrl.searchParams.set("grant_type", "ig_exchange_token");
  longUrl.searchParams.set("client_secret", options.clientSecret);
  longUrl.searchParams.set("access_token", short.access_token);
  const longResponse = await fetchImpl(longUrl, { cache: "no-store" });
  if (!longResponse.ok) throw new InstagramApiError(`http_${String(longResponse.status)}`);
  const long: unknown = await longResponse.json();
  if (!isRecord(long) || typeof long.access_token !== "string")
    throw new InstagramApiError("missing_token");
  const expiresAt =
    typeof long.expires_in === "number"
      ? new Date(now().getTime() + long.expires_in * 1000).toISOString()
      : undefined;

  const profile = await createInstagramApi(long.access_token, fetchImpl)("/me", {
    fields: "user_id,username,account_type",
  });
  if (!isRecord(profile)) throw new InstagramApiError("invalid_response");
  if (isPersonalAccount(profile.account_type)) throw new InstagramUnsupportedAccountError();
  const userId = profile.user_id ?? profile.id;
  if (typeof userId !== "string" && typeof userId !== "number")
    throw new InstagramApiError("missing_account");
  return {
    userId: String(userId),
    ...(typeof profile.username === "string" ? { username: profile.username } : {}),
    token: long.access_token,
    ...(expiresAt !== undefined ? { expiresAt } : {}),
  };
}
