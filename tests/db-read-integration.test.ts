import { it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { pool } from "../lib/db";
import { readMessageStore } from "../lib/db/read-messages";

(process.env.RUN_DB_INTEGRATION === "1" ? it : it.skip)(
  "TC-F04 DB 조회는 다른 사용자의 데이터와 교차 참여자를 제외한다",
  async () => {
    const client = await pool.connect();
    const users = [randomUUID(), randomUUID()];
    try {
      await client.query("begin");
      const ids: { connection: string; identity: string; message: string }[] = [];
      for (const user of users) {
        await client.query(
          `insert into users (id, name, email, "emailVerified") values ($1, '테스트', $2, true)`,
          [user, `${user}@example.com`],
        );
        const connection = (
          await client.query<{ id: string }>(
            `insert into connections (user_id, channel, status) values ($1, 'gmail', 'done') returning id`,
            [user],
          )
        ).rows[0].id;
        const contact = (
          await client.query<{ id: string }>(
            `insert into contacts (user_id, display_name) values ($1, '상대') returning id`,
            [user],
          )
        ).rows[0].id;
        const identity = (
          await client.query<{ id: string }>(
            `insert into identities (user_id, connection_id, contact_id, external_id, display_name) values ($1, $2, $3, $4, '상대') returning id`,
            [user, connection, contact, `${user}@example.com`],
          )
        ).rows[0].id;
        const conversation = (
          await client.query<{ id: string }>(
            `insert into conversations (user_id, connection_id, external_id, kind) values ($1, $2, 't', 'email_thread') returning id`,
            [user, connection],
          )
        ).rows[0].id;
        const message = (
          await client.query<{ id: string }>(
            `insert into messages (user_id, connection_id, conversation_id, external_id, direction, sent_at) values ($1, $2, $3, 'm', 'received', now()) returning id`,
            [user, connection, conversation],
          )
        ).rows[0].id;
        await client.query(
          `insert into message_participants (message_id, identity_id, role) values ($1, $2, 'sender')`,
          [message, identity],
        );
        ids.push({ connection, identity, message });
      }
      await client.query(
        `insert into message_participants (message_id, identity_id, role) values ($1, $2, 'cc')`,
        [ids[0].message, ids[1].identity],
      );
      const result = await readMessageStore(users[0], client);
      expect(result.identities.map((i) => i.id)).toEqual([ids[0].identity]);
      expect(result.messages.map((m) => m.id)).toEqual([ids[0].message]);
      expect(result.messages[0].participants).toEqual([
        { identityId: ids[0].identity, role: "sender" },
      ]);
    } finally {
      await client.query("rollback");
      client.release();
      await pool.end();
    }
  },
  30000,
);
