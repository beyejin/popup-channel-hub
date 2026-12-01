import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import type * as AccountModule from "../lib/db/account";
import type * as DbModule from "../lib/db";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const deps = vi.hoisted(() => ({
  session: vi.fn(),
  gmailTokens: vi.fn(),
  revokeGmail: vi.fn(),
  getSlack: vi.fn(),
  slackCall: vi.fn(),
  deleteData: vi.fn(),
  queries: [] as { sql: string; params?: unknown[] }[],
  failOn: "",
}));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: deps.session } } }));
vi.mock("@/lib/db/connections", () => ({ refreshTokensFor: deps.gmailTokens }));
vi.mock("@/lib/connections/gmail/oauth", () => ({ revokeToken: deps.revokeGmail }));
vi.mock("@/lib/db/slack", () => ({ getSlackForUser: deps.getSlack }));
vi.mock("@/lib/connections/slack", () => ({ createSlackApi: () => deps.slackCall }));
vi.mock("@/lib/db/account", () => ({ deleteUserAccount: deps.deleteData }));

import { DELETE } from "../app/api/account/route";
import { deleteAccount } from "../lib/auth/delete-account";

const request = (body?: unknown) =>
  new NextRequest("http://localhost/api/account", {
    method: "DELETE",
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

beforeEach(() => {
  deps.session.mockReset().mockResolvedValue({ user: { id: "user-1" } });
  deps.gmailTokens.mockReset().mockResolvedValue(["gmail-refresh"]);
  deps.revokeGmail.mockReset().mockResolvedValue(undefined);
  deps.getSlack.mockReset().mockResolvedValue({ teamId: "T1", userId: "U1", token: "xoxp-fake" });
  deps.slackCall.mockReset().mockResolvedValue({});
  deps.deleteData.mockReset().mockResolvedValue(true);
});

describe("TC-S77 계정 탈퇴 API", () => {
  it("로그인하지 않았거나 확인 문구가 없으면 아무것도 지우지 않는다", async () => {
    deps.session.mockResolvedValue(null);
    expect((await DELETE(request({ confirm: "탈퇴" }))).status).toBe(401);
    deps.session.mockResolvedValue({ user: { id: "user-1" } });
    expect((await DELETE(request({ confirm: "다른 말" }))).status).toBe(400);
    expect((await DELETE(request())).status).toBe(400);
    expect(deps.deleteData).not.toHaveBeenCalled();
    expect(deps.revokeGmail).not.toHaveBeenCalled();
  });

  it("Gmail·Slack 토큰 취소를 시도한 뒤 로그인한 사용자의 데이터만 지운다", async () => {
    const order: string[] = [];
    deps.revokeGmail.mockImplementation(() => Promise.resolve(void order.push("gmail")));
    deps.slackCall.mockImplementation(() => Promise.resolve(void order.push("slack")));
    deps.deleteData.mockImplementation(() => Promise.resolve(void order.push("delete")));
    const response = await DELETE(request({ confirm: "탈퇴" }));
    expect(response.status).toBe(204);
    expect(deps.revokeGmail).toHaveBeenCalledWith("gmail-refresh");
    expect(deps.slackCall).toHaveBeenCalledWith("auth.revoke", {});
    expect(deps.deleteData).toHaveBeenCalledWith("user-1");
    expect(order).toHaveLength(3);
    expect(order.at(-1)).toBe("delete");
  });

  it("토큰 취소가 실패해도 데이터는 지운다", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    deps.revokeGmail.mockRejectedValue(new Error("취소 실패"));
    deps.getSlack.mockRejectedValue(new Error("복호화 실패"));
    expect((await DELETE(request({ confirm: "탈퇴" }))).status).toBe(204);
    expect(deps.deleteData).toHaveBeenCalledWith("user-1");
    log.mockRestore();
  });

  it("데이터 삭제가 실패하면 500을 돌려주고 내부 오류는 숨긴다", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    deps.deleteData.mockRejectedValue(new Error("DB 내부 오류"));
    const response = await DELETE(request({ confirm: "탈퇴" }));
    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain("DB 내부 오류");
    log.mockRestore();
  });

  it("deleteAccount는 취소를 모두 시도한 다음 삭제한다", async () => {
    const order: string[] = [];
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await deleteAccount({
      revokers: [() => Promise.reject(new Error("a")), () => Promise.resolve(void order.push("b"))],
      deleteData: () => Promise.resolve(void order.push("delete")),
    });
    expect(order).toEqual(["b", "delete"]);
    log.mockRestore();
  });
});

describe("TC-S77 계정 탈퇴 DB 트랜잭션", () => {
  async function load(failOn = "") {
    deps.queries.length = 0;
    vi.resetModules();
    vi.doMock("../lib/db/index", () => ({
      pool: {
        connect: () =>
          Promise.resolve({
            query: (sql: string, params?: unknown[]) => {
              deps.queries.push({ sql: sql.replace(/\s+/g, " ").trim(), params });
              if (failOn && sql.includes(failOn)) return Promise.reject(new Error("실패"));
              return Promise.resolve({ rows: [], rowCount: 1 });
            },
            release: () => undefined,
          }),
      },
    }));
    vi.doUnmock("@/lib/db/account");
    return vi.importActual<typeof AccountModule>("../lib/db/account");
  }

  it("한 트랜잭션에서 사용자 소유 표를 모두 지우고 마지막에 사용자를 지운다", async () => {
    const { deleteUserAccount } = await load();
    await deleteUserAccount("user-1");
    const sqls = deps.queries.map((query) => query.sql);
    expect(sqls[0]).toBe("begin");
    expect(sqls.at(-1)).toBe("commit");
    const deleted = sqls
      .filter((sql) => sql.startsWith("delete from"))
      .map((sql) => /delete from "(\w+)"/.exec(sql)?.[1]);
    expect(deleted).toEqual([
      "verifications",
      "slack_signals",
      "message_contacts",
      "merge_rejections",
      "messages",
      "conversations",
      "identities",
      "contacts",
      "connections",
      "users",
    ]);
    for (const query of deps.queries.filter((item) => item.sql.startsWith("delete"))) {
      expect(query.params).toEqual(["user-1"]);
    }
  });

  it("삭제 중 실패하면 롤백하고 오류를 다시 던진다", async () => {
    const { deleteUserAccount } = await load('delete from "identities"');
    await expect(deleteUserAccount("user-1")).rejects.toThrow("실패");
    const sqls = deps.queries.map((query) => query.sql);
    expect(sqls.at(-1)).toBe("rollback");
    expect(sqls).not.toContain("commit");
  });
});

describe("TC-S77 실제 DB 통합", () => {
  (process.env.RUN_DB_INTEGRATION === "1" ? it : it.skip)(
    "탈퇴하면 그 사용자의 모든 행과 세션이 사라지고 다른 사용자의 데이터는 그대로다",
    async () => {
      vi.resetModules();
      vi.doUnmock("../lib/db/index");
      vi.doUnmock("@/lib/db/account");
      const { pool } = await vi.importActual<typeof DbModule>("../lib/db");
      const { deleteUserAccount } =
        await vi.importActual<typeof AccountModule>("../lib/db/account");
      const ids = [randomUUID(), randomUUID()];
      try {
        for (const id of ids) await seed(pool, id);
        const before = await counts(pool, ids[1]);
        expect(Object.values(before).every((n) => n > 0)).toBe(true);
        await deleteUserAccount(ids[0]);
        expect(Object.values(await counts(pool, ids[0])).every((n) => n === 0)).toBe(true);
        expect(await counts(pool, ids[1])).toEqual(before);
      } finally {
        for (const id of ids) await pool.query(`delete from "users" where "id" = $1`, [id]);
        await pool.end();
      }
    },
  );
});

const COUNTED = [
  ["sessions", "userId"],
  ["accounts", "userId"],
  ["connections", "user_id"],
  ["conversations", "user_id"],
  ["identities", "user_id"],
  ["messages", "user_id"],
  ["contacts", "user_id"],
  ["message_contacts", "user_id"],
  ["merge_rejections", "user_id"],
  ["slack_signals", "user_id"],
  ["users", "id"],
] as const;

async function counts(pool: Pool, userId: string) {
  const result: Record<string, number> = {};
  for (const [table, column] of COUNTED) {
    const row = await pool.query<{ n: string }>(
      `select count(*) as n from "${table}" where "${column}" = $1`,
      [userId],
    );
    result[table] = Number(row.rows[0].n);
  }
  return result;
}

async function seed(pool: Pool, userId: string) {
  const one = async (sql: string, params: unknown[]) =>
    (await pool.query<{ id: string }>(sql, params)).rows[0].id;
  await pool.query(
    `insert into "users" ("id","name","email","emailVerified") values ($1,'테스트',$2,true)`,
    [userId, `${userId}@example.com`],
  );
  await pool.query(
    `insert into "sessions" ("id","expiresAt","token","updatedAt","userId")
     values ($1, now() + interval '1 day', $1, now(), $2)`,
    [randomUUID(), userId],
  );
  await pool.query(
    `insert into "accounts" ("id","accountId","providerId","userId","updatedAt")
     values ($1,$1,'google',$2,now())`,
    [randomUUID(), userId],
  );
  const connection = await one(
    `insert into "connections" ("user_id","channel","external_account_id","status")
     values ($1,'gmail',$2,'done') returning "id"`,
    [userId, `${userId}@gmail.example.com`],
  );
  const contact = await one(
    `insert into "contacts" ("user_id","display_name") values ($1,'상대 A') returning "id"`,
    [userId],
  );
  const identities: string[] = [];
  for (const name of ["a", "b"]) {
    identities.push(
      await one(
        `insert into "identities" ("user_id","connection_id","external_id","display_name","contact_id")
         values ($1,$2,$3,'상대',$4) returning "id"`,
        [userId, connection, `${name}@example.com`, contact],
      ),
    );
  }
  const conversation = await one(
    `insert into "conversations" ("user_id","connection_id","external_id","kind")
     values ($1,$2,'thread-1','email_thread') returning "id"`,
    [userId, connection],
  );
  const message = await one(
    `insert into "messages" ("user_id","connection_id","conversation_id","external_id","direction","body_text","sent_at")
     values ($1,$2,$3,'m1','received','가짜 본문', now()) returning "id"`,
    [userId, connection, conversation],
  );
  await pool.query(
    `insert into "message_contacts" ("user_id","message_id","contact_id") values ($1,$2,$3)`,
    [userId, message, contact],
  );
  await pool.query(
    `insert into "merge_rejections" ("user_id","identity_id","rejected_identity_id") values ($1,$2,$3)`,
    [userId, identities[0], identities[1]],
  );
  await pool.query(`insert into "slack_signals" ("user_id","channel_id") values ($1,'C1')`, [
    userId,
  ]);
}
