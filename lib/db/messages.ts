import type { ImportCheckpoint, ImportStore } from "../connections/gmail/import";
import type { ImportBatch } from "../messages";
import { pool } from "./index";

export interface GmailAttachmentReference {
  connectionId: string;
  externalMessageId: string;
  attachmentNames: string[];
}

/** 로그인 사용자 소유 Gmail 메시지와 연결된 원본 첨부 참조만 조회한다. */
export async function getGmailAttachmentReference(
  userId: string,
  messageId: string,
): Promise<GmailAttachmentReference | null> {
  const result = await pool.query<GmailAttachmentReference>(
    `select m."connection_id" as "connectionId", m."external_id" as "externalMessageId",
            coalesce(m."attachment_names", '{}'::text[]) as "attachmentNames"
     from "messages" m join "connections" c on c."id" = m."connection_id"
     where m."id" = $1 and m."user_id" = $2 and c."user_id" = $2 and c."channel" = 'gmail'`,
    [messageId, userId],
  );
  return result.rows.at(0) ?? null;
}

/** 한 사용자의 한 연결에 가져온 결과를 저장한다. 원본 ID가 같으면 한 번만 저장한다(TC-S02) */
export function createImportStore(userId: string, connectionId: string): ImportStore {
  return {
    async setStatus(status, syncCursor) {
      await pool.query(
        `update "connections"
         set "status" = $3, "sync_cursor" = coalesce($4, "sync_cursor"), "updated_at" = now(),
             "import_cursor" = case when $3 = 'done' then null else "import_cursor" end,
             "import_since" = case when $3 = 'done' then null else "import_since" end,
             "import_failure_kind" = case when $3 = 'done' then null else "import_failure_kind" end,
             "import_failure_count" = case when $3 = 'done' then 0 else "import_failure_count" end,
             "last_synced_at" = case when $3 = 'done' then now() else "last_synced_at" end
         where "id" = $1 and "user_id" = $2`,
        [connectionId, userId, status, syncCursor ?? null],
      );
    },

    async getImportPeriodMonths() {
      const result = await pool.query<{ months: number }>(
        `select "import_period_months" as "months" from "connections"
         where "id" = $1 and "user_id" = $2 and "channel" = 'gmail'`,
        [connectionId, userId],
      );
      const months = result.rows.at(0)?.months;
      if (months === undefined) throw new Error("Gmail 연결을 찾을 수 없습니다");
      return months;
    },

    async recordFailure(kind) {
      await pool.query(
        `update "connections"
         set "status" = 'failed',
             "import_failure_count" = "import_failure_count" + 1,
             "import_failure_kind" = case
               when $3 = 'reauth_required' then 'reauth_required'
               when "import_failure_count" + 1 >= 3 then 'retry_exhausted'
               else 'retryable' end,
             "updated_at" = now()
         where "id" = $1 and "user_id" = $2 and "channel" = 'gmail'`,
        [connectionId, userId, kind],
      );
    },

    async getImportCheckpoint() {
      const result = await pool.query<{
        since: Date | null;
        historyId: string | null;
        pageToken: string | null;
      }>(
        `select "import_since" as "since", "sync_cursor" as "historyId",
                "import_cursor" as "pageToken"
         from "connections" where "id" = $1 and "user_id" = $2`,
        [connectionId, userId],
      );
      const row = result.rows.at(0);
      if (row?.since === null || row === undefined) return null;
      return {
        since: row.since,
        historyId: row.historyId,
        pageToken: row.pageToken,
      } satisfies ImportCheckpoint;
    },

    async saveImportCheckpoint(checkpoint) {
      await pool.query(
        `update "connections"
         set "status" = 'importing', "import_since" = $3, "sync_cursor" = $4,
             "import_cursor" = $5, "updated_at" = now()
         where "id" = $1 and "user_id" = $2`,
        [connectionId, userId, checkpoint.since, checkpoint.historyId, checkpoint.pageToken],
      );
    },

    async saveBatch(batch: ImportBatch) {
      const client = await pool.connect();
      try {
        await client.query("begin");
        const ids = new Map<string, string>();
        const upsert = async (tempId: string, sql: string, params: unknown[]) => {
          const row = (await client.query<{ id: string }>(sql, params)).rows.at(0);
          if (row === undefined) throw new Error("저장 결과가 없습니다");
          ids.set(tempId, row.id);
          return row.id;
        };
        const idOf = (tempId: string) => {
          const id = ids.get(tempId);
          if (id === undefined) throw new Error("저장하지 않은 항목을 가리킵니다");
          return id;
        };

        for (const identity of batch.identities) {
          // 이름 없이 주소만 온 경우에는 이미 알던 이름을 지우지 않는다.
          const existing = await client.query<{ id: string }>(
            `select "id" from "identities"
             where "user_id" = $1 and "connection_id" = $2 and "external_id" = $3 for update`,
            [userId, connectionId, identity.externalId],
          );
          let identityId = existing.rows.at(0)?.id;
          if (identityId) {
            await client.query(
              `update "identities" set "display_name" = case
                 when $2 <> "external_id" then $2 else "display_name" end,
                 "updated_at" = now() where "id" = $1`,
              [identityId, identity.displayName],
            );
          } else {
            const contact = await client.query<{ id: string }>(
              `insert into "contacts" ("user_id", "display_name") values ($1, $2) returning "id"`,
              [userId, identity.displayName],
            );
            const contactId = contact.rows.at(0)?.id;
            if (!contactId) throw new Error("기본 상대를 저장하지 못했습니다");
            const inserted = await client.query<{ id: string; contact_id: string }>(
              `insert into "identities" ("user_id", "connection_id", "contact_id", "external_id", "display_name")
               values ($1, $2, $3, $4, $5)
               on conflict ("connection_id", "external_id") do update set
                 "display_name" = case when excluded."display_name" <> excluded."external_id"
                   then excluded."display_name" else "identities"."display_name" end,
                 "updated_at" = now()
               returning "id", "contact_id"`,
              [userId, connectionId, contactId, identity.externalId, identity.displayName],
            );
            const row = inserted.rows.at(0);
            if (!row) throw new Error("신원을 저장하지 못했습니다");
            identityId = row.id;
            if (row.contact_id !== contactId) {
              await client.query(
                `delete from "contacts" c where c."user_id" = $1 and c."id" = $2
                 and not exists (select 1 from "identities" i where i."user_id" = $1 and i."contact_id" = c."id")`,
                [userId, contactId],
              );
            }
          }
          ids.set(identity.id, identityId);
          await client.query(
            `update "contacts" c set "display_name" = i."display_name", "updated_at" = now()
             from "identities" i
             where i."id" = $1 and i."user_id" = $2 and i."contact_id" = c."id"
               and c."user_id" = $2
               and (select count(*) from "identities" other
                    where other."user_id" = $2 and other."contact_id" = c."id") = 1`,
            [identityId, userId],
          );
        }

        for (const conversation of batch.conversations) {
          await upsert(
            conversation.id,
            `insert into "conversations" ("user_id", "connection_id", "external_id", "kind", "title")
             values ($1, $2, $3, $4, $5)
             on conflict ("connection_id", "external_id") do update set
               "title" = coalesce("conversations"."title", excluded."title"), "updated_at" = now()
             returning "id"`,
            [
              userId,
              connectionId,
              conversation.externalId,
              conversation.kind,
              conversation.title ?? null,
            ],
          );
        }

        for (const message of batch.messages) {
          const sender = message.participants.find((p) => p.role === "sender");
          const messageId = await upsert(
            message.id,
            `insert into "messages" ("user_id", "connection_id", "conversation_id", "external_id",
               "source_thread_id", "sender_identity_id", "direction", "subject", "body_text",
               "attachment_names", "source_url", "sent_at", "is_bulk")
             values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
             on conflict ("connection_id", "conversation_id", "external_id") do update set
               "subject" = excluded."subject", "body_text" = excluded."body_text",
               "attachment_names" = excluded."attachment_names", "is_bulk" = excluded."is_bulk",
               "updated_at" = now()
             returning "id"`,
            [
              userId,
              connectionId,
              idOf(message.conversationId),
              message.externalId,
              message.sourceThreadId ?? null,
              sender ? idOf(sender.identityId) : null,
              message.direction,
              message.subject ?? null,
              message.bodyText ?? null,
              message.attachments?.map((a) => a.name) ?? null,
              message.sourceUrl ?? null,
              message.sentAt,
              message.isBulk === true,
            ],
          );
          await client.query(`delete from "message_participants" where "message_id" = $1`, [
            messageId,
          ]);
          for (const participant of message.participants) {
            await client.query(
              `insert into "message_participants" ("message_id", "identity_id", "role")
               values ($1, $2, $3) on conflict do nothing`,
              [messageId, idOf(participant.identityId), participant.role],
            );
          }
          await client.query(
            `delete from "message_contacts" where "user_id" = $1 and "message_id" = $2`,
            [userId, messageId],
          );
          await client.query(
            `insert into "message_contacts" ("user_id", "message_id", "contact_id")
             select m."user_id", m."id", i."contact_id"
             from "messages" m join "message_participants" p on p."message_id" = m."id"
             join "identities" i on i."id" = p."identity_id" and i."user_id" = m."user_id"
             where m."user_id" = $1 and m."id" = $2 and i."contact_id" is not null and (
               (m."direction" <> 'sent' and p."role" = 'sender')
               or (m."direction" = 'sent' and p."role" = 'to')
               or (m."direction" = 'sent' and p."role" = 'bcc' and not exists (
                 select 1 from "message_participants" to_participant
                 where to_participant."message_id" = m."id" and to_participant."role" = 'to'
               ))
             )
             on conflict do nothing`,
            [userId, messageId],
          );
        }
        await client.query("commit");
      } catch (error) {
        await client.query("rollback");
        throw error;
      } finally {
        client.release();
      }
    },
  };
}
