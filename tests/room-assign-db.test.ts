import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  queries: [] as { sql: string; params?: unknown[] }[],
  // 질의 순서대로 돌려줄 결과. 모자라면 빈 결과다.
  results: [] as { rows: Record<string, unknown>[] }[],
}));
const next = () => db.results.shift() ?? { rows: [] };
vi.mock("../lib/db/index", () => ({
  pool: {
    query: (sql: string, params?: unknown[]) => {
      db.queries.push({ sql, params });
      return Promise.resolve(next());
    },
    connect: () =>
      Promise.resolve({
        query: (sql: string, params?: unknown[]) => {
          db.queries.push({ sql, params });
          return Promise.resolve(/^(begin|commit|rollback)$/.test(sql) ? { rows: [] } : next());
        },
        release: () => undefined,
      }),
  },
}));

import { ContactConflictError, ContactNotFoundError } from "../lib/db/contacts";
import {
  assignRoomToContact,
  readRoomAssignments,
  removeRoomFromContact,
  RoomInvalidError,
} from "../lib/db/rooms";

const contact = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const stored = "33333333-3333-4333-8333-333333333333";
const slack = "slack:T123:conv:C456";
const sqls = () => db.queries.map((query) => query.sql);

beforeEach(() => {
  db.queries.length = 0;
  db.results.length = 0;
});

describe("TC-S25 대화방 넣기", () => {
  it("저장된 방은 상대가 비어 있을 때만 연결한다", async () => {
    db.results.push({ rows: [{}] }, { rows: [{ contact_id: null }] });
    await assignRoomToContact("user-a", contact, { roomId: stored });
    expect(sqls().some((sql) => sql.includes('update "conversations"'))).toBe(true);
    expect(db.queries.at(-2)?.params).toEqual(["user-a", stored, contact]);
    expect(sqls().at(-1)).toBe("commit");
  });

  it("같은 상대에 이미 있으면 바꾸지 않고 성공한다", async () => {
    db.results.push({ rows: [{}] }, { rows: [{ contact_id: contact }] });
    await assignRoomToContact("user-a", contact, { roomId: stored });
    expect(sqls().some((sql) => sql.includes('update "conversations"'))).toBe(false);
  });

  it("다른 상대에 있으면 충돌하고 롤백한다", async () => {
    db.results.push({ rows: [{}] }, { rows: [{ contact_id: other }] });
    await expect(assignRoomToContact("user-a", contact, { roomId: stored })).rejects.toBeInstanceOf(
      ContactConflictError,
    );
    expect(sqls().at(-1)).toBe("rollback");
  });

  it("없는 상대나 방은 찾을 수 없다", async () => {
    await expect(assignRoomToContact("user-a", contact, { roomId: stored })).rejects.toBeInstanceOf(
      ContactNotFoundError,
    );
    db.results.push({ rows: [{}] });
    await expect(assignRoomToContact("user-a", contact, { roomId: stored })).rejects.toBeInstanceOf(
      ContactNotFoundError,
    );
  });

  it("슬랙 방은 사용자의 해당 워크스페이스 연결에 제목과 종류만 가진 행을 만든다", async () => {
    db.results.push({ rows: [{}] }, { rows: [{ id: "conn-1" }] }, { rows: [{ id: "conv-1" }] });
    await assignRoomToContact("user-a", contact, {
      roomId: slack,
      title: " 팀 채널 ",
      kind: "channel",
    });
    const lookup = db.queries.find((query) => query.sql.includes('"connections"'));
    expect(lookup?.params).toEqual(["user-a", "T123:%"]);
    const insert = db.queries.find((query) => query.sql.includes('insert into "conversations"'));
    expect(insert?.params).toEqual(["user-a", "conn-1", "C456", "channel", "팀 채널", contact]);
    expect(insert?.sql).not.toContain("body_text");
  });

  it("슬랙 방이 다른 상대에 있으면 갱신하지 않아 충돌한다", async () => {
    db.results.push({ rows: [{}] }, { rows: [{ id: "conn-1" }] }, { rows: [] });
    await expect(
      assignRoomToContact("user-a", contact, { roomId: slack, title: "팀", kind: "group" }),
    ).rejects.toBeInstanceOf(ContactConflictError);
  });

  it("연결이 없는 워크스페이스는 찾을 수 없다", async () => {
    db.results.push({ rows: [{}] }, { rows: [] });
    await expect(
      assignRoomToContact("user-a", contact, { roomId: slack, title: "팀", kind: "group" }),
    ).rejects.toBeInstanceOf(ContactNotFoundError);
  });

  it("방 ID 형식이 틀리거나 슬랙 방에 제목·종류가 없으면 잘못된 요청이다", async () => {
    await expect(
      assignRoomToContact("user-a", contact, { roomId: "slack:bad" }),
    ).rejects.toBeInstanceOf(RoomInvalidError);
    db.results.push({ rows: [{}] });
    await expect(assignRoomToContact("user-a", contact, { roomId: slack })).rejects.toBeInstanceOf(
      RoomInvalidError,
    );
    expect(db.queries.some((query) => query.sql.includes("insert"))).toBe(false);
  });
});

describe("TC-S30 대화방 빼기", () => {
  it("메시지가 없는 방 행은 지워 상대 목록으로 돌린다", async () => {
    db.results.push({ rows: [{ id: "conv-1" }] }, { rows: [{ id: "conv-1" }] });
    await removeRoomFromContact("user-a", contact, slack);
    expect(sqls().some((sql) => sql.includes('delete from "conversations"'))).toBe(true);
    expect(sqls().some((sql) => sql.includes('set "contact_id" = null'))).toBe(false);
  });

  it("메시지가 있는 방은 상대 연결만 푼다", async () => {
    db.results.push({ rows: [{ id: stored }] }, { rows: [] });
    await removeRoomFromContact("user-a", contact, stored);
    const update = db.queries.find((query) => query.sql.includes('set "contact_id" = null'));
    expect(update?.params).toEqual(["user-a", stored]);
  });

  it("슬랙 방은 메시지 행이 있어도 상대 연결을 풀 때 대화방 행을 삭제한다", async () => {
    db.results.push({ rows: [{ id: "conv-1" }] }, { rows: [] });
    await removeRoomFromContact("user-a", contact, slack);
    const remove = db.queries.find((query) => query.sql.includes('delete from "conversations"'));
    expect(remove?.sql).not.toContain("not exists");
    expect(sqls().some((sql) => sql.includes('set "contact_id" = null'))).toBe(false);
  });

  it("이 상대에 속하지 않은 방은 찾을 수 없다", async () => {
    await expect(removeRoomFromContact("user-a", contact, stored)).rejects.toBeInstanceOf(
      ContactNotFoundError,
    );
    expect(sqls().at(-1)).toBe("rollback");
  });
});

describe("TC-S25 넣은 방 조회", () => {
  it("슬랙 방은 화면에서 쓰는 ID로, 그 밖의 방은 저장 ID로 돌려준다", async () => {
    db.results.push({
      rows: [
        {
          id: "conv-1",
          external_id: "C456",
          contact_id: contact,
          channel: "slack",
          external_account_id: "T123:U1",
        },
        {
          id: stored,
          external_id: "x",
          contact_id: other,
          channel: "gmail",
          external_account_id: null,
        },
      ],
    });
    expect(await readRoomAssignments("user-a")).toEqual([
      { roomId: slack, contactId: contact },
      { roomId: stored, contactId: other },
    ]);
    expect(db.queries[0]?.params).toEqual(["user-a"]);
  });
});
