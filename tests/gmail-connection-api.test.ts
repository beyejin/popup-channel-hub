import { beforeEach, expect, it, vi } from "vitest";

const dependencies = vi.hoisted(() => ({
  session: vi.fn(),
  remove: vi.fn(),
  tokens: vi.fn(),
  updatePeriod: vi.fn(),
  retry: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: dependencies.session } } }));
vi.mock("@/lib/connections/gmail/disconnect", () => ({ disconnectGmail: vi.fn() }));
vi.mock("@/lib/connections/gmail/oauth", () => ({ revokeToken: vi.fn() }));
vi.mock("@/lib/db/connections", () => ({
  deleteConnections: dependencies.remove,
  refreshTokensFor: dependencies.tokens,
  updateGmailImportPeriod: dependencies.updatePeriod,
  retryGmailImport: dependencies.retry,
}));

import { PATCH, POST } from "../app/api/connections/gmail/route";

const CONNECTION_ID = "11111111-1111-4111-8111-111111111111";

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
  dependencies.updatePeriod.mockReset();
  dependencies.retry.mockReset();
  dependencies.session.mockResolvedValue({ user: { id: "user-a" } });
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
