-- 가져온 신원·대화방·메시지(DATABASE.md 3장). 연결을 지우면 그 연결의 데이터도 지워진다.
-- contact_id는 상대(contacts) 표를 만들 때 외래 키를 붙인다.
create table "identities" (
  "id" uuid primary key default gen_random_uuid(),
  "user_id" text not null references "users" ("id") on delete cascade,
  "connection_id" uuid not null references "connections" ("id") on delete cascade,
  "contact_id" uuid,
  "external_id" text not null,
  "display_name" text not null,
  "created_at" timestamptz not null default now(),
  "updated_at" timestamptz not null default now(),
  unique ("connection_id", "external_id")
);

create table "conversations" (
  "id" uuid primary key default gen_random_uuid(),
  "user_id" text not null references "users" ("id") on delete cascade,
  "connection_id" uuid not null references "connections" ("id") on delete cascade,
  "external_id" text not null,
  "kind" text not null check ("kind" in ('direct', 'group', 'channel', 'email_thread')),
  "title" text,
  "contact_id" uuid,
  "import_cursor" text,
  "created_at" timestamptz not null default now(),
  "updated_at" timestamptz not null default now(),
  unique ("connection_id", "external_id")
);

create table "messages" (
  "id" uuid primary key default gen_random_uuid(),
  "user_id" text not null references "users" ("id") on delete cascade,
  "connection_id" uuid not null references "connections" ("id") on delete cascade,
  "conversation_id" uuid not null references "conversations" ("id") on delete cascade,
  "external_id" text not null,
  "source_thread_id" text,
  "sender_identity_id" uuid references "identities" ("id") on delete set null,
  "direction" text not null check ("direction" in ('sent', 'received', 'unknown')),
  "subject" text,
  "body_text" text,
  "attachment_names" text[],
  "source_url" text,
  "sent_at" timestamptz not null,
  "created_at" timestamptz not null default now(),
  "updated_at" timestamptz not null default now(),
  -- 슬랙처럼 원본 ID가 방 안에서만 유일한 채널이 있어 대화방도 키에 넣는다.
  unique ("connection_id", "conversation_id", "external_id")
);

create index "messages_user_sent_at_idx" on "messages" ("user_id", "sent_at" desc);

create table "message_participants" (
  "message_id" uuid not null references "messages" ("id") on delete cascade,
  "identity_id" uuid not null references "identities" ("id") on delete cascade,
  "role" text not null check ("role" in ('sender', 'to', 'cc', 'bcc')),
  primary key ("message_id", "identity_id", "role")
);
