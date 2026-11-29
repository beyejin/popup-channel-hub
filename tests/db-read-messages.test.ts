import { expect, it, vi } from "vitest";
import { readMessageStore } from "../lib/db/read-messages";
import { contactMessages, defaultContacts } from "../lib/conversations";

it("TC-S05 TC-S06 사용자별 저장 메시지에서 참조인을 제외하고 다중 수신자에게 같은 메일을 보여 준다", async () => {
  const query = vi
    .fn<(_sql: string, _values: string[]) => Promise<{ rows: unknown[] }>>()
    .mockResolvedValueOnce({
      rows: [
        {
          id: "a",
          channel: "gmail",
          connection_id: "c",
          external_id: "a@example.com",
          display_name: "A",
        },
        {
          id: "b",
          channel: "gmail",
          connection_id: "c",
          external_id: "b@example.com",
          display_name: "B",
        },
        {
          id: "cc",
          channel: "gmail",
          connection_id: "c",
          external_id: "cc@example.com",
          display_name: "C",
        },
        {
          id: "me",
          channel: "gmail",
          connection_id: "c",
          external_id: "me@example.com",
          display_name: "나",
        },
      ],
    })
    .mockResolvedValueOnce({
      rows: [
        {
          id: "thread",
          channel: "gmail",
          connection_id: "c",
          external_id: "t",
          kind: "email_thread",
          title: null,
        },
      ],
    })
    .mockResolvedValueOnce({
      rows: [
        {
          id: "m",
          channel: "gmail",
          external_id: "m",
          conversation_id: "thread",
          source_thread_id: null,
          direction: "sent",
          subject: null,
          body_text: "안녕하세요",
          attachment_names: null,
          source_url: null,
          sent_at: new Date("2026-11-01T00:00:00Z"),
        },
      ],
    })
    .mockResolvedValueOnce({
      rows: [
        { message_id: "m", identity_id: "me", role: "sender" },
        { message_id: "m", identity_id: "a", role: "to" },
        { message_id: "m", identity_id: "b", role: "to" },
        { message_id: "m", identity_id: "cc", role: "cc" },
      ],
    });
  const result = await readMessageStore("user-a", { query });
  const contacts = defaultContacts(result);
  expect(contacts.map((contact) => contact.displayName).sort()).toEqual(["A", "B"]);
  expect(contactMessages(result, contacts, "contact:a")[0]).toMatchObject({
    id: "m",
    ccNames: ["C"],
  });
  expect(contactMessages(result, contacts, "contact:b")[0]?.id).toBe("m");
  expect(query.mock.calls.every(([, values]) => values[0] === "user-a")).toBe(true);
});
