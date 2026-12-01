import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { slackLinkPreviews } from "../lib/connections/slack/load";
import { MessageBody } from "../app/inbox/MessageBody";

describe("TC-S81 슬랙 링크 미리보기", () => {
  it("슬랙의 미리보기 정보만 안전한 링크로 전달한다", () => {
    expect(
      slackLinkPreviews([
        { title: "기획 문서", title_link: "https://example.com/doc", text: "설명" },
        { title: "위험", title_link: "javascript:alert(1)" },
        { text: "링크 없음" },
      ]),
    ).toEqual([{ url: "https://example.com/doc", title: "기획 문서", description: "설명" }]);
  });
  it("슬랙 형식 링크와 미리보기 카드를 렌더링한다", () => {
    const html = renderToStaticMarkup(
      <MessageBody
        bodyText="문서 <https://example.com/doc|열기>"
        showLinks={false}
        slackPreviews={[
          { url: "https://example.com/doc", title: "기획 문서", description: "설명" },
        ]}
      />,
    );
    expect(html).toContain('href="https://example.com/doc"');
    expect(html).toContain(">열기</a>");
    expect(html).toContain("기획 문서");
    expect(html).toContain("설명");
  });
});
