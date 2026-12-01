// Gmail API에서 쓰는 부분만 감싼다. 테스트에서는 가짜 구현을 넣는다.

export interface GmailPart {
  mimeType: string;
  filename?: string;
  headers?: { name: string; value: string }[];
  body?: { data?: string; attachmentId?: string; size?: number };
  parts?: GmailPart[];
}

/** messages.get(format=full) 응답 중 쓰는 필드 */
export interface GmailMessage {
  id: string;
  threadId: string;
  /** 밀리초 문자열 */
  internalDate: string;
  /** Gmail이 붙인 라벨. 프로모션·소셜·업데이트 분류도 여기에 있다 */
  labelIds?: string[];
  payload: GmailPart;
}

export interface GmailApi {
  /** 검색어에 맞는 메시지 ID 한 페이지와 다음 위치를 돌려준다 */
  listMessagePage(
    query: string,
    pageToken?: string,
  ): Promise<{ messageIds: string[]; nextPageToken?: string }>;
  getMessage(id: string): Promise<GmailMessage>;
  getAttachment(messageId: string, attachmentId: string): Promise<{ data?: string; size?: number }>;
  /** 이후 변경분 동기화(history.list)의 시작점 */
  getHistoryId(): Promise<string>;
  /** 시작점 이후 새로 들어온 메시지 ID와 새 시작점. 시작점이 너무 오래되면 404 오류 */
  listHistory(startHistoryId: string): Promise<{ messageIds: string[]; historyId: string }>;
}

/** 상태 코드만 담는다. 응답 본문에는 메일 내용이 있을 수 있다 */
export class GmailApiError extends Error {
  constructor(
    readonly status: number,
    readonly rateLimited = false,
  ) {
    super(`Gmail API 오류: ${String(status)}`);
    this.name = "GmailApiError";
  }
}

const BASE = "https://gmail.googleapis.com/gmail/v1/users/me";

/** 응답이 이 시간 안에 오지 않으면 요청을 끊는다. 한 요청이 함수 실행 한도를 다 쓰지 않게 한다 */
export const REQUEST_TIMEOUT_MS = 15_000;

/** 사용량 한도 대기가 마감 시각을 넘길 때. 실패가 아니라 저장한 위치에서 멈추라는 신호다 */
export class GmailDeadlineError extends Error {
  constructor() {
    super("Gmail 작업 마감 시각 도달");
    this.name = "GmailDeadlineError";
  }
}

// 사용량 한도에 걸리면 분당 한도가 회복될 시간을 두고 다시 시도한다.
/** 한 번에 읽는 메일 수. 너무 작으면 왕복이 많아 시간 한도 안에 끝나지 않는다 */
export const PAGE_SIZE = 25;
const RETRY_DELAYS_MS = [1000, 2000, 4000, 8000, 16000, 32000, 64000];
const RATE_LIMIT_REASONS = new Set(["rateLimitExceeded", "userRateLimitExceeded"]);

async function isRateLimited(response: Response): Promise<boolean> {
  if (response.status === 429) return true;
  if (response.status !== 403) return false;
  // 403은 권한 문제일 수도 있어 오류 사유만 읽는다. 메일 내용은 오류 응답에 없다.
  const body = (await response.json().catch(() => ({}))) as {
    error?: { errors?: { reason?: string }[] };
  };
  return body.error?.errors?.some((e) => RATE_LIMIT_REASONS.has(e.reason ?? "")) ?? false;
}

const wait = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

export function createGmailApi(
  accessToken: string,
  options: {
    fetch?: typeof fetch;
    sleep?: (ms: number) => Promise<void>;
    /** 이 시각(ms) 안에 끝나지 않을 대기는 하지 않고 `GmailDeadlineError`를 던진다 */
    deadline?: number;
  } = {},
): GmailApi {
  const doFetch = options.fetch ?? fetch;
  const sleep = options.sleep ?? wait;

  async function get<T>(path: string): Promise<T> {
    for (let attempt = 0; ; attempt += 1) {
      const response = await doFetch(`${BASE}${path}`, {
        headers: { authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (response.ok) return (await response.json()) as T;
      const delay = RETRY_DELAYS_MS.at(attempt);
      const rateLimited = await isRateLimited(response);
      if (delay === undefined || !rateLimited) {
        throw new GmailApiError(response.status, rateLimited);
      }
      if (options.deadline !== undefined && Date.now() + delay > options.deadline) {
        throw new GmailDeadlineError();
      }
      await sleep(delay);
    }
  }

  return {
    async listMessagePage(query, pageToken) {
      // 페이지마다 체크포인트를 저장하므로 함수가 중단돼도 다음 실행에서 가까운 위치부터 재개한다.
      const params = new URLSearchParams({ q: query, maxResults: String(PAGE_SIZE) });
      if (pageToken !== undefined) params.set("pageToken", pageToken);
      const body = await get<{ messages?: { id: string }[]; nextPageToken?: string }>(
        `/messages?${params.toString()}`,
      );
      return {
        messageIds: (body.messages ?? []).map((m) => m.id),
        ...(body.nextPageToken === undefined ? {} : { nextPageToken: body.nextPageToken }),
      };
    },
    getMessage: (id) => get<GmailMessage>(`/messages/${encodeURIComponent(id)}?format=full`),
    getAttachment: (messageId, attachmentId) =>
      get<{ data?: string; size?: number }>(
        `/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(attachmentId)}`,
      ),
    getHistoryId: async () => (await get<{ historyId: string }>("/profile")).historyId,
    async listHistory(startHistoryId) {
      const messageIds = new Set<string>();
      let historyId = startHistoryId;
      let pageToken: string | undefined;
      do {
        const params = new URLSearchParams({ startHistoryId, historyTypes: "messageAdded" });
        if (pageToken !== undefined) params.set("pageToken", pageToken);
        const body = await get<{
          history?: { messagesAdded?: { message: { id: string } }[] }[];
          historyId: string;
          nextPageToken?: string;
        }>(`/history?${params.toString()}`);
        for (const entry of body.history ?? []) {
          for (const added of entry.messagesAdded ?? []) messageIds.add(added.message.id);
        }
        historyId = body.historyId;
        pageToken = body.nextPageToken;
      } while (pageToken !== undefined);
      return { messageIds: [...messageIds], historyId };
    },
  };
}
