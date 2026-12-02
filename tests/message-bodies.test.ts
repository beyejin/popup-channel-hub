import { beforeEach, describe, expect, it, vi } from "vitest";
import { truncateBodies, type Message } from "../lib/messages";
const deps = vi.hoisted(() => ({ session: vi.fn(), read: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: deps.session } } }));
vi.mock("@/lib/db/message-bodies", () => ({ MAX_BODY_IDS: 100, readMessageBodies: deps.read }));
import { POST } from "../app/api/messages/bodies/route";

const ID = "11111111-1111-4111-8111-111111111111";
const request = (body: unknown) =>
  new Request("http://localhost/api/messages/bodies", {
    method: "POST",
    body: JSON.stringify(body),
  });

beforeEach(() => {
  deps.session.mockReset();
  deps.read.mockReset();
});

describe("TC-S12 첫 화면 본문 줄이기", () => {
  const message = (id: string, bodyText?: string): Message => ({
    id,
    channel: "gmail",
    externalId: id,
    conversationId: "t",
    direction: "received",
    participants: [],
    sentAt: "2026-11-28T00:00:00Z",
    ...(bodyText === undefined ? {} : { bodyText }),
  });

  it("긴 본문만 앞부분으로 줄이고 표시를 남긴다", () => {
    const [long, short, none] = truncateBodies(
      [message("a", "가나다라마바사"), message("b", "가나"), message("c")],
      3,
    );
    expect(long).toMatchObject({ bodyText: "가나다", bodyTruncated: true });
    expect(short.bodyText).toBe("가나");
    expect(short.bodyTruncated).toBeUndefined();
    expect(none.bodyText).toBeUndefined();
  });

  it("TC-S92 이미 저장된 빈 Gmail 본문을 대화를 열 때 다시 확인한다", () => {
    expect(truncateBodies([message("empty", "")], 3)[0]?.bodyTruncated).toBe(true);
  });

  it("로그인 전에는 전체 본문을 받을 수 없다", async () => {
    deps.session.mockResolvedValue(null);
    expect((await POST(request({ ids: [ID] }))).status).toBe(401);
    expect(deps.read).not.toHaveBeenCalled();
  });

  it("ID 목록이 올바르지 않으면 400이다", async () => {
    deps.session.mockResolvedValue({ user: { id: "user-a" } });
    for (const ids of [[], ["not-a-uuid"], "x", undefined]) {
      expect((await POST(request({ ids }))).status).toBe(400);
    }
    expect(deps.read).not.toHaveBeenCalled();
  });

  it("로그인 사용자 ID로만 전체 본문을 읽는다", async () => {
    deps.session.mockResolvedValue({ user: { id: "user-a" } });
    deps.read.mockResolvedValue([{ id: ID, bodyText: "전체 본문" }]);
    const response = await POST(request({ ids: [ID] }));
    expect(await response.json()).toEqual({ items: [{ id: ID, bodyText: "전체 본문" }] });
    expect(deps.read).toHaveBeenCalledWith("user-a", [ID]);
  });
});
