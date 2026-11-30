import { describe, expect, it } from "vitest";
import { findLinks, MAX_LINK_CHIPS } from "../app/inbox/links";

describe("TC-S52 메일 링크 칩", () => {
  it("본문의 http·https 링크를 도메인과 경로로 나눈다", () => {
    expect(
      findLinks("도면은 https://www.example.com/files/plan?id=7 에 올렸습니다.\nhttp://a.test"),
    ).toEqual([
      { href: "https://www.example.com/files/plan?id=7", host: "example.com", path: "/files/plan" },
      { href: "http://a.test/", host: "a.test", path: "" },
    ]);
  });

  it("문장 끝 문장부호와 짝 없는 괄호는 링크에 넣지 않는다", () => {
    expect(
      findLinks("(참고: https://a.test/x). 그리고 https://b.test/y), https://w.test/A_(B)!").map(
        (link) => link.href,
      ),
    ).toEqual(["https://a.test/x", "https://b.test/y", "https://w.test/A_(B)"]);
  });

  it("꺾쇠로 감싼 링크와 같은 링크의 반복을 한 번만 보여 준다", () => {
    expect(findLinks("<https://a.test/x> 다시 https://a.test/x").map((link) => link.href)).toEqual([
      "https://a.test/x",
    ]);
  });

  it("도메인과 경로가 같아 보이는 링크는 첫 링크만 칩으로 만든다", () => {
    expect(
      findLinks(
        "https://www.a.test/plan?id=7 그리고 https://a.test/plan?id=8 , https://a.test/other",
      ).map((link) => link.href),
    ).toEqual(["https://www.a.test/plan?id=7", "https://a.test/other"]);
  });

  it("http·https가 아닌 주소는 칩으로 만들지 않는다", () => {
    expect(findLinks("javascript:alert(1) ftp://a.test/x mailto:a@b.test www.a.test")).toEqual([]);
  });

  it("사용자 이름이 들어간 링크는 실제로 접속할 도메인을 보여 준다", () => {
    expect(findLinks("https://bank.test@evil.test/login")).toEqual([
      { href: "https://bank.test@evil.test/login", host: "evil.test", path: "/login" },
    ]);
  });

  it("링크 바로 뒤에 붙은 한글은 링크에 넣지 않는다", () => {
    expect(findLinks("https://a.test/form에서 신청해 주세요").map((link) => link.href)).toEqual([
      "https://a.test/form",
    ]);
  });

  it(`칩은 ${String(MAX_LINK_CHIPS)}개까지만 만든다`, () => {
    const body = Array.from({ length: 8 }, (_, index) => `https://a.test/${String(index)}`).join(
      " ",
    );
    expect(findLinks(body)).toHaveLength(MAX_LINK_CHIPS);
  });

  it("링크가 없으면 빈 목록이다", () => {
    expect(findLinks("안녕하세요. 내일 뵙겠습니다.")).toEqual([]);
  });
});
