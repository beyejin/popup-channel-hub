import { beforeEach, expect, it, vi } from "vitest";

const dependencies = vi.hoisted(() => ({
  session: vi.fn(),
  remove: vi.fn(),
  tokens: vi.fn(),
  attachmentReference: vi.fn(),
  gmailRefreshToken: vi.fn(),
  refreshAccessToken: vi.fn(),
  createGmailApi: vi.fn(),
  updatePeriod: vi.fn(),
  retry: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: dependencies.session } } }));
vi.mock("@/lib/connections/gmail/disconnect", () => ({ disconnectGmail: vi.fn() }));
vi.mock("@/lib/connections/gmail/oauth", () => ({
  revokeToken: vi.fn(),
  refreshAccessToken: dependencies.refreshAccessToken,
}));
vi.mock("@/lib/connections/gmail/api", () => ({ createGmailApi: dependencies.createGmailApi }));
vi.mock("@/lib/db/messages", () => ({
  getGmailAttachmentReference: dependencies.attachmentReference,
}));
vi.mock("@/lib/db/connections", () => ({
  deleteConnections: dependencies.remove,
  refreshTokensFor: dependencies.tokens,
  getGmailRefreshToken: dependencies.gmailRefreshToken,
  updateGmailImportPeriod: dependencies.updatePeriod,
  retryGmailImport: dependencies.retry,
}));

import * as gmailConnectionApi from "../app/api/connections/gmail/route";
const { PATCH, POST } = gmailConnectionApi;

const CONNECTION_ID = "11111111-1111-4111-8111-111111111111";
const MESSAGE_ID = "22222222-2222-4222-8222-222222222222";

function request(method: string, body: unknown) {
  return new Request("http://localhost/api/connections/gmail", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  dependencies.session.mockReset();
  dependencies.remove.mockReset();
  dependencies.tokens.mockReset();
  dependencies.attachmentReference.mockReset();
  dependencies.gmailRefreshToken.mockReset();
  dependencies.refreshAccessToken.mockReset();
  dependencies.createGmailApi.mockReset();
  dependencies.updatePeriod.mockReset();
  dependencies.retry.mockReset();
  dependencies.session.mockResolvedValue({ user: { id: "user-a" } });
});

it("TC-S43 인증된 Gmail 미리보기는 사용자 소유 첨부만 인라인으로 반환한다", async () => {
  const reference = {
    connectionId: "connection-a",
    externalMessageId: "gmail-message-1",
    attachmentNames: ["견적서.pdf"],
  };
  const gmailApi = {
    getMessage: vi.fn().mockResolvedValue({
      id: "gmail-message-1",
      threadId: "thread-1",
      internalDate: "0",
      payload: {
        mimeType: "multipart/mixed",
        parts: [
          {
            mimeType: "application/pdf",
            filename: "견적서.pdf",
            body: { attachmentId: "part-1", size: 8 },
          },
        ],
      },
    }),
    getAttachment: vi.fn().mockResolvedValue({
      data: Buffer.from("%PDF-1.4").toString("base64url"),
      size: 8,
    }),
  };
  dependencies.attachmentReference.mockResolvedValue(reference);
  dependencies.gmailRefreshToken.mockResolvedValue("refresh-token");
  dependencies.refreshAccessToken.mockResolvedValue("access-token");
  dependencies.createGmailApi.mockReturnValue(gmailApi);
  const getPreview = (
    gmailConnectionApi as unknown as { GET: (request: Request) => Promise<Response> }
  ).GET;

  const response = await getPreview(
    new Request(`http://localhost/api/connections/gmail?messageId=${MESSAGE_ID}&index=0`),
  );

  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toBe("application/pdf");
  expect(response.headers.get("content-disposition")).toMatch(/^inline;/);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  expect(Buffer.from(await response.arrayBuffer()).toString()).toBe("%PDF-1.4");
  expect(dependencies.attachmentReference).toHaveBeenCalledWith("user-a", MESSAGE_ID);
  expect(dependencies.gmailRefreshToken).toHaveBeenCalledWith("user-a", "connection-a");
  expect(gmailApi.getMessage).toHaveBeenCalledWith("gmail-message-1");
  expect(gmailApi.getAttachment).toHaveBeenCalledWith("gmail-message-1", "part-1");
});

it("TC-S43 로그아웃 상태에서는 첨부 조회를 시작하지 않는다", async () => {
  dependencies.session.mockResolvedValue(null);
  const getPreview = (
    gmailConnectionApi as unknown as { GET: (request: Request) => Promise<Response> }
  ).GET;

  const response = await getPreview(
    new Request(`http://localhost/api/connections/gmail?messageId=${MESSAGE_ID}&index=0`),
  );

  expect(response.status).toBe(401);
  expect(dependencies.attachmentReference).not.toHaveBeenCalled();
});

it("TC-S43 소유하지 않은 메시지의 첨부는 찾을 수 없다고 응답한다", async () => {
  dependencies.attachmentReference.mockResolvedValue(null);
  const getPreview = (
    gmailConnectionApi as unknown as { GET: (request: Request) => Promise<Response> }
  ).GET;

  const response = await getPreview(
    new Request(`http://localhost/api/connections/gmail?messageId=${MESSAGE_ID}&index=0`),
  );

  expect(response.status).toBe(404);
  expect(dependencies.gmailRefreshToken).not.toHaveBeenCalled();
});

it("TC-S43 10 MiB를 넘는 Gmail 첨부는 가져오지 않는다", async () => {
  dependencies.attachmentReference.mockResolvedValue({
    connectionId: "connection-a",
    externalMessageId: "gmail-message-1",
    attachmentNames: ["큰파일.pdf"],
  });
  dependencies.gmailRefreshToken.mockResolvedValue("refresh-token");
  dependencies.refreshAccessToken.mockResolvedValue("access-token");
  const gmailApi = {
    getMessage: vi.fn().mockResolvedValue({
      id: "gmail-message-1",
      threadId: "thread-1",
      internalDate: "0",
      payload: {
        mimeType: "multipart/mixed",
        parts: [
          {
            mimeType: "application/pdf",
            filename: "큰파일.pdf",
            body: { attachmentId: "part-1", size: 10 * 1024 * 1024 + 1 },
          },
        ],
      },
    }),
    getAttachment: vi.fn(),
  };
  dependencies.createGmailApi.mockReturnValue(gmailApi);
  const getPreview = (
    gmailConnectionApi as unknown as { GET: (request: Request) => Promise<Response> }
  ).GET;

  const response = await getPreview(
    new Request(`http://localhost/api/connections/gmail?messageId=${MESSAGE_ID}&index=0`),
  );

  expect(response.status).toBe(413);
  expect(gmailApi.getAttachment).not.toHaveBeenCalled();
});

it("TC-S52 Gmail 기간 변경은 선택된 연결의 새 범위를 예약한다", async () => {
  dependencies.updatePeriod.mockResolvedValue("updated");

  const response = await PATCH(request("PATCH", { connectionId: CONNECTION_ID, periodMonths: 6 }));

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ periodMonths: 6, status: "updated" });
  expect(dependencies.updatePeriod).toHaveBeenCalledWith("user-a", CONNECTION_ID, 6);
});

it("TC-F19 허용 범위를 벗어난 Gmail 기간을 거절한다", async () => {
  const response = await PATCH(request("PATCH", { connectionId: CONNECTION_ID, periodMonths: 0 }));

  expect(response.status).toBe(400);
  expect(dependencies.updatePeriod).not.toHaveBeenCalled();
});

it("TC-F18 가져오는 중 기간 변경과 재인증 실패의 재시도를 거절한다", async () => {
  dependencies.updatePeriod.mockResolvedValueOnce("importing");
  const importing = await PATCH(request("PATCH", { connectionId: CONNECTION_ID, periodMonths: 6 }));
  expect(importing.status).toBe(409);

  dependencies.retry.mockResolvedValue("reauth_required");
  const retry = await POST(request("POST", { connectionId: CONNECTION_ID }));
  expect(retry.status).toBe(409);
  expect(await retry.json()).toMatchObject({ code: "REAUTH_REQUIRED" });
});

it("TC-S54 실패한 Gmail 가져오기의 수동 재시도를 예약한다", async () => {
  dependencies.retry.mockResolvedValue("queued");

  const response = await POST(request("POST", { connectionId: CONNECTION_ID }));

  expect(response.status).toBe(202);
  expect(await response.json()).toEqual({ status: "connected" });
  expect(dependencies.retry).toHaveBeenCalledWith("user-a", CONNECTION_ID);
});
