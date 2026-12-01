import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { pool } from "../lib/db";
import {
  deleteSlackByRevocation,
  deleteSlackForUser,
  getSlackForUser,
  saveSlackForUser,
} from "../lib/db/slack";
import { deleteExpiredSlackSignals, saveSlackSignals } from "../lib/db/slack-signals";

afterAll(async () => {
  await pool.end();
});

(process.env.RUN_DB_INTEGRATION === "1" ? it : it.skip)(
  "TC-F04 TC-S38 슬랙 연결은 사용자별로 암호화해 저장하고 다른 사용자에게 보이지 않는다",
  async () => {
    const user = randomUUID();
    const other = randomUUID();
    const connection = {
      teamId: "T_TEST",
      userId: "U_TEST",
      teamName: "테스트",
      token: "fake-token",
    };
    try {
      for (const id of [user, other])
        await pool.query(
          `insert into users (id, name, email, "emailVerified") values ($1, '테스트', $2, true)`,
          [id, `${id}@example.com`],
        );
      await saveSlackForUser(user, connection);
      expect(await getSlackForUser(user)).toEqual({
        teamId: connection.teamId,
        userId: connection.userId,
        teamName: connection.teamName,
        token: connection.token,
      });
      expect(await getSlackForUser(other)).toBeUndefined();
      const row = await pool.query<{ encrypted_credentials: string }>(
        `select encrypted_credentials from connections where user_id = $1 and channel = 'slack'`,
        [user],
      );
      expect(row.rows[0].encrypted_credentials).not.toContain(connection.token);
      await expect(saveSlackForUser(user, { ...connection, teamId: "T_OTHER" })).rejects.toThrow();
      expect(await getSlackForUser(user)).toEqual({
        teamId: connection.teamId,
        userId: connection.userId,
        teamName: connection.teamName,
        token: connection.token,
      });
      await deleteSlackForUser(other, connection);
      expect(await getSlackForUser(user)).toEqual({
        teamId: connection.teamId,
        userId: connection.userId,
        teamName: connection.teamName,
        token: connection.token,
      });
    } finally {
      await pool.query(`delete from users where id = any($1::text[])`, [[user, other]]);
    }
  },
  30000,
);

(process.env.RUN_DB_INTEGRATION === "1" ? it : it.skip)(
  "TC-S23 연결 해제 중 새로 연결된 슬랙 토큰은 지우지 않는다",
  async () => {
    const user = randomUUID();
    const old = { teamId: "T_TEST", userId: "U_TEST", token: "old-token" };
    const latest = { ...old, token: "new-token" };
    try {
      await pool.query(
        `insert into users (id, name, email, "emailVerified") values ($1, '테스트', $2, true)`,
        [user, `${user}@example.com`],
      );
      await saveSlackForUser(user, old);
      await saveSlackForUser(user, latest);
      await deleteSlackForUser(user, old);
      expect(await getSlackForUser(user)).toEqual(latest);
    } finally {
      await pool.query(`delete from users where id = $1`, [user]);
    }
  },
  30000,
);

(process.env.RUN_DB_INTEGRATION === "1" ? it : it.skip)(
  "TC-S75 TC-S76 외부 철회는 대상 사용자의 연결·신호만 지우고 만료 신호는 주기 삭제로 지운다",
  async () => {
    const [a, b] = [randomUUID(), randomUUID()];
    const conn = (userId: string) => ({ teamId: "T_REV", userId, token: "fake-token" });
    const count = async (user: string) => {
      const result = await pool.query<{ count: string }>(
        `select count(*) from slack_signals where user_id = $1`,
        [user],
      );
      return Number(result.rows[0]?.count);
    };
    try {
      for (const id of [a, b])
        await pool.query(
          `insert into users (id, name, email, "emailVerified") values ($1, '테스트', $2, true)`,
          [id, `${id}@example.com`],
        );
      await saveSlackForUser(a, conn("U_A"));
      await saveSlackForUser(b, conn("U_B"));
      await saveSlackSignals([a, b], "C99");
      expect(await deleteSlackByRevocation("T_REV", ["U_A"])).toEqual({
        connections: 1,
        signals: 1,
      });
      expect(await getSlackForUser(a)).toBeUndefined();
      expect(await count(a)).toBe(0);
      expect(await getSlackForUser(b)).toBeDefined();
      expect(await count(b)).toBe(1);

      await pool.query(
        `update slack_signals set created_at = now() - interval '1 hour' where user_id = $1`,
        [b],
      );
      expect(await deleteExpiredSlackSignals()).toBeGreaterThanOrEqual(1);
      expect(await count(b)).toBe(0);

      expect((await deleteSlackByRevocation("T_REV")).connections).toBe(1);
      expect(await getSlackForUser(b)).toBeUndefined();
    } finally {
      await pool.query(`delete from users where id = any($1::text[])`, [[a, b]]);
    }
  },
  30000,
);
