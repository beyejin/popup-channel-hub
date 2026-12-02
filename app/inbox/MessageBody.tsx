import type { LinkPreview } from "../../lib/messages";
import { slackPlainText } from "../../lib/plain-text";
import { splitQuotedText } from "../../lib/quotes";
import { findLinks } from "./links";
import { splitPreview, tidyEmailText } from "./text";

// 링크 칩은 누를 때만 새 탭에서 연다. 미리 접속하지 않고, 상대 서버에 우리 화면 주소를 넘기지 않는다.
function LinkChips({ text }: { text: string }) {
  const links = findLinks(text);
  if (links.length === 0) return null;
  return (
    <div className="link-chips" aria-label="본문 링크">
      {links.map((link) => (
        <a
          key={link.href}
          href={link.href}
          title={link.href}
          target="_blank"
          rel="noopener noreferrer"
          referrerPolicy="no-referrer"
        >
          <strong>{link.host}</strong>
          {link.path && <span>{link.path}</span>}
        </a>
      ))}
    </div>
  );
}

export function MessageBody({
  bodyText,
  subject,
  showLinks,
  slackPreviews,
  isSlack = false,
  slackNameOf,
}: {
  bodyText?: string;
  subject?: string;
  showLinks: boolean;
  slackPreviews?: LinkPreview[];
  isSlack?: boolean;
  slackNameOf?: (userId: string) => string | undefined;
}) {
  if (bodyText === undefined || bodyText.trim() === "") return <p>(본문 없음)</p>;
  const { body, quoted } = splitQuotedText(bodyText, { subject });
  // 메일은 구분선과 긴 주소를 정리하고, 긴 본문은 앞부분만 먼저 보여 준다.
  const { head, rest } = showLinks ? splitPreview(tidyEmailText(body)) : { head: body };
  return (
    <>
      <p className="message-text">
        {isSlack || slackPreviews ? <SlackText text={head} nameOf={slackNameOf} /> : head}
      </p>
      {rest !== undefined && (
        <details className="quoted">
          <summary>이어서 보기</summary>
          <p className="message-text">{rest}</p>
        </details>
      )}
      {showLinks && <LinkChips text={body} />}
      {slackPreviews?.map((preview, index) => (
        <a
          className="slack-preview"
          href={preview.url}
          key={`${preview.url}-${String(index)}`}
          target="_blank"
          rel="noopener noreferrer"
          referrerPolicy="no-referrer"
        >
          <span>{new URL(preview.url).hostname}</span>
          {preview.title && <strong>{preview.title}</strong>}
          {preview.description && <span>{preview.description}</span>}
        </a>
      ))}
      {quoted !== undefined && (
        <details className="quoted">
          <summary>이전 메일 보기</summary>
          <p className="message-text">{quoted}</p>
        </details>
      )}
    </>
  );
}

// 슬랙 링크 표기는 링크로, 멘션·채널 표기와 `&lt;` 등은 읽을 수 있는 글로 바꾼다(TC-S81·S84).
function SlackText({
  text,
  nameOf,
}: {
  text: string;
  nameOf?: (userId: string) => string | undefined;
}) {
  const pattern = /<((?:https?:\/\/)[^>|\s]+)(?:\|([^>]+))?>|https?:\/\/[^\s<>]+/gi;
  const plain = (value: string) => slackPlainText(value, nameOf);
  const parts: React.ReactNode[] = [];
  let offset = 0;
  for (const match of text.matchAll(pattern)) {
    const raw = plain(match[1] || match[0]);
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      continue;
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") continue;
    parts.push(plain(text.slice(offset, match.index)));
    parts.push(
      <a
        key={match.index}
        href={url.href}
        target="_blank"
        rel="noopener noreferrer"
        referrerPolicy="no-referrer"
      >
        {match[2] ? plain(match[2]) : raw}
      </a>,
    );
    offset = match.index + match[0].length;
  }
  parts.push(plain(text.slice(offset)));
  return <>{parts}</>;
}
