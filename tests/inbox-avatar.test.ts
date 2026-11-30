import { describe, expect, it } from "vitest";
import { avatarInitial, safeAvatarUrl } from "../app/inbox/avatar-url";

describe("TC-S63 프로필 사진 주소", () => {
  it("https 주소만 쓰고 그 밖의 주소는 버린다", () => {
    expect(safeAvatarUrl("https://avatars.slack-edge.com/a/b_72.png")).toBe(
      "https://avatars.slack-edge.com/a/b_72.png",
    );
    expect(safeAvatarUrl("http://example.com/a.png")).toBeUndefined();
    expect(safeAvatarUrl("javascript:alert(1)")).toBeUndefined();
    expect(safeAvatarUrl("data:image/png;base64,AAAA")).toBeUndefined();
    expect(safeAvatarUrl("https://user:pw@example.com/a.png")).toBeUndefined();
    expect(safeAvatarUrl("not a url")).toBeUndefined();
    expect(safeAvatarUrl(undefined)).toBeUndefined();
  });

  it("사진이 없을 때 이름의 첫 글자를 쓴다", () => {
    expect(avatarInitial("#팝업-설치")).toBe("팝");
    expect(avatarInitial("가나 PM")).toBe("가");
    expect(avatarInitial("😀 지수")).toBe("😀");
    expect(avatarInitial("")).toBe("·");
  });
});
