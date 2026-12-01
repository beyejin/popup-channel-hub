import { describe, expect, it } from "vitest";
import { suggestPeople } from "../app/inbox/person-suggestions";
import type { Contact } from "../lib/conversations";
import type { Identity } from "../lib/messages";

const identities: Identity[] = [
  { id: "g", channel: "gmail", externalId: "one@example.com", displayName: "엄태웅/관광경영학과" },
  { id: "s", channel: "slack", externalId: "U1", displayName: "엄태웅/GCS9기" },
  { id: "k", channel: "kakao", externalId: "k1", displayName: "엄태웅" },
  { id: "i", channel: "instagram", externalId: "i1", displayName: "엄태웅" },
  { id: "other", channel: "slack", externalId: "U2", displayName: "엄태영" },
  { id: "same", channel: "gmail", externalId: "same@example.com", displayName: "엄태웅" },
];
const contacts: Contact[] = identities.map((item) => ({
  id: item.id,
  displayName: item.displayName,
  identityIds: [item.id],
}));

describe("TC-S89 여러 채널 같은 사람 후보", () => {
  it("학과나 기수 표기를 제외한 이름으로 다른 채널 상대만 제안한다", () => {
    const results = suggestPeople(contacts, identities, "g", ["s", "k", "i", "other", "same"]);
    expect(results.map((item) => item.id)).toEqual(["s", "k", "i"]);
    expect(results[0].reason).toBe("이름이 비슷해요");
  });
  it("이미 연결된 신원이나 허용되지 않은 상대는 추천하지 않는다", () => {
    const merged = [{ ...contacts[0], identityIds: ["g", "s"] }, ...contacts.slice(2)];
    expect(suggestPeople(merged, identities, "g", ["s", "other"])).toEqual([]);
  });
  it("빈 이름이나 한 글자 이름만으로 추천하지 않는다", () => {
    const short = identities.map((identity) => ({ ...identity, displayName: "김" }));
    expect(suggestPeople(contacts, short, "g", ["s"])).toEqual([]);
  });
});
