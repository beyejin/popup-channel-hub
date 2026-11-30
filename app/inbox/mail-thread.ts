// Gmail 메일을 스레드 단위로 묶는다. 채팅 말풍선 대신 스레드 카드로 보여 주기 위한 화면 전용 변환이다. TC-S62.

interface Mail {
  id: string;
  channel: string;
  senderLabel: string;
  sentAt: string;
  subject?: string;
}

export interface MailThread<T extends Mail> {
  id: string;
  /** 타임라인에서 쓰는 보낸 사람·시각. 가장 최근 메일의 시각을 따른다 */
  senderLabel: string;
  sentAt: string;
  thread: { subject?: string; mails: T[] };
}

const REPLY_PREFIX = /^\s*((re|fwd?|fw|회신|답장|전달)\s*:\s*)+/i;

/** `Re: `·`Fwd: ` 같은 접두어를 뗀 제목 */
export function threadSubject(subject: string | undefined): string | undefined {
  const cleaned = subject?.replace(REPLY_PREFIX, "").trim();
  return cleaned === undefined || cleaned === "" ? undefined : cleaned;
}

/**
 * 최신순 메시지 중 Gmail 메일을 같은 대화(`threadOf`)끼리 묶는다. 스레드는 가장 최근 메일 자리에 한 번만
 * 나오고 안의 메일은 오래된 순이다. 슬랙 등 다른 채널 메시지는 그대로 둔다.
 */
export function groupMailThreads<T extends Mail>(
  messages: T[],
  threadOf: (message: T) => string | undefined,
): (T | MailThread<T>)[] {
  const threads = new Map<string, T[]>();
  for (const message of messages) {
    const key = message.channel === "gmail" ? threadOf(message) : undefined;
    if (key !== undefined) threads.set(key, [...(threads.get(key) ?? []), message]);
  }
  const placed = new Set<string>();
  const result: (T | MailThread<T>)[] = [];
  for (const message of messages) {
    const key = message.channel === "gmail" ? threadOf(message) : undefined;
    if (key === undefined) {
      result.push(message);
    } else if (!placed.has(key)) {
      placed.add(key);
      const mails = [...(threads.get(key) ?? [])].reverse();
      const latest = mails.at(-1) ?? message;
      result.push({
        id: `thread:${key}`,
        senderLabel: latest.senderLabel,
        sentAt: latest.sentAt,
        thread: { subject: threadSubject(mails.at(0)?.subject), mails },
      });
    }
  }
  return result;
}

export function isMailThread<T extends Mail>(item: T | MailThread<T>): item is MailThread<T> {
  return "thread" in item;
}
