// 메일 본문의 링크를 칩으로 보여 준다. 링크 페이지에는 서버도 브라우저도 미리 접속하지 않는다
// (ADR 0013 메일 링크 미리보기 방식). TC-S64.

export const MAX_LINK_CHIPS = 5;

export interface LinkChip {
  href: string;
  /** 실제로 접속하게 될 도메인. `www.`는 뗀다. */
  host: string;
  /** 경로만. 쿼리와 해시에는 토큰이 들어 있을 수 있어 보여 주지 않는다. 루트는 빈 문자열. */
  path: string;
}

// 링크 바로 뒤에 한글 조사가 붙는 경우가 많아 ASCII 문자까지만 링크로 본다.
const LINK_PATTERN = /https?:\/\/[!#-&(-;=?-[\]-_a-z|~]+/gi;
const TRAILING_PUNCTUATION = /[.,;:!?'"*_~]+$/;
const CLOSING_BRACKETS = new Map([
  [")", "("],
  ["]", "["],
  ["}", "{"],
]);

function count(text: string, character: string): number {
  return text.split(character).length - 1;
}

// 문장 끝 문장부호와 짝이 없는 닫는 괄호를 뗀다. 위키 주소처럼 괄호 짝이 맞으면 남긴다.
function trimLinkEnd(candidate: string): string {
  let link = candidate;
  for (;;) {
    const trimmed = link.replace(TRAILING_PUNCTUATION, "");
    const last = trimmed.at(-1) ?? "";
    const opening = CLOSING_BRACKETS.get(last);
    if (opening !== undefined && count(trimmed, last) > count(trimmed, opening)) {
      link = trimmed.slice(0, -1);
      continue;
    }
    if (trimmed === link) return link;
    link = trimmed;
  }
}

export function findLinks(text: string): LinkChip[] {
  const chips: LinkChip[] = [];
  const seen = new Set<string>();
  for (const [match] of text.matchAll(LINK_PATTERN)) {
    if (chips.length >= MAX_LINK_CHIPS) break;
    const raw = trimLinkEnd(match);
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      continue;
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") continue;
    if (url.hostname === "") continue;
    const host = url.hostname.replace(/^www\./, "");
    const path = url.pathname === "/" ? "" : url.pathname;
    // 화면에서 같아 보이는 칩(www 유무·쿼리만 다른 링크)은 첫 링크만 남긴다. 원래 주소는 본문에 그대로 있다.
    const shown = `${host}${path}`;
    if (seen.has(shown)) continue;
    seen.add(shown);
    chips.push({ href: url.href, host, path });
  }
  return chips;
}
