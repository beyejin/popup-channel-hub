// 슬랙 Web API 호출. 서버 코드에서만 쓴다. 테스트에서는 SlackApi를 가짜 함수로 바꾼다.

/** 슬랙 메서드 하나를 부른다. 응답 JSON을 그대로 돌려주고, 한도 초과는 SlackRateLimitError로 던진다. */
export type SlackApi = (
  method: string,
  params: Record<string, string | undefined>,
) => Promise<unknown>;

export class SlackRateLimitError extends Error {
  constructor(readonly retryAfterSeconds: number) {
    super("슬랙 사용량 한도에 걸렸습니다.");
    this.name = "SlackRateLimitError";
  }
}

/** 슬랙이 ok: false를 돌려줬을 때. 오류 코드만 담고 토큰·본문은 넣지 않는다. */
export class SlackApiError extends Error {
  constructor(readonly code: string) {
    super(`슬랙 API 오류: ${code}`);
    this.name = "SlackApiError";
  }
}

const DEFAULT_RETRY_AFTER_SECONDS = 60;

/** 사용자 토큰으로 실제 슬랙을 부르는 함수를 만든다. */
export function createSlackApi(token: string, fetchImpl: typeof fetch = fetch): SlackApi {
  return async (method, params) => {
    const body = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined) body.set(key, value);
    }
    const response = await fetchImpl(`https://slack.com/api/${method}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body,
      cache: "no-store",
    });
    if (response.status === 429) {
      const retryAfter = Number(response.headers.get("retry-after"));
      throw new SlackRateLimitError(
        Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : DEFAULT_RETRY_AFTER_SECONDS,
      );
    }
    if (!response.ok) throw new SlackApiError(`http_${String(response.status)}`);
    return (await response.json()) as unknown;
  };
}
