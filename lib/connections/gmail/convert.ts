import type { Identity, ImportBatch, Message, Participant } from "../../messages";
import type { GmailMessage, GmailPart } from "./api";

// Gmail 메시지를 공통 형식(ImportBatch)으로 바꾼다. 내부 ID는 연결·원본 ID로 만든 임시 값이고
// 저장소가 원본 ID 기준으로 기존 항목과 합친다.

interface Address {
  name?: string;
  email: string;
}

// "이름" <a@b>, 이름 <a@b>, a@b 형태를 읽는다. 따옴표 안의 쉼표는 구분자로 보지 않는다.
const ADDRESS = /(?:"([^"]*)"|([^",<>]*?))\s*<([^<>\s]+@[^<>\s]+)>|([^\s",<>]+@[^\s",<>]+)/g;

export function parseAddresses(value: string | undefined): Address[] {
  if (value === undefined) return [];
  return [...value.matchAll(ADDRESS)].map((match) => {
    // 맞지 않은 그룹은 undefined다. TS 타입은 string으로 잡아서 직접 넓힌다.
    const [, quoted, bare, angled, plain] = match as (string | undefined)[];
    const email = (angled ?? plain ?? "").toLowerCase();
    const name = (quoted ?? bare ?? "").trim();
    return name === "" ? { email } : { name, email };
  });
}

function header(part: GmailPart, name: string): string | undefined {
  return part.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value;
}

function allParts(part: GmailPart): GmailPart[] {
  return [part, ...(part.parts ?? []).flatMap(allParts)];
}

function decode(data: string): string {
  return Buffer.from(data, "base64url").toString("utf8");
}

export function bodyText(payload: GmailPart): string | undefined {
  const parts = allParts(payload).filter((p) => !p.filename);
  const plain = parts.find((p) => p.mimeType === "text/plain" && p.body?.data !== undefined);
  if (plain?.body?.data !== undefined) {
    const text = decode(plain.body.data);
    if (text.trim() !== "") return text;
  }
  const html = parts.find((p) => p.mimeType === "text/html" && p.body?.data !== undefined);
  if (html?.body?.data === undefined) return undefined;
  // 원문 우선이지만 HTML만 있는 메일은 태그를 걷어 글자만 남긴다.
  return decode(html.body.data)
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>|<\/p>|<\/div>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// Gmail이 광고·알림으로 분류한 메일. 받은 메일만 해당하며, 내가 보낸 메일은 분류하지 않는다.
const BULK_LABELS = new Set(["CATEGORY_PROMOTIONS", "CATEGORY_SOCIAL", "CATEGORY_UPDATES"]);

function isBulkMail(item: GmailMessage): boolean {
  return (
    (item.labelIds ?? []).some((label) => BULK_LABELS.has(label)) ||
    header(item.payload, "List-Unsubscribe") !== undefined
  );
}

export function toImportBatch(
  raw: GmailMessage[],
  options: { connectionId: string; myAddress: string },
): ImportBatch {
  const me = options.myAddress.toLowerCase();
  const identities = new Map<string, Identity>();
  const conversations = new Map<string, ImportBatch["conversations"][number]>();
  const identityId = (address: Address) => {
    const id = `gmail:${options.connectionId}:i:${address.email}`;
    const known = identities.get(id);
    if (known === undefined || (known.displayName === known.externalId && address.name)) {
      identities.set(id, {
        id,
        channel: "gmail",
        connectionId: options.connectionId,
        externalId: address.email,
        displayName: address.name ?? address.email,
      });
    }
    return id;
  };

  const messages = raw.map((item): Message => {
    const from = parseAddresses(header(item.payload, "From")).at(0);
    const participants: Participant[] = [];
    if (from) participants.push({ identityId: identityId(from), role: "sender" });
    for (const role of ["to", "cc", "bcc"] as const) {
      for (const address of parseAddresses(header(item.payload, role))) {
        participants.push({ identityId: identityId(address), role });
      }
    }

    const conversationId = `gmail:${options.connectionId}:t:${item.threadId}`;
    const subject = header(item.payload, "Subject");
    if (!conversations.has(conversationId)) {
      conversations.set(conversationId, {
        id: conversationId,
        channel: "gmail",
        connectionId: options.connectionId,
        externalId: item.threadId,
        kind: "email_thread",
        title: subject,
      });
    }

    const attachments = allParts(item.payload)
      .filter((p) => p.filename)
      .map((p) => ({ name: p.filename ?? "" }));

    const direction = from?.email === me ? "sent" : "received";
    return {
      id: `gmail:${options.connectionId}:m:${item.id}`,
      channel: "gmail",
      externalId: item.id,
      conversationId,
      sourceThreadId: item.threadId,
      direction,
      participants,
      subject,
      bodyText: bodyText(item.payload),
      attachments: attachments.length > 0 ? attachments : undefined,
      sourceUrl: `https://mail.google.com/mail/?authuser=${encodeURIComponent(me)}#all/${item.id}`,
      sentAt: new Date(Number(item.internalDate)).toISOString(),
      ...(direction === "received" && isBulkMail(item) && { isBulk: true }),
    };
  });

  return {
    identities: [...identities.values()],
    conversations: [...conversations.values()],
    messages,
  };
}
