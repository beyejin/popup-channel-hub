import { describe, expect, it } from "vitest";
import { defaultContacts } from "../lib/conversations";
import { parseSearchQuery, searchMessages } from "../lib/search";
import { conversation, email, identities as i, slack, store } from "./fixtures/mvp";

const sender = (identityId: string) => ({ identityId, role: "sender" as const });
const to = (identityId: string) => ({ identityId, role: "to" as const });

const data = store(
  [
    email({
      id: "price",
      conversationId: "t-a",
      sentAt: "2026-11-28T00:00:00Z",
      subject: "견적 문의",
      bodyText: "단가 조정 가능할까요?",
      participants: [sender(i.gmailA.id), to(i.gmailMe.id)],
    }),
    email({
      id: "popup",
      conversationId: "t-b",
      sentAt: "2026-11-30T00:00:00Z",
      subject: "POPUP 일정",
      bodyText: "설치는 금요일입니다.",
      participants: [sender(i.gmailB.id), to(i.gmailMe.id)],
    }),
    slack({
      id: "channel",
      conversationId: "ch-popup",
      sentAt: "2026-11-29T00:00:00Z",
      bodyText: "popup 가벽 도면 공유합니다",
      participants: [sender(i.slackD.id)],
    }),
  ],
  [{ ...conversation("ch-popup", "channel", "slack"), title: "#popup" }],
);
const contacts = defaultContacts(data);

function search(raw: string) {
  const parsed = parseSearchQuery(raw);
  if (!parsed.ok) throw new Error(parsed.reason);
  return searchMessages(data, contacts, parsed.query);
}

describe("검색어 검사", () => {
  it("TC-F01 공백만 있는 검색어는 검색하지 않는다", () => {
    expect(parseSearchQuery("  ")).toEqual({ ok: false, reason: "empty" });
  });

  it("검색어는 앞뒤 공백을 지우고 100자까지 받는다", () => {
    expect(parseSearchQuery(" 단가 ")).toEqual({ ok: true, query: "단가" });
    expect(parseSearchQuery("가".repeat(100)).ok).toBe(true);
    expect(parseSearchQuery("가".repeat(101))).toEqual({ ok: false, reason: "too_long" });
  });
});

describe("검색", () => {
  it("TC-S12 본문 부분 일치로 찾는다", () => {
    expect(search(" 단가 ").map((result) => result.messageId)).toEqual(["price"]);
  });

  it("TC-F02 결과가 없으면 빈 배열이다", () => {
    expect(search("없는검색어")).toEqual([]);
  });

  it("영문 대소문자를 구분하지 않고 최신순으로 돌려준다", () => {
    expect(search("Popup").map((result) => result.messageId)).toEqual(["popup", "channel"]);
  });

  it("메일 제목과 상대 이름으로도 찾는다", () => {
    expect(search("견적").map((result) => result.messageId)).toEqual(["price"]);
    expect(search("가나 스튜디오").map((result) => result.messageId)).toEqual(["price"]);
  });

  it("TC-S13 결과마다 이동할 상대나 대화방을 알려 준다", () => {
    expect(search("단가")[0]?.locations).toEqual([
      { kind: "contact", id: `contact:${i.gmailA.id}` },
    ]);
    expect(search("도면")[0]?.locations).toEqual([{ kind: "room", id: "ch-popup" }]);
  });
});

describe("TC-S12 본문을 일부만 가진 메일 검색", () => {
  it("서버가 전체 본문에서 찾은 메일은 화면의 본문에 글자가 없어도 결과에 넣는다", () => {
    const truncated = store(
      [
        email({
          id: "long",
          conversationId: "t-a",
          sentAt: "2026-11-28T00:00:00Z",
          subject: "긴 메일",
          bodyText: "앞부분만 남은 본문",
          participants: [sender(i.gmailA.id), to(i.gmailMe.id)],
        }),
      ],
      [],
    );
    const people = defaultContacts(truncated);

    expect(searchMessages(truncated, people, "뒤쪽 단어")).toEqual([]);
    expect(
      searchMessages(truncated, people, "뒤쪽 단어", new Set(["long"])).map((r) => r.messageId),
    ).toEqual(["long"]);
  });
});
