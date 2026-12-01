"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import Image from "next/image";
import "./connections.css";
import { authClient } from "@/lib/auth/client";
import { CHANNEL_LABELS } from "@/lib/conversations";
import type { SourceChannel } from "@/lib/messages";
import { requestGmailRetry } from "../inbox/gmail";
import { KakaoReadiness } from "./KakaoReadiness";
import {
  findGmailConnection,
  gmailAttention,
  importNotice,
  periodChoices,
  periodLabel,
  periodSaveResult,
  type GmailConnection,
} from "./gmail-connection";

// Gmail·슬랙·Instagram 버튼은 각 채널의 연결 경로로 보낸다.
type ConnectionState = "unknown" | "disconnected" | "connected" | "denied" | "failed";

interface ChannelInfo {
  channel: SourceChannel;
  details: { label: string; value: string }[];
  /** 연결을 시작하는 경로 */
  startPath?: string;
  /** 아직 연결 기능을 사용할 수 없는 이유 */
  blockedReason?: string;
}

const CHANNELS: ChannelInfo[] = [
  {
    channel: "gmail",
    details: [
      { label: "메일", value: "받은 메일과 보낸 메일" },
      { label: "가져오기", value: "처음 연결 시 최근 3개월 · 이후 자동 반영" },
      { label: "첨부 파일", value: "이미지와 PDF 미리보기 · 10MiB 이하" },
    ],
    startPath: "/api/connections/gmail/start",
  },
  {
    channel: "slack",
    details: [
      { label: "대화", value: "DM · 그룹 DM · 채널 · 스레드 답글" },
      { label: "가져오기", value: "최근 60일 · 받은편지함을 열 때" },
      { label: "보관", value: "메시지 본문을 서버에 저장하지 않음" },
    ],
    startPath: "/api/connections/slack/start",
  },
  {
    channel: "kakao",
    details: [
      { label: "연결 방식", value: "Mac 보조 프로그램 · 손쉬운 사용 권한" },
      { label: "보관", value: "메시지 본문을 서버로 보내지 않음" },
    ],
    blockedReason:
      "카카오 서면 확인 전에는 공개·유료 배포를 보류합니다. 여기서 열려 있는 KakaoTalk 대화방을 한 번 읽을 수 있으며 연결 상태는 바꾸지 않습니다.",
  },
  {
    channel: "instagram",
    details: [
      { label: "계정", value: "프로페셔널 계정 · 등록된 테스트 계정" },
      { label: "대화", value: "1:1 DM · 대화별 최신 20개" },
      { label: "보관", value: "메시지 본문을 서버에 저장하지 않음" },
    ],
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
  // unsupported: 프로페셔널이 아닌 Instagram 계정. expired: Gmail 동의 확인값 만료(TC-F24).
  // 둘 다 연결 실패로 다루고 문구만 따로 보여 준다.
  if (value === "failed" || value === "error" || value === "unsupported" || value === "expired") {
    return "failed";
  }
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
  const [confirming, setConfirming] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [disconnectError, setDisconnectError] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const [withdrawText, setWithdrawText] = useState("");
  const [withdrawing, setWithdrawing] = useState(false);
  const [withdrawError, setWithdrawError] = useState("");
  const withdrawRef = useRef<HTMLDialogElement>(null);
  const [periodDraft, setPeriodDraft] = useState<number>();
  const [savingPeriod, setSavingPeriod] = useState(false);
  const [periodResult, setPeriodResult] = useState<{ ok: boolean; message: string }>();
  const [retrying, setRetrying] = useState(false);
  const [retryResult, setRetryResult] = useState<{ ok: boolean; message: string }>();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  function startOAuth(path: string) {
    window.location.assign(path);
  }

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
    if (activeChannel && dialog && !dialog.open) dialog.showModal();
  }, [activeChannel]);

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
    setConfirming(false);
    setDisconnectError("");
    setPeriodDraft(undefined);
    setPeriodResult(undefined);
    setRetryResult(undefined);
    const target = CHANNELS.find((item) => item.channel === channel);
    const status = lookups[channel];
    if (
      !preview &&
      target?.startPath &&
      (status === undefined ||
        (typeof status === "object" &&
          (!status.connected ||
            (channel === "gmail" && status.gmail?.failureKind === "reauth_required"))))
    ) {
      window.location.assign(target.startPath);
      return;
    }
    setActiveChannel(channel);
  }

  async function retryLookup(channel: SourceChannel) {
    const lookup = LOOKUPS[channel];
    if (!lookup) return;
    setLookups((current) => ({ ...current, [channel]: undefined }));
    try {
      const status = await lookup();
      setLookups((current) => ({ ...current, [channel]: status }));
    } catch {
      setLookups((current) => ({ ...current, [channel]: "failed" }));
    }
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

  // 자동 재시도를 모두 쓴 Gmail을 다음 동기화에 다시 가져오도록 예약한다(TC-S54·S82).
  async function retryImport(connection: GmailConnection) {
    setRetrying(true);
    setRetryResult(undefined);
    const result = await requestGmailRetry(connection.id);
    setRetryResult(
      result.ok
        ? { ok: true, message: "다시 가져오도록 예약했습니다. 잠시 뒤 받은편지함에 반영됩니다." }
        : { ok: false, message: result.message },
    );
    try {
      const status = await fetchGmailStatus();
      setLookups((current) => ({ ...current, gmail: status }));
    } catch {
      // 예약 결과는 이미 보였으니 상태는 다음에 화면을 열 때 다시 읽는다.
    }
    setRetrying(false);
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

  /** 계정 탈퇴(TC-S77). 확인 문구를 보내 모든 데이터를 지우고 로그인 화면으로 돌아간다 */
  async function withdraw() {
    setWithdrawing(true);
    setWithdrawError("");
    try {
      const response = await fetch("/api/account", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: withdrawText }),
      });
      if (!response.ok) throw new Error("탈퇴 실패");
      await authClient.signOut().catch(() => undefined);
      window.location.replace("/login");
    } catch {
      setWithdrawError("탈퇴를 완료하지 못했습니다. 다시 시도해 주세요.");
      setWithdrawing(false);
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
  const attention = gmail ? gmailAttention(gmail) : undefined;
  const destination = preview ? "/preview" : "/inbox";
  const hasLookupError = Object.values(lookups).some((status) => status === "failed");
  const callbackSuccess = CHANNELS.find(
    ({ channel }) =>
      results.get(channel) === "connected" &&
      stateOf(channel) === "connected" &&
      !(
        channel === "gmail" &&
        typeof lookups.gmail === "object" &&
        lookups.gmail.gmail?.failureKind === "reauth_required"
      ),
  );
  const callbackError = CHANNELS.find(({ channel }) => {
    const result = fromCallback(results.get(channel));
    return result === "failed" || result === "denied";
  });

  return (
    <main className="connect-page">
      <header className="connect-top">
        <Link className="connect-back" href={destination} aria-label="받은편지함으로 이동">
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="m14 5-7 7 7 7" />
          </svg>
        </Link>
        {!preview && (
          <div className="connect-account-actions">
            <button
              className="connect-logout"
              type="button"
              disabled={signingOut}
              onClick={() => {
                void signOut();
              }}
            >
              {signingOut ? "로그아웃 중…" : "로그아웃"}
            </button>
            <button
              className="connect-logout"
              type="button"
              onClick={() => {
                setWithdrawText("");
                setWithdrawError("");
                withdrawRef.current?.showModal();
              }}
            >
              계정 탈퇴
            </button>
          </div>
        )}
      </header>
      <div className="connect-layout">
        <section className="connect-intro">
          <h1>계정 연동</h1>
        </section>
        <section className="connect-content" aria-label="연동할 계정">
          {signOutError && (
            <p className="connection-feedback" role="alert">
              {signOutError}
            </p>
          )}
          {callbackSuccess && (
            <p className="connection-success" role="status">
              {CHANNEL_LABELS[callbackSuccess.channel]} 계정이 연동되었습니다.
            </p>
          )}
          {callbackError && (
            <p className="connection-feedback" role="status">
              {fromCallback(results.get(callbackError.channel)) === "denied"
                ? CHANNEL_LABELS[callbackError.channel] +
                  " 연결을 취소했습니다. 필요할 때 다시 연결할 수 있습니다."
                : results.get(callbackError.channel) === "unsupported"
                  ? "Instagram은 프로페셔널(비즈니스·크리에이터) 계정만 연결할 수 있습니다."
                  : results.get(callbackError.channel) === "expired"
                    ? CHANNEL_LABELS[callbackError.channel] +
                      " 연결 요청 시간이 지났습니다. 다시 연결해 주세요."
                    : CHANNEL_LABELS[callbackError.channel] +
                      " 연결을 완료하지 못했습니다. 다시 시도해 주세요."}
            </p>
          )}
          {hasLookupError && (
            <p className="connection-feedback" role="status">
              일부 연결 상태를 확인하지 못했습니다. 해당 채널에서 다시 확인해 주세요.
            </p>
          )}
          <div className="channel-choices">
            {CHANNELS.map(({ channel }) => {
              const state = stateOf(channel);
              const connected = state === "connected";
              const lookup = lookups[channel];
              const tileAttention =
                channel === "gmail" && typeof lookup === "object" && lookup.gmail
                  ? gmailAttention(lookup.gmail)
                  : undefined;
              const needsAttention = tileAttention !== undefined;
              const status = preview
                ? undefined
                : channel === "kakao"
                  ? "Mac에서 확인"
                  : tileAttention === "reauth"
                    ? "다시 연결"
                    : tileAttention === "retry"
                      ? "가져오기 실패"
                      : state === "connected"
                        ? "연결됨"
                        : state === "unknown"
                          ? "확인 중"
                          : state === "denied"
                            ? "연결 취소됨"
                            : state === "failed"
                              ? "확인 필요"
                              : "연결하기";
              return (
                <button
                  type="button"
                  key={channel}
                  className={`channel-choice ${connected && !needsAttention ? "is-selected" : ""}`}
                  aria-label={`${CHANNEL_LABELS[channel]}${status ? ` · ${status}` : ""}`}
                  onClick={(event) => {
                    openChannel(channel, event.currentTarget);
                  }}
                >
                  <span className={`connect-channel-icon ${channel}`} aria-hidden="true">
                    <Image src={`/channel-icons/${channel}.jpg`} alt="" width={64} height={64} />
                  </span>
                  <span className="choice-text">
                    <strong>{CHANNEL_LABELS[channel]}</strong>
                  </span>
                  {status && (
                    <span
                      className={`choice-status ${needsAttention || state === "failed" || state === "denied" ? "attention" : connected ? "connected" : ""}`}
                    >
                      {status}
                    </span>
                  )}
                  {connected && !needsAttention && (
                    <span className="choice-check" aria-hidden="true">
                      ✓
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <div className="choose-footer">
            <Link className="connect-primary" href={destination}>
              받은편지함으로 이동
            </Link>
          </div>
        </section>
      </div>
      <dialog
        ref={dialogRef}
        className="channel-dialog"
        aria-labelledby="channel-dialog-title"
        onClose={() => {
          setActiveChannel(undefined);
          setConfirming(false);
          triggerRef.current?.focus();
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
      >
        {active && (
          <div className="channel-sheet">
            <div className="sheet-header">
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
              <h2 id="channel-dialog-title">{CHANNEL_LABELS[active.channel]} 연동</h2>
              {activeState === "connected" ? (
                <>
                  <p className="sheet-connected">
                    <span
                      className={`status-dot ${attention ? "needs-attention" : ""}`}
                      aria-hidden="true"
                    />
                    {attention === "reauth"
                      ? "권한 만료"
                      : attention === "retry"
                        ? "가져오기 실패"
                        : "연결됨"}
                  </p>
                  <p className="sheet-account">{account ?? "연결된 계정"}</p>
                </>
              ) : active.blockedReason ? (
                <p className="sheet-note is-warning">{active.blockedReason}</p>
              ) : null}
              <dl className="sheet-details" aria-label="연결 정보">
                {active.details.map(({ label, value }) => (
                  <div className="sheet-detail" key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
              {active.channel === "kakao" && <KakaoReadiness canRead={!preview} />}
              {preview && active.startPath && (
                <p className="sheet-note">연동은 로그인 후 진행할 수 있습니다.</p>
              )}
              {!preview && lookup === "failed" && (
                <p className="sheet-error" role="status">
                  연결 상태를 확인하지 못했습니다. 다시 시도해 주세요.
                </p>
              )}
              {!preview &&
                lookup !== "failed" &&
                (activeState === "failed" || activeState === "denied") && (
                  <p className="sheet-error" role="status">
                    {activeState === "denied"
                      ? "연결을 취소했습니다."
                      : "연결하지 못했습니다. 다시 시도해 주세요."}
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
                  {retryResult && (
                    <p
                      className={retryResult.ok ? "sheet-note" : "sheet-error"}
                      role={retryResult.ok ? "status" : "alert"}
                    >
                      {retryResult.message}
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
                  {!confirming && gmail && attention === "retry" && (
                    <button
                      className="sheet-primary sheet-reconnect"
                      type="button"
                      disabled={retrying}
                      onClick={() => {
                        void retryImport(gmail);
                      }}
                    >
                      {retrying ? "예약 중…" : "다시 시도"}
                    </button>
                  )}
                  {!confirming && attention === "reauth" && active.startPath && (
                    <button
                      className="sheet-primary sheet-reconnect"
                      type="button"
                      onClick={() => {
                        if (active.startPath) startOAuth(active.startPath);
                      }}
                    >
                      다시 연결하기
                    </button>
                  )}
                  {!confirming && (
                    <button
                      className="sheet-primary sheet-done"
                      type="button"
                      onClick={() => dialogRef.current?.close()}
                    >
                      완료
                    </button>
                  )}
                </div>
              ) : active.startPath && !preview ? (
                lookup === "failed" ? (
                  <button
                    className="sheet-primary"
                    type="button"
                    onClick={() => {
                      void retryLookup(active.channel);
                    }}
                  >
                    연결 상태 다시 확인
                  </button>
                ) : lookup === undefined ? (
                  <p className="sheet-note" role="status">
                    연결 상태 확인 중…
                  </p>
                ) : (
                  <button
                    className="sheet-primary"
                    type="button"
                    onClick={() => {
                      if (active.startPath) startOAuth(active.startPath);
                    }}
                  >
                    다시 시도
                  </button>
                )
              ) : null}
            </div>
          </div>
        )}
      </dialog>
      <dialog
        ref={withdrawRef}
        className="channel-dialog"
        aria-labelledby="withdraw-dialog-title"
        onClick={(event) => {
          if (event.target === event.currentTarget && !withdrawing) event.currentTarget.close();
        }}
      >
        <div className="channel-sheet">
          <div className="sheet-content">
            <h2 id="withdraw-dialog-title">계정 탈퇴</h2>
            <div className="sheet-confirm">
              <p>
                연결한 모든 채널의 토큰 취소를 시도하고, 가져온 메시지·상대·연결 정보와 로그인
                정보를 모두 삭제합니다. 되돌릴 수 없고, 백업에는 보관 기간 동안 남을 수 있습니다.
              </p>
              <label className="withdraw-label">
                계속하려면 <strong>탈퇴</strong>를 입력해 주세요
                <input
                  className="withdraw-input"
                  value={withdrawText}
                  disabled={withdrawing}
                  autoComplete="off"
                  onChange={(event) => {
                    setWithdrawText(event.target.value);
                  }}
                />
              </label>
              {withdrawError && (
                <p className="sheet-error" role="alert">
                  {withdrawError}
                </p>
              )}
              <button
                type="button"
                className="sheet-danger"
                disabled={withdrawing || withdrawText !== "탈퇴"}
                onClick={() => {
                  void withdraw();
                }}
              >
                {withdrawing ? "삭제 중…" : "계정 삭제"}
              </button>
              <button
                type="button"
                className="sheet-secondary"
                disabled={withdrawing}
                onClick={() => withdrawRef.current?.close()}
              >
                취소
              </button>
            </div>
          </div>
        </div>
      </dialog>
    </main>
  );
}
