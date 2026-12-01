import { describe, expect, it } from "vitest";
import { recentPeople } from "../app/inbox/recent-people";

const items = [
  {
    id: "recent",
    kind: "contact" as const,
    preview: "",
    title: "김서연",
    lastMessageAt: "2026-12-02T00:00:00Z",
    channels: ["slack" as const],
  },
  {
    id: "room",
    kind: "room" as const,
    preview: "",
    title: "팀 채널",
    lastMessageAt: "2026-12-01T00:00:00Z",
    channels: ["slack" as const],
  },
  {
    id: "older",
    kind: "contact" as const,
    preview: "",
    title: "박지훈",
    lastMessageAt: "2026-11-01T00:00:00Z",
    channels: ["gmail" as const],
  },
];

describe("TC-S85 최근 대화 상대 추천", () => {
  it("연결 가능한 상대만 최근 대화순으로 보여 주고 검색어를 적용한다", () => {
    expect(
      recentPeople([...items].reverse(), ["older", "recent"], "").map((item) => item.id),
    ).toEqual(["recent", "older"]);
    expect(recentPeople(items, ["older", "recent"], "지훈").map((item) => item.id)).toEqual([
      "older",
    ]);
    expect(recentPeople(items, ["older"], "").map((item) => item.id)).toEqual(["older"]);
  });
});
