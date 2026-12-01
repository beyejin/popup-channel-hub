"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import Image from "next/image";
import "./connections.css";
import { authClient } from "@/lib/auth/client";
import { CHANNEL_LABELS } from "@/lib/conversations";
import type { SourceChannel } from "@/lib/messages";
import {
  findGmailConnection,
  importNotice,
  periodChoices,
  periodLabel,
  periodSaveResult,
  type GmailConnection,
} from "./gmail-connection";

// Gmail·슬랙 버튼은 실제 연결 경로로 보낸다(PRD Gmail 연결, 슬랙 연결).
type ConnectionState = "unknown" | "disconnected" | "connected" | "denied" | "failed";

interface ChannelInfo {
  channel: SourceChannel;
  scope: string;
  browserLoginUrl: string;
  /** 연결을 시작하는 경로 */
  startPath?: string;
  /** 아직 연결 기능을 사용할 수 없는 이유 */
  blockedReason?: string;
}

const CHANNELS: ChannelInfo[] = [
  {
    channel: "gmail",
    browserLoginUrl: "https://accounts.google.com/",
    scope: "받은 메일과 보낸 메일, 최근 3개월",
    startPath: "/api/connections/gmail/start",
  },
  {
    channel: "slack",
    browserLoginUrl: "https://slack.com/signin",
    scope:
      "DM, 그룹 DM, 채널과 스레드 답글, 최근 60일. 저장하지 않고 받은편지함을 열 때 불러옵니다",
    startPath: "/api/connections/slack/start",
  },
  {
    channel: "kakao",
    browserLoginUrl: "https://accounts.kakao.com/",
    scope: "개인·단체 대화",
    blockedReason: "화면 직접 읽기 방식을 검증 중입니다 (ADR 0001)",
  },
  {
    channel: "instagram",
    browserLoginUrl: "https://www.instagram.com/accounts/login/",
    scope:
      "프로페셔널(비즈니스·크리에이터) 계정의 1:1 DM, 대화별 최신 20개. 저장하지 않고 받은편지함을 열 때 불러옵니다",
    startPath: "/api/connections/instagram/start",
  },
];

// 콜백이 돌려준 결과(?gmail=connected 등). 서버 렌더에서는 알 수 없어 빈 값이다.
const noSubscribe = () => () => undefined;
function useCallbackResults(): URLSearchParams {
  const search = useSyncExternalStore(
    noSubscribe,
    () => window.location.search,
    () => "",
  );
  return new URLSearchParams(search);
}

function fromCallback(value: string | null): ConnectionState | undefined {
  if (value === "connected") return "connected";
  if (value === "denied") return "denied";
  // unsupported: 프로페셔널이 아닌 Instagram 계정. 연결 실패로 다루고 문구만 따로 보여 준다.
  if (value === "failed" || value === "error" || value === "unsupported") return "failed";
  return undefined;
}

/** 채널 하나의 연결 상태. 조회 전이면 undefined, 조회가 실패하면 "failed" */
interface ChannelStatus {
  connected: boolean;
  /** 연결한 계정(Gmail 주소, 슬랙 워크스페이스 이름) */
  account?: string;
  /** Gmail 연결 정보(기간·가져오기 상태) */
  gmail?: GmailConnection;
}
type Lookup = ChannelStatus | "failed" | undefined;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object";
}

async function fetchJson(path: string): Promise<unknown> {
  const response = await fetch(path, { cache: "no-store" });
  if (!response.ok) throw new Error(`${path}: ${String(response.status)}`);
  return response.json();
}

// 슬랙은 저장하지 않으므로(ADR 0005) 연결 목록 API가 아닌 슬랙 경로로 상태를 묻는다.
async function fetchSlackStatus(): Promise<ChannelStatus> {
  const body = await fetchJson("/api/connections/slack");
  if (!isRecord(body) || typeof body.connected !== "boolean")
    throw new Error("슬랙 상태 형식 오류");
  return {
    connected: body.connected,
    account: typeof body.teamName === "string" ? body.teamName : undefined,
  };
}

// Instagram도 메시지를 저장하지 않으므로(ADR 0019) 연결 목록 API가 아닌 전용 경로로 상태를 묻는다.
async function fetchInstagramStatus(): Promise<ChannelStatus> {
  const body = await fetchJson("/api/connections/instagram");
  if (!isRecord(body) || typeof body.connected !== "boolean")
    throw new Error("Instagram 상태 형식 오류");
  return {
    connected: body.connected,
    account: typeof body.username === "string" ? `@${body.username}` : undefined,
  };
}

// Gmail은 예진의 연결 목록 API(`GET /api/connections`)에서 읽는다. 토큰은 오지 않는다.
async function fetchGmailStatus(): Promise<ChannelStatus> {
  const gmail = findGmailConnection(await fetchJson("/api/connections"));
  return gmail ? { connected: true, account: gmail.account, gmail } : { connected: false };
}

const LOOKUPS: Partial<Record<SourceChannel, () => Promise<ChannelStatus>>> = {
  gmail: fetchGmailStatus,
  slack: fetchSlackStatus,
  instagram: fetchInstagramStatus,
};

/** 해제 경로와, 해제하면 지워지는 것을 알리는 확인 문구 */
const DISCONNECT: Partial<Record<SourceChannel, { path: string; warning: string }>> = {
  gmail: {
    path: "/api/connections/gmail",
    warning: "가져온 Gmail 메일과 상대를 삭제합니다. 다른 채널은 남습니다.",
  },
  slack: {
    path: "/api/connections/slack",
    warning: "슬랙 연결을 취소합니다. 슬랙 메시지는 저장하지 않아 지울 것이 없습니다.",
  },
  instagram: {
    path: "/api/connections/instagram",
    warning:
      "Instagram 연결 정보를 삭제합니다. 메시지는 저장하지 않아 지울 것이 없습니다. Instagram 앱의 연결 권한은 Instagram 설정에서 따로 해제할 수 있습니다.",
  },
};

export function ConnectionView({ preview = false }: { preview?: boolean }) {
  const results = useCallbackResults();
  const [lookups, setLookups] = useState<Partial<Record<SourceChannel, Lookup>>>({});
  const [activeChannel, setActiveChannel] = useState<SourceChannel>();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [openedFromPicker, setOpenedFromPicker] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [disconnectError, setDisconnectError] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const [periodDraft, setPeriodDraft] = useState<number>();
  const [savingPeriod, setSavingPeriod] = useState(false);
  const [periodResult, setPeriodResult] = useState<{ ok: boolean; message: string }>();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const pickerTriggerRef = useRef<HTMLButtonElement>(null);
  const detailBackRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (preview) return;
    let isActive = true;
    for (const [channel, lookup] of Object.entries(LOOKUPS)) {
      lookup()
        .then((status) => {
          if (isActive) setLookups((current) => ({ ...current, [channel]: status }));
        })
        .catch(() => {
          if (isActive) setLookups((current) => ({ ...current, [channel]: "failed" }));
        });
    }
    return () => {
      isActive = false;
    };
  }, [preview]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if ((activeChannel || pickerOpen) && dialog && !dialog.open) dialog.showModal();
  }, [activeChannel, pickerOpen]);

  useEffect(() => {
    if (activeChannel && openedFromPicker) detailBackRef.current?.focus();
  }, [activeChannel, openedFromPicker]);

  function stateOf(channel: SourceChannel): ConnectionState {
    if (preview) return "disconnected";
    const callback = fromCallback(results.get(channel));
    const lookup = lookups[channel];
    if (lookup === "failed") return "failed";
    if (lookup === undefined)
      return callback === "denied" || callback === "failed" ? callback : "unknown";
    if (lookup.connected) return "connected";
    return callback === "denied" || callback === "failed" ? callback : "disconnected";
  }

  function openChannel(channel: SourceChannel, trigger: HTMLButtonElement) {
    triggerRef.current = trigger;
    setPickerOpen(false);
    setOpenedFromPicker(false);
    setConfirming(false);
    setDisconnectError("");
    setPeriodDraft(undefined);
    setPeriodResult(undefined);
    setActiveChannel(channel);
  }

  function openPicker(trigger: HTMLButtonElement) {
    triggerRef.current = trigger;
    setActiveChannel(undefined);
    setPickerOpen(true);
    setOpenedFromPicker(false);
    setConfirming(false);
    setDisconnectError("");
  }

  function selectFromPicker(channel: SourceChannel, trigger: HTMLButtonElement) {
    pickerTriggerRef.current = trigger;
    setPickerOpen(false);
    setOpenedFromPicker(true);
    setConfirming(false);
    setDisconnectError("");
    setPeriodDraft(undefined);
    setPeriodResult(undefined);
    setActiveChannel(channel);
  }

  // 기간을 바꿔도 이미 가져온 메일은 지우지 않는다(TC-S52). 저장 뒤 연결 목록을 다시 읽어 새로고침과 같은 값을 보인다.
  async function savePeriod(connection: GmailConnection, months: number) {
    setSavingPeriod(true);
    setPeriodResult(undefined);
    try {
      const response = await fetch("/api/connections/gmail", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ connectionId: connection.id, periodMonths: months }),
      });
      const body: unknown = await response.json().catch(() => undefined);
      setPeriodResult(periodSaveResult(response.status, isRecord(body) ? body.code : undefined));
      if (response.ok) {
        const status = await fetchGmailStatus();
        setLookups((current) => ({ ...current, gmail: status }));
        setPeriodDraft(undefined);
      }
    } catch {
      setPeriodResult(periodSaveResult(0, undefined));
    } finally {
      setSavingPeriod(false);
    }
  }

  async function disconnect(channel: SourceChannel) {
    const target = DISCONNECT[channel];
    const lookup = LOOKUPS[channel];
    if (!target || !lookup) return;
    setDisconnecting(true);
    setDisconnectError("");
    try {
      const response = await fetch(target.path, { method: "DELETE" });
      if (!response.ok) throw new Error("연결 해제 실패");
      setLookups((current) => ({ ...current, [channel]: { connected: false } }));
      setConfirming(false);
      dialogRef.current?.close();
    } catch {
      setDisconnectError("연결을 해제하지 못했습니다. 다시 시도해 주세요.");
    } finally {
      setDisconnecting(false);
    }
  }

  async function signOut() {
    setSigningOut(true);
    setSignOutError("");
    try {
      const { error } = await authClient.signOut();
      if (error) {
        setSignOutError("로그아웃을 완료하지 못했습니다. 다시 시도해 주세요.");
        setSigningOut(false);
        return;
      }
      window.location.replace("/login");
    } catch {
      setSignOutError("로그아웃을 완료하지 못했습니다. 다시 시도해 주세요.");
      setSigningOut(false);
    }
  }

  const active = CHANNELS.find(({ channel }) => channel === activeChannel);
  const activeState = active ? stateOf(active.channel) : "unknown";
  const lookup = active ? lookups[active.channel] : undefined;
  const account = typeof lookup === "object" ? lookup.account : undefined;
  const disconnectTarget = active ? DISCONNECT[active.channel] : undefined;
  const gmail =
    typeof lookup === "object" && active?.channel === "gmail" ? lookup.gmail : undefined;
  const selectedPeriod = periodDraft ?? gmail?.periodMonths;
  const notice = gmail ? importNotice(gmail) : undefined;
  const destination = preview ? "/preview" : "/inbox";
  const connectedChannels = CHANNELS.filter(({ channel }) => stateOf(channel) === "connected");
  const isLoading =
    !preview &&
    Object.keys(LOOKUPS).some((channel) => lookups[channel as SourceChannel] === undefined);
  const hasLookupError = Object.values(lookups).some((status) => status === "failed");
  const callbackError = CHANNELS.find(({ channel }) => {
    const result = fromCallback(results.get(channel));
    return result === "failed" || result === "denied";
  });

  return (
    <main className="connect-page">
      <aside className="connect-sidebar" aria-label="주 메뉴">
        <Link
          className="connect-brand"
          href={destination}
          title="팝업 채널 허브"
          aria-label="팝업 채널 허브 받은편지함으로 이동"
        >
          <span className="connect-brand-mark" aria-hidden="true">
            팝
          </span>
        </Link>
        <nav className="connect-nav">
          <Link
            className="connect-nav-link"
            href={destination}
            title="받은편지함"
            aria-label="받은편지함"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3.5 7.5h17v12h-17zM3.5 8l8.5 6 8.5-6" />
            </svg>
            <span className="connect-nav-label">받은편지함</span>
          </Link>
          <Link
            className="connect-nav-link is-current"
            href={preview ? "/preview/channels" : "/connections"}
            aria-current="page"
            title="계정 연동"
            aria-label="계정 연동"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M8 8V5.5A2.5 2.5 0 0 1 10.5 3h3A2.5 2.5 0 0 1 16 5.5V8M8 16v2.5a2.5 2.5 0 0 0 2.5 2.5h3a2.5 2.5 0 0 0 2.5-2.5V16M4 9h16v6H4z" />
            </svg>
            <span className="connect-nav-label">계정 연동</span>
          </Link>
        </nav>
        {!preview && (
          <div className="connect-sidebar-footer">
            <button
              className="connect-logout"
              type="button"
              title="로그아웃"
              aria-label={signingOut ? "로그아웃 중" : "로그아웃"}
              disabled={signingOut}
              onClick={() => {
                void signOut();
              }}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M10 4H5v16h5M14 8l4 4-4 4M8 12h10" />
              </svg>
              <span className="connect-nav-label">{signingOut ? "로그아웃 중…" : "로그아웃"}</span>
            </button>
          </div>
        )}
      </aside>
      <section className="connect-stage">
        <div className="connect-layout">
          <header className="connect-intro">
            <p className="connect-eyebrow">ACCOUNTS</p>
            <h1>계정 연동</h1>
            <p>받은편지함에 연결된 계정을 확인하고 채널을 추가할 수 있어요.</p>
          </header>
          <section className="connect-content" aria-label="연결된 계정">
            {signOutError && (
              <p className="connection-feedback" role="alert">
                {signOutError}
              </p>
            )}
            {callbackError && (
              <p className="connection-feedback" role="status">
                {fromCallback(results.get(callbackError.channel)) === "denied"
                  ? CHANNEL_LABELS[callbackError.channel] +
                    " 연결을 취소했습니다. 필요할 때 다시 연결할 수 있습니다."
                  : results.get(callbackError.channel) === "unsupported"
                    ? "Instagram은 프로페셔널(비즈니스·크리에이터) 계정만 연결할 수 있습니다. 개인 계정은 Instagram 설정에서 프로페셔널로 전환한 뒤 다시 연결해 주세요."
                    : CHANNEL_LABELS[callbackError.channel] +
                      " 연결을 완료하지 못했습니다. 다시 시도해 주세요."}
              </p>
            )}
            {hasLookupError && (
              <p className="connection-feedback" role="status">
                일부 연결 상태를 확인하지 못했습니다. 잠시 후 새로고침해 주세요.
              </p>
            )}
            <div className="section-heading">
              <div>
                <h2>연결된 계정</h2>
                <p>연결된 서비스의 대화가 받은편지함에 모입니다.</p>
              </div>
              <div className="section-heading-actions">
                {connectedChannels.length > 0 && (
                  <span
                    className="account-count"
                    aria-label={`연결된 계정 ${String(connectedChannels.length)}개`}
                  >
                    {connectedChannels.length}
                  </span>
                )}
                <button
                  className="account-add-quick"
                  type="button"
                  title="채널 추가"
                  aria-label="채널 추가"
                  onClick={(event) => {
                    openPicker(event.currentTarget);
                  }}
                >
                  ＋
                </button>
              </div>
            </div>
            {connectedChannels.length > 0 ? (
              <ul className="account-list">
                {connectedChannels.map(({ channel }) => {
                  const channelLookup = lookups[channel];
                  const accountName =
                    typeof channelLookup === "object" ? channelLookup.account : undefined;
                  return (
                    <li key={channel}>
                      <button
                        type="button"
                        className="account-row"
                        aria-label={CHANNEL_LABELS[channel] + " 계정 관리"}
                        onClick={(event) => {
                          openChannel(channel, event.currentTarget);
                        }}
                      >
                        <span className={"account-icon " + channel} aria-hidden="true">
                          <Image
                            src={"/channel-icons/" + channel + ".jpg"}
                            alt=""
                            width={48}
                            height={48}
                          />
                        </span>
                        <span className="account-copy">
                          <strong>{CHANNEL_LABELS[channel]}</strong>
                          <small>{accountName ?? "연결된 계정"}</small>
                        </span>
                        <span className="account-status">
                          <span className="status-dot" aria-hidden="true" />
                          연결됨
                        </span>
                        <span className="account-manage">
                          관리 <span aria-hidden="true">›</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="account-empty" role="status">
                <span className="empty-mark" aria-hidden="true">
                  <svg viewBox="0 0 24 24" focusable="false">
                    <path d="M4 6.5h16v12H4zM4 12h4l1.5 2h5l1.5-2h4" />
                  </svg>
                </span>
                <strong>
                  {isLoading ? "연결 계정을 확인하고 있어요" : "아직 연결된 계정이 없어요"}
                </strong>
                <p>
                  {isLoading ? "잠시만 기다려 주세요." : "채널을 연결하면 대화가 여기에 모여요."}
                </p>
              </div>
            )}
            <div className="connect-add-wrap">
              <button
                className="connect-add"
                type="button"
                onClick={(event) => {
                  openPicker(event.currentTarget);
                }}
              >
                <span aria-hidden="true">＋</span> 채널 추가
              </button>
            </div>
          </section>
        </div>
      </section>
      <dialog
        ref={dialogRef}
        className="channel-dialog"
        aria-labelledby="channel-dialog-title"
        onClose={() => {
          setPickerOpen(false);
          setActiveChannel(undefined);
          setOpenedFromPicker(false);
          setConfirming(false);
          triggerRef.current?.focus();
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
      >
        {pickerOpen && !active && (
          <section className="channel-picker">
            <div className="picker-header">
              <div>
                <p className="connect-eyebrow">CHANNELS</p>
                <h2 id="channel-dialog-title">채널 추가</h2>
                <p>받은편지함에 연결할 서비스를 선택하세요.</p>
              </div>
              <button
                className="sheet-close"
                type="button"
                aria-label="닫기"
                onClick={() => dialogRef.current?.close()}
              >
                ×
              </button>
            </div>
            <div className="picker-grid">
              {CHANNELS.map(({ channel, blockedReason }) => {
                const channelState = stateOf(channel);
                const badge =
                  channelState === "connected"
                    ? "연결됨"
                    : blockedReason
                      ? "준비 중"
                      : channelState === "failed" || channelState === "denied"
                        ? "확인 필요"
                        : channelState === "unknown" && !preview
                          ? "확인 중"
                          : "연결하기";
                return (
                  <button
                    type="button"
                    key={channel}
                    className={
                      "picker-option" +
                      (channelState === "connected" ? " is-connected" : "") +
                      (blockedReason ? " is-blocked" : "")
                    }
                    aria-label={CHANNEL_LABELS[channel] + ", " + badge}
                    onClick={(event) => {
                      selectFromPicker(channel, event.currentTarget);
                    }}
                  >
                    <span className={"picker-icon " + channel} aria-hidden="true">
                      <Image
                        src={"/channel-icons/" + channel + ".jpg"}
                        alt=""
                        width={56}
                        height={56}
                      />
                    </span>
                    <strong>{CHANNEL_LABELS[channel]}</strong>
                    <small>{badge}</small>
                  </button>
                );
              })}
            </div>
          </section>
        )}
        {active && (
          <div className="channel-sheet">
            <div className="sheet-header">
              {openedFromPicker ? (
                <button
                  className="sheet-back"
                  type="button"
                  aria-label="채널 목록으로 돌아가기"
                  onClick={() => {
                    setActiveChannel(undefined);
                    setPickerOpen(true);
                    setConfirming(false);
                    window.requestAnimationFrame(() => pickerTriggerRef.current?.focus());
                  }}
                  ref={detailBackRef}
                >
                  ‹
                </button>
              ) : (
                <span className="sheet-header-spacer" />
              )}
              <a
                className="sheet-browser-login"
                href={active.browserLoginUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${CHANNEL_LABELS[active.channel]} 브라우저에서 로그인하기 (새 탭)`}
              >
                브라우저에서 로그인하기 <span aria-hidden="true">↗</span>
              </a>
              <button
                className="sheet-close"
                type="button"
                aria-label="닫기"
                onClick={() => dialogRef.current?.close()}
              >
                ×
              </button>
            </div>
            <div className="sheet-content">
              <span className={"sheet-icon " + active.channel}>
                <Image src={`/channel-icons/${active.channel}.jpg`} alt="" width={72} height={72} />
              </span>
              <p className="connect-eyebrow">CHANNEL ACCOUNT</p>
              <h2 id="channel-dialog-title">{CHANNEL_LABELS[active.channel]}</h2>
              {activeState === "connected" ? (
                <>
                  <p className="sheet-connected">
                    <span className="status-dot" aria-hidden="true" /> 연결됨
                  </p>
                  <p className="sheet-account">{account ?? "연결된 계정"}</p>
                </>
              ) : active.blockedReason ? (
                <p className="sheet-note is-warning">{active.blockedReason}</p>
              ) : (
                <p>{active.scope}</p>
              )}
              {preview && active.startPath && (
                <p className="sheet-note">연동은 로그인 후 진행할 수 있습니다.</p>
              )}
              {!preview && (activeState === "failed" || activeState === "denied") && (
                <p className="sheet-error" role="status">
                  연결 상태를 확인해 주세요.
                </p>
              )}
              {disconnectError && (
                <p className="sheet-error" role="alert">
                  {disconnectError}
                </p>
              )}
              {gmail && selectedPeriod !== undefined && (
                <div className="period-setting">
                  <label htmlFor="gmail-period">가져올 기간</label>
                  <select
                    id="gmail-period"
                    value={selectedPeriod}
                    disabled={savingPeriod}
                    onChange={(event) => {
                      setPeriodDraft(Number(event.target.value));
                      setPeriodResult(undefined);
                    }}
                  >
                    {periodChoices(gmail.periodMonths).map((months) => (
                      <option key={months} value={months}>
                        최근 {periodLabel(months)}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="sheet-secondary"
                    disabled={savingPeriod || selectedPeriod === gmail.periodMonths}
                    onClick={() => {
                      void savePeriod(gmail, selectedPeriod);
                    }}
                  >
                    {savingPeriod ? "저장 중…" : "저장"}
                  </button>
                  <p className="sheet-note">기간을 줄여도 이미 가져온 메일은 그대로 남습니다.</p>
                  {notice && (
                    <p className="sheet-note" role="status">
                      {notice}
                    </p>
                  )}
                  {periodResult && (
                    <p
                      className={periodResult.ok ? "sheet-note" : "sheet-error"}
                      role={periodResult.ok ? "status" : "alert"}
                    >
                      {periodResult.message}
                    </p>
                  )}
                </div>
              )}
              {activeState === "connected" && disconnectTarget ? (
                <div className="sheet-danger-zone">
                  {confirming ? (
                    <div className="sheet-confirm">
                      <p>{disconnectTarget.warning}</p>
                      <button
                        type="button"
                        className="sheet-danger"
                        disabled={disconnecting}
                        onClick={() => {
                          void disconnect(active.channel);
                        }}
                      >
                        연결 해제
                      </button>
                      <button
                        type="button"
                        className="sheet-secondary"
                        disabled={disconnecting}
                        onClick={() => {
                          setConfirming(false);
                        }}
                      >
                        취소
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="sheet-remove-trigger"
                      onClick={() => {
                        setConfirming(true);
                      }}
                    >
                      연결 해제
                    </button>
                  )}
                </div>
              ) : active.startPath ? (
                preview ? (
                  <button
                    className="sheet-primary"
                    type="button"
                    onClick={() => {
                      dialogRef.current?.close();
                    }}
                  >
                    계속
                  </button>
                ) : (
                  <a className="sheet-primary" href={active.startPath}>
                    계속
                  </a>
                )
              ) : (
                <button className="sheet-primary" type="button" disabled>
                  계속
                </button>
              )}
            </div>
          </div>
        )}
      </dialog>
    </main>
  );
}
