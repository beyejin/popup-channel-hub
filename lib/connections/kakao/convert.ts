// KakaoTalk 접근성 행을 공통 메시지 형식으로 바꾼다. 읽은 결과는 서버에 저장하지 않는다(ADR 0019).
// 접근성 트리는 발신자·시각·방향을 이름 있는 필드로 주지 않아 행의 텍스트 순서와 말풍선 위치로 추정한다.
// 이 추정은 가짜 데이터로만 확인했고 실제 KakaoTalk 행 구조 검증은 TC-S55·S71에 남아 있다.
import type { Conversation, Identity, ImportBatch, Message } from "../../messages";
import type { KakaoRawRead } from "./protocol";

export interface KakaoLoadResult {
  batch: ImportBatch;
  /** 날짜나 시각을 알 수 없어 넣지 못한 메시지 수 */
  skipped: number;
  /** 화면에 날짜 구분선이 없어 오늘 날짜로 추정했는지 */
  assumedToday?: boolean;
}

const CONNECTION_ID = "kakao:local";
const ME_ID = `${CONNECTION_ID}:me`;
const DATE_PATTERN = /^(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일/;
const TIME_PATTERN = /^(오전|오후)\s*(\d{1,2}):(\d{2})$/;
/** 왼쪽 여백과 오른쪽 여백의 차이가 이보다 작으면 방향을 정하지 않는다(px) */
const DIRECTION_TOLERANCE = 24;
const UNKNOWN_SENDER_NAME = "발신자 미확인";

type Direction = Message["direction"];

export interface Draft {
  date?: string;
  minutes?: number;
  senderName?: string;
  body: string;
  direction: Direction;
}

function parseDate(text: string): string | undefined {
  const match = DATE_PATTERN.exec(text);
  if (!match) return undefined;
  const [, year = "", month = "", day = ""] = match;
  const monthNumber = Number(month);
  const dayNumber = Number(day);
  if (monthNumber < 1 || monthNumber > 12 || dayNumber < 1 || dayNumber > 31) return undefined;
  return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}

function parseMinutes(text: string): number | undefined {
  const match = TIME_PATTERN.exec(text);
  if (!match) return undefined;
  const [, meridiem = "", hourText = "", minuteText = ""] = match;
  const hour = Number(hourText);
  const minute = Number(minuteText);
  if (hour < 1 || hour > 12 || minute > 59) return undefined;
  const hour24 = (hour % 12) + (meridiem === "오후" ? 12 : 0);
  return hour24 * 60 + minute;
}

function directionOf(row: { x?: number; width?: number }, areaWidth?: number): Direction {
  if (row.x === undefined || row.width === undefined || areaWidth === undefined) return "unknown";
  const leftGap = row.x;
  const rightGap = areaWidth - (row.x + row.width);
  if (Math.abs(leftGap - rightGap) < DIRECTION_TOLERANCE) return "unknown";
  return leftGap > rightGap ? "sent" : "received";
}

// 같은 메시지를 다시 읽어도 같은 ID가 나오도록 값으로 만든 짧은 해시(FNV-1a)를 쓴다.
function hash(text: string): string {
  let value = 0x811c9dc5;
  for (const char of text) {
    value ^= char.codePointAt(0) ?? 0;
    value = Math.imul(value, 0x01000193) >>> 0;
  }
  return value.toString(16).padStart(8, "0");
}

function toDrafts(read: KakaoRawRead): Draft[] {
  const drafts: Draft[] = [];
  let date: string | undefined;
  for (const row of read.rows) {
    const texts = row.texts.map((text) => text.trim()).filter((text) => text !== "");
    const first = texts.at(0);
    if (texts.length === 1 && first !== undefined) {
      const separator = parseDate(first);
      if (separator !== undefined) {
        date = separator;
        continue;
      }
    }
    const timeIndex = texts.findIndex((text) => parseMinutes(text) !== undefined);
    const minutes = timeIndex >= 0 ? parseMinutes(texts[timeIndex] ?? "") : undefined;
    const rest = texts.filter((_, index) => index !== timeIndex);
    const firstText = rest.at(0);
    const others = rest.slice(1);
    if (firstText === undefined) continue;
    const hasSender = rest.length >= 2;
    drafts.push({
      ...(date !== undefined ? { date } : {}),
      ...(minutes !== undefined ? { minutes } : {}),
      ...(hasSender ? { senderName: firstText } : {}),
      body: hasSender ? others.join("\n") : firstText,
      direction: directionOf(row, read.areaWidth),
    });
  }
  return drafts;
}

// 같은 분에 보낸 말풍선은 마지막 것에만 시각이 보이므로, 시각이 없는 행은 같은 날 같은 방향의 다음 시각을 쓴다.
function fillMinutes(drafts: Draft[]): void {
  const next = new Map<Direction, { date?: string; minutes: number }>();
  for (const draft of drafts.toReversed()) {
    if (draft.minutes === undefined) {
      const candidate = next.get(draft.direction);
      if (candidate && candidate.date === draft.date) draft.minutes = candidate.minutes;
    }
    if (draft.minutes !== undefined) {
      next.set(draft.direction, {
        ...(draft.date !== undefined ? { date: draft.date } : {}),
        minutes: draft.minutes,
      });
    }
  }
}

function sentAtOf(date: string, minutes: number, order: number): string {
  const hour = String(Math.floor(minutes / 60)).padStart(2, "0");
  const minute = String(minutes % 60).padStart(2, "0");
  // 초가 보이지 않아 같은 분의 메시지는 화면 순서를 밀리초로 남긴다.
  const millis = String(Math.min(order, 999)).padStart(3, "0");
  return `${date}T${hour}:${minute}:00.${millis}+09:00`;
}

const seoulDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" });

/**
 * 화면에 날짜 구분선이 하나도 없으면(그날 대화만 보이는 경우) 보이는 메시지를 모두 오늘 것으로 본다.
 * 구분선이 하나라도 있으면 그 앞 메시지의 날짜는 알 수 없으므로 추정하지 않는다.
 */
export function convertKakaoRead(read: KakaoRawRead, now: Date = new Date()): KakaoLoadResult {
  const drafts = toDrafts(read);
  const assumedToday = drafts.length > 0 && drafts.every((draft) => draft.date === undefined);
  if (assumedToday) {
    const today = seoulDate.format(now);
    for (const draft of drafts) draft.date = today;
  }
  fillMinutes(drafts);
  return { ...convertDrafts(drafts, read.roomTitle), ...(assumedToday ? { assumedToday } : {}) };
}

/** 이미 날짜·시각·방향이 정해진 메시지 초안을 공통 형식으로 바꾼다. 접근성 읽기와 내보내기 파일이 함께 쓴다. */
export function convertDrafts(drafts: Draft[], roomTitle: string): KakaoLoadResult {
  // 받은 쪽 이름이 방 이름과 다른 사람이 보이면 단체 대화로 본다. 1:1은 상대 이름이 말풍선에 나오지 않는다.
  const receivedNames = new Set(
    drafts.flatMap((draft) =>
      draft.direction !== "sent" && draft.senderName !== undefined ? [draft.senderName] : [],
    ),
  );
  const isGroup =
    receivedNames.size > 1 || (receivedNames.size === 1 && !receivedNames.has(roomTitle));

  const conversationId = `${CONNECTION_ID}:conv:${roomTitle}`;
  const identities = new Map<string, Identity>();
  const addIdentity = (id: string, displayName: string, externalId: string): string => {
    if (!identities.has(id)) {
      identities.set(id, {
        id,
        channel: "kakao",
        connectionId: CONNECTION_ID,
        externalId,
        displayName,
      });
    }
    return id;
  };
  const personId = (name: string) => addIdentity(`${CONNECTION_ID}:user:${name}`, name, name);
  const unknownId = () =>
    addIdentity(
      `${CONNECTION_ID}:unknown:${roomTitle}`,
      UNKNOWN_SENDER_NAME,
      `unknown:${roomTitle}`,
    );

  const messages: Message[] = [];
  const seen = new Map<string, number>();
  const minuteOrder = new Map<string, number>();
  let skipped = 0;
  let lastReceivedName: string | undefined;
  for (const draft of drafts) {
    if (draft.date === undefined || draft.minutes === undefined) {
      skipped += 1;
      continue;
    }
    let senderId: string;
    if (draft.direction === "sent") {
      senderId = addIdentity(ME_ID, "나", "me");
    } else {
      const name =
        draft.senderName ?? (draft.direction === "received" ? lastReceivedName : undefined);
      if (draft.direction === "received" && draft.senderName !== undefined) {
        lastReceivedName = draft.senderName;
      }
      if (name !== undefined) senderId = personId(name);
      else if (draft.direction === "received" && !isGroup) senderId = personId(roomTitle);
      else senderId = unknownId();
    }

    const minuteKey = `${draft.date}T${String(draft.minutes)}`;
    const order = minuteOrder.get(minuteKey) ?? 0;
    minuteOrder.set(minuteKey, order + 1);
    const sentAt = sentAtOf(draft.date, draft.minutes, order);
    const key = hash(`${draft.date}|${String(draft.minutes)}|${senderId}|${draft.body}`);
    const occurrence = seen.get(key) ?? 0;
    seen.set(key, occurrence + 1);
    const externalId = `${key}-${String(occurrence)}`;
    messages.push({
      id: `${conversationId}:${externalId}`,
      channel: "kakao",
      externalId,
      conversationId,
      direction: draft.direction,
      participants: [{ identityId: senderId, role: "sender" }],
      bodyText: draft.body,
      sentAt,
    });
  }

  const memberIdentityIds = [...identities.keys()].filter(
    (id) => id !== `${CONNECTION_ID}:unknown:${roomTitle}`,
  );
  const conversations: Conversation[] =
    messages.length > 0
      ? [
          {
            id: conversationId,
            channel: "kakao",
            connectionId: CONNECTION_ID,
            externalId: roomTitle,
            kind: isGroup ? "group" : "direct",
            title: roomTitle,
            memberIdentityIds,
          },
        ]
      : [];
  return {
    batch: {
      identities: messages.length > 0 ? [...identities.values()] : [],
      conversations,
      messages,
    },
    skipped,
  };
}
