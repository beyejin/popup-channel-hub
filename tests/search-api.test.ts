import { beforeEach, expect, it, vi } from "vitest";
import { conversation, email, identities, store } from "./fixtures/mvp";
const deps = vi.hoisted(() => ({ session: vi.fn(), read: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: deps.session } } }));
vi.mock("@/lib/db", () => ({ pool: {} }));
vi.mock("@/lib/db/read-messages", () => ({ readMessageStore: deps.read }));
vi.mock("@/lib/conversations", () => import("../lib/conversations"));
vi.mock("@/lib/search", () => import("../lib/search"));
import { GET } from "../app/api/search/route";
beforeEach(() => {
  deps.session.mockReset();
  deps.read.mockReset();
});
it("TC-F03 로그인 전에는 검색할 수 없다", async () => {
  deps.session.mockResolvedValue(null);
  expect((await GET(new Request("http://localhost/api/search?q=test"))).status).toBe(401);
  expect(deps.read).not.toHaveBeenCalled();
});
it("TC-F01 빈 검색어는 400이다", async () => {
  deps.session.mockResolvedValue({ user: { id: "user-a" } });
  expect((await GET(new Request("http://localhost/api/search?q=%20%20"))).status).toBe(400);
  expect(deps.read).not.toHaveBeenCalled();
});
it("TC-S12 TC-S13 공백을 제거해 본문을 검색하고 대화 위치를 반환한다", async () => {
  deps.session.mockResolvedValue({ user: { id: "user-a" } });
  deps.read.mockResolvedValue(
    store(
      [
        email({
          id: "m",
          conversationId: "t",
          sentAt: "2026-11-01T00:00:00Z",
          bodyText: "단가 조정",
          participants: [{ identityId: identities.gmailA.id, role: "sender" }],
        }),
      ],
      [conversation("t", "email_thread", "gmail")],
    ),
  );
  const response = await GET(new Request("http://localhost/api/search?q=%20단가%20"));
  expect(await response.json()).toMatchObject({
    items: [
      { messageId: "m", locations: [{ kind: "contact", id: `contact:${identities.gmailA.id}` }] },
    ],
    coverage: ["gmail"],
  });
});
it("TC-F02 검색 결과가 없으면 빈 목록이다", async () => {
  deps.session.mockResolvedValue({ user: { id: "user-a" } });
  deps.read.mockResolvedValue(store([]));
  const response = await GET(new Request("http://localhost/api/search?q=없는검색어"));
  expect(await response.json()).toMatchObject({ items: [], hasMore: false });
});
