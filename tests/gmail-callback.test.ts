import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const dependencies = vi.hoisted(() => ({
  session: vi.fn(),
  exchangeCode: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: dependencies.session } } }));
vi.mock("@/lib/connections/gmail/oauth", () => ({
  STATE_COOKIE: "gmail_oauth_state",
  GMAIL_SCOPE: "https://www.googleapis.com/auth/gmail.readonly",
  exchangeCode: dependencies.exchangeCode,
  fetchGmailAddress: vi.fn(),
}));
vi.mock("@/lib/connections/gmail/api", () => ({ createGmailApi: vi.fn() }));
vi.mock("@/lib/connections/gmail/import", () => ({ importRecent: vi.fn() }));
vi.mock("@/lib/connections/gmail/run", () => ({ SYNC_BUDGET_MS: 1000 }));
vi.mock("@/lib/db/connections", () => ({ saveConnection: vi.fn() }));
vi.mock("@/lib/db/messages", () => ({ createImportStore: vi.fn() }));

import { GET } from "../app/api/connections/gmail/callback/route";

function callback(cookie?: string) {
  return new NextRequest(
    "http://localhost/api/connections/gmail/callback?state=from-google&code=abc",
    cookie === undefined ? {} : { headers: { cookie: `gmail_oauth_state=${cookie}` } },
  );
}

beforeEach(() => {
  dependencies.session.mockReset();
  dependencies.exchangeCode.mockReset();
  dependencies.session.mockResolvedValue({ user: { id: "user-a" } });
});

it("TC-F24 동의 확인값이 만료되면 연결 화면으로 돌려보내고 토큰을 교환하지 않는다", async () => {
  const response = await GET(callback());

  expect(response.status).toBe(307);
  expect(response.headers.get("location")).toBe("http://localhost/connections?gmail=expired");
  expect(dependencies.exchangeCode).not.toHaveBeenCalled();
});

it("TC-F24 동의 확인값이 다르면 연결 화면으로 돌려보내고 확인값을 지운다", async () => {
  const response = await GET(callback("other-state"));

  expect(response.headers.get("location")).toBe("http://localhost/connections?gmail=expired");
  expect(response.headers.get("set-cookie")).toContain("gmail_oauth_state=;");
  expect(dependencies.exchangeCode).not.toHaveBeenCalled();
});
