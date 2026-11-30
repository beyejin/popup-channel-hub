import { gmailSyncTargets } from "../../db/connections";
import { createImportStore } from "../../db/messages";
import { createGmailApi } from "./api";
import { classifyImportFailure, importRecent } from "./import";
import { GmailOAuthError, refreshAccessToken } from "./oauth";
import { syncChanges } from "./sync";

/** 함수 실행 한도(60초)보다 짧게 잡아, 강제 종료되기 전에 저장하고 멈춘다 */
export const SYNC_BUDGET_MS = 50_000;

/** 크론에서 부른다. 연결 하나가 실패해도 나머지는 계속하고, 시간은 남은 연결에 나눠 쓴다 */
export async function syncAllGmail(
  budgetMs = SYNC_BUDGET_MS,
): Promise<{ done: number; failed: number; paused: number }> {
  let done = 0;
  let failed = 0;
  let paused = 0;
  const startedAt = Date.now();
  const targets = await gmailSyncTargets();
  const end = startedAt + budgetMs;
  for (const [index, target] of targets.entries()) {
    // 앞 연결이 시간을 다 쓰지 않도록 남은 시간을 남은 연결 수로 나눈다.
    const deadline = Date.now() + (end - Date.now()) / (targets.length - index);
    const store = createImportStore(target.userId, target.id);
    const connectionStartedAt = Date.now();
    let accessToken: string;
    try {
      accessToken = await refreshAccessToken(target.refreshToken);
    } catch (error) {
      console.error(
        `Gmail 토큰 갱신 실패 (${String(index + 1)}/${String(targets.length)}, ${String(Date.now() - connectionStartedAt)}ms)`,
      );
      await store.recordFailure(
        error instanceof GmailOAuthError && error.reason === "invalid_grant"
          ? "reauth_required"
          : classifyImportFailure(error),
      );
      failed += 1;
      continue;
    }
    const input = {
      gmail: createGmailApi(accessToken, { deadline }),
      store,
      connectionId: target.id,
      myAddress: target.account,
      deadline,
    };
    const status =
      target.status === "done" && target.cursor !== null
        ? await syncChanges({ ...input, cursor: target.cursor })
        : await importRecent(input);
    if (status === "done") done += 1;
    else if (status === "importing") paused += 1;
    else failed += 1;
    // 어느 연결에서 시간이 걸리는지 보려는 기록이다. 계정·연결 ID·메일 내용은 남기지 않는다.
    console.info(
      `Gmail 크론 연결 ${String(index + 1)}/${String(targets.length)}: ${status}, ${String(Date.now() - connectionStartedAt)}ms`,
    );
  }
  console.info(
    `Gmail 크론 완료: 완료 ${String(done)}·실패 ${String(failed)}·이어받기 ${String(paused)}, ${String(Date.now() - startedAt)}ms`,
  );
  return { done, failed, paused };
}
