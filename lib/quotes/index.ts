// 답장 메일에 붙은 이전 메일 인용을 본문과 나눈다. PRD 가정 A-13, TC-S28.

export interface SplitText {
  /** 새로 쓴 본문. 끝 공백은 지운다. */
  body: string;
  /** 접어 둘 인용 부분. 인용이 없으면 없다. */
  quoted?: string;
}

export interface SplitOptions {
  /** 메일 제목. 전달(FW:, Fwd:, 전달:) 메일이면 Outlook·네이버 머리 블록을 접지 않는다 */
  subject?: string;
}

// Gmail 인용 머리줄. 한국어: "…님이 작성:", 영어: "On … wrote:"
const QUOTE_HEADER = [/님이 작성:\s*$/, /^On .+ wrote:\s*$/];

// NOTE: Gmail 전달 메일의 원문은 사용자가 일부러 붙인 내용이라 접지 않고 그대로 보여 준다.
const GMAIL_FORWARD = /^-{5,}\s*Forwarded message\s*-{5,}$/i;

// Outlook·네이버 메일의 이전 메일 머리 블록. 답장과 전달이 같은 모양이라 제목으로 전달을 가린다.
// NOTE: 알려진 형식 기준이며 실제 Outlook·네이버 메일과 대조하기 전이다.
const BLOCK_SEPARATORS = [/^_{10,}$/, /^-{5,}\s*Original Message\s*-{5,}$/i];
const HEADER_FIELDS = {
  from: /^(From|보낸 ?사람)\s*:/i,
  sent: /^(Sent|Date|보낸 ?날짜|날짜)\s*:/i,
  to: /^(To|받는 ?사람)\s*:/i,
  subject: /^(Subject|제목)\s*:/i,
};
const HEADER_LINE =
  /^(From|Sent|Date|To|Cc|Subject|보낸 ?사람|보낸 ?날짜|날짜|받는 ?사람|참조|제목)\s*:/i;
const FORWARD_SUBJECT = /^\s*(\[(FW|FWD|전달)\]|(FW|FWD|전달)\s*:)/i;
const HEADER_BLOCK_MAX_LINES = 6;

function isQuoteLine(line: string): boolean {
  return line.trimStart().startsWith(">");
}

// 본문 끝까지 이어지는 > 블록의 시작 줄. 빈 줄은 블록 안에 둘 수 있다.
function trailingQuoteStart(lines: string[]): number {
  let start = -1;
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const line = lines.at(index) ?? "";
    if (isQuoteLine(line)) start = index;
    else if (line.trim() !== "") break;
  }
  return start;
}

// From·보낸 사람 줄부터 이어지는 머리 줄에 보낸 시각과 제목(또는 받는 사람)이 있으면 머리 블록이다.
function isHeaderBlock(lines: string[], fromIndex: number): boolean {
  const block: string[] = [];
  for (const line of lines.slice(fromIndex, fromIndex + HEADER_BLOCK_MAX_LINES)) {
    if (!HEADER_LINE.test(line.trim())) break;
    block.push(line.trim());
  }
  const has = (pattern: RegExp) => block.some((line) => pattern.test(line));
  return (
    has(HEADER_FIELDS.from) &&
    has(HEADER_FIELDS.sent) &&
    (has(HEADER_FIELDS.subject) || has(HEADER_FIELDS.to))
  );
}

// 머리 블록의 시작 줄. 바로 위에 구분선이 있으면 구분선부터 접는다.
function headerBlockStart(lines: string[]): number {
  for (let index = 0; index < lines.length; index += 1) {
    const line = (lines.at(index) ?? "").trim();
    if (BLOCK_SEPARATORS.some((separator) => separator.test(line))) {
      if (isHeaderBlock(lines, index + 1)) return index;
    } else if (HEADER_FIELDS.from.test(line) && isHeaderBlock(lines, index)) {
      return index;
    }
  }
  return -1;
}

/** 인용이 시작되는 줄을 찾아 본문과 인용으로 나눈다. 본문이 비면 접지 않는다. */
export function splitQuotedText(bodyText: string, options: SplitOptions = {}): SplitText {
  const text = bodyText.trimEnd();
  const lines = text.split("\n");
  if (lines.some((line) => GMAIL_FORWARD.test(line.trim()))) return { body: text };

  const isForward = options.subject !== undefined && FORWARD_SUBJECT.test(options.subject);
  const starts = [
    lines.findIndex((line) => QUOTE_HEADER.some((pattern) => pattern.test(line.trim()))),
    isForward ? -1 : headerBlockStart(lines),
    trailingQuoteStart(lines),
  ].filter((index) => index !== -1);
  if (starts.length === 0) return { body: text };
  const start = Math.min(...starts);

  const body = lines.slice(0, start).join("\n").trimEnd();
  if (body === "") return { body: text };
  return { body, quoted: lines.slice(start).join("\n").trim() };
}
