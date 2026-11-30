import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import type { ImportBatch } from "../lib/messages";
import { createImportStore } from "../lib/db/messages";
import { pool } from "../lib/db";
import {
  listMergeCandidates,
  mergeStoredContacts,
  readContacts,
  rejectMergeCandidate,
  splitStoredIdentity,
} from "../lib/db/contacts";

afterAll(async () => {
  await pool.end();
});

(process.env.RUN_DB_INTEGRATION === "1" ? it : it.skip)(
  "TC-S46 TC-S47 TC-S48 TC-S49 DB에 가져온 사람 묶음·합치기·나누기·거절을 보존한다",
  async () => {
    const userId = randomUUID();
    try {
      await pool.query(
        `insert into "users" ("id", "name", "email", "emailVerified") values ($1, '테스트', $2, true)`,
        [userId, `${userId}@example.com`],
      );
      const gmailConnectionId = (
        await pool.query<{ id: string }>(
          `insert into "connections" ("user_id", "channel", "external_account_id", "status")
           values ($1, 'gmail', $2, 'done') returning "id"`,
          [userId, `${userId}@gmail.example.com`],
        )
      ).rows[0].id;
      const slackConnectionId = (
        await pool.query<{ id: string }>(
          `insert into "connections" ("user_id", "channel", "external_account_id", "status")
           values ($1, 'slack', $2, 'connected') returning "id"`,
          [userId, `T_${userId}`],
        )
      ).rows[0].id;
      const batch: ImportBatch = {
        identities: [
          {
            id: "source-a",
            channel: "gmail",
            connectionId: gmailConnectionId,
            externalId: "a@example.com",
            displayName: "상대 A",
          },
          {
            id: "source-b",
            channel: "gmail",
            connectionId: gmailConnectionId,
            externalId: "b@example.com",
            displayName: "상대 B",
          },
        ],
        conversations: [
          {
            id: "thread-a",
            channel: "gmail",
            connectionId: gmailConnectionId,
            externalId: "thread-a",
            kind: "email_thread",
          },
          {
            id: "thread-b",
            channel: "gmail",
            connectionId: gmailConnectionId,
            externalId: "thread-b",
            kind: "email_thread",
          },
        ],
        messages: [
          {
            id: "message-a",
            channel: "gmail",
            externalId: "message-a",
            conversationId: "thread-a",
            direction: "received",
            participants: [{ identityId: "source-a", role: "sender" }],
            sentAt: "2026-11-30T00:00:00.000Z",
          },
          {
            id: "message-b",
            channel: "gmail",
            externalId: "message-b",
            conversationId: "thread-b",
            direction: "received",
            participants: [{ identityId: "source-b", role: "sender" }],
            sentAt: "2026-11-30T01:00:00.000Z",
          },
        ],
      };
      await createImportStore(userId, gmailConnectionId).saveBatch(batch);
      const identities = await pool.query<{ id: string; contact_id: string }>(
        `select "id", "contact_id" from "identities" where "user_id" = $1 order by "external_id"`,
        [userId],
      );
      const contacts = await readContacts(userId);
      expect(contacts).toHaveLength(2);
      const storedContactIds = await pool.query<{ id: string }>(
        `select "id" from "contacts" where "user_id" = $1 and "id" = any($2::uuid[])`,
        [userId, identities.rows.map((identity) => identity.contact_id)],
      );
      expect(storedContactIds.rows).toHaveLength(identities.rows.length);

      const slackContactId = randomUUID();
      const slackIdentityId = randomUUID();
      await pool.query(
        `insert into "contacts" ("id", "user_id", "display_name") values ($1, $2, '상대 A')`,
        [slackContactId, userId],
      );
      await pool.query(
        `insert into "identities" ("id", "user_id", "connection_id", "contact_id", "external_id", "display_name")
         values ($1, $2, $3, $4, 'U_SYNTHETIC', '상대 A')`,
        [slackIdentityId, userId, slackConnectionId, slackContactId],
      );
      const candidates = await listMergeCandidates(userId, identities.rows[0].contact_id);
      expect(candidates.map((candidate) => candidate.contact.id)).toContain(slackContactId);
      await rejectMergeCandidate(userId, identities.rows[0].contact_id, slackContactId);
      expect(await listMergeCandidates(userId, identities.rows[0].contact_id)).toEqual([]);

      const merged = await mergeStoredContacts(
        userId,
        identities.rows[0].contact_id,
        identities.rows[1].contact_id,
      );
      expect(merged.identities).toHaveLength(2);
      expect(await readContacts(userId)).toHaveLength(1);
      const split = await splitStoredIdentity(userId, merged.id, identities.rows[1].id);
      expect(split.contact.id).toBe(merged.id);
      expect(split.splitContact.identities).toHaveLength(1);
      expect(await readContacts(userId)).toHaveLength(2);
      const messageLinks = await pool.query<{ message_id: string; contact_id: string }>(
        `select "message_id", "contact_id" from "message_contacts" where "user_id" = $1 order by "message_id"`,
        [userId],
      );
      const currentIdentities = await pool.query<{ contact_id: string }>(
        `select "contact_id" from "identities"
         where "user_id" = $1 and "connection_id" = $2`,
        [userId, gmailConnectionId],
      );
      expect(messageLinks.rows.map((row) => row.contact_id).sort()).toEqual(
        currentIdentities.rows.map((row) => row.contact_id).sort(),
      );
    } finally {
      await pool.query(`delete from "users" where "id" = $1`, [userId]);
    }
  },
  30000,
);
