"use client";

import { useState, useSyncExternalStore } from "react";
import { useHotkeys } from "@astryxdesign/core/hooks";
import Link from "next/link";
import "./inbox.css";
import type { ChatMessage as ChatMessageData, ConversationLocation } from "@/lib/conversations";
import {
  CHANNEL_LABELS,
  contactIdentities,
  contactMessages,
  defaultContacts,
  listConversations,
  mergeContacts,
  roomMessages,
  splitContact,
} from "@/lib/conversations";
import { sampleMessageStore } from "@/lib/fixtures/messages";
import { REPLY_STATUS_LABELS, replyStatuses } from "@/lib/inquiries";
import { mergeImport, type SourceChannel } from "@/lib/messages";
import { splitQuotedText } from "@/lib/quotes";
import { parseSearchQuery, searchMessages } from "@/lib/search";
import { addNewContacts, slackStatusText, useSlackImport } from "./slack";
import { fullTimeLabel, groupChatTimeline, listTimeLabel, messageTimeLabel } from "./time";

// 서버 렌더와 하이드레이션 중에는 null을 돌려 상대 표기("오늘" 등)를 쓰지 않고,
// 하이드레이션이 끝나면 브라우저의 현재 시각으로 다시 그린다.
const pageOpenedAt = Date.now();
const subscribeNothing = () => () => undefined;
function useNow(): number | null {
  return useSyncExternalStore(
    subscribeNothing,
    () => pageOpenedAt,
    () => null,
  );
}

function MessageBody({ bodyText, subject }: { bodyText?: string; subject?: string }) {
  if (bodyText === undefined) return <p>(본문 없음)</p>;
  const { body, quoted } = splitQuotedText(bodyText, { subject });
  return (
    <>
      <p className="message-text">{body}</p>
      {quoted !== undefined && (
        <details className="quoted">
          <summary>이전 메일 보기</summary>
          <p className="message-text">{quoted}</p>
        </details>
      )}
    </>
  );
}

const ALL_CHANNELS = "all";
const ALL_STATUSES = "all";
const AWAITING_ONLY = "awaitingReply";
const DISPLAY_CHANNELS: SourceChannel[] = ["gmail", "slack", "kakao", "instagram"];
const UPCOMING_CHANNELS: SourceChannel[] = ["kakao", "instagram"];

export function InboxView({ preview = false }: { preview?: boolean }) {
  const now = useNow();
  // 가짜 데이터에 슬랙에서 불러온 메시지를 더한다. 상대 목록은 사용자의 합치기를 지키며 새 상대만 더한다.
  const [data, setData] = useState(() => ({
    store: sampleMessageStore,
    contacts: defaultContacts(sampleMessageStore),
  }));
  const { store, contacts } = data;
  const slackState = useSlackImport((batch) => {
    setData((current) => {
      const next = mergeImport(current.store, batch);
      return { store: next, contacts: addNewContacts(current.contacts, next) };
    });
  }, !preview);
  const slackStatus = slackStatusText(slackState);
  const storeChannels = [...new Set(store.messages.map((message) => message.channel))].sort();
  const items = listConversations(store, contacts);
  const [selected, setSelected] = useState<ConversationLocation | undefined>(() => {
    const first = items.at(0);
    return first && { kind: first.kind, id: first.id };
  });
  const [query, setQuery] = useState("");
  const [highlightId, setHighlightId] = useState<string>();
  const [channelFilter, setChannelFilter] = useState<string>(ALL_CHANNELS);
  const [statusFilter, setStatusFilter] = useState<string>(ALL_STATUSES);
  const statuses = replyStatuses(store, contacts);
  // 반응형 약속: 768px 이하에서는 목록과 대화를 한 화면씩 보여 준다. 더 넓으면 나란히 둔다.
  const [isListShown, setIsListShown] = useState(true);
  const visibleItems = items
    .filter(
      (item) =>
        channelFilter === ALL_CHANNELS || item.channels.includes(channelFilter as SourceChannel),
    )
    .filter((item) => statusFilter === ALL_STATUSES || statuses.get(item.id) === AWAITING_ONLY);

  const upcomingChannel = UPCOMING_CHANNELS.find(
    (channel) => channel === channelFilter && !storeChannels.includes(channel),
  );
  const parsed = parseSearchQuery(query);
  const results = parsed.ok ? searchMessages(store, contacts, parsed.query) : [];
  const current = items.find((item) => item.kind === selected?.kind && item.id === selected.id);
  const messages: ChatMessageData[] =
    selected?.kind === "contact"
      ? contactMessages(store, contacts, selected.id)
      : selected
        ? roomMessages(store, selected.id)
        : [];
  const mergeOptions = items
    .filter((item) => item.kind === "contact" && item.id !== selected?.id)
    .map((item) => ({ value: item.id, label: item.title }));
  // 대상 상대의 원래 신원은 뗄 수 없으므로 뺀다.
  const splitOptions =
    selected?.kind === "contact"
      ? contactIdentities(store, contacts, selected.id)
          .filter((identity) => `contact:${identity.identityId}` !== selected.id)
          .map((identity) => ({ value: identity.identityId, label: identity.label }))
      : [];

  function open(location: ConversationLocation, messageId?: string) {
    setSelected(location);
    setHighlightId(messageId);
    setIsListShown(false);
    if (messageId) {
      requestAnimationFrame(() => {
        document
          .getElementById(`message-${messageId}`)
          ?.scrollIntoView({ behavior: "smooth", block: "center" });
      });
    }
  }

  function selectChannel(channel: string) {
    setChannelFilter(channel);
    setQuery("");
    setIsListShown(true);
    const matches = items.filter(
      (item) =>
        (channel === ALL_CHANNELS || item.channels.includes(channel as SourceChannel)) &&
        (statusFilter === ALL_STATUSES || statuses.get(item.id) === AWAITING_ONLY),
    );
    const next =
      matches.find((item) => item.kind === selected?.kind && item.id === selected.id) ??
      matches.at(0);
    setSelected(next ? { kind: next.kind, id: next.id } : undefined);
    setHighlightId(undefined);
  }

  // 목록에서 위아래 대화로 이동한다. 지금 대화가 목록에 없으면 첫 대화를 연다.
  function moveSelection(step: number) {
    const index = visibleItems.findIndex(
      (item) => item.kind === selected?.kind && item.id === selected.id,
    );
    const next = visibleItems.at(index === -1 ? 0 : Math.max(0, index + step));
    if (next) open({ kind: next.kind, id: next.id });
  }

  useHotkeys([
    {
      keys: "mod+k",
      allowInInputs: true,
      onPress: () => {
        document.querySelector<HTMLInputElement>('input[type="search"]')?.focus();
      },
    },
    {
      keys: "alt+ArrowUp",
      onPress: () => {
        moveSelection(-1);
      },
    },
    {
      keys: "alt+ArrowDown",
      onPress: () => {
        moveSelection(1);
      },
    },
  ]);

  function merge(sourceId: string | null) {
    if (!sourceId || selected?.kind !== "contact") return;
    setData((current) => ({
      ...current,
      contacts: mergeContacts(current.contacts, selected.id, sourceId),
    }));
  }

  function split(identityId: string | null) {
    if (!identityId || selected?.kind !== "contact") return;
    setData((current) => ({
      ...current,
      contacts: splitContact(current.store, current.contacts, selected.id, identityId),
    }));
  }

  return (
    <main className="hub-shell">
      <aside className="hub-nav" aria-label="주 메뉴">
        <div className="hub-brand">
          <span className="hub-mark">모</span>
          <span>
            <strong>모아</strong>
            <small>팝업 채널 허브</small>
          </span>
        </div>
        <div className="nav-section">
          <span className="nav-label">내 공간</span>
          <button
            className={`nav-item ${statusFilter === ALL_STATUSES ? "selected" : ""}`}
            onClick={() => {
              setChannelFilter(ALL_CHANNELS);
              setStatusFilter(ALL_STATUSES);
              setQuery("");
              setIsListShown(true);
            }}
          >
            <span className="nav-icon">▤</span> 모든 대화{" "}
            <span className="nav-count">{items.length}</span>
          </button>
          <button
            className={`nav-item ${statusFilter === AWAITING_ONLY ? "selected" : ""}`}
            onClick={() => {
              setStatusFilter(AWAITING_ONLY);
              setQuery("");
              setIsListShown(true);
            }}
          >
            <span className="nav-icon">◷</span> 답변 대기{" "}
            <span className="nav-count">
              {items.filter((item) => statuses.get(item.id) === AWAITING_ONLY).length}
            </span>
          </button>
        </div>
        <div className="nav-section">
          <div className="nav-label">채널</div>
          <button
            className={`nav-item ${channelFilter === ALL_CHANNELS ? "channel-selected" : ""}`}
            onClick={() => {
              selectChannel(ALL_CHANNELS);
            }}
          >
            <span className="all-channel">✳</span> 전체 채널
          </button>
          {DISPLAY_CHANNELS.map((channel) => (
            <button
              key={channel}
              className={`nav-item ${channelFilter === channel ? "channel-selected" : ""}`}
              onClick={() => {
                selectChannel(channel);
              }}
            >
              <span className={`channel-icon ${channel}`}>
                {channel === "gmail"
                  ? "M"
                  : channel === "slack"
                    ? "✳"
                    : channel === "kakao"
                      ? "K"
                      : "◎"}
              </span>
              {CHANNEL_LABELS[channel]}
              {UPCOMING_CHANNELS.includes(channel) && !storeChannels.includes(channel) && (
                <span className="channel-upcoming">준비 중</span>
              )}
            </button>
          ))}
        </div>
        <div className="nav-bottom">
          <Link href={preview ? "/preview/channels" : "/connections"} className="connect-link">
            <span>＋</span> 채널 연결 관리
          </Link>
          <div className="sample-note">샘플 데이터 포함</div>
        </div>
      </aside>
      <section className={`hub-list ${!isListShown ? "mobile-hidden" : ""}`} aria-label="대화 목록">
        <div className="list-head">
          <div>
            <span className="eyebrow">모든 채널을 한곳에</span>
            <h1>받은편지함</h1>
          </div>
          <Link
            className="list-add"
            href={preview ? "/preview/channels" : "/connections"}
            aria-label="채널 연결"
          >
            ＋
          </Link>
        </div>
        <label className="hub-search">
          <span aria-hidden="true">⌕</span>
          <input
            type="search"
            aria-label="대화 검색"
            placeholder="이름, 메시지 검색"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
            }}
          />
          <kbd>⌘ K</kbd>
        </label>
        <div className="mobile-channels" aria-label="채널 필터" hidden={parsed.ok}>
          <button
            className={channelFilter === ALL_CHANNELS ? "active" : ""}
            onClick={() => {
              selectChannel(ALL_CHANNELS);
            }}
          >
            전체 채널
          </button>
          {DISPLAY_CHANNELS.map((channel) => (
            <button
              key={channel}
              className={channelFilter === channel ? "active" : ""}
              onClick={() => {
                selectChannel(channel);
              }}
            >
              {CHANNEL_LABELS[channel]}
              {UPCOMING_CHANNELS.includes(channel) && !storeChannels.includes(channel) && (
                <span className="mobile-upcoming"> 준비 중</span>
              )}
            </button>
          ))}
        </div>
        <div className="mobile-sample-note">샘플 데이터 포함</div>
        <div className="list-filters" hidden={parsed.ok}>
          <button
            className={statusFilter === ALL_STATUSES ? "active" : ""}
            onClick={() => {
              setStatusFilter(ALL_STATUSES);
            }}
          >
            전체
          </button>
          <button
            className={statusFilter === AWAITING_ONLY ? "active" : ""}
            onClick={() => {
              setStatusFilter(AWAITING_ONLY);
            }}
          >
            답변 대기
          </button>
        </div>
        <div className="list-meta">
          <span>
            {parsed.ok
              ? "전체 채널 검색 결과"
              : channelFilter === ALL_CHANNELS
                ? "전체 대화"
                : CHANNEL_LABELS[channelFilter as SourceChannel]}
          </span>
          <span>{parsed.ok ? results.length : visibleItems.length}</span>
        </div>
        {slackStatus && (
          <p className="sync-status" role="status">
            {slackStatus}
          </p>
        )}
        <div className="conversation-list">
          {parsed.ok ? (
            results.length ? (
              results.map((result) => (
                <button
                  className="result-row"
                  key={result.messageId}
                  onClick={() => {
                    const location = result.locations.at(0);
                    if (location) open(location, result.messageId);
                  }}
                >
                  <strong>{result.subject ?? result.bodyText ?? "(본문 없음)"}</strong>
                  <span>
                    {CHANNEL_LABELS[result.channel]} · {fullTimeLabel(result.sentAt)}
                  </span>
                </button>
              ))
            ) : (
              <p className="empty-list">검색 결과가 없습니다.</p>
            )
          ) : upcomingChannel ? (
            <div className="channel-placeholder" role="status">
              <span className={`channel-placeholder-icon ${upcomingChannel}`} aria-hidden="true">
                {upcomingChannel === "kakao" ? "K" : "◎"}
              </span>
              <strong>{CHANNEL_LABELS[upcomingChannel]} 연결 준비 중</strong>
              <p>연결 기능을 준비하고 있어요. 준비가 끝나면 이곳에서 대화를 볼 수 있어요.</p>
              <Link href={preview ? "/preview/channels" : "/connections"}>채널 연결 관리</Link>
            </div>
          ) : visibleItems.length ? (
            visibleItems.map((item, index) => (
              <button
                className={`conversation-row ${item.kind === selected?.kind && item.id === selected.id ? "current" : ""}`}
                key={item.id}
                onClick={() => {
                  open({ kind: item.kind, id: item.id });
                }}
              >
                <span className={`person-avatar avatar-${String(index % 4)}`}>
                  {item.title.replace(/^#/, "").slice(0, 1)}
                </span>
                <span className="row-content">
                  <span className="row-top">
                    <strong>{item.title}</strong>
                    <time>{listTimeLabel(item.lastMessageAt, now)}</time>
                  </span>
                  <span className="row-preview">{item.preview}</span>
                  <span className="row-bottom">
                    <span>
                      {item.channels.map((channel) => CHANNEL_LABELS[channel]).join(" · ")}
                      {item.kind === "room" ? " 대화방" : ""}
                    </span>
                    {statuses.get(item.id) && statuses.get(item.id) !== "replied" && (
                      <span className="status-pill">
                        {REPLY_STATUS_LABELS[statuses.get(item.id) ?? "replied"]}
                      </span>
                    )}
                  </span>
                </span>
              </button>
            ))
          ) : (
            <p className="empty-list">해당하는 대화가 없습니다.</p>
          )}
        </div>
      </section>
      {!parsed.ok && upcomingChannel ? (
        <section
          className="hub-conversation upcoming-conversation"
          aria-label={`${CHANNEL_LABELS[upcomingChannel]} 안내`}
        >
          <div className="channel-placeholder channel-placeholder-large">
            <span className={`channel-placeholder-icon ${upcomingChannel}`} aria-hidden="true">
              {upcomingChannel === "kakao" ? "K" : "◎"}
            </span>
            <strong>{CHANNEL_LABELS[upcomingChannel]} 대화를 한곳에서</strong>
            <p>연결 기능을 준비하고 있어요.</p>
          </div>
        </section>
      ) : (
        <section
          className={`hub-conversation ${isListShown ? "mobile-hidden" : ""}`}
          aria-label="대화 내용"
        >
          <header className="conversation-head">
            <button
              className="back-button"
              onClick={() => {
                setIsListShown(true);
              }}
              aria-label="대화 목록으로"
            >
              ‹
            </button>
            <span className="person-avatar header-avatar">
              {current?.title.replace(/^#/, "").slice(0, 1) ?? "·"}
            </span>
            <div className="conversation-title">
              <h2>{current?.title ?? "대화를 선택해 주세요"}</h2>
              <p>
                {current
                  ? current.channels.map((channel) => CHANNEL_LABELS[channel]).join(" · ")
                  : ""}
              </p>
            </div>
            <div className="conversation-actions">
              {selected?.kind === "contact" && mergeOptions.length > 0 && (
                <select
                  aria-label="같은 사람으로 합치기"
                  value=""
                  onChange={(event) => {
                    merge(event.target.value);
                  }}
                >
                  <option value="">사람 합치기</option>
                  {mergeOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              )}
              {splitOptions.length > 0 && (
                <select
                  aria-label="합친 사람 나누기"
                  value=""
                  onChange={(event) => {
                    split(event.target.value);
                  }}
                >
                  <option value="">사람 나누기</option>
                  {splitOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </header>
          <div className="conversation-scroll">
            {messages.length === 0 ? (
              <div className="empty-conversation">
                <strong>대화를 선택해 주세요</strong>
                <p>여러 채널의 메시지를 한곳에서 확인할 수 있어요.</p>
              </div>
            ) : (
              <div className="timeline">
                {groupChatTimeline(messages, now).map((message) =>
                  message.type === "day" ? (
                    <div className="date-divider" key={message.key}>
                      <span>{message.label}</span>
                    </div>
                  ) : (
                    <article
                      className={`timeline-message ${message.isMine ? "mine" : ""} ${message.id === highlightId ? "highlighted" : ""}`}
                      key={message.id}
                      id={`message-${message.id}`}
                    >
                      <div className="message-meta">
                        <strong>{message.senderLabel}</strong>
                        <span className={`source-tag ${message.channel}`}>
                          {CHANNEL_LABELS[message.channel]}
                        </span>
                        <time>{message.showTime ? messageTimeLabel(message.sentAt) : ""}</time>
                      </div>
                      <div className="message-card">
                        {message.subject && (
                          <strong className="message-subject">{message.subject}</strong>
                        )}
                        <MessageBody bodyText={message.bodyText} subject={message.subject} />
                        {message.attachmentNames.length > 0 && (
                          <div className="attachments" aria-label="첨부 파일">
                            {message.attachmentNames.map((name, index) => (
                              <span key={`${String(index)}-${name}`}>⌁ {name}</span>
                            ))}
                          </div>
                        )}
                        {message.ccNames.length > 0 && (
                          <details className="quoted">
                            <summary>참조된 사람 보기</summary>
                            <p>{message.ccNames.join(", ")}</p>
                          </details>
                        )}
                      </div>
                    </article>
                  ),
                )}
              </div>
            )}
          </div>
          <footer className="conversation-footer">대화는 각 채널에서 이어갈 수 있어요.</footer>
        </section>
      )}
    </main>
  );
}
