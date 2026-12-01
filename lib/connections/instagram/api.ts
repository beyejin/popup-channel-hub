// Instagram API with Unified Login(graph.facebook.com) 호출. 서버 코드에서만 쓴다.
// 토큰은 요청 주소에 실리므로 오류 메시지와 로그에 주소·응답 본문을 넣지 않는다(ADR 0019).

export const INSTAGRAM_GRAPH_VERSION = "v27.0";
const GRAPH_BASE = `https://graph.facebook.com/${INSTAGRAM_GRAPH_VERSION}`;

/** Graph 경로(`/me`, `/{ig-user-id}/conversations` 등) 하나를 GET으로 부른다. */
export type InstagramApi = (
  path: string,
  params?: Record<string, string | undefined>,
) => Promise<unknown>;

/** 사용량 한도에 걸렸을 때. 대화 API는 계정당 초당 2회다. */
export class InstagramRateLimitError extends Error {
  constructor() {
    super("Instagram 사용량 한도에 걸렸습니다.");
    this.name = "InstagramRateLimitError";
  }
}

/** Instagram이 오류를 돌려줬을 때. 오류 코드만 담고 토큰·본문은 넣지 않는다. */
export class InstagramApiError extends Error {
  constructor(
    readonly code: string,
    readonly messagesDisabled = false,
  ) {
    super(`Instagram API 오류: ${code}`);
    this.name = "InstagramApiError";
  }
}

// Graph API의 한도 오류 코드(4 앱, 17 사용자, 32 페이지, 613 호출 속도, 80002 Instagram).
const RATE_LIMIT_CODES = new Set([4, 17, 32, 613, 80002]);
// 토큰 만료·취소(190), 권한 없음(10, 200~299)은 다시 연결해야 풀린다.
function needsReconnect(code: number): boolean {
  return code === 190 || code === 10 || (code >= 200 && code <= 299);
}

/** 불러오기 실패를 화면 안내 두 가지로 나눈다. 그 밖의 오류(네트워크·서버)는 다시 시도하면 풀릴 수 있다. */
export function instagramFailureReason(code: string): "reconnect" | "retry" {
  const number = Number(code);
  return Number.isFinite(number) && needsReconnect(number) ? "reconnect" : "retry";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object";
}

/** 토큰으로 실제 Instagram을 부르는 함수를 만든다. */
export function createInstagramApi(token: string, fetchImpl: typeof fetch = fetch): InstagramApi {
  return async (path, params = {}) => {
    const url = new URL(`${GRAPH_BASE}${path}`);
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined) url.searchParams.set(key, value);
    }
    url.searchParams.set("access_token", token);
    const response = await fetchImpl(url, { cache: "no-store" });
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      body = undefined;
    }
    if (response.status === 429) throw new InstagramRateLimitError();
    const error = isRecord(body) && isRecord(body.error) ? body.error : undefined;
    if (error !== undefined) {
      const code = typeof error.code === "number" ? error.code : 0;
      if (RATE_LIMIT_CODES.has(code)) throw new InstagramRateLimitError();
      const message = typeof error.message === "string" ? error.message : "";
      const messagesDisabled =
        code === 200 &&
        /account owner has disabled access to instagram direct messaging outside of instagram app/i.test(
          message,
        );
      throw new InstagramApiError(String(code), messagesDisabled);
    }
    if (!response.ok) throw new InstagramApiError(`http_${String(response.status)}`);
    return body;
  };
}
