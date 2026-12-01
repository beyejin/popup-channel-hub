import { describe, expect, it } from "vitest";
import { decodeHtmlEntities, slackPlainText, stripCssRules } from "../lib/plain-text";
import { tidyEmailText, tidyPreview } from "../app/inbox/text";
import { listConversations } from "../lib/conversations";
import type { MessageStore } from "../lib/messages";

describe("TC-S84 메일·슬랙 본문 표기 정리", () => {
  it("본문 뒤에 붙은 CSS 규칙과 @media 묶음을 뺀다", () => {
    const body = [
      "새 로그인이 감지되었습니다.",
      "",
      "Copyright 2026 Example Inc. All rights reserved.",
      "",
      ":root { color-scheme: light dark; }",
      "",
      ".body { background-color: #ffffff; margin: 0; padding: 0; }",
      "p { color: #171717; font-family: -apple-system,'Segoe UI',sans-serif; }",
      ".footer-link { color: #7D7D7D !important; font-weight:",
      "400 !important; }",
      "@media (prefers-color-scheme: dark) {",
      ".body, .outer-table { background-color: #111111 !important; }",
      "}",
      "@media only screen and (max-width: 620px) {",
      ".outer-td { padding: 32px 16px !important; }",
      "}",
    ].join("\r\n");
    expect(stripCssRules(body).trim()).toBe(
      "새 로그인이 감지되었습니다.\n\nCopyright 2026 Example Inc. All rights reserved.",
    );
  });

  it("줄바꿈으로 여러 줄에 걸친 선택자와 다음 줄의 여는 괄호도 지운다", () => {
    const body = [
      "Covina, CA 91723",
      "",
      ".block-row.block-row--button_set-v1",
      ".block-button.block-button--solid { color: #fff; }",
      ".block-row.block-row--markdown-v1 .block-markdown > :first-child",
      "{ margin-top: 0; }",
      "@media (prefers-color-scheme: dark) {",
      ".block-row.block-row--button_set-v1",
      ".block-button { background-color: #EDEDED; }",
      'td[bgcolor="#000000"] a,',
      ".email-cta a { color: #0A0A0A !important; }",
      "}",
    ].join("\n");
    expect(stripCssRules(body).trim()).toBe("Covina, CA 91723");
  });

  it("메일 안의 코드 객체는 CSS로 보지 않는다", () => {
    const code = [
      "export function handler(ctx) {",
      "  on('request.start', async ($, e, next) => {",
      "    await $.event.set({",
      "      headers: { cache: 'auto' },",
      "    })",
      "  })",
      "  on('db.update', { mode: 'replace' }, ($, e, next) => {",
      "    const { row } = $.db.get(e)",
      "  })",
      "}",
    ].join("\n");
    expect(stripCssRules(code)).toBe(code);
  });

  it("CSS 선언이 아닌 중괄호 문장은 그대로 둔다", () => {
    const text = "템플릿 {이름} 님께\n코드: function a() { return 1; }\n{ 안내: 내일 회의; }";
    expect(stripCssRules(text)).toBe(text);
  });

  it("HTML 엔티티를 한 번만 푼다", () => {
    expect(decodeHtmlEntities("&quot;설정&quot; &amp; &lt;탭&gt; &#39;a&#x27; &nbsp;끝")).toBe(
      "\"설정\" & <탭> 'a'  끝",
    );
    expect(decodeHtmlEntities("&amp;quot; &unknown;")).toBe("&quot; &unknown;");
  });

  it("앞부분만 받아 닫히지 않은 마지막 규칙은 끝까지 지운다", () => {
    expect(stripCssRules("안내\n.a { color: red; }\n@media (x: 1) {\n.b { color:").trim()).toBe(
      "안내",
    );
  });

  it("메일 본문과 목록 미리보기에서 CSS와 엔티티를 정리한다", () => {
    const body = "&quot;설정&quot;에서 확인하세요\r\n\r\n.a { color: red; }";
    expect(tidyEmailText(body)).toBe('"설정"에서 확인하세요');
    const store: MessageStore = {
      identities: [{ id: "a", channel: "gmail", externalId: "a@example.com", displayName: "알림" }],
      conversations: [{ id: "t", channel: "gmail", externalId: "t", kind: "email_thread" }],
      messages: [
        {
          id: "m",
          channel: "gmail",
          externalId: "1",
          conversationId: "t",
          direction: "received",
          participants: [{ identityId: "a", role: "sender" }],
          bodyText: body,
          sentAt: "2026-12-01T00:00:00.000Z",
        },
      ],
    };
    const contacts = [{ id: "c", displayName: "알림", identityIds: ["a"] }];
    expect(tidyPreview(listConversations(store, contacts)[0]?.preview ?? "")).toBe(
      '"설정"에서 확인하세요',
    );
  });

  it("슬랙 특수 멘션·사용자·채널 표기를 읽을 수 있게 바꾼다", () => {
    const names = new Map([["U1", "한예진"]]);
    expect(
      slackPlainText(
        "<!channel> <!here> <!subteam^S1|@디자인팀> <@U1> <@U2|우진> <@U3> <#C1|공지> <#C2> &lt;b&gt; &amp;",
        (id) => names.get(id),
      ),
    ).toBe("@channel @here @디자인팀 @한예진 @우진 @멤버 #공지 #채널 <b> &");
    expect(slackPlainText("<!date^1392734382^{date}|2014-02-18> 마감")).toBe("2014-02-18 마감");
  });

  it("상대 목록 미리보기에 슬랙 표기 대신 읽을 수 있는 글을 보인다", () => {
    const store: MessageStore = {
      identities: [
        { id: "me", channel: "slack", connectionId: "s", externalId: "U0", displayName: "나" },
        { id: "u1", channel: "slack", connectionId: "s", externalId: "U1", displayName: "한예진" },
      ],
      conversations: [
        {
          id: "c",
          channel: "slack",
          connectionId: "s",
          externalId: "C1",
          kind: "channel",
          title: "공지",
        },
      ],
      messages: [
        {
          id: "m",
          channel: "slack",
          externalId: "1",
          conversationId: "c",
          direction: "received",
          participants: [{ identityId: "u1", role: "sender" }],
          bodyText: "<!channel> <@U1> 발표 안내 &amp; 순서",
          sentAt: "2026-12-01T00:00:00.000Z",
        },
      ],
    };
    expect(listConversations(store, [])[0]?.preview).toBe("@channel @한예진 발표 안내 & 순서");
  });
});
