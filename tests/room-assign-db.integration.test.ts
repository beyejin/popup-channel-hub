import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { pool } from "../lib/db";
import {
  ContactConflictError,
  ContactNotFoundError,
  mergeStoredContacts,
} from "../lib/db/contacts";
import { assignRoomToContact, readRoomAssignments, removeRoomFromContact } from "../lib/db/rooms";

afterAll(async () => {
  await pool.end();
});

async function seedContact(userId: string, name: string): Promise<string> {
  const rows = await pool.query<{ id: string }>(
    `insert into "contacts" ("user_id", "display_name") values ($1, $2) returning "id"`,
    [userId, name],
  );
  return rows.rows[0].id;
}

const conversationCount = async (userId: string) =>
  Number(
    (
      await pool.query<{ n: string }>(
        `select count(*) as n from "conversations" where "user_id" = $1`,
        [userId],
      )
    ).rows[0].n,
  );

(process.env.RUN_DB_INTEGRATION === "1" ? it : it.skip)(
  "TC-S25 TC-S30 실제 DB에서 슬랙 방을 상대 안에 넣고 빼며 다른 사용자에게 영향이 없다",
  async () => {
    const [a, b] = [randomUUID(), randomUUID()];
    const room = "slack:T123:conv:C456";
    const input = { roomId: room, title: "팀 채널", kind: "channel" as const };
    try {
      for (const id of [a, b]) {
        await pool.query(
          `insert into "users" ("id", "name", "email", "emailVerified") values ($1, '테스트', $2, true)`,
          [id, `${id}@example.com`],
        );
        await pool.query(
          `insert into "connections" ("user_id", "channel", "external_account_id", "status")
           values ($1, 'slack', 'T123:U1', 'connected')`,
          [id],
        );
      }
      const [contactA1, contactA2, contactB] = [
        await seedContact(a, "상대 A1"),
        await seedContact(a, "상대 A2"),
        await seedContact(b, "상대 B"),
      ];

      // 넣기: 행이 만들어지고 화면 ID로 조회된다
      await assignRoomToContact(a, contactA1, input);
      expect(await readRoomAssignments(a)).toEqual([{ roomId: room, contactId: contactA1 }]);
      // 같은 상대에 다시 넣어도 성공하고, 다른 상대에는 409다
      await assignRoomToContact(a, contactA1, input);
      await expect(assignRoomToContact(a, contactA2, input)).rejects.toBeInstanceOf(
        ContactConflictError,
      );
      // 다른 사용자의 상대에는 넣을 수 없다
      await expect(assignRoomToContact(a, contactB, input)).rejects.toBeInstanceOf(
        ContactNotFoundError,
      );
      // 같은 방 ID라도 다른 사용자(b)의 방은 따로다
      await assignRoomToContact(b, contactB, input);
      expect(await readRoomAssignments(b)).toEqual([{ roomId: room, contactId: contactB }]);

      // 합치면 방도 합친 상대로 옮겨진다
      await mergeStoredContacts(a, contactA2, contactA1);
      expect(await readRoomAssignments(a)).toEqual([{ roomId: room, contactId: contactA2 }]);

      // 이 상대에 속하지 않은 방은 뺄 수 없고, 올바른 상대에서 빼면 메시지 없는 행은 지워진다
      await expect(removeRoomFromContact(a, contactA1, room)).rejects.toBeInstanceOf(
        ContactNotFoundError,
      );
      await removeRoomFromContact(a, contactA2, room);
      expect(await readRoomAssignments(a)).toEqual([]);
      expect(await conversationCount(a)).toBe(0);
      // 다른 사용자의 연결은 그대로다
      expect(await readRoomAssignments(b)).toEqual([{ roomId: room, contactId: contactB }]);

      // 상대가 지워지면 방은 남고 연결만 풀린다(외래 키 set null)
      await assignRoomToContact(a, contactA2, input);
      await pool.query(`delete from "contacts" where "id" = $1`, [contactA2]);
      expect(await readRoomAssignments(a)).toEqual([]);
      expect(await conversationCount(a)).toBe(1);
    } finally {
      for (const id of [a, b]) await pool.query(`delete from "users" where "id" = $1`, [id]);
    }
  },
  30000,
);
