import { beforeEach, describe, expect, it, vi } from "vitest";

const deps = vi.hoisted(() => ({
  query: vi.fn(),
  token: vi.fn(),
  refresh: vi.fn(),
  getMessage: vi.fn(),
}));
vi.mock("../lib/db/index", () => ({ pool: { query: deps.query } }));
vi.mock("../lib/db/connections", () => ({ getGmailRefreshToken: deps.token }));
vi.mock("../lib/connections/gmail/oauth", () => ({ refreshAccessToken: deps.refresh }));
vi.mock("../lib/connections/gmail/api", () => ({
  createGmailApi: () => ({ getMessage: deps.getMessage }),
}));
import { readMessageBodies } from "../lib/db/message-bodies";

beforeEach(() => {
  vi.clearAllMocks();
  deps.query.mockResolvedValueOnce({
    rows: [{ id: "message", bodyText: "", connectionId: "connection", externalId: "external" }],
  });
  deps.query.mockResolvedValue({ rows: [] });
  deps.token.mockResolvedValue("refresh-token");
  deps.refresh.mockResolvedValue("access-token");
});

describe("TC-S92 기존에 비어 저장된 Gmail 본문 복구", () => {
  it("로그인 사용자 소유 메일만 다시 읽어 본문을 복구한다", async () => {
    deps.getMessage.mockResolvedValue({
      payload: {
        mimeType: "multipart/alternative",
        parts: [
          { mimeType: "text/plain", body: { data: "" } },
          {
            mimeType: "text/html",
            body: { data: Buffer.from("<div>복구된 답장</div>").toString("base64url") },
          },
        ],
      },
    });
    expect(await readMessageBodies("user", ["message"])).toEqual([
      { id: "message", bodyText: "복구된 답장" },
    ]);
    expect(deps.token).toHaveBeenCalledWith("user", "connection");
    expect(deps.query.mock.calls[1]?.[1]).toEqual(["user", "message", "복구된 답장"]);
  });

  it("Gmail을 읽지 못하면 기존 본문을 덮어쓰지 않는다", async () => {
    deps.getMessage.mockRejectedValue(new Error("unavailable"));
    expect(await readMessageBodies("user", ["message"])).toEqual([{ id: "message", bodyText: "" }]);
    expect(deps.query).toHaveBeenCalledTimes(1);
  });
});
