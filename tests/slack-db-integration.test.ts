import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { pool } from "../lib/db";
import { deleteSlackForUser, getSlackForUser, saveSlackForUser } from "../lib/db/slack";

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
