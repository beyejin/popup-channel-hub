// 받은편지함의 시각 표시. 저장은 UTC, 화면은 한국 시간(PRD 가정 A-12). TC-S65.
// NOTE: 서버(Node)와 브라우저의 "오전/AM"·요일 표기가 달라 하이드레이션이 깨지므로 숫자만 꺼내 조립한다.

const koreanParts = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const WEEKDAYS = ["일요일", "월요일", "화요일", "수요일", "목요일", "금요일", "토요일"];
/** 같은 사람이 잇달아 보낸 메시지를 한 묶음으로 보는 최대 간격 */
const GROUP_GAP_MS = 10 * 60 * 1000;
const RECENT_DAYS = 7;

interface KoreanTime {
  year: number;
  month: number;
  day: number;
  hour: string;
  minute: string;
  /** 한국 날짜를 UTC 자정으로 옮긴 일 수. 날짜끼리 빼서 며칠 차이인지 센다 */
  dayNumber: number;
}

function koreanTime(value: string | number): KoreanTime {
  const parts = Object.fromEntries(
    koreanParts.formatToParts(new Date(value)).map((part) => [part.type, part.value]),
  );
  const year = Number(parts.year);
  const month = Number(parts.month);
  const day = Number(parts.day);
  return {
    year,
    month,
    day,
    hour: parts.hour,
    minute: parts.minute,
    dayNumber: Date.UTC(year, month - 1, day) / (24 * 60 * 60 * 1000),
  };
}

function two(value: number): string {
  return String(value).padStart(2, "0");
}

// 며칠 전인지에 따라 "오늘"·"어제"·요일을 고른다. 7일보다 전이면 undefined
function relativeDay(target: KoreanTime, today: KoreanTime): string | undefined {
  const daysAgo = today.dayNumber - target.dayNumber;
  if (daysAgo === 0) return "오늘";
  if (daysAgo === 1) return "어제";
  if (daysAgo > 1 && daysAgo < RECENT_DAYS) {
    return WEEKDAYS[new Date(target.dayNumber * 24 * 60 * 60 * 1000).getUTCDay()];
  }
  return undefined;
}

/**
 * 대화 안의 날짜 구분선 이름. `now`가 null이면(서버 렌더와 하이드레이션 중) 상대 표기 없이 연도까지 쓴다.
 */
export function dayLabel(sentAt: string, now: number | null = Date.now()): string {
  const target = koreanTime(sentAt);
  if (now === null) {
    return `${String(target.year)}년 ${String(target.month)}월 ${String(target.day)}일`;
  }
  const today = koreanTime(now);
  const relative = relativeDay(target, today);
  if (relative !== undefined) return relative;
  const date = `${String(target.month)}월 ${String(target.day)}일`;
  return target.year === today.year ? date : `${String(target.year)}년 ${date}`;
}

/** 상대 목록의 마지막 메시지 시각. `now`가 null이면 날짜만 쓴다 */
export function listTimeLabel(sentAt: string, now: number | null = Date.now()): string {
  const target = koreanTime(sentAt);
  if (now === null) return `${String(target.year)}. ${two(target.month)}. ${two(target.day)}.`;
  const today = koreanTime(now);
  const relative = relativeDay(target, today);
  if (relative === "오늘") return `${target.hour}:${target.minute}`;
  if (relative !== undefined) return relative;
  if (target.year === today.year) return `${String(target.month)}월 ${String(target.day)}일`;
  return `${String(target.year)}. ${two(target.month)}. ${two(target.day)}.`;
}

/** 말풍선 옆의 보낸 시각 */
export function messageTimeLabel(sentAt: string): string {
  const target = koreanTime(sentAt);
  return `${target.hour}:${target.minute}`;
}

/** 검색 결과처럼 날짜와 시각을 함께 보여 줄 때 */
export function fullTimeLabel(sentAt: string): string {
  const target = koreanTime(sentAt);
  return `${String(target.year)}. ${two(target.month)}. ${two(target.day)}. ${target.hour}:${target.minute}`;
}

interface TimelineMessage {
  id: string;
  senderLabel: string;
  sentAt: string;
}

export type TimelineItem<T extends TimelineMessage> =
  { type: "day"; key: string; label: string } | (T & { type: "message"; showTime: boolean });

/**
 * 최신순(위가 최신) 메시지 사이에 날짜 구분선을 넣는다. 같은 날 같은 사람이 10분 안에 잇달아 보낸
 * 메시지는 한 묶음으로 보고 가장 최근 말풍선에만 시각을 보인다.
 */
export function groupChatTimeline<T extends TimelineMessage>(
  messages: T[],
  now: number | null = Date.now(),
): TimelineItem<T>[] {
  const items: TimelineItem<T>[] = [];
  let previous: T | undefined;
  for (const message of messages) {
    const sameDay =
      previous !== undefined &&
      koreanTime(previous.sentAt).dayNumber === koreanTime(message.sentAt).dayNumber;
    if (!sameDay) {
      items.push({ type: "day", key: `day-${message.id}`, label: dayLabel(message.sentAt, now) });
    }
    const continues =
      sameDay &&
      previous?.senderLabel === message.senderLabel &&
      Date.parse(previous.sentAt) - Date.parse(message.sentAt) <= GROUP_GAP_MS;
    items.push({ ...message, type: "message", showTime: !continues });
    previous = message;
  }
  return items;
}

export type ChatItem<T extends TimelineMessage> =
  | { type: "day"; key: string; label: string }
  | (T & { type: "message"; showTime: boolean; showName: boolean });

/**
 * 화면용 채팅 순서로 바꾼다. 오래된 메시지가 위, 최신이 아래에 오고 날짜 구분선은 그날 메시지 앞에 둔다.
 * 묶음의 첫 말풍선에만 이름(`showName`), 마지막 말풍선에만 시각(`showTime`)을 보인다.
 */
export function toChatOrder<T extends TimelineMessage>(items: TimelineItem<T>[]): ChatItem<T>[] {
  const days: { day: { key: string; label: string }; messages: (T & { showTime: boolean })[] }[] =
    [];
  for (const item of items) {
    if (item.type === "day") days.push({ day: { key: item.key, label: item.label }, messages: [] });
    else days.at(-1)?.messages.push(item);
  }
  return days.reverse().flatMap(({ day, messages }) => {
    const ascending = messages.reverse();
    return [
      { type: "day" as const, ...day },
      ...ascending.map((message, index) => {
        const previous = ascending[index - 1];
        const showName =
          index === 0 ||
          previous.senderLabel !== message.senderLabel ||
          Date.parse(message.sentAt) - Date.parse(previous.sentAt) > GROUP_GAP_MS;
        return { ...message, type: "message" as const, showName };
      }),
    ];
  });
}
