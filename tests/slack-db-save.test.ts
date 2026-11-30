import { beforeEach, expect, it, vi } from "vitest";

process.env.TOKEN_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString("base64");

const queries = vi.hoisted(() => [] as { sql: string; params?: unknown[] }[]);
vi.mock("../lib/db/index", () => ({
  pool: {
    connect: () =>
      Promise.resolve({
        query: (sql: string, params?: unknown[]) => {
          queries.push({ sql, params });
          return Promise.resolve({ rows: [] });
        },
        release: () => undefined,
      }),
  },
}));

import { saveSlackForUser } from "../lib/db/slack";
import { decryptToken } from "../lib/db/tokens";

beforeEach(() => {
  queries.length = 0;
});

it("TC-S56 슬랙 연결을 저장할 때 워크스페이스 이름도 암호화해 함께 저장한다", async () => {
  await saveSlackForUser("user-1", {
    teamId: "T_TEST",
    teamName: "테스트 워크스페이스",
    userId: "U_TEST",
    token: "fake-token",
  });
  const insert = queries.find((query) => query.sql.includes("insert into connections"));
  const stored = String(insert?.params?.[2]);
  expect(stored).not.toContain("테스트 워크스페이스");
  expect(JSON.parse(decryptToken(stored))).toEqual({
    teamId: "T_TEST",
    teamName: "테스트 워크스페이스",
    userId: "U_TEST",
    token: "fake-token",
  });
});
