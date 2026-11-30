"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import "./connections.css";
import { CHANNEL_LABELS } from "@/lib/conversations";
import type { SourceChannel } from "@/lib/messages";

// Gmail·슬랙 버튼은 실제 연결 경로로 보낸다(PRD Gmail 연결, 슬랙 연결).
type ConnectionState = "unknown" | "disconnected" | "connected" | "denied" | "failed";

interface ChannelInfo {
  channel: SourceChannel;
  scope: string;
  /** 연결을 시작하는 경로 */
  startPath?: string;
  /** 연결 방식이 정해지지 않아 아직 연결할 수 없으면 그 이유 */
  blockedReason?: string;
}

const CHANNELS: ChannelInfo[] = [
  {
    channel: "gmail",
    scope: "받은 메일과 보낸 메일, 최근 3개월",
    startPath: "/api/connections/gmail/start",
  },
  {
    channel: "slack",
    scope:
      "DM, 그룹 DM, 채널과 스레드 답글, 최근 60일. 저장하지 않고 받은편지함을 열 때 불러옵니다",
    startPath: "/api/connections/slack/start",
  },
  {
    channel: "kakao",
    scope: "개인·단체 대화",
    blockedReason: "화면 직접 읽기 방식을 검증 중입니다 (ADR 0001)",
  },
  {
    channel: "instagram",
    scope: "DM",
    blockedReason: "화면 직접 읽기 방식을 검증 중입니다 (ADR 0006)",
  },
];

const STATUS: Record<
  ConnectionState,
  { label: string; variant: "success" | "error" | "warning" | "neutral" }
> = {
  unknown: { label: "확인 전", variant: "neutral" },
  disconnected: { label: "연결 안 됨", variant: "neutral" },
  connected: { label: "연결됨", variant: "success" },
  denied: { label: "권한을 허용하지 않음", variant: "warning" },
  failed: { label: "연결 실패", variant: "error" },
};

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
  if (value === "failed" || value === "error") return "failed";
  return undefined;
}

/** 채널 하나의 연결 상태. 조회 전이면 undefined, 조회가 실패하면 "failed" */
interface ChannelStatus {
  connected: boolean;
  /** 연결한 계정(Gmail 주소, 슬랙 워크스페이스 이름) */
  account?: string;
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

// Gmail은 예진의 연결 목록 API(`GET /api/connections`)에서 읽는다. 토큰은 오지 않는다.
async function fetchGmailStatus(): Promise<ChannelStatus> {
  const body = await fetchJson("/api/connections");
  if (!isRecord(body) || !Array.isArray(body.connections)) throw new Error("연결 목록 형식 오류");
  const gmail = body.connections
    .filter(isRecord)
    .find((item) => item.channel === "gmail" && item.status === "connected");
  return gmail
    ? { connected: true, account: typeof gmail.account === "string" ? gmail.account : undefined }
    : { connected: false };
}

const LOOKUPS: Partial<Record<SourceChannel, () => Promise<ChannelStatus>>> = {
  gmail: fetchGmailStatus,
  slack: fetchSlackStatus,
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
};

const SELECTION_KEY = "popup-channel-selection";

function readSelection(preview: boolean): string {
  try {
    return sessionStorage.getItem(preview ? `${SELECTION_KEY}-preview` : SELECTION_KEY) ?? "[]";
  } catch {
    return "[]";
  }
}
function parseSelection(raw: string): SourceChannel[] {
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return CHANNELS.filter(({ channel }) => value.includes(channel)).map(({ channel }) => channel);
  } catch {
    return [];
  }
}

export function ConnectionView({ preview = false }: { preview?: boolean }) {
  const results = useCallbackResults();
  const [lookups, setLookups] = useState<Partial<Record<SourceChannel, Lookup>>>({});
  const [confirming, setConfirming] = useState<SourceChannel>();
  const [disconnecting, setDisconnecting] = useState<SourceChannel>();
  const savedSelection = useSyncExternalStore(
    noSubscribe,
    () => readSelection(preview),
    () => "[]",
  );
  const [choices, setChoices] = useState<SourceChannel[] | null>(null);
  const selected = choices ?? parseSelection(savedSelection);
  const [step, setStep] = useState<"choose" | "connect" | null>(null);
  const hasCallback = CHANNELS.some(({ channel }) => results.has(channel));
  const currentStep = step ?? (hasCallback ? "connect" : "choose");

  function toggle(channel: SourceChannel) {
    setChoices(
      selected.includes(channel)
        ? selected.filter((item) => item !== channel)
        : [...selected, channel],
    );
  }

  function continueToConnections() {
    try {
      sessionStorage.setItem(
        preview ? `${SELECTION_KEY}-preview` : SELECTION_KEY,
        JSON.stringify(selected),
      );
    } catch {
      /* Selection remains in memory. */
    }
    setStep("connect");
  }

  function refresh(channel: SourceChannel) {
    const lookup = LOOKUPS[channel];
    if (!lookup) return Promise.resolve();
    return lookup()
      .then((status) => {
        setLookups((current) => ({ ...current, [channel]: status }));
      })
      .catch(() => {
        setLookups((current) => ({ ...current, [channel]: "failed" }));
      });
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

  function stateOf(channel: SourceChannel): ConnectionState {
    const callback = fromCallback(results.get(channel));
    const lookup = lookups[channel];
    if (lookup === "failed") return callback ?? "failed";
    if (lookup === undefined) return callback ?? "unknown";
    if (lookup.connected) return "connected";
    return callback === "denied" || callback === "failed" ? callback : "disconnected";
  }

  async function disconnect(channel: SourceChannel) {
    const target = DISCONNECT[channel];
    if (!target) return;
    setDisconnecting(channel);
    try {
      await fetch(target.path, { method: "DELETE" });
    } finally {
      await refresh(channel);
      setConfirming(undefined);
      setDisconnecting(undefined);
    }
  }

  const connectedCount = preview
    ? 0
    : CHANNELS.filter(({ channel }) => stateOf(channel) === "connected").length;

  const visibleChannels = CHANNELS.filter(
    ({ channel }) => selected.includes(channel) || stateOf(channel) === "connected",
  );
  const destination = preview ? "/preview" : "/inbox";

  return (
    <main className="connect-page">
      <header className="connect-top">
        <Link className="connect-brand" href={destination}>
          <span>모</span>
          <strong>모아</strong>
          <small>팝업 채널 허브</small>
        </Link>
        <Link className="connect-skip" href={destination}>
          {preview ? "미리보기로" : "나중에 하기"}
        </Link>
      </header>
      <div className="connect-layout">
        <section className="connect-intro">
          <span className="connect-eyebrow">내 대화 모으기</span>
          <h1>
            {currentStep === "choose" ? (
              <>
                어떤 채널을
                <br />
                사용하고 계세요?
              </>
            ) : (
              <>
                선택한 채널을
                <br />
                연결해 주세요.
              </>
            )}
          </h1>
          <p>
            {currentStep === "choose"
              ? "자주 쓰는 채널을 골라 주세요. 여러 개를 선택할 수 있어요."
              : "각 채널을 하나씩 연결하면 대화를 한곳에서 확인할 수 있어요."}
          </p>
          <div className="connect-intro-note">
            <span>✳</span>
            <p>
              채널은 언제든 다시 선택하고
              <br />
              연결할 수 있어요.
            </p>
          </div>
        </section>
        <section
          className="connect-content"
          aria-label={currentStep === "choose" ? "사용 중인 채널 선택" : "선택한 채널 연결"}
        >
          {preview && (
            <p className="connect-preview">화면 미리보기 · 실제 계정은 연결되지 않습니다.</p>
          )}
          {currentStep === "choose" ? (
            <>
              <div className="connect-heading">
                <div>
                  <h2>사용하는 채널</h2>
                  <p>한 번에 여러 채널을 선택해 주세요.</p>
                </div>
                {connectedCount > 0 ? (
                  <button
                    className="edit-choices"
                    onClick={() => {
                      setStep("connect");
                    }}
                  >
                    연결 관리
                  </button>
                ) : (
                  <span>{selected.length}개 선택</span>
                )}
              </div>
              <div className="channel-choices">
                {CHANNELS.map(({ channel, scope, blockedReason }) => {
                  const checked = selected.includes(channel);
                  return (
                    <button
                      type="button"
                      key={channel}
                      className={`channel-choice ${checked ? "is-selected" : ""}`}
                      aria-pressed={checked}
                      onClick={() => {
                        toggle(channel);
                      }}
                    >
                      <span className={`connect-channel-icon ${channel}`} aria-hidden="true">
                        {channel === "gmail"
                          ? "M"
                          : channel === "slack"
                            ? "✳"
                            : channel === "kakao"
                              ? "K"
                              : "◎"}
                      </span>
                      <span className="choice-text">
                        <strong>{CHANNEL_LABELS[channel]}</strong>
                        <small>
                          {channel === "gmail"
                            ? "이메일"
                            : channel === "slack"
                              ? "업무 대화"
                              : scope}
                        </small>
                      </span>
                      {blockedReason && <span className="choice-upcoming">준비 중</span>}
                      <span className="choice-check" aria-hidden="true">
                        {checked ? "✓" : ""}
                      </span>
                    </button>
                  );
                })}
              </div>
              <button
                className="connect-primary"
                disabled={selected.length === 0}
                onClick={continueToConnections}
              >
                선택한 채널 계속하기{selected.length > 0 && ` · ${String(selected.length)}개`}
              </button>
              <p className="connect-footnote">선택한 것만으로 계정이 연결되지는 않아요.</p>
            </>
          ) : (
            <>
              <div className="connect-heading">
                <div>
                  <h2>채널 연결</h2>
                  <p>연결할 계정을 각각 확인해 주세요.</p>
                </div>
                <button
                  className="edit-choices"
                  onClick={() => {
                    setStep("choose");
                  }}
                >
                  선택 변경
                </button>
              </div>
              <div className="connect-list">
                {visibleChannels.map(({ channel, scope, startPath, blockedReason }) => {
                  const state = preview ? "disconnected" : stateOf(channel);
                  const lookup = lookups[channel];
                  const account = typeof lookup === "object" ? lookup.account : undefined;
                  const disconnectTarget = DISCONNECT[channel];
                  return (
                    <article className="connect-row" key={channel}>
                      <span className={`connect-channel-icon ${channel}`} aria-hidden="true">
                        {channel === "gmail"
                          ? "M"
                          : channel === "slack"
                            ? "✳"
                            : channel === "kakao"
                              ? "K"
                              : "◎"}
                      </span>
                      <div className="connect-row-main">
                        <div className="connect-row-title">
                          <strong>{CHANNEL_LABELS[channel]}</strong>
                          <span
                            className={`connection-state ${state === "connected" ? "is-connected" : ""}`}
                          >
                            {blockedReason
                              ? "준비 중"
                              : account && state === "connected"
                                ? `연결됨 · ${account}`
                                : STATUS[state].label}
                          </span>
                        </div>
                        <p>{scope}</p>
                        {blockedReason && (
                          <p className="connect-muted">연결 기능을 준비하고 있어요.</p>
                        )}
                        {disconnectTarget && state === "connected" && confirming === channel && (
                          <div className="disconnect-confirm">
                            <p role="alert">{disconnectTarget.warning}</p>
                            <button
                              disabled={disconnecting === channel}
                              onClick={() => {
                                void disconnect(channel);
                              }}
                            >
                              연결 해제
                            </button>
                            <button
                              disabled={disconnecting === channel}
                              onClick={() => {
                                setConfirming(undefined);
                              }}
                            >
                              취소
                            </button>
                          </div>
                        )}
                      </div>
                      {disconnectTarget && state === "connected" ? (
                        <button
                          className="connect-action secondary"
                          onClick={() => {
                            setConfirming(channel);
                          }}
                        >
                          관리
                        </button>
                      ) : startPath && !preview ? (
                        <a className="connect-action" href={startPath}>
                          연결하기
                        </a>
                      ) : (
                        <button className="connect-action" disabled>
                          {blockedReason ? "준비 중" : "연결하기"}
                        </button>
                      )}
                    </article>
                  );
                })}
              </div>
              <Link className="connect-primary finish-link" href={destination}>
                {connectedCount > 0 ? "받은편지함으로" : "나중에 연결하기"}
              </Link>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
