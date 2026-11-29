// Gmail API에서 쓰는 부분만 감싼다. 테스트에서는 가짜 구현을 넣는다.

export interface GmailPart {
  mimeType: string;
  filename?: string;
  headers?: { name: string; value: string }[];
  body?: { data?: string; attachmentId?: string };
  parts?: GmailPart[];
}

/** messages.get(format=full) 응답 중 쓰는 필드 */
export interface GmailMessage {
  id: string;
  threadId: string;
  /** 밀리초 문자열 */
  internalDate: string;
  payload: GmailPart;
}

export interface GmailApi {
  /** 검색어에 맞는 메시지 ID를 페이지 단위로 돌려준다 */
  listMessageIds(query: string): Promise<string[][]>;
  getMessage(id: string): Promise<GmailMessage>;
  /** 이후 변경분 동기화(history.list)의 시작점 */
  getHistoryId(): Promise<string>;
}

const BASE = "https://gmail.googleapis.com/gmail/v1/users/me";

export function createGmailApi(accessToken: string): GmailApi {
  async function get<T>(path: string): Promise<T> {
    const response = await fetch(`${BASE}${path}`, {
      headers: { authorization: `Bearer ${accessToken}` },
    });
    // 응답 본문에 메일 내용이 있을 수 있어 상태 코드만 남긴다.
    if (!response.ok) throw new Error(`Gmail API 오류: ${String(response.status)}`);
    return (await response.json()) as T;
  }

  return {
    async listMessageIds(query) {
      const pages: string[][] = [];
      let pageToken: string | undefined;
      do {
        const params = new URLSearchParams({ q: query, maxResults: "500" });
        if (pageToken !== undefined) params.set("pageToken", pageToken);
        const body = await get<{ messages?: { id: string }[]; nextPageToken?: string }>(
          `/messages?${params.toString()}`,
        );
        pages.push((body.messages ?? []).map((m) => m.id));
        pageToken = body.nextPageToken;
      } while (pageToken !== undefined);
      return pages;
    },
    getMessage: (id) => get<GmailMessage>(`/messages/${encodeURIComponent(id)}?format=full`),
    getHistoryId: async () => (await get<{ historyId: string }>("/profile")).historyId,
  };
}
