import { beforeEach, expect, it, vi } from "vitest";
import { conversation, email, identities, store } from "./fixtures/mvp";
const deps = vi.hoisted(() => ({ session: vi.fn(), read: vi.fn(), contacts: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: deps.session } } }));
vi.mock("@/lib/db", () => ({ pool: {} }));
vi.mock("@/lib/db/read-messages", () => ({ readMessageStore: deps.read }));
vi.mock("@/lib/db/contacts", () => ({ readContacts: deps.contacts }));
vi.mock("@/lib/conversations", () => import("../lib/conversations"));
vi.mock("@/lib/messages", () => import("../lib/messages"));
import { GET } from "../app/api/contacts/[id]/messages/route";
const context = (id: string) => ({ params: Promise.resolve({ id }) });
beforeEach(() => {
  deps.session.mockReset();
  deps.read.mockReset();
  deps.contacts.mockReset();
  deps.contacts.mockResolvedValue([
    {
      id: `contact:${identities.gmailA.id}`,
      displayName: "가나 스튜디오",
      identityIds: [identities.gmailA.id],
    },
    {
      id: `contact:${identities.gmailB.id}`,
      displayName: "상대 B",
      identityIds: [identities.gmailB.id],
    },
  ]);
});
it("TC-F03 인증하지 않으면 대화를 반환하지 않는다", async () => {
  deps.session.mockResolvedValue(null);
  expect(
    (await GET(new Request("http://localhost/api/contacts/a/messages"), context("a"))).status,
  ).toBe(401);
  expect(deps.read).not.toHaveBeenCalled();
  expect(deps.contacts).not.toHaveBeenCalled();
});
it("TC-F04 다른 사용자의 상대는 404다", async () => {
  deps.session.mockResolvedValue({ user: { id: "user-a" } });
  deps.read.mockResolvedValue(store([]));
  expect(
    (await GET(new Request("http://localhost/api/contacts/other/messages"), context("other")))
      .status,
  ).toBe(404);
});
it("TC-S05 TC-S06 여러 수신자가 동일 메일을 보고 참조인을 확인한다", async () => {
  deps.session.mockResolvedValue({ user: { id: "user-a" } });
  deps.read.mockResolvedValue(
    store(
      [
        email({
          id: "m",
          conversationId: "t",
          direction: "sent",
          sentAt: "2026-11-02T00:00:00Z",
          bodyText: "본문",
          participants: [
            { identityId: identities.gmailMe.id, role: "sender" },
            { identityId: identities.gmailA.id, role: "to" },
            { identityId: identities.gmailB.id, role: "to" },
            { identityId: identities.gmailC.id, role: "cc" },
          ],
        }),
      ],
      [conversation("t", "email_thread", "gmail")],
    ),
  );
  for (const id of [identities.gmailA.id, identities.gmailB.id]) {
    const response = await GET(
      new Request("http://localhost/api/contacts/x/messages"),
      context(`contact:${id}`),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      items: [{ id: "m", bodyText: "본문", cc: [{ id: identities.gmailC.id }] }],
      coverage: ["gmail"],
    });
  }
});
it("TC-S07 대화 메시지는 최신순이며 원문과 방향을 반환한다", async () => {
  deps.session.mockResolvedValue({ user: { id: "user-a" } });
  deps.read.mockResolvedValue(
    store(
      [
        email({
          id: "old",
          conversationId: "t",
          sentAt: "2026-11-01T00:00:00Z",
          participants: [{ identityId: identities.gmailA.id, role: "sender" }],
        }),
        email({
          id: "new",
          conversationId: "t",
          sentAt: "2026-11-02T00:00:00Z",
          bodyText: "새 메시지",
          participants: [{ identityId: identities.gmailA.id, role: "sender" }],
        }),
      ],
      [conversation("t", "email_thread", "gmail")],
    ),
  );
  const response = await GET(
    new Request("http://localhost/api/contacts/x/messages?limit=1"),
    context(`contact:${identities.gmailA.id}`),
  );
  expect(await response.json()).toMatchObject({
    items: [{ id: "new", direction: "received", bodyText: "새 메시지" }],
    hasMore: true,
  });
});
it("TC-F16 올바르지 않은 페이지 범위는 거절한다", async () => {
  deps.session.mockResolvedValue({ user: { id: "user-a" } });
  const response = await GET(
    new Request("http://localhost/api/contacts/x/messages?offset=-1"),
    context("x"),
  );
  expect(response.status).toBe(400);
  expect(deps.read).not.toHaveBeenCalled();
  expect(deps.contacts).not.toHaveBeenCalled();
});
