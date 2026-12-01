// 메일 본문을 채팅 말풍선에 맞게 정리한다. 원문은 저장소에 그대로 두고 화면에서만 바꾼다. TC-S66·S84.
import { decodeHtmlEntities, stripCssRules } from "../../lib/plain-text";

export const PREVIEW_LINES = 8;

// 기호만 있는 줄(`*****`, `-----`, `=====`)은 메일 서식용 구분선이라 뺀다.
const DECORATION_LINE = /^[\s*\-=_#~·•]{5,}$/;
// 긴 주소(추적·인증 토큰 등)는 도메인만 남긴다. 링크는 본문 아래 칩으로 따로 보인다.
const LONG_LINK = /https?:\/\/[^\s<>)\]]{40,}/g;

function shortenLinks(text: string): string {
  return text.replace(LONG_LINK, (link) => {
    try {
      return `[링크: ${new URL(link).hostname.replace(/^www\./, "")}]`;
    } catch {
      return link;
    }
  });
}

/** 섞여 들어온 CSS·HTML 엔티티, 구분선과 긴 주소를 정리하고 빈 줄을 하나로 줄인다. */
export function tidyEmailText(text: string): string {
  return shortenLinks(
    decodeHtmlEntities(stripCssRules(text))
      .split("\n")
      .filter((line) => !DECORATION_LINE.test(line))
      .join("\n"),
  )
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** 목록 한 줄 미리보기에서 기호 반복(`*****`)을 뺀다. 이미 한 줄로 합쳐진 글을 받는다. */
export function tidyPreview(preview: string): string {
  return preview
    .replace(/[*\-=_#~·•]{3,}/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** 긴 본문은 앞부분만 먼저 보이고 나머지는 펼치게 나눈다. */
export function splitPreview(text: string): { head: string; rest?: string } {
  const lines = text.split("\n");
  if (lines.length <= PREVIEW_LINES + 2) return { head: text };
  return {
    head: lines.slice(0, PREVIEW_LINES).join("\n"),
    rest: lines.slice(PREVIEW_LINES).join("\n"),
  };
}
