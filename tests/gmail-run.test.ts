import { beforeEach, expect, it, vi } from "vitest";

const dependencies = vi.hoisted(() => ({
  targets: vi.fn(),
  storeFor: vi.fn(),
  gmailApi: vi.fn(),
  refresh: vi.fn(),
  importRecent: vi.fn(),
  syncChanges: vi.fn(),
}));

vi.mock("../lib/db/connections", () => ({ gmailSyncTargets: dependencies.targets }));
vi.mock("../lib/db/messages", () => ({ createImportStore: dependencies.storeFor }));
vi.mock("../lib/connections/gmail/api", () => ({ createGmailApi: dependencies.gmailApi }));
vi.mock("../lib/connections/gmail/oauth", () => ({
  GmailOAuthError: class GmailOAuthError extends Error {
    constructor(
      readonly status: number,
      readonly reason?: string,
    ) {
      super();
    }
  },
  refreshAccessToken: dependencies.refresh,
}));
vi.mock("../lib/connections/gmail/import", () => ({
  classifyImportFailure: () => "retryable",
  importRecent: dependencies.importRecent,
}));
vi.mock("../lib/connections/gmail/sync", () => ({ syncChanges: dependencies.syncChanges }));

import { syncAllGmail } from "../lib/connections/gmail/run";
import { GmailOAuthError } from "../lib/connections/gmail/oauth";

const targets = [
  {
    id: "connection-a",
    userId: "user-a",
    account: "a@example.com",
    status: "done",
    cursor: "cursor-a",
    refreshToken: "refresh-a",
  },
  {
    id: "connection-b",
    userId: "user-b",
    account: "b@example.com",
    status: "done",
    cursor: "cursor-b",
    refreshToken: "refresh-b",
  },
];

beforeEach(() => {
  dependencies.targets.mockReset().mockResolvedValue(targets);
  dependencies.storeFor.mockReset().mockReturnValue({ recordFailure: vi.fn() });
  dependencies.gmailApi.mockReset().mockReturnValue({});
  dependencies.refresh.mockReset().mockResolvedValue("access-token");
  dependencies.importRecent.mockReset();
  dependencies.syncChanges
    .mockReset()
    .mockImplementation(({ cursor }: { cursor: string }) =>
      Promise.resolve(cursor === "cursor-a" ? "failed" : "done"),
    );
});

it("TC-S53 한 Gmail 연결의 실패가 다른 연결의 동기화를 중단하지 않는다", async () => {
  await expect(syncAllGmail()).resolves.toEqual({ done: 1, failed: 1 });
  expect(dependencies.syncChanges).toHaveBeenCalledTimes(2);
});

it("TC-F18 OAuth invalid_grant는 재인증 필요로 기록한다", async () => {
  const recordFailure = vi.fn();
  dependencies.targets.mockResolvedValue([targets[0]]);
  dependencies.storeFor.mockReturnValue({ recordFailure });
  dependencies.refresh.mockRejectedValue(new GmailOAuthError(400, "invalid_grant"));

  await expect(syncAllGmail()).resolves.toEqual({ done: 0, failed: 1 });
  expect(recordFailure).toHaveBeenCalledWith("reauth_required");
  expect(dependencies.syncChanges).not.toHaveBeenCalled();
});
