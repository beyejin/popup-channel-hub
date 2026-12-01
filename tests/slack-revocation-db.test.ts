import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  queries: [] as { sql: string; params?: unknown[] }[],
  rows: [] as Record<string, unknown>[],
  rowCount: 0,
  failSignalDelete: false,
}));
vi.mock("../lib/db/index", () => ({
  pool: {
    query: (sql: string, params?: unknown[]) => {
      db.queries.push({ sql, params });
      return Promise.resolve({ rows: db.rows, rowCount: db.rowCount });
    },
    connect: () =>
      Promise.resolve({
        query: (sql: string, params?: unknown[]) => {
          db.queries.push({ sql, params });
          if (db.failSignalDelete && sql.includes("delete from slack_signals")) {
            return Promise.reject(new Error('relation "slack_signals" does not exist'));
          }
          return Promise.resolve({ rows: [] });
        },
        release: () => undefined,
      }),
  },
}));

import { deleteSlackByRevocation, deleteSlackForUser } from "../lib/db/slack";
import { SIGNAL_TTL_MINUTES, deleteExpiredSlackSignals } from "../lib/db/slack-signals";

beforeEach(() => {
  db.queries.length = 0;
  db.rows = [];
  db.rowCount = 0;
  db.failSignalDelete = false;
});

describe("TC-S75 철회 삭제 쿼리", () => {
  it("tokens_revoked는 워크스페이스:사용자 조합이 맞는 연결만 지운다", async () => {
    db.rows = [{ connections: "1", signals: "2" }];
    expect(await deleteSlackByRevocation("T123", ["U1", "U2"])).toEqual({
      connections: 1,
      signals: 2,
    });
    expect(db.queries).toHaveLength(1);
    expect(db.queries[0]?.sql).toContain("channel = 'slack'");
    expect(db.queries[0]?.params).toEqual([["T123:U1", "T123:U2"]]);
  });

  it("app_uninstalled는 그 워크스페이스의 연결만 지운다", async () => {
    db.rows = [{ connections: "2", signals: "0" }];
    expect(await deleteSlackByRevocation("T123")).toEqual({ connections: 2, signals: 0 });
    expect(db.queries[0]?.params).toEqual(["T123:%"]);
    expect(db.queries[0]?.sql).toContain("like $1");
  });

  it("지운 연결의 사용자 신호만 지운다", async () => {
    db.rows = [{ connections: "0", signals: "0" }];
    await deleteSlackByRevocation("T123", ["U1"]);
    expect(db.queries[0]?.sql).toContain("user_id in (select user_id from gone)");
  });

  it("대상 사용자가 비어 있으면 쿼리하지 않는다", async () => {
    expect(await deleteSlackByRevocation("T123", [])).toEqual({ connections: 0, signals: 0 });
    expect(db.queries).toHaveLength(0);
  });
});

describe("TC-S76 만료 신호 주기 삭제", () => {
  it("보관 시간이 지난 행을 사용자와 무관하게 지우고 건수를 돌려준다", async () => {
    db.rowCount = 7;
    expect(await deleteExpiredSlackSignals()).toBe(7);
    expect(db.queries[0]?.sql).toContain('"created_at" < now()');
    expect(db.queries[0]?.sql).not.toContain("user_id");
    expect(db.queries[0]?.params).toEqual([SIGNAL_TTL_MINUTES]);
  });
});

describe("TC-S76 연결 해제 시 신호 삭제 오류", () => {
  const connection = { teamId: "T123", userId: "U1", token: "x" };

  it("신호 삭제 오류를 무시하지 않고 연결 삭제를 되돌린다", async () => {
    db.failSignalDelete = true;
    await expect(deleteSlackForUser("user-1", connection)).rejects.toThrow();
    const sqls = db.queries.map((query) => query.sql);
    expect(sqls).toContain("rollback");
    expect(sqls).not.toContain("commit");
  });

  it("성공하면 같은 트랜잭션에서 신호를 지우고 커밋한다", async () => {
    await deleteSlackForUser("user-1", connection);
    const sqls = db.queries.map((query) => query.sql);
    const signalAt = sqls.findIndex((sql) => sql.includes("delete from slack_signals"));
    expect(sqls.indexOf("begin")).toBeLessThan(signalAt);
    expect(signalAt).toBeLessThan(sqls.indexOf("commit"));
  });
});
