import { beforeEach, expect, it, vi } from "vitest";

const dependencies = vi.hoisted(() => ({
  session: vi.fn(),
  assign: vi.fn(),
  remove: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: dependencies.session } } }));
vi.mock("@/lib/db/contacts", () => ({
  ContactNotFoundError: class ContactNotFoundError extends Error {},
  ContactConflictError: class ContactConflictError extends Error {},
}));
vi.mock("@/lib/db/rooms", () => ({
  assignRoomToContact: dependencies.assign,
  removeRoomFromContact: dependencies.remove,
  RoomInvalidError: class RoomInvalidError extends Error {},
}));

import { ContactConflictError, ContactNotFoundError } from "@/lib/db/contacts";
import { RoomInvalidError } from "@/lib/db/rooms";
import { POST as assign } from "../app/api/contacts/[id]/rooms/route";
import { DELETE as remove } from "../app/api/contacts/[id]/rooms/[roomId]/route";

const contactId = "11111111-1111-4111-8111-111111111111";
const slackRoom = "slack:T123:conv:C456";
const post = (body: unknown, id = contactId) =>
  assign(
    new Request(`http://localhost/api/contacts/${id}/rooms`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) },
  );
const del = (roomId: string, id = contactId) =>
  remove(new Request(`http://localhost/api/contacts/${id}/rooms/${roomId}`, { method: "DELETE" }), {
    params: Promise.resolve({ id, roomId }),
  });

beforeEach(() => {
  dependencies.session.mockReset();
  dependencies.assign.mockReset();
  dependencies.remove.mockReset();
  dependencies.session.mockResolvedValue({ user: { id: "user-a" } });
});

it("TC-S25 대화방을 상대 안에 넣으면 204다", async () => {
  dependencies.assign.mockResolvedValue(undefined);
  const response = await post({ roomId: slackRoom, title: "팀 채널", kind: "channel" });
  expect(response.status).toBe(204);
  expect(dependencies.assign).toHaveBeenCalledWith("user-a", contactId, {
    roomId: slackRoom,
    title: "팀 채널",
    kind: "channel",
  });
});

it("TC-S25 이미 다른 상대에 있는 방은 409다", async () => {
  dependencies.assign.mockRejectedValue(new ContactConflictError());
  expect((await post({ roomId: slackRoom, title: "팀", kind: "channel" })).status).toBe(409);
});

it("TC-S25 없는 상대나 방은 404다", async () => {
  dependencies.assign.mockRejectedValue(new ContactNotFoundError());
  expect((await post({ roomId: slackRoom, title: "팀", kind: "channel" })).status).toBe(404);
});

it("TC-S25 잘못된 요청은 400이고 저장하지 않는다", async () => {
  expect((await post("{")).status).toBe(400);
  expect((await post({})).status).toBe(400);
  expect((await post({ roomId: slackRoom, kind: "direct" })).status).toBe(400);
  expect((await post({ roomId: slackRoom }, "not-uuid")).status).toBe(400);
  dependencies.assign.mockRejectedValue(new RoomInvalidError());
  expect((await post({ roomId: "slack:bad" })).status).toBe(400);
});

it("TC-S25 로그인하지 않으면 401이다", async () => {
  dependencies.session.mockResolvedValue(null);
  expect((await post({ roomId: slackRoom })).status).toBe(401);
  expect(dependencies.assign).not.toHaveBeenCalled();
});

it("TC-S30 넣은 대화방을 빼면 204다", async () => {
  dependencies.remove.mockResolvedValue(undefined);
  expect((await del(slackRoom)).status).toBe(204);
  expect(dependencies.remove).toHaveBeenCalledWith("user-a", contactId, slackRoom);
});

it("TC-S30 이 상대에 속하지 않은 방은 404다", async () => {
  dependencies.remove.mockRejectedValue(new ContactNotFoundError());
  expect((await del(slackRoom)).status).toBe(404);
});

it("TC-S30 잘못된 ID는 400, 비로그인은 401이다", async () => {
  expect((await del(slackRoom, "not-uuid")).status).toBe(400);
  dependencies.remove.mockRejectedValue(new RoomInvalidError());
  expect((await del("bad")).status).toBe(400);
  dependencies.session.mockResolvedValue(null);
  expect((await del(slackRoom)).status).toBe(401);
});
