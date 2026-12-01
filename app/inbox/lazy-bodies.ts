// 첫 화면을 빨리 열려고 Gmail 본문은 앞부분만 받는다. 대화를 열면 전체 본문을, 검색하면 서버가 찾은 결과를 더한다.
import { useEffect, useState } from "react";
import type { MessageStore } from "@/lib/messages";

const BODY_CHUNK = 100;
const SEARCH_PAGE = 50;
const SEARCH_MAX_PAGES = 4;
const SEARCH_DELAY_MS = 300;

/** 열려 있는 메시지 중 본문이 잘린 것의 전체 본문을 받아 `onLoaded`로 넘긴다 */
export function useFullBodies(
  truncatedIds: string[],
  onLoaded: (bodies: Map<string, string>) => void,
): void {
  const key = truncatedIds.join(",");
  useEffect(() => {
    if (key === "") return;
    const ids = key.split(",");
    const controller = new AbortController();
    void (async () => {
      for (let start = 0; start < ids.length; start += BODY_CHUNK) {
        try {
          const response = await fetch("/api/messages/bodies", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ids: ids.slice(start, start + BODY_CHUNK) }),
            signal: controller.signal,
          });
          if (!response.ok) return;
          const data = (await response.json()) as {
            items: { id: string; bodyText: string | null }[];
          };
          onLoaded(
            new Map(
              data.items.flatMap((item) =>
                item.bodyText === null ? [] : [[item.id, item.bodyText]],
              ),
            ),
          );
        } catch {
          return;
        }
      }
    })();
    return () => {
      controller.abort();
    };
    // onLoaded는 상태 갱신 함수라 바뀌어도 다시 받을 필요가 없다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}

/** 서버가 전체 본문에서 찾은 Gmail 메시지 ID. 검색어를 멈추면 조회한다 */
export function useServerSearchIds(query: string | undefined): ReadonlySet<string> | undefined {
  const [found, setFound] = useState<{ query: string; ids: Set<string> }>();
  useEffect(() => {
    if (query === undefined) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void (async () => {
        const ids = new Set<string>();
        try {
          for (let page = 0; page < SEARCH_MAX_PAGES; page += 1) {
            const response = await fetch(
              `/api/search?q=${encodeURIComponent(query)}&limit=${String(SEARCH_PAGE)}&offset=${String(page * SEARCH_PAGE)}`,
              { signal: controller.signal },
            );
            if (!response.ok) break;
            const data = (await response.json()) as {
              items: { messageId: string }[];
              hasMore: boolean;
            };
            for (const item of data.items) ids.add(item.messageId);
            if (!data.hasMore) break;
          }
        } catch {
          return;
        }
        setFound({ query, ids });
      })();
    }, SEARCH_DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);
  return found !== undefined && found.query === query ? found.ids : undefined;
}

/** 받은 전체 본문으로 메시지를 갈아 끼운다 */
export function withFullBodies(store: MessageStore, bodies: Map<string, string>): MessageStore {
  return {
    ...store,
    messages: store.messages.map((message) => {
      const full = bodies.get(message.id);
      if (full === undefined) return message;
      return { ...message, bodyText: full, bodyTruncated: false };
    }),
  };
}
