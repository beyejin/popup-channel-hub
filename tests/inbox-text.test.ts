import { describe, expect, it } from "vitest";
import { PREVIEW_LINES, splitPreview, tidyEmailText, tidyPreview } from "../app/inbox/text";

describe("TC-S66 메일 본문 정리", () => {
  it("기호만 있는 구분선 줄을 뺀다", () => {
    expect(tidyEmailText("Vercel\n*********************\n새 로그인\n=======\n끝")).toBe(
      "Vercel\n새 로그인\n끝",
    );
  });

  it("긴 주소는 도메인만 남기고 짧은 주소와 일반 문장은 그대로 둔다", () => {
    const long = `https://e2.knock.app/t/${"a".repeat(60)}`;
    expect(tidyEmailText(`확인하세요 (${long}) 그리고 https://a.test/x`)).toBe(
      "확인하세요 ([링크: e2.knock.app]) 그리고 https://a.test/x",
    );
  });

  it("연속된 빈 줄을 하나로 줄이고 앞뒤 공백을 자른다", () => {
    expect(tidyEmailText("\n\n안녕  \n\n\n\n\n내용\n\n")).toBe("안녕\n\n내용");
  });

  it("목록 미리보기에서 기호 반복을 뺀다", () => {
    expect(tidyPreview("Vercel ************ New sign-in --- 확인")).toBe("Vercel New sign-in 확인");
  });

  it("긴 본문은 앞부분과 나머지로 나누고 짧은 본문은 나누지 않는다", () => {
    const long = Array.from({ length: 20 }, (_, i) => `줄${String(i)}`).join("\n");
    const split = splitPreview(long);
    expect(split.head.split("\n")).toHaveLength(PREVIEW_LINES);
    expect(split.rest?.split("\n")).toHaveLength(20 - PREVIEW_LINES);
    expect(splitPreview("짧은\n본문")).toEqual({ head: "짧은\n본문" });
  });
});
