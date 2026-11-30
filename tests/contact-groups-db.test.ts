import { beforeEach, expect, it, vi } from "vitest";

const dependencies = vi.hoisted(() => ({
  query: vi.fn(),
  connect: vi.fn(),
  clientQuery: vi.fn(),
  release: vi.fn(),
}));

vi.mock("../lib/db/index", () => ({
  pool: { query: dependencies.query, connect: dependencies.connect },
}));

import {
  ContactConflictError,
  ContactNotFoundError,
  mergeStoredContacts,
  rejectMergeCandidate,
  splitStoredIdentity,
} from "../lib/db/contacts";

const ids = {
  target: "11111111-1111-4111-8111-111111111111",
  source: "22222222-2222-4222-8222-222222222222",
  identity: "33333333-3333-4333-8333-333333333333",
  split: "44444444-4444-4444-8444-444444444444",
  message: "55555555-5555-4555-8555-555555555555",
};

beforeEach(() => {
  dependencies.query.mockReset();
  dependencies.connect.mockReset();
  dependencies.clientQuery.mockReset();
  dependencies.release.mockReset();
  dependencies.connect.mockResolvedValue({
    query: dependencies.clientQuery,
    release: dependencies.release,
  });
});

it("TC-S47 상대 합치기를 사용자 범위 트랜잭션으로 저장한다", async () => {
  dependencies.clientQuery
    .mockResolvedValueOnce({ rows: [] })
    .mockResolvedValueOnce({ rows: [{ id: ids.target }, { id: ids.source }] })
    .mockResolvedValue({ rows: [] });
  dependencies.query.mockResolvedValue({
    rows: [
      {
        id: ids.target,
        display_name: "상대 A",
        identity_id: ids.identity,
        channel: "gmail",
        identity_display_name: "상대 A",
      },
    ],
  });

  const result = await mergeStoredContacts("user-a", ids.target, ids.source);

  expect(result).toMatchObject({ id: ids.target, displayName: "상대 A" });
  expect(dependencies.clientQuery).toHaveBeenCalledWith(
    expect.stringContaining('update "identities" set "contact_id" = $2'),
    ["user-a", ids.target, ids.source],
  );
  expect(dependencies.clientQuery).toHaveBeenCalledWith("commit");
  expect(dependencies.release).toHaveBeenCalledOnce();
});

it("TC-S48 신원 분리 뒤 영향받은 메시지의 상대 연결을 다시 만든다", async () => {
  dependencies.clientQuery
    .mockResolvedValueOnce({ rows: [] })
    .mockResolvedValueOnce({ rows: [{ display_name: "상대 A", identity_count: "2" }] })
    .mockResolvedValueOnce({ rows: [{ id: ids.split }] })
    .mockResolvedValueOnce({ rows: [{ id: ids.identity }] })
    .mockResolvedValueOnce({ rows: [{ id: ids.message }] })
    .mockResolvedValueOnce({ rows: [] })
    .mockResolvedValueOnce({ rows: [] })
    .mockResolvedValueOnce({ rows: [] });
  dependencies.query
    .mockResolvedValueOnce({
      rows: [
        {
          id: ids.target,
          display_name: "상대 A",
          identity_id: ids.identity,
          channel: "gmail",
          identity_display_name: "상대 A",
        },
      ],
    })
    .mockResolvedValueOnce({ rows: [{ contact_id: ids.split }] })
    .mockResolvedValueOnce({
      rows: [
        {
          id: ids.split,
          display_name: "상대 A",
          identity_id: ids.identity,
          channel: "gmail",
          identity_display_name: "상대 A",
        },
      ],
    });

  const result = await splitStoredIdentity("user-a", ids.target, ids.identity);

  expect(result.contact.id).toBe(ids.target);
  expect(result.splitContact.id).toBe(ids.split);
  expect(dependencies.clientQuery).toHaveBeenCalledWith(
    expect.stringContaining('insert into "message_contacts"'),
    ["user-a", [ids.message]],
  );
  expect(dependencies.clientQuery).toHaveBeenCalledWith("commit");
});

it("TC-F17 다른 사용자의 상대는 합치지 않고 롤백한다", async () => {
  dependencies.clientQuery
    .mockResolvedValueOnce({ rows: [] })
    .mockResolvedValueOnce({ rows: [{ id: ids.target }] });

  await expect(mergeStoredContacts("user-a", ids.target, ids.source)).rejects.toBeInstanceOf(
    ContactNotFoundError,
  );
  expect(dependencies.clientQuery).toHaveBeenCalledWith("rollback");
  expect(dependencies.clientQuery).toHaveBeenCalledTimes(3);
  expect(dependencies.release).toHaveBeenCalledOnce();
});

it("TC-F17 자기 자신을 합치는 요청은 충돌로 처리한다", async () => {
  await expect(mergeStoredContacts("user-a", ids.target, ids.target)).rejects.toBeInstanceOf(
    ContactConflictError,
  );
  expect(dependencies.connect).not.toHaveBeenCalled();
});

it("TC-F17 다른 사용자의 신원은 나누지 않고 롤백한다", async () => {
  dependencies.clientQuery
    .mockResolvedValueOnce({ rows: [] })
    .mockResolvedValueOnce({ rows: [] })
    .mockResolvedValueOnce({ rows: [{ id: ids.target }] })
    .mockResolvedValueOnce({ rows: [] });

  await expect(splitStoredIdentity("user-a", ids.target, ids.identity)).rejects.toBeInstanceOf(
    ContactNotFoundError,
  );
  expect(dependencies.clientQuery).toHaveBeenCalledWith("rollback");
  expect(dependencies.clientQuery).not.toHaveBeenCalledWith(
    expect.stringContaining('insert into "contacts"'),
    expect.anything(),
  );
});

it("TC-F17 다른 사용자의 후보는 거절 기록에 저장하지 않는다", async () => {
  dependencies.query
    .mockResolvedValueOnce({ rows: [] })
    .mockResolvedValueOnce({ rows: [{ id: ids.target }] });

  await expect(rejectMergeCandidate("user-a", ids.target, ids.source)).rejects.toBeInstanceOf(
    ContactNotFoundError,
  );
  expect(dependencies.query).toHaveBeenNthCalledWith(
    1,
    expect.stringContaining('where source."user_id" = $1'),
    ["user-a", ids.target, ids.source],
  );
});
