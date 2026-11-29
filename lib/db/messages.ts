import type { ImportCheckpoint, ImportStore } from "../connections/gmail/import";
import type { ImportBatch } from "../messages";
import { pool } from "./index";

/** 한 사용자의 한 연결에 가져온 결과를 저장한다. 원본 ID가 같으면 한 번만 저장한다(TC-S02) */
export function createImportStore(userId: string, connectionId: string): ImportStore {
  return {
    async setStatus(status, syncCursor) {
      await pool.query(
        `update "connections"
         set "status" = $3, "sync_cursor" = coalesce($4, "sync_cursor"), "updated_at" = now(),
             "import_cursor" = case when $3 = 'done' then null else "import_cursor" end,
             "import_since" = case when $3 = 'done' then null else "import_since" end,
             "last_synced_at" = case when $3 = 'done' then now() else "last_synced_at" end
         where "id" = $1 and "user_id" = $2`,
        [connectionId, userId, status, syncCursor ?? null],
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
          await upsert(
            identity.id,
            `insert into "identities" ("user_id", "connection_id", "external_id", "display_name")
             values ($1, $2, $3, $4)
             on conflict ("connection_id", "external_id") do update set
               "display_name" = case when excluded."display_name" <> excluded."external_id"
                 then excluded."display_name" else "identities"."display_name" end,
               "updated_at" = now()
             returning "id"`,
            [userId, connectionId, identity.externalId, identity.displayName],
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
               "attachment_names", "source_url", "sent_at")
             values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
             on conflict ("connection_id", "conversation_id", "external_id") do update set
               "subject" = excluded."subject", "body_text" = excluded."body_text",
               "attachment_names" = excluded."attachment_names", "updated_at" = now()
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
            ],
          );
          for (const participant of message.participants) {
            await client.query(
              `insert into "message_participants" ("message_id", "identity_id", "role")
               values ($1, $2, $3) on conflict do nothing`,
              [messageId, idOf(participant.identityId), participant.role],
            );
          }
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
