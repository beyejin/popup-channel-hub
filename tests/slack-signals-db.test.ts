import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  queries: [] as { sql: string; params?: unknown[] }[],
  rows: [] as Record<string, unknown>[],
  failSignalDelete: false,
}));
vi.mock("../lib/db/index", () => ({
  pool: {
    query: (sql: string, params?: unknown[]) => {
      db.queries.push({ sql, params });
      if (db.failSignalDelete && sql.includes("delete from slack_signals")) {
        return Promise.reject(new Error('relation "slack_signals" does not exist'));
      }
      return Promise.resolve({ rows: db.rows });
    },
    connect: () =>
      Promise.resolve({
        query: (sql: string, params?: unknown[]) => {
          db.queries.push({ sql, params });
          return Promise.resolve({ rows: [] });
        },
        release: () => undefined,
      }),
  },
}));

import { deleteSlackForUser } from "../lib/db/slack";
import {
  MAX_SIGNAL_TARGETS,
  deleteSlackSignals,
  readSlackSignals,
  saveSlackSignals,
  usersForSlack,
} from "../lib/db/slack-signals";

beforeEach(() => {
  db.queries.length = 0;
  db.rows = [];
  db.failSignalDelete = false;
});

describe("TC-S67 신호 저장", () => {
  it("대화 ID와 스레드 시각만 저장하고 오래된 신호를 지운다", async () => {
    await saveSlackSignals(["user-1", "user-2"], "C99", "1.1");
    const insert = db.queries.find((query) => query.sql.includes("insert into"));
    expect(insert?.params).toEqual([["user-1", "user-2"], "C99", "1.1"]);
    expect(insert?.sql).not.toMatch(/body|sender|message/);
    expect(db.queries.some((query) => query.sql.includes("delete from"))).toBe(true);
  });

  it("대상 사용자가 없으면 아무것도 저장하지 않는다", async () => {
    await saveSlackSignals([], "C99");
    expect(db.queries).toHaveLength(0);
  });

  it("워크스페이스:사용자 조합으로 우리 사용자를 찾는다", async () => {
    db.rows = [{ user_id: "user-1" }];
    expect(await usersForSlack("T123", ["U1", "U3"])).toEqual(["user-1"]);
    expect(db.queries[0]?.params).toEqual([["T123:U1", "T123:U3"]]);
  });

  it("연결을 해제하면 그 사용자의 신호를 지운다", async () => {
    await deleteSlackSignals("user-1");
    expect(db.queries[0]?.params).toEqual(["user-1"]);
  });
});

describe("TC-S68 신호 조회", () => {
  it("after가 없으면 지금 위치만 알려 주고 대화는 주지 않는다", async () => {
    db.rows = [{ last: "12" }];
    expect(await readSlackSignals("user-1")).toEqual({ last: 12, targets: [] });
  });

  it("같은 대화는 한 번으로 합치고 마지막 위치를 돌려준다", async () => {
    db.rows = [
      { id: "5", channel_id: "C1", thread_ts: null },
      { id: "6", channel_id: "C1", thread_ts: null },
      { id: "7", channel_id: "C2", thread_ts: "1.1" },
    ];
    expect(await readSlackSignals("user-1", 4)).toEqual({
      last: 7,
      targets: [{ channel: "C1" }, { channel: "C2", threadTs: "1.1" }],
    });
  });

  it("항상 요청한 사용자의 신호만 조회한다", async () => {
    await readSlackSignals("user-1", 4);
    const select = db.queries.find((query) => query.sql.includes("select"));
    expect(select?.sql).toContain('"user_id" = $1');
    expect(select?.params).toEqual(["user-1", 4]);
  });

  it("새 신호가 없으면 받은 위치를 그대로 돌려준다", async () => {
    expect(await readSlackSignals("user-1", 9)).toEqual({ last: 9, targets: [] });
  });

  it("한 번에 돌려주는 대화 수를 제한한다", async () => {
    db.rows = Array.from({ length: 25 }, (_, index) => ({
      id: String(index + 1),
      channel_id: `C${String(index)}`,
      thread_ts: null,
    }));
    const result = await readSlackSignals("user-1", 0);
    expect(result.targets).toHaveLength(MAX_SIGNAL_TARGETS);
    expect(result.last).toBe(25);
  });
});

describe("TC-S67 슬랙 연결 해제와 신호", () => {
  const connection = { teamId: "T123", userId: "U1", token: "x" };

  it("연결을 해제하면 신호도 지운다", async () => {
    await deleteSlackForUser("user-1", connection);
    expect(db.queries.some((query) => query.sql.includes("delete from slack_signals"))).toBe(true);
  });

  it("신호 표가 없어도(마이그레이션 전) 연결 해제는 성공한다", async () => {
    db.failSignalDelete = true;
    await expect(deleteSlackForUser("user-1", connection)).resolves.toBeUndefined();
  });
});
