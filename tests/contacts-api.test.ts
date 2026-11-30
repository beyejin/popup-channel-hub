import { beforeEach, expect, it, vi } from "vitest";
import { conversation, email, identities, store } from "./fixtures/mvp";

const dependencies = vi.hoisted(() => ({ session: vi.fn(), read: vi.fn(), contacts: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: dependencies.session } } }));
vi.mock("@/lib/db", () => ({ pool: {} }));
vi.mock("@/lib/db/read-messages", () => ({ readMessageStore: dependencies.read }));
vi.mock("@/lib/db/contacts", () => ({ readContacts: dependencies.contacts }));

vi.mock("@/lib/conversations", () => import("../lib/conversations"));
vi.mock("@/lib/inquiries", () => import("../lib/inquiries"));

import { GET } from "../app/api/contacts/route";

beforeEach(() => {
  dependencies.session.mockReset();
  dependencies.read.mockReset();
  dependencies.contacts.mockReset();
});
it("TC-F03 로그인하지 않으면 상대 목록을 읽지 않는다", async () => {
  dependencies.session.mockResolvedValue(null);
  const response = await GET(new Request("http://localhost/api/contacts"));
  expect(response.status).toBe(401);
  expect(dependencies.read).not.toHaveBeenCalled();
});
it("TC-S04 상대 목록을 마지막 메시지 시각 내림차순으로 제공한다", async () => {
  dependencies.session.mockResolvedValue({ user: { id: "user-a" } });
  dependencies.read.mockResolvedValue(
    store(
      [
        email({
          id: "one",
          conversationId: "t",
          sentAt: "2026-11-01T00:00:00Z",
          participants: [{ identityId: identities.gmailA.id, role: "sender" }],
        }),
        email({
          id: "two",
          conversationId: "t",
          sentAt: "2026-11-02T00:00:00Z",
          participants: [{ identityId: identities.gmailB.id, role: "sender" }],
        }),
      ],
      [conversation("t", "email_thread", "gmail")],
    ),
  );
  dependencies.contacts.mockResolvedValue([
    { id: "contact-a", displayName: "가나 스튜디오", identityIds: [identities.gmailA.id] },
    { id: "contact-b", displayName: "상대 B", identityIds: [identities.gmailB.id] },
  ]);
  const response = await GET(new Request("http://localhost/api/contacts?limit=1"));
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    items: [{ id: "contact-b", replyStatus: "awaitingReply" }],
    limit: 1,
    offset: 0,
    hasMore: true,
    coverage: ["gmail"],
  });
  expect(dependencies.read).toHaveBeenCalledWith("user-a", expect.anything());
  expect(dependencies.contacts).toHaveBeenCalledWith("user-a");
});
it("TC-F16 범위 밖 페이지 요청은 400이다", async () => {
  dependencies.session.mockResolvedValue({ user: { id: "user-a" } });
  const response = await GET(new Request("http://localhost/api/contacts?limit=51"));
  expect(response.status).toBe(400);
  expect(dependencies.read).not.toHaveBeenCalled();
  expect(dependencies.contacts).not.toHaveBeenCalled();
});
