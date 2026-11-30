-- 사용자별 사람 묶음과 메시지 표시 연결.
create table "contacts" (
  "id" uuid primary key default gen_random_uuid(),
  "user_id" text not null references "users" ("id") on delete cascade,
  "display_name" text not null,
  "created_at" timestamptz not null default now(),
  "updated_at" timestamptz not null default now(),
  unique ("id", "user_id")
);

insert into "contacts" ("id", "user_id", "display_name")
select "id", "user_id", "display_name" from "identities"
on conflict ("id") do nothing;

alter table "identities"
  add constraint "identities_id_user_unique" unique ("id", "user_id"),
  add constraint "identities_contact_user_fk"
    foreign key ("contact_id", "user_id") references "contacts" ("id", "user_id");

update "identities" set "contact_id" = "id" where "contact_id" is null;
alter table "identities" alter column "contact_id" set not null;
create index "identities_contact_id_idx" on "identities" ("user_id", "contact_id");

alter table "messages" add constraint "messages_id_user_unique" unique ("id", "user_id");

create table "message_contacts" (
  "user_id" text not null references "users" ("id") on delete cascade,
  "message_id" uuid not null,
  "contact_id" uuid not null,
  primary key ("message_id", "contact_id"),
  foreign key ("message_id", "user_id") references "messages" ("id", "user_id") on delete cascade,
  foreign key ("contact_id", "user_id") references "contacts" ("id", "user_id") on delete cascade
);

create index "message_contacts_contact_id_idx" on "message_contacts" ("contact_id", "message_id");

insert into "message_contacts" ("user_id", "message_id", "contact_id")
select distinct m."user_id", m."id", i."contact_id"
from "messages" m
join "message_participants" p on p."message_id" = m."id"
join "identities" i on i."id" = p."identity_id" and i."user_id" = m."user_id"
where (m."direction" <> 'sent' and p."role" = 'sender')
   or (m."direction" = 'sent' and p."role" = 'to')
   or (m."direction" = 'sent' and p."role" = 'bcc' and not exists (
     select 1 from "message_participants" to_participant
     where to_participant."message_id" = m."id" and to_participant."role" = 'to'
   ))
on conflict do nothing;

create table "merge_rejections" (
  "user_id" text not null references "users" ("id") on delete cascade,
  "identity_id" uuid not null,
  "rejected_identity_id" uuid not null,
  "created_at" timestamptz not null default now(),
  primary key ("user_id", "identity_id", "rejected_identity_id"),
  check ("identity_id" <> "rejected_identity_id"),
  foreign key ("identity_id", "user_id") references "identities" ("id", "user_id") on delete cascade,
  foreign key ("rejected_identity_id", "user_id") references "identities" ("id", "user_id") on delete cascade
);
