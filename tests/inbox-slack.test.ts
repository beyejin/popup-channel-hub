import { afterEach, describe, expect, it, vi } from "vitest";
import {
  addNewContacts,
  failureReasonFromResponse,
  failureReasonOf,
  isSlackConnected,
  slackStatusText,
  saveSlackContactLinks,
  restoreSlackContactLinks,
  migrateSlackContactLinks,
} from "../app/inbox/slack";
import { defaultContacts, mergeContacts } from "../lib/conversations";
import { mergeImport } from "../lib/messages";
import { conversation, email, identities as i, slack, store } from "./fixtures/mvp";

const sender = (identityId: string) => ({ identityId, role: "sender" as const });
const to = (identityId: string) => ({ identityId, role: "to" as const });

it("TC-S83 기존 탭 연결을 브라우저 저장소로 옮기고 새 탭에서 복원한다", () => {
  const makeStorage = () => {
    const map = new Map<string, string>();
    return {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => void map.set(key, value),
      removeItem: (key: string) => void map.delete(key),
    };
  };
  const oldTab = makeStorage();
  const browser = makeStorage();
  const gmail = { id: "a", displayName: "상대", identityIds: ["gmail-a"] };
  const slack = { id: "s", displayName: "상대", identityIds: ["slack:T:user:A"] };
  saveSlackContactLinks(oldTab, "user-a", mergeContacts([gmail, slack], "a", "s"));
  migrateSlackContactLinks(browser, oldTab, "user-a");
  expect(restoreSlackContactLinks(browser, "user-a", [gmail, slack])).toEqual([
    { ...gmail, identityIds: ["gmail-a", "slack:T:user:A"] },
  ]);
  saveSlackContactLinks(browser, "user-a", [gmail, slack]);
  migrateSlackContactLinks(browser, oldTab, "user-a");
  expect(restoreSlackContactLinks(browser, "user-a", [gmail, slack])).toEqual([gmail, slack]);
});

it("TC-S83 Slack과 Gmail을 합친 뒤 재조회해도 같은 상대에 표시하고 분리하면 복원하지 않는다", () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  };
  const gmail = { id: "gmail-contact", displayName: "상대", identityIds: ["gmail-identity"] };
  const slackContact = {
    id: "contact:slack:T:user:U",
    displayName: "상대",
    identityIds: ["slack:T:user:U"],
  };
  const merged = mergeContacts([gmail, slackContact], gmail.id, slackContact.id);
  saveSlackContactLinks(storage, "user-a", merged);
  expect(restoreSlackContactLinks(storage, "user-a", [gmail, slackContact])).toEqual(merged);
  expect(restoreSlackContactLinks(storage, "user-b", [gmail, slackContact])).toEqual([
    gmail,
    slackContact,
  ]);
  saveSlackContactLinks(storage, "user-a", [gmail, slackContact]);
  expect(restoreSlackContactLinks(storage, "user-a", [gmail, slackContact])).toEqual([
    gmail,
    slackContact,
  ]);
});

it("TC-S83 아직 불러오지 않은 Slack 연결은 다른 상대를 변경해도 보존한다", () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  };
  const first = { id: "a", displayName: "A", identityIds: ["gmail-a", "slack:T:user:A"] };
  const second = { id: "b", displayName: "B", identityIds: ["gmail-b", "slack:T:user:B"] };
  saveSlackContactLinks(storage, "user-a", [first, second]);
  saveSlackContactLinks(
    storage,
    "user-a",
    [{ ...first, identityIds: ["gmail-a"] }, second],
    second.identityIds,
  );
  expect(
    restoreSlackContactLinks(storage, "user-a", [
      { ...first, identityIds: ["gmail-a"] },
      { id: "sa", displayName: "A", identityIds: ["slack:T:user:A"] },
      { ...second, identityIds: ["gmail-b"] },
      { id: "sb", displayName: "B", identityIds: ["slack:T:user:B"] },
    ]),
  ).toEqual([first, second]);
});

afterEach(() => vi.unstubAllGlobals());

describe("TC-F21 슬랙 연결 상태 조회", () => {
  it("미연결 응답만 미연결로 판단한다", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json({ connected: false }))
        .mockResolvedValueOnce(Response.json({ connected: true })),
    );
    expect(await isSlackConnected()).toBe(false);
    expect(await isSlackConnected()).toBe(true);
  });

  it("로그인 만료는 재연결, 서버 오류와 잘못된 응답은 재시도로 구분한다", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(new Response(null, { status: 500 }))
      .mockResolvedValueOnce(Response.json({}))
      .mockRejectedValueOnce(new TypeError("network"));
    vi.stubGlobal("fetch", fetchMock);
    await expect(isSlackConnected().catch(failureReasonOf)).resolves.toBe("reconnect");
    await expect(isSlackConnected().catch(failureReasonOf)).resolves.toBe("retry");
    await expect(isSlackConnected().catch(failureReasonOf)).resolves.toBe("retry");
    await expect(isSlackConnected().catch(failureReasonOf)).resolves.toBe("retry");
  });
});

describe("받은편지함에 슬랙 불러온 결과 더하기", () => {
  it("TC-S22 슬랙을 불러와도 사용자가 합친 상대는 유지하고 새 상대만 더한다", () => {
    const before = store(
      [
        email({
          id: "mail",
          conversationId: "t-a",
          sentAt: "2026-11-29T00:00:00Z",
          participants: [sender(i.gmailA.id), to(i.gmailMe.id)],
        }),
        slack({
          id: "dm-a1",
          conversationId: "dm-a",
          sentAt: "2026-11-29T01:00:00Z",
          participants: [sender(i.slackA.id)],
        }),
      ],
      [conversation("t-a", "email_thread", "gmail"), conversation("dm-a", "direct", "slack")],
    );
    const merged = mergeContacts(
      defaultContacts(before),
      `contact:${i.gmailA.id}`,
      `contact:${i.slackA.id}`,
    );

    const after = mergeImport(before, {
      identities: [],
      conversations: [conversation("dm-d", "direct", "slack")],
      messages: [
        slack({
          id: "dm-d1",
          conversationId: "dm-d",
          sentAt: "2026-11-30T00:00:00Z",
          participants: [sender(i.slackD.id)],
        }),
      ],
    });
    const contacts = addNewContacts(merged, after);

    expect(contacts.map((contact) => contact.identityIds)).toEqual([
      [i.gmailA.id, i.slackA.id],
      [i.slackD.id],
    ]);
    expect(addNewContacts(contacts, after)).toBe(contacts);
  });
});

describe("받은편지함 슬랙 불러오기 실패 안내", () => {
  it("TC-F21 재연결이 필요한 실패와 다시 시도할 실패를 다른 문구로 보여 준다", () => {
    expect(failureReasonFromResponse(502, { reason: "reconnect" })).toBe("reconnect");
    expect(failureReasonFromResponse(404, { error: "슬랙이 연결되지 않았습니다." })).toBe(
      "reconnect",
    );
    expect(failureReasonFromResponse(502, { reason: "retry" })).toBe("retry");
    expect(failureReasonFromResponse(500, undefined)).toBe("retry");
    expect(failureReasonOf(new TypeError("Failed to fetch"))).toBe("retry");
    expect(slackStatusText({ status: "failed", reason: "reconnect" })).toContain("다시 연결");
    expect(slackStatusText({ status: "failed", reason: "retry" })).toContain("다시 시도");
  });
});
