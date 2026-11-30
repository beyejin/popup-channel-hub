import type { ImportBatch } from "../../messages";
import { GmailApiError, GmailDeadlineError, type GmailApi, type GmailMessage } from "./api";
import { toImportBatch } from "./convert";

export type ImportStatus = "importing" | "done" | "failed";
export type ImportFailureKind = "retryable" | "reauth_required" | "retry_exhausted";

export interface ImportCheckpoint {
  since: Date;
  historyId: string | null;
  /** null은 첫 페이지, 빈 문자열은 모든 페이지를 저장한 상태 */
  pageToken: string | null;
}

export interface ImportStore {
  setStatus(status: ImportStatus, syncCursor?: string): Promise<void>;
  getImportPeriodMonths(): Promise<number>;
  saveBatch(batch: ImportBatch): Promise<void>;
  getImportCheckpoint(): Promise<ImportCheckpoint | null>;
  saveImportCheckpoint(checkpoint: ImportCheckpoint): Promise<void>;
  recordFailure(kind: Exclude<ImportFailureKind, "retry_exhausted">): Promise<void>;
}

// 한 번에 동시에 받는 메일 수. Gmail 사용량 한도를 넘지 않게 작게 둔다.
const CONCURRENCY = 5;

/** 여러 메일을 나눠서 동시에 받는다. 그 사이 지워진 메일(404)은 건너뛴다 */
export async function fetchMessages(gmail: GmailApi, ids: string[]): Promise<GmailMessage[]> {
  const fetched: GmailMessage[] = [];
  for (let i = 0; i < ids.length; i += CONCURRENCY) {
    const chunk = await Promise.all(
      ids.slice(i, i + CONCURRENCY).map((id) =>
        gmail.getMessage(id).catch((error: unknown) => {
          if (error instanceof GmailApiError && error.status === 404) return null;
          throw error;
        }),
      ),
    );
    fetched.push(...chunk.filter((message) => message !== null));
  }
  return fetched;
}

/** 처음 연결 기준 시점. PRD: 처음 최근 3개월 */
export function importSince(now: Date, periodMonths = 3): Date {
  const since = new Date(now);
  const day = since.getUTCDate();
  since.setUTCDate(1);
  since.setUTCMonth(since.getUTCMonth() - periodMonths);
  const lastDay = new Date(
    Date.UTC(since.getUTCFullYear(), since.getUTCMonth() + 1, 0),
  ).getUTCDate();
  since.setUTCDate(Math.min(day, lastDay));
  return since;
}

export function classifyImportFailure(
  error: unknown,
): Exclude<ImportFailureKind, "retry_exhausted"> {
  if (
    error instanceof GmailApiError &&
    (error.status === 401 || (error.status === 403 && !error.rateLimited))
  ) {
    return "reauth_required";
  }
  return "retryable";
}

/**
 * 처음 연결했을 때 최근 3개월의 받은·보낸 메일을 페이지 단위로 가져온다(TC-S01, S42).
 * 실패하면 상태를 `failed`로 두고, 로그에는 토큰과 메일 내용을 남기지 않는다(TC-F05).
 */
export async function importRecent(input: {
  gmail: GmailApi;
  store: ImportStore;
  connectionId: string;
  myAddress: string;
  now?: Date;
  /** 이 시각(ms)이 지나면 저장한 위치에서 멈추고 `importing`으로 돌아간다. 다음 크론이 이어받는다 */
  deadline?: number;
}): Promise<ImportStatus> {
  try {
    await input.store.setStatus("importing");
    const saved = await input.store.getImportCheckpoint();
    let checkpoint = saved;
    if (checkpoint === null) {
      const periodMonths = await input.store.getImportPeriodMonths();
      checkpoint = {
        since: importSince(input.now ?? new Date(), periodMonths),
        historyId: null,
        pageToken: null,
      };
      await input.store.saveImportCheckpoint(checkpoint);
    }

    const since = checkpoint.since;
    let historyId = checkpoint.historyId;
    let pageToken = checkpoint.pageToken;
    if (historyId === null) {
      historyId = await input.gmail.getHistoryId();
      await input.store.saveImportCheckpoint({ since, historyId, pageToken });
    }

    if (pageToken === "") {
      await input.store.setStatus("done", historyId);
      return "done";
    }

    const query = `after:${String(Math.floor(since.getTime() / 1000))}`;
    let hasMore = true;
    while (hasMore) {
      const page = await input.gmail.listMessagePage(query, pageToken ?? undefined);
      const fetched = await fetchMessages(input.gmail, page.messageIds);
      // 검색어와 별개로 기준 시점보다 오래된 메일은 버린다.
      const recent = fetched.filter((m) => Number(m.internalDate) >= since.getTime());
      await input.store.saveBatch(
        toImportBatch(recent, { connectionId: input.connectionId, myAddress: input.myAddress }),
      );
      pageToken = page.nextPageToken ?? "";
      await input.store.saveImportCheckpoint({ since, historyId, pageToken });
      hasMore = pageToken !== "";
      if (hasMore && input.deadline !== undefined && Date.now() >= input.deadline) {
        return "importing";
      }
    }
    await input.store.setStatus("done", historyId);
    return "done";
  } catch (error) {
    // 사용량 한도 대기가 마감을 넘기면 실패로 세지 않고, 저장한 위치에서 다음 크론이 이어받는다.
    if (error instanceof GmailDeadlineError) return "importing";
    // 오류 메시지에도 메일 내용이 섞일 수 있어 종류만 남긴다.
    console.error("Gmail 가져오기 실패:", error instanceof Error ? error.name : "알 수 없는 오류");
    await input.store.recordFailure(classifyImportFailure(error));
    return "failed";
  }
}
