import type { Contact } from "../conversations";
import type { SourceChannel } from "../messages";
import { pool } from "./index";

export class ContactNotFoundError extends Error {}
export class ContactConflictError extends Error {}

export interface ContactDetails {
  id: string;
  displayName: string;
  identities: { id: string; channel: SourceChannel; displayName: string }[];
}

interface ContactRow {
  id: string;
  display_name: string;
  identity_ids: string[];
}

const counterpartParticipant = `
  (m."direction" <> 'sent' and p."role" = 'sender')
  or (m."direction" = 'sent' and p."role" = 'to')
  or (m."direction" = 'sent' and p."role" = 'bcc' and not exists (
    select 1 from "message_participants" to_participant
    where to_participant."message_id" = m."id" and to_participant."role" = 'to'
  ))`;

/** 사용자 소유의 메시지가 있는 상대와 그 상대에 연결된 신원을 반환한다. */
export async function readContacts(userId: string): Promise<Contact[]> {
  const result = await pool.query<ContactRow>(
    `select c."id", c."display_name", array_agg(i."id" order by i."id") as "identity_ids"
     from "contacts" c
     join "identities" i on i."contact_id" = c."id" and i."user_id" = c."user_id"
     where c."user_id" = $1
       and exists (
         select 1 from "message_contacts" mc
         join "messages" m on m."id" = mc."message_id" and m."user_id" = mc."user_id"
         join "connections" cn on cn."id" = m."connection_id" and cn."user_id" = m."user_id"
         where mc."user_id" = c."user_id" and mc."contact_id" = c."id" and cn."channel" = 'gmail'
       )
     group by c."id", c."display_name"`,
    [userId],
  );
  return result.rows.map((row) => ({
    id: row.id,
    displayName: row.display_name,
    identityIds: row.identity_ids,
  }));
}

async function readContactDetails(
  userId: string,
  contactId: string,
): Promise<ContactDetails | null> {
  const result = await pool.query<{
    id: string;
    display_name: string;
    identity_id: string | null;
    channel: SourceChannel | null;
    identity_display_name: string | null;
  }>(
    `select c."id", c."display_name", i."id" as "identity_id", cn."channel",
            i."display_name" as "identity_display_name"
     from "contacts" c
     left join "identities" i on i."contact_id" = c."id" and i."user_id" = c."user_id"
     left join "connections" cn on cn."id" = i."connection_id" and cn."user_id" = i."user_id"
     where c."user_id" = $1 and c."id" = $2
     order by i."created_at", i."id"`,
    [userId, contactId],
  );
  const first = result.rows.at(0);
  if (!first) return null;
  return {
    id: first.id,
    displayName: first.display_name,
    identities: result.rows.flatMap((row) =>
      row.identity_id && row.channel && row.identity_display_name
        ? [{ id: row.identity_id, channel: row.channel, displayName: row.identity_display_name }]
        : [],
    ),
  };
}

export async function listMergeCandidates(
  userId: string,
  contactId: string,
  limit = 20,
  offset = 0,
): Promise<{ contact: ContactDetails; matchedBy: ("email" | "displayName")[] }[]> {
  if (!(await readContactDetails(userId, contactId))) throw new ContactNotFoundError();
  const result = await pool.query<{
    id: string;
    matched_by: ("email" | "displayName")[];
  }>(
    `select candidate."id",
       array_remove(array[
         case when bool_or(source_cn."channel" <> candidate_cn."channel"
                           and position('@' in source_i."external_id") > 1
                           and lower(source_i."external_id") = lower(candidate_i."external_id"))
              then 'email' end,
         case when bool_or(source_cn."channel" <> candidate_cn."channel"
                           and source_i."display_name" = candidate_i."display_name")
              then 'displayName' end
       ], null) as "matched_by"
     from "contacts" source
     join "identities" source_i on source_i."contact_id" = source."id"
       and source_i."user_id" = source."user_id"
     join "connections" source_cn on source_cn."id" = source_i."connection_id"
       and source_cn."user_id" = source_i."user_id"
     join "identities" candidate_i on candidate_i."user_id" = source."user_id"
     join "connections" candidate_cn on candidate_cn."id" = candidate_i."connection_id"
       and candidate_cn."user_id" = candidate_i."user_id"
       and candidate_cn."channel" <> source_cn."channel"
     join "contacts" candidate on candidate."id" = candidate_i."contact_id"
       and candidate."user_id" = candidate_i."user_id" and candidate."id" <> source."id"
     where source."user_id" = $1 and source."id" = $2
       and (
         (position('@' in source_i."external_id") > 1
          and lower(source_i."external_id") = lower(candidate_i."external_id"))
         or source_i."display_name" = candidate_i."display_name"
       )
       and not exists (
         select 1 from "merge_rejections" r
         join "identities" rejected on rejected."id" = r."identity_id"
           and rejected."user_id" = r."user_id"
         join "identities" rejected_by on rejected_by."id" = r."rejected_identity_id"
           and rejected_by."user_id" = r."user_id"
         where r."user_id" = source."user_id"
           and ((rejected."contact_id" = source."id" and rejected_by."contact_id" = candidate."id")
             or (rejected_by."contact_id" = source."id" and rejected."contact_id" = candidate."id"))
       )
     group by candidate."id"
     order by candidate."id"
     limit $3 offset $4`,
    [userId, contactId, limit, offset],
  );
  const contacts = await Promise.all(
    result.rows.map(async (row) => ({
      contact: await readContactDetails(userId, row.id),
      matchedBy: row.matched_by,
    })),
  );
  return contacts.flatMap((candidate) =>
    candidate.contact ? [{ contact: candidate.contact, matchedBy: candidate.matchedBy }] : [],
  );
}

export async function mergeStoredContacts(
  userId: string,
  targetId: string,
  sourceId: string,
): Promise<ContactDetails> {
  if (targetId === sourceId) throw new ContactConflictError();
  const client = await pool.connect();
  let inTransaction = false;
  try {
    await client.query("begin");
    inTransaction = true;
    const rows = await client.query<{ id: string }>(
      `select "id" from "contacts" where "user_id" = $1 and "id" = any($2::uuid[]) for update`,
      [userId, [targetId, sourceId]],
    );
    if (rows.rows.length !== 2) throw new ContactNotFoundError();
    await client.query(
      `update "identities" set "contact_id" = $2, "updated_at" = now()
       where "user_id" = $1 and "contact_id" = $3`,
      [userId, targetId, sourceId],
    );
    await client.query(
      `insert into "message_contacts" ("user_id", "message_id", "contact_id")
       select "user_id", "message_id", $2 from "message_contacts"
       where "user_id" = $1 and "contact_id" = $3 on conflict do nothing`,
      [userId, targetId, sourceId],
    );
    await client.query(
      `delete from "message_contacts" where "user_id" = $1 and "contact_id" = $2`,
      [userId, sourceId],
    );
    await client.query(
      `update "conversations" set "contact_id" = $2, "updated_at" = now()
       where "user_id" = $1 and "contact_id" = $3`,
      [userId, targetId, sourceId],
    );
    await client.query(`delete from "contacts" where "user_id" = $1 and "id" = $2`, [
      userId,
      sourceId,
    ]);
    await client.query("commit");
    inTransaction = false;
  } catch (error) {
    if (inTransaction) await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
  const contact = await readContactDetails(userId, targetId);
  if (!contact) throw new ContactNotFoundError();
  return contact;
}

export async function splitStoredIdentity(
  userId: string,
  contactId: string,
  identityId: string,
): Promise<{ contact: ContactDetails; splitContact: ContactDetails }> {
  const client = await pool.connect();
  let inTransaction = false;
  try {
    await client.query("begin");
    inTransaction = true;
    const selected = await client.query<{
      display_name: string;
      identity_count: string;
    }>(
      `select i."display_name", (select count(*) from "identities" assigned
         where assigned."user_id" = $1 and assigned."contact_id" = c."id")::text as "identity_count"
       from "contacts" c join "identities" i on i."contact_id" = c."id" and i."user_id" = c."user_id"
       where c."user_id" = $1 and c."id" = $2 and i."id" = $3 for update of c`,
      [userId, contactId, identityId],
    );
    const row = selected.rows.at(0);
    if (!row) {
      const contact = await client.query(
        `select 1 from "contacts" where "user_id" = $1 and "id" = $2`,
        [userId, contactId],
      );
      if (contact.rows.length === 0) throw new ContactNotFoundError();
      const identity = await client.query(
        `select 1 from "identities" where "user_id" = $1 and "id" = $2`,
        [userId, identityId],
      );
      if (identity.rows.length === 0) throw new ContactNotFoundError();
      throw new ContactConflictError();
    }
    if (Number(row.identity_count) < 2) throw new ContactConflictError();
    const inserted = await client.query<{ id: string }>(
      `insert into "contacts" ("user_id", "display_name") values ($1, $2) returning "id"`,
      [userId, row.display_name],
    );
    const splitContactId = inserted.rows.at(0)?.id;
    if (!splitContactId) throw new Error("나눈 상대를 저장하지 못했습니다");
    const reassigned = await client.query<{ id: string }>(
      `update "identities" set "contact_id" = $3, "updated_at" = now()
       where "user_id" = $1 and "id" = $2 and "contact_id" = $4 returning "id"`,
      [userId, identityId, splitContactId, contactId],
    );
    if (reassigned.rows.length !== 1) throw new ContactConflictError();
    const affected = await client.query<{ id: string }>(
      `select distinct m."id" from "messages" m
       join "message_participants" p on p."message_id" = m."id"
       where m."user_id" = $1 and p."identity_id" = $2 and (${counterpartParticipant})`,
      [userId, identityId],
    );
    const affectedIds = affected.rows.map((message) => message.id);
    if (affectedIds.length > 0) {
      await client.query(
        `delete from "message_contacts" where "user_id" = $1 and "message_id" = any($2::uuid[])`,
        [userId, affectedIds],
      );
      await client.query(
        `insert into "message_contacts" ("user_id", "message_id", "contact_id")
         select distinct m."user_id", m."id", i."contact_id"
         from "messages" m join "message_participants" p on p."message_id" = m."id"
         join "identities" i on i."id" = p."identity_id" and i."user_id" = m."user_id"
         where m."user_id" = $1 and m."id" = any($2::uuid[]) and (${counterpartParticipant})
         on conflict do nothing`,
        [userId, affectedIds],
      );
    }
    await client.query("commit");
    inTransaction = false;
  } catch (error) {
    if (inTransaction) await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
  const [contact, splitContact] = await Promise.all([
    readContactDetails(userId, contactId),
    readContactDetails(userId, await getIdentityContactId(userId, identityId)),
  ]);
  if (!contact || !splitContact) throw new ContactNotFoundError();
  return { contact, splitContact };
}

async function getIdentityContactId(userId: string, identityId: string): Promise<string> {
  const result = await pool.query<{ contact_id: string }>(
    `select "contact_id" from "identities" where "user_id" = $1 and "id" = $2`,
    [userId, identityId],
  );
  const contactId = result.rows.at(0)?.contact_id;
  if (!contactId) throw new ContactNotFoundError();
  return contactId;
}

export async function rejectMergeCandidate(
  userId: string,
  contactId: string,
  candidateId: string,
): Promise<void> {
  if (contactId === candidateId) throw new ContactConflictError();
  const result = await pool.query(
    `insert into "merge_rejections" ("user_id", "identity_id", "rejected_identity_id")
     select $1, source_i."id", candidate_i."id"
     from "contacts" source join "identities" source_i
       on source_i."contact_id" = source."id" and source_i."user_id" = source."user_id"
     join "contacts" candidate on candidate."user_id" = source."user_id"
       and candidate."id" = $3
     join "identities" candidate_i on candidate_i."contact_id" = candidate."id"
       and candidate_i."user_id" = candidate."user_id"
     where source."user_id" = $1 and source."id" = $2
     on conflict do nothing returning "identity_id"`,
    [userId, contactId, candidateId],
  );
  if (result.rows.length === 0) {
    const contacts = await pool.query(
      `select "id" from "contacts" where "user_id" = $1 and "id" = any($2::uuid[])`,
      [userId, [contactId, candidateId]],
    );
    if (contacts.rows.length !== 2) throw new ContactNotFoundError();
  }
}
