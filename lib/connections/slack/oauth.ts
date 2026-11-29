// 슬랙 앱 설치(OAuth v2, 사용자 토큰). ADR 0005의 필요한 권한을 따른다.
import { SlackApiError, type SlackApi } from "./api";

/** 사용자 토큰 읽기 권한만 요청한다. 봇 권한(`scope`)은 요청하지 않는다 */
export const SLACK_USER_SCOPES = [
  "channels:read",
  "groups:read",
  "im:read",
  "mpim:read",
  "channels:history",
  "groups:history",
  "im:history",
  "mpim:history",
  "users:read",
  "users:read.email",
] as const;

export interface AuthorizeOptions {
  clientId: string;
  redirectUri: string;
  state: string;
}

export function buildSlackAuthorizeUrl({ clientId, redirectUri, state }: AuthorizeOptions): string {
  const url = new URL("https://slack.com/oauth/v2/authorize");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("user_scope", SLACK_USER_SCOPES.join(","));
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("state", state);
  return url.toString();
}

/** 연결한 워크스페이스와 사용자. 토큰은 서버에만 둔다 */
export interface SlackConnection {
  teamId: string;
  teamName?: string;
  userId: string;
  token: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object";
}

/** 콜백의 code를 사용자 토큰으로 바꾼다. `api`는 토큰 없이 부르는 함수여야 한다. */
export async function exchangeSlackCode(
  api: SlackApi,
  options: { clientId: string; clientSecret: string; code: string; redirectUri: string },
): Promise<SlackConnection> {
  const response = await api("oauth.v2.access", {
    client_id: options.clientId,
    client_secret: options.clientSecret,
    code: options.code,
    redirect_uri: options.redirectUri,
  });
  if (!isRecord(response) || response.ok !== true) {
    throw new SlackApiError(isRecord(response) ? String(response.error) : "invalid_response");
  }
  const user = isRecord(response.authed_user) ? response.authed_user : {};
  const team = isRecord(response.team) ? response.team : {};
  if (typeof user.access_token !== "string" || typeof user.id !== "string") {
    throw new SlackApiError("missing_user_token");
  }
  if (typeof team.id !== "string") throw new SlackApiError("missing_team");
  return {
    teamId: team.id,
    teamName: typeof team.name === "string" ? team.name : undefined,
    userId: user.id,
    token: user.access_token,
  };
}
