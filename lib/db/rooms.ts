// 그룹 DM·채널 대화방을 상대 안에 넣고 빼는 저장(TC-S25·S30). PRD 6-3, ADR 0010.
// 슬랙 방은 메시지를 저장하지 않아 대화방 행이 없으므로, 넣을 때 제목과 종류만 가진 행을 만든다.
import type { RoomAssignment } from "../conversations";
import { ContactConflictError, ContactNotFoundError } from "./contacts";
import { pool } from "./index";

export class RoomInvalidError extends Error {}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SLACK_ROOM_PATTERN = /^slack:([A-Z0-9]+):conv:([A-Z0-9]+)$/;
const MAX_TITLE_LENGTH = 200;

export interface RoomInput {
  roomId: string;
  /** 슬랙 방을 처음 넣을 때만 쓴다 */
  title?: string;
  kind?: "group" | "channel";
}

interface Queryable {
  query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
}

type RoomKey =
  { type: "stored"; conversationId: string } | { type: "slack"; teamId: string; channelId: string };

function parseRoomId(roomId: string): RoomKey {
  if (UUID_PATTERN.test(roomId)) return { type: "stored", conversationId: roomId };
  const slack = SLACK_ROOM_PATTERN.exec(roomId);
  if (slack?.[1] && slack[2]) return { type: "slack", teamId: slack[1], channelId: slack[2] };
  throw new RoomInvalidError();
}

async function slackConnectionId(
  db: Queryable,
  userId: string,
  teamId: string,
): Promise<string | undefined> {
  const rows = await db.query(
    `select "id" from "connections"
     where "user_id" = $1 and "channel" = 'slack' and "external_account_id" like $2
     order by "created_at" limit 1`,
    [userId, `${teamId}:%`],
  );
  const id = rows.rows.at(0)?.id;
  return typeof id === "string" ? id : undefined;
}

async function lockContact(db: Queryable, userId: string, contactId: string): Promise<void> {
  const rows = await db.query(
    `select 1 from "contacts" where "user_id" = $1 and "id" = $2 for update`,
    [userId, contactId],
  );
  if (rows.rows.length === 0) throw new ContactNotFoundError();
}

async function inTransaction<T>(work: (db: Queryable) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let started = false;
  try {
    await client.query("begin");
    started = true;
    const result = await work(client);
    await client.query("commit");
    started = false;
    return result;
  } catch (error) {
    if (started) await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

/** 대화방을 상대 안에 넣는다. 방 하나는 한 상대에만 넣을 수 있다. 같은 상대에 이미 있으면 그대로 둔다. */
export async function assignRoomToContact(
  userId: string,
  contactId: string,
  input: RoomInput,
): Promise<void> {
  const key = parseRoomId(input.roomId);
  await inTransaction(async (db) => {
    await lockContact(db, userId, contactId);
    if (key.type === "stored") {
      const rows = await db.query(
        `select "contact_id" from "conversations"
         where "user_id" = $1 and "id" = $2 and "kind" in ('group', 'channel') for update`,
        [userId, key.conversationId],
      );
      const row = rows.rows.at(0);
      if (!row) throw new ContactNotFoundError();
      if (row.contact_id === contactId) return;
      if (row.contact_id !== null) throw new ContactConflictError();
      await db.query(
        `update "conversations" set "contact_id" = $3, "updated_at" = now()
         where "user_id" = $1 and "id" = $2`,
        [userId, key.conversationId, contactId],
      );
      return;
    }
    const title = input.title?.trim();
    if (!title || title.length > MAX_TITLE_LENGTH || !input.kind) throw new RoomInvalidError();
    const connectionId = await slackConnectionId(db, userId, key.teamId);
    if (!connectionId) throw new ContactNotFoundError();
    const saved = await db.query(
      `insert into "conversations" ("user_id", "connection_id", "external_id", "kind", "title", "contact_id")
       values ($1, $2, $3, $4, $5, $6)
       on conflict ("connection_id", "external_id") do update
         set "contact_id" = excluded."contact_id", "title" = excluded."title", "updated_at" = now()
         where "conversations"."contact_id" is null or "conversations"."contact_id" = excluded."contact_id"
       returning "id"`,
      [userId, connectionId, key.channelId, input.kind, title, contactId],
    );
    if (saved.rows.length === 0) throw new ContactConflictError();
  });
}

/**
 * 상대 안에 넣은 대화방을 뺀다. 이 상대에 속하지 않은 방이면 ContactNotFoundError다.
 * 슬랙 방은 상대 연결을 풀 때 매핑 메타데이터 행을 지운다. 저장 메시지가 있는 방은 상대 연결만 푼다.
 */
export async function removeRoomFromContact(
  userId: string,
  contactId: string,
  roomId: string,
): Promise<void> {
  const key = parseRoomId(roomId);
  await inTransaction(async (db) => {
    const found =
      key.type === "stored"
        ? await db.query(
            `select "id" from "conversations"
             where "user_id" = $1 and "id" = $2 and "contact_id" = $3 for update`,
            [userId, key.conversationId, contactId],
          )
        : await db.query(
            `select t."id" from "conversations" t
             join "connections" c on c."id" = t."connection_id" and c."user_id" = t."user_id"
             where t."user_id" = $1 and c."channel" = 'slack' and c."external_account_id" like $2
               and t."external_id" = $3 and t."contact_id" = $4 for update of t`,
            [userId, `${key.teamId}:%`, key.channelId, contactId],
          );
    const id = found.rows.at(0)?.id;
    if (typeof id !== "string") throw new ContactNotFoundError();
    if (key.type === "slack") {
      await db.query(`delete from "conversations" where "user_id" = $1 and "id" = $2`, [
        userId,
        id,
      ]);
      return;
    }
    const removed = await db.query(
      `delete from "conversations" t where t."user_id" = $1 and t."id" = $2
         and not exists (select 1 from "messages" m where m."conversation_id" = t."id")
       returning t."id"`,
      [userId, id],
    );
    if (removed.rows.length === 0) {
      await db.query(
        `update "conversations" set "contact_id" = null, "updated_at" = now()
         where "user_id" = $1 and "id" = $2`,
        [userId, id],
      );
    }
  });
}

/** 사용자가 상대 안에 넣은 대화방. `roomId`는 화면에서 쓰는 방 ID다(슬랙은 `slack:팀:conv:채널`). */
export async function readRoomAssignments(userId: string): Promise<RoomAssignment[]> {
  const rows = await pool.query<{
    id: string;
    external_id: string;
    contact_id: string;
    channel: string;
    external_account_id: string | null;
  }>(
    `select t."id", t."external_id", t."contact_id", c."channel", c."external_account_id"
     from "conversations" t
     join "connections" c on c."id" = t."connection_id" and c."user_id" = t."user_id"
     where t."user_id" = $1 and t."contact_id" is not null`,
    [userId],
  );
  return rows.rows.flatMap((row) => {
    if (row.channel !== "slack") return [{ roomId: row.id, contactId: row.contact_id }];
    const teamId = row.external_account_id?.split(":").at(0);
    return teamId
      ? [{ roomId: `slack:${teamId}:conv:${row.external_id}`, contactId: row.contact_id }]
      : [];
  });
}
