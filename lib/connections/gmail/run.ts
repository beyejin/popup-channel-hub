import { gmailSyncTargets } from "../../db/connections";
import { createImportStore } from "../../db/messages";
import { createGmailApi } from "./api";
import { classifyImportFailure, importRecent } from "./import";
import { GmailOAuthError, refreshAccessToken } from "./oauth";
import { syncChanges } from "./sync";

/** 크론에서 부른다. 연결 하나가 실패해도 나머지는 계속한다 */
export async function syncAllGmail(): Promise<{ done: number; failed: number }> {
  let done = 0;
  let failed = 0;
  for (const target of await gmailSyncTargets()) {
    const store = createImportStore(target.userId, target.id);
    let accessToken: string;
    try {
      accessToken = await refreshAccessToken(target.refreshToken);
    } catch (error) {
      console.error("Gmail 토큰 갱신 실패");
      await store.recordFailure(
        error instanceof GmailOAuthError && error.reason === "invalid_grant"
          ? "reauth_required"
          : classifyImportFailure(error),
      );
      failed += 1;
      continue;
    }
    const input = {
      gmail: createGmailApi(accessToken),
      store,
      connectionId: target.id,
      myAddress: target.account,
    };
    const status =
      target.status === "done" && target.cursor !== null
        ? await syncChanges({ ...input, cursor: target.cursor })
        : await importRecent(input);
    if (status === "done") done += 1;
    else failed += 1;
  }
  return { done, failed };
}
