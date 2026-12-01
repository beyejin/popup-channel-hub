import { expect, it } from "vitest";
import { MANUAL_REFRESH_TARGETS, needsFullReload, recentSlackTargets } from "../app/inbox/slack";
import { SLACK_REFRESH_WINDOW_SECONDS } from "../lib/connections/slack";
import { conversation, email, slack, store } from "./fixtures/mvp";

const room = (channel: string) => ({
  ...conversation(`slack:T1:conv:${channel}`, "channel", "slack"),
  externalId: channel,
});

it("TC-S80 수동 새로고침은 최근 메시지가 온 슬랙 대화방부터 최대 10개만 고른다", () => {
  const rooms = Array.from({ length: 12 }, (_, index) =>
    room(`C${String(index).padStart(3, "0")}`),
  );
  const messages = rooms.map((item, index) =>
    slack({
      id: `m${String(index)}`,
      conversationId: item.id,
      sentAt: `2026-12-01T${String(index + 1).padStart(2, "0")}:00:00+09:00`,
    }),
  );
  const mail = email({ id: "g1", conversationId: "gmail:1", sentAt: "2026-12-01T23:00:00+09:00" });
  const targets = recentSlackTargets(
    store([...messages, mail], [...rooms, conversation("gmail:1", "email_thread", "gmail")]),
  );

  expect(MANUAL_REFRESH_TARGETS).toBe(10);
  expect(targets).toHaveLength(10);
  // 가장 최근(C011)부터, 오래된 두 방(C000·C001)과 Gmail은 빠진다.
  expect(targets[0]).toEqual({ channel: "C011" });
  expect(targets.map((target) => target.channel)).not.toContain("C000");
  expect(targets.map((target) => target.channel)).not.toContain("C001");
});

it("TC-S80 채널 ID 형식이 아닌 대화방과 메시지가 없는 대화방은 고르지 않는다", () => {
  const ok = room("D123");
  const bad = { ...room("D999"), externalId: "not-a-channel" };
  const empty = room("C777");
  const targets = recentSlackTargets(
    store(
      [
        slack({ id: "a", conversationId: ok.id, sentAt: "2026-12-01T10:00:00+09:00" }),
        slack({ id: "b", conversationId: bad.id, sentAt: "2026-12-01T11:00:00+09:00" }),
      ],
      [ok, bad, empty],
    ),
  );
  expect(targets).toEqual([{ channel: "D123" }]);
});

it("TC-S80 마지막으로 불러온 지 재조회 창(30분)에 가까우면 전체를 다시 불러온다", () => {
  const loadedAt = Date.parse("2026-12-01T10:00:00+09:00");
  const windowMs = SLACK_REFRESH_WINDOW_SECONDS * 1000;
  expect(needsFullReload(loadedAt, loadedAt + 10 * 60 * 1000)).toBe(false);
  expect(needsFullReload(loadedAt, loadedAt + windowMs - 5 * 60 * 1000 + 1)).toBe(true);
  expect(needsFullReload(undefined, loadedAt)).toBe(true);
});
