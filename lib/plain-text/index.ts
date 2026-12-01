// 화면에 보일 본문의 표기를 정리한다. 저장된 원문은 바꾸지 않는다(TC-S66·S84).

const NAMED_ENTITIES: Record<string, string> = {
  quot: '"',
  amp: "&",
  lt: "<",
  gt: ">",
  apos: "'",
  nbsp: " ",
};

/** `&quot;`·`&#39;` 같은 HTML 엔티티를 한 번만 푼다. 모르는 이름은 그대로 둔다. */
export function decodeHtmlEntities(text: string): string {
  return text.replace(/&(#\d{1,7}|#x[0-9a-f]{1,6}|[a-z]+);/gi, (entity, name: string) => {
    if (name.startsWith("#")) {
      const hex = name[1] === "x" || name[1] === "X";
      const code = hex ? parseInt(name.slice(2), 16) : Number(name.slice(1));
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
    }
    return NAMED_ENTITIES[name.toLowerCase()] ?? entity;
  });
}

// 선택자처럼 생긴 줄 앞부분: 한글이 없고 CSS 선택자에 쓰는 글자만 있다.
const SELECTOR = /^[ \t]*(?:@[a-z-]+[^{}\n]*|[a-z0-9_.#:*[\]="'(),>+~^$| \t-]+)$/i;
const PROPERTY = /^\s*-?[a-z][a-z-]*\s*:/i;

/** `{`부터 짝이 맞는 `}`까지의 위치. 짝이 없으면 -1. */
function closingBrace(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === "{") depth++;
    else if (text[i] === "}" && --depth === 0) return i;
  }
  return -1;
}

// 메일 줄바꿈(76자 안팎)으로 선택자가 여러 줄에 걸칠 때 앞줄로 이어 볼 줄. 일반 문장과 헷갈리지 않게
// `.`·`#`·`:` 등으로 시작하거나 흔한 HTML 태그 이름으로 시작하는 줄만 본다.
const SELECTOR_LINE =
  /^[ \t]*(?:[.#:*[>~+@]|(?:a|p|b|i|u|em|strong|td|th|tr|table|tbody|body|html|div|span|li|ul|ol|h[1-6]|pre|code|img)(?=[ \t.#:[,>]|$))[a-z0-9_.#:*[\]="'(),>+~^$| \t-]*$/i;

/** `{` 앞 선택자가 시작하는 위치. 선택자가 아니면 -1. 여는 괄호만 있는 줄이면 앞줄을 선택자로 본다. */
function selectorStart(text: string, open: number): number {
  let start = text.lastIndexOf("\n", open - 1) + 1;
  const first = text.slice(start, open);
  // `headers: {`, `on('a', {`, `set({`처럼 `:`·`,`·`(`·`=`로 끝나면 코드의 객체로 본다.
  if (first.trim() !== "" && (!SELECTOR.test(first) || /[:,(=]\s*$/.test(first))) return -1;
  let found = first.trim() !== "";
  while (start > 0) {
    const previous = text.lastIndexOf("\n", start - 2) + 1;
    if (!SELECTOR_LINE.test(text.slice(previous, start - 1))) break;
    start = previous;
    found = true;
  }
  return found ? start : -1;
}

/** 중괄호 안이 CSS 선언이거나, 선언만 담은 규칙들(@media 등)인지 본다. */
function isCssBody(body: string): boolean {
  let rest = body;
  for (let open = rest.indexOf("{"); open >= 0; open = rest.indexOf("{")) {
    const close = closingBrace(rest, open);
    const start = selectorStart(rest, open);
    if (close < 0 || start < 0) return false;
    if (!isCssBody(rest.slice(open + 1, close))) return false;
    rest = rest.slice(0, start) + rest.slice(close + 1);
  }
  return rest.split(";").every((part) => part.trim() === "" || PROPERTY.test(part));
}

/**
 * 메일 본문에 글자로 섞여 들어온 CSS 규칙(`.a { color: red; }`, `@media … { … }`)을 뺀다.
 * 선택자처럼 생긴 줄에서 시작하고 중괄호 안이 CSS 선언일 때만 지운다. 본문 앞부분만 받아
 * 마지막 규칙이 닫히지 않았으면 그 규칙부터 끝까지 지운다.
 */
export function stripCssRules(text: string): string {
  let result = text.replace(/\r\n?/g, "\n");
  for (let open = result.indexOf("{"); open >= 0;) {
    const lineStart = selectorStart(result, open);
    let close = closingBrace(result, open);
    let body: string;
    if (close >= 0) {
      body = result.slice(open + 1, close);
    } else {
      // 잘린 본문: 남은 여는 괄호 수만큼 닫아서 판단한다.
      const tail = result.slice(open + 1);
      const missing = (tail.match(/\{/g) ?? []).length + 1 - (tail.match(/\}/g) ?? []).length;
      body = tail + "}".repeat(Math.max(0, missing - 1));
      close = result.length - 1;
    }
    if (lineStart >= 0 && body.includes(":") && isCssBody(body)) {
      result = result.slice(0, lineStart) + result.slice(close + 1);
      open = result.indexOf("{", lineStart);
    } else {
      open = result.indexOf("{", open + 1);
    }
  }
  return result;
}

/**
 * 슬랙 본문 표기(`<!channel>`, `<@U1>`, `<#C1|공지>`)를 읽을 수 있는 글로 바꾸고 `&lt;`·`&gt;`·`&amp;`를 푼다.
 * 링크 표기(`<https://…|글>`)는 건드리지 않는다. `nameOf`로 사용자 ID의 이름을 찾고, 모르면 `@멤버`로 둔다.
 */
export function slackPlainText(
  text: string,
  nameOf?: (userId: string) => string | undefined,
): string {
  return text
    .replace(
      /<([!@#])([^<>|\s]+)(?:\|([^<>]*))?>/g,
      (_, kind: string, id: string, rawLabel: string | undefined) => {
        // 빈 라벨(`<@U1|>`)은 라벨이 없는 것으로 본다.
        const label = rawLabel === "" ? undefined : rawLabel;
        if (kind === "@") return `@${label ?? nameOf?.(id) ?? "멤버"}`;
        if (kind === "#") return `#${label ?? "채널"}`;
        if (id.startsWith("date^")) return label ?? "";
        if (label) return label.startsWith("@") ? label : `@${label}`;
        return id.startsWith("subteam^") ? "@그룹" : `@${id}`;
      },
    )
    .replace(/&(lt|gt|amp);/g, (_, name: string) => NAMED_ENTITIES[name] ?? "");
}
