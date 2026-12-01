// 아직 적용하지 않은 lib/db/migrations/*.sql을 이름 순서대로 하나씩 트랜잭션으로 적용한다.
// 실행: npm run db:migrate (.env.local의 DATABASE_URL 사용)
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { SUPABASE_CA } from "./supabase-ca.ts";

const dir = join(import.meta.dirname, "migrations");
const client = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === "off" ? false : { ca: SUPABASE_CA },
});

await client.connect();
await client.query(
  'create table if not exists "schema_migrations" ("name" text primary key, "applied_at" timestamptz not null default now())',
);
const applied = new Set(
  (await client.query<{ name: string }>('select "name" from "schema_migrations"')).rows.map(
    (row) => row.name,
  ),
);

for (const name of readdirSync(dir)
  .filter((f) => f.endsWith(".sql"))
  .sort()) {
  if (applied.has(name)) continue;
  await client.query("begin");
  try {
    await client.query(readFileSync(join(dir, name), "utf8"));
    await client.query('insert into "schema_migrations" ("name") values ($1)', [name]);
    await client.query("commit");
    console.log(`적용: ${name}`);
  } catch (error) {
    await client.query("rollback");
    throw error;
  }
}

await client.end();
