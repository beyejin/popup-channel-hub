import { describe, expect, it } from "vitest";
import { dayLabel, groupChatTimeline, listTimeLabel, toChatOrder } from "../app/inbox/time";

// 기준 시각: 한국 시간 2026-11-30(월) 15:00
const NOW = Date.parse("2026-11-30T06:00:00Z");
const kst = (date: string, time = "10:00") => new Date(`${date}T${time}:00+09:00`).toISOString();

describe("TC-S65 날짜 구분선과 시각 묶기", () => {
  it("구분선은 오늘·어제·최근 7일 요일·그 전 날짜로, 해가 다르면 연도를 붙인다", () => {
    expect(dayLabel(kst("2026-11-30"), NOW)).toBe("오늘");
    expect(dayLabel(kst("2026-11-29", "23:59"), NOW)).toBe("어제");
    expect(dayLabel(kst("2026-11-26"), NOW)).toBe("목요일");
    expect(dayLabel(kst("2026-11-24"), NOW)).toBe("화요일");
    expect(dayLabel(kst("2026-11-23"), NOW)).toBe("11월 23일");
    expect(dayLabel(kst("2025-12-31"), NOW)).toBe("2025년 12월 31일");
  });

  it("현재 시각을 모르면(서버 렌더) 상대 표기 없이 날짜를 쓴다", () => {
    expect(dayLabel(kst("2026-11-30"), null)).toBe("2026년 11월 30일");
    expect(listTimeLabel(kst("2026-11-30"), null)).toBe("2026. 11. 30.");
  });

  it("한국 시간 자정 기준으로 날짜를 나눈다", () => {
    // UTC로는 11월 29일이지만 한국 시간으로는 11월 30일 오전 8시
    expect(dayLabel("2026-11-29T23:00:00Z", NOW)).toBe("오늘");
  });

  it("목록 시각은 오늘은 시각, 어제는 어제, 최근 7일은 요일, 그 전은 날짜", () => {
    expect(listTimeLabel(kst("2026-11-30", "09:05"), NOW)).toBe("09:05");
    expect(listTimeLabel(kst("2026-11-29"), NOW)).toBe("어제");
    expect(listTimeLabel(kst("2026-11-26"), NOW)).toBe("목요일");
    expect(listTimeLabel(kst("2026-11-20"), NOW)).toBe("11월 20일");
    expect(listTimeLabel(kst("2025-11-20"), NOW)).toBe("2025. 11. 20.");
  });

  it("최신순 대화에서 날짜가 바뀌면 구분선을 넣고, 같은 사람이 잇달아 보낸 메시지는 가장 최근 것에만 시각을 보인다", () => {
    // 최신순(위가 최신)
    const messages = [
      { id: "m5", senderLabel: "상대 A (Gmail)", sentAt: kst("2026-11-30", "10:09") },
      { id: "m4", senderLabel: "상대 A (Gmail)", sentAt: kst("2026-11-30", "10:05") },
      { id: "m3", senderLabel: "나", sentAt: kst("2026-11-30", "10:03") },
      { id: "m2", senderLabel: "상대 A (Gmail)", sentAt: kst("2026-11-30", "09:00") },
      { id: "m1", senderLabel: "상대 A (Gmail)", sentAt: kst("2026-11-26", "08:58") },
    ];

    const timeline = groupChatTimeline(messages, NOW);

    expect(timeline.map((item) => (item.type === "day" ? `[${item.label}]` : item.id))).toEqual([
      "[오늘]",
      "m5",
      "m4",
      "m3",
      "m2",
      "[목요일]",
      "m1",
    ]);
    const shown = timeline.flatMap((item) =>
      item.type === "message" && item.showTime ? [item.id] : [],
    );
    // m4는 m5와 4분 차이라 묶이고, m2는 m3과 보낸 사람이 달라 따로, m1은 날짜가 달라 따로
    expect(shown).toEqual(["m5", "m3", "m2", "m1"]);
  });

  it("같은 사람이라도 10분보다 벌어지면 따로 시각을 보인다", () => {
    const messages = [
      { id: "b", senderLabel: "나", sentAt: kst("2026-11-30", "10:20") },
      { id: "a", senderLabel: "나", sentAt: kst("2026-11-30", "10:09") },
    ];

    const shown = groupChatTimeline(messages, NOW).flatMap((item) =>
      item.type === "message" && item.showTime ? [item.id] : [],
    );
    expect(shown).toEqual(["b", "a"]);
  });
});

describe("TC-S65 채팅 순서", () => {
  const msg = (id: string, sender: string, sentAt: string) => ({ id, senderLabel: sender, sentAt });

  it("오래된 메시지가 위, 날짜 구분선은 그날 메시지 앞에 둔다", () => {
    const newestFirst = [
      msg("c", "B", "2026-11-30T03:00:00Z"),
      msg("b", "A", "2026-11-29T03:05:00Z"),
      msg("a", "A", "2026-11-29T03:00:00Z"),
    ];
    const kinds = toChatOrder(groupChatTimeline(newestFirst, NOW)).map((item) =>
      item.type === "day" ? "day" : item.id,
    );
    expect(kinds).toEqual(["day", "a", "b", "day", "c"]);
  });

  it("묶음의 첫 말풍선에만 이름, 마지막 말풍선에만 시각을 보인다", () => {
    const newestFirst = [
      msg("c", "A", "2026-11-30T03:20:00Z"),
      msg("b", "A", "2026-11-30T03:05:00Z"),
      msg("a", "A", "2026-11-30T03:00:00Z"),
    ];
    const rows = toChatOrder(groupChatTimeline(newestFirst, NOW)).flatMap((item) =>
      item.type === "message" ? [[item.id, item.showName, item.showTime]] : [],
    );
    // a·b는 5분 간격이라 한 묶음, c는 15분 뒤라 새 묶음
    expect(rows).toEqual([
      ["a", true, false],
      ["b", false, true],
      ["c", true, true],
    ]);
  });
});
