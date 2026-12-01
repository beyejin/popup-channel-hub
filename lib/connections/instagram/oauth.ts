// Instagram API with Unified Login. OAuth는 Meta의 Facebook Login for Business 설정을 사용한다.
import { InstagramApiError, createInstagramApi, INSTAGRAM_GRAPH_VERSION } from "./api";

export interface AuthorizeOptions {
  clientId: string;
  configId: string;
  redirectUri: string;
  state: string;
}

export function buildInstagramAuthorizeUrl({
  clientId,
  configId,
  redirectUri,
  state,
}: AuthorizeOptions): string {
  const url = new URL("https://www.facebook.com/dialog/oauth");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("config_id", configId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("state", state);
  return url.toString();
}

/** 연결한 프로페셔널 계정. 토큰은 서버에만 둔다 */
export interface InstagramConnection {
  /** Instagram 계정(프로페셔널) ID */
  userId: string;
  /** 기존 Instagram Login 연결에는 없으므로 재연결이 필요하다 */
  businessId?: string;
  configId?: string;
  username?: string;
  /** Meta Business Integration System User Access Token */
  token: string;
  /** 토큰 만료 시각(ISO 8601). 설정에서 만료를 끈 경우 값이 없다 */
  expiresAt?: string;
}

/** 공유된 Instagram 프로페셔널 계정이 없어 연결할 수 없다 */
export class InstagramUnsupportedAccountError extends Error {
  constructor() {
    super("연결할 수 있는 프로페셔널 계정이 없습니다.");
    this.name = "InstagramUnsupportedAccountError";
  }
}

/** 동의한 계정이 여러 개라 단일 계정 연결을 확정할 수 없다 */
export class InstagramMultipleAccountsError extends Error {
  constructor() {
    super("Instagram 계정을 하나만 선택해 다시 연결해 주세요.");
    this.name = "InstagramMultipleAccountsError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object";
}

/** Meta 콜백의 code를 SUAT로 바꾸고 연결에 동의한 Instagram 계정을 확인한다. */
export async function exchangeInstagramCode(
  options: {
    clientId: string;
    clientSecret: string;
    configId: string;
    code: string;
    redirectUri: string;
  },
  fetchImpl: typeof fetch = fetch,
  now: () => Date = () => new Date(),
): Promise<InstagramConnection> {
  const tokenUrl = new URL(
    `https://graph.facebook.com/${INSTAGRAM_GRAPH_VERSION}/oauth/access_token`,
  );
  tokenUrl.searchParams.set("client_id", options.clientId);
  tokenUrl.searchParams.set("client_secret", options.clientSecret);
  tokenUrl.searchParams.set("redirect_uri", options.redirectUri);
  tokenUrl.searchParams.set("code", options.code);
  const tokenResponse = await fetchImpl(tokenUrl, { cache: "no-store" });
  if (!tokenResponse.ok) throw new InstagramApiError(`http_${String(tokenResponse.status)}`);
  const tokenBody: unknown = await tokenResponse.json();
  if (!isRecord(tokenBody) || typeof tokenBody.access_token !== "string")
    throw new InstagramApiError("missing_token");
  const expiresAt =
    typeof tokenBody.expires_in === "number"
      ? new Date(now().getTime() + tokenBody.expires_in * 1000).toISOString()
      : undefined;

  const api = createInstagramApi(tokenBody.access_token, fetchImpl);
  const business = await api("/me", { fields: "client_business_id" });
  if (!isRecord(business)) throw new InstagramApiError("invalid_response");
  const businessId = business.client_business_id;
  if (typeof businessId !== "string" && typeof businessId !== "number")
    throw new InstagramApiError("missing_business");

  const assigned = await api("/me/assigned_instagram_accounts", {
    fields: "id,username",
  });
  const accounts: unknown[] =
    isRecord(assigned) && Array.isArray(assigned.data) ? assigned.data : [];
  if (accounts.length === 0) throw new InstagramUnsupportedAccountError();
  if (accounts.length !== 1) throw new InstagramMultipleAccountsError();
  const account = accounts[0];
  if (!isRecord(account) || (typeof account.id !== "string" && typeof account.id !== "number"))
    throw new InstagramApiError("missing_account");

  return {
    userId: String(account.id),
    businessId: String(businessId),
    configId: options.configId,
    ...(typeof account.username === "string" ? { username: account.username } : {}),
    token: tokenBody.access_token,
    ...(expiresAt !== undefined ? { expiresAt } : {}),
  };
}
