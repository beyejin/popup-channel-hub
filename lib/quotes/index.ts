// 답장 메일에 붙은 이전 메일 인용을 본문과 나눈다. PRD 가정 A-13, TC-S28.

export interface SplitText {
  /** 새로 쓴 본문. 끝 공백은 지운다. */
  body: string;
  /** 접어 둘 인용 부분. 인용이 없으면 없다. */
  quoted?: string;
}

// Gmail 인용 머리줄. 한국어: "…님이 작성:", 영어: "On … wrote:"
const QUOTE_HEADER = [/님이 작성:\s*$/, /^On .+ wrote:\s*$/];

// NOTE: 전달 메일의 원문은 사용자가 일부러 붙인 내용이라 접지 않고 그대로 보여 준다.
const FORWARD_MARKERS = [
  /^-{5,}\s*Original Message\s*-{5,}$/i,
  /^-{5,}\s*Forwarded message\s*-{5,}$/i,
];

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

/** 인용이 시작되는 줄을 찾아 본문과 인용으로 나눈다. 본문이 비면 접지 않는다. */
export function splitQuotedText(bodyText: string): SplitText {
  const text = bodyText.trimEnd();
  const lines = text.split("\n");
  if (lines.some((line) => FORWARD_MARKERS.some((marker) => marker.test(line.trim())))) {
    return { body: text };
  }

  const headerIndex = lines.findIndex((line) =>
    QUOTE_HEADER.some((pattern) => pattern.test(line.trim())),
  );
  const start = headerIndex === -1 ? trailingQuoteStart(lines) : headerIndex;
  if (start === -1) return { body: text };

  const body = lines.slice(0, start).join("\n").trimEnd();
  if (body === "") return { body: text };
  return { body, quoted: lines.slice(start).join("\n").trim() };
}
