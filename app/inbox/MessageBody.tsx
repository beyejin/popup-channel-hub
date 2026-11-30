import { splitQuotedText } from "@/lib/quotes";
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
}: {
  bodyText?: string;
  subject?: string;
  showLinks: boolean;
}) {
  if (bodyText === undefined) return <p>(본문 없음)</p>;
  const { body, quoted } = splitQuotedText(bodyText, { subject });
  // 메일은 구분선과 긴 주소를 정리하고, 긴 본문은 앞부분만 먼저 보여 준다.
  const { head, rest } = showLinks ? splitPreview(tidyEmailText(body)) : { head: body };
  return (
    <>
      <p className="message-text">{head}</p>
      {rest !== undefined && (
        <details className="quoted">
          <summary>이어서 보기</summary>
          <p className="message-text">{rest}</p>
        </details>
      )}
      {showLinks && <LinkChips text={body} />}
      {quoted !== undefined && (
        <details className="quoted">
          <summary>이전 메일 보기</summary>
          <p className="message-text">{quoted}</p>
        </details>
      )}
    </>
  );
}
