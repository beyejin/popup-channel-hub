import { describe, expect, it } from "vitest";
import * as attachmentTools from "../app/inbox/attachments";
import { attachmentKind } from "../app/inbox/attachments";
import { contactMessages, defaultContacts } from "../lib/conversations";
import { email, identities as i, store } from "./fixtures/mvp";

describe("TC-S43 첨부 파일 이름 표시", () => {
  it("대화 메시지에 첨부 파일 이름을 넘긴다", () => {
    const data = store([
      email({
        id: "mail",
        conversationId: "t-a",
        sentAt: "2026-11-29T00:00:00Z",
        participants: [
          { identityId: i.gmailA.id, role: "sender" },
          { identityId: i.gmailMe.id, role: "to" },
        ],
        attachments: [{ name: "견적서.pdf" }, { name: "도면.PNG" }],
      }),
      email({
        id: "plain",
        conversationId: "t-a",
        sentAt: "2026-11-28T00:00:00Z",
        participants: [
          { identityId: i.gmailA.id, role: "sender" },
          { identityId: i.gmailMe.id, role: "to" },
        ],
      }),
    ]);

    const messages = contactMessages(data, defaultContacts(data), `contact:${i.gmailA.id}`);

    expect(messages.map((message) => message.attachmentNames)).toEqual([
      ["견적서.pdf", "도면.PNG"],
      [],
    ]);
  });

  it("확장자로 이미지·PDF·일반 파일을 구분한다", () => {
    expect(attachmentKind("도면.PNG")).toBe("image");
    expect(attachmentKind("현장.heic")).toBe("image");
    expect(attachmentKind("견적서.pdf")).toBe("pdf");
    expect(attachmentKind("README")).toBe("file");
    expect(attachmentKind(".png")).toBe("file");
  });

  it("Gmail의 PDF와 안전한 이미지에만 미리보기 주소를 만든다", () => {
    const previewUrl = (
      attachmentTools as unknown as {
        gmailAttachmentPreviewUrl?: (
          channel: string,
          messageId: string,
          index: number,
          name: string,
        ) => string | undefined;
      }
    ).gmailAttachmentPreviewUrl;

    expect(previewUrl?.("gmail", "message-1", 0, "견적서.pdf")).toBe(
      "/api/connections/gmail?messageId=message-1&index=0",
    );
    expect(previewUrl?.("gmail", "message-1", 1, "도면.PNG")).toBe(
      "/api/connections/gmail?messageId=message-1&index=1",
    );
    expect(previewUrl?.("gmail", "message-1", 2, "움직이는.svg")).toBeUndefined();
    expect(previewUrl?.("slack", "message-1", 0, "견적서.pdf")).toBeUndefined();
  });
});
