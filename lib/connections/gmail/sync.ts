import { GmailApiError, GmailDeadlineError, type GmailApi } from "./api";
import { toImportBatch } from "./convert";
import {
  classifyImportFailure,
  fetchMessages,
  importRecent,
  type ImportStatus,
  type ImportStore,
} from "./import";

/**
 * 마지막 시작점(historyId) 이후 새로 들어온 메일만 가져온다(TC-S39).
 * 시작점이 너무 오래돼 Gmail이 404를 주면 최근 3개월을 다시 가져온다(TC-S40). 같은 메일은 한 번만 저장된다.
 */
export async function syncChanges(input: {
  gmail: GmailApi;
  store: ImportStore;
  connectionId: string;
  myAddress: string;
  cursor: string;
  now?: Date;
  deadline?: number;
}): Promise<ImportStatus> {
  try {
    const { messageIds, historyId } = await input.gmail.listHistory(input.cursor);
    const fetched = await fetchMessages(input.gmail, messageIds);
    if (fetched.length > 0) {
      await input.store.saveBatch(
        toImportBatch(fetched, { connectionId: input.connectionId, myAddress: input.myAddress }),
      );
    }
    await input.store.setStatus("done", historyId);
    return "done";
  } catch (error) {
    if (error instanceof GmailDeadlineError) return "importing";
    if (error instanceof GmailApiError && error.status === 404) return importRecent(input);
    console.error("Gmail 동기화 실패:", error instanceof Error ? error.name : "알 수 없는 오류");
    await input.store.recordFailure(classifyImportFailure(error));
    return "failed";
  }
}
