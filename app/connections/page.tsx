"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { AppShell, Avatar, Button, Heading, HStack, Text, VStack } from "@astryxdesign/core";
import { Card } from "@astryxdesign/core/Card";
import { Grid } from "@astryxdesign/core/Grid";
import { Layout, LayoutContent, LayoutHeader } from "@astryxdesign/core/Layout";
import { StatusDot } from "@astryxdesign/core/StatusDot";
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

export default function ConnectionsPage() {
  const results = useCallbackResults();
  const [lookups, setLookups] = useState<Partial<Record<SourceChannel, Lookup>>>({});
  const [confirming, setConfirming] = useState<SourceChannel>();
  const [disconnecting, setDisconnecting] = useState<SourceChannel>();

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
  }, []);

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

  const connectedCount = CHANNELS.filter(({ channel }) => stateOf(channel) === "connected").length;

  const header = (
    <LayoutHeader hasDivider>
      <HStack gap={3}>
        <Heading level={2}>채널 연결</Heading>
        <Button
          label={connectedCount > 0 ? "받은편지함으로" : "나중에 하기"}
          variant={connectedCount > 0 ? "primary" : "ghost"}
          size="sm"
          href="/inbox"
        />
      </HStack>
    </LayoutHeader>
  );

  const content = (
    <LayoutContent label="채널 목록">
      <VStack gap={6}>
        <VStack gap={2}>
          <Text>대화를 모아 볼 채널을 하나씩 연결하세요.</Text>
          <Text type="supporting">
            채널마다 따로 로그인하고 읽기 권한만 요청합니다. 연결을 해제하면 그 채널에서 가져온
            메시지를 삭제합니다.
          </Text>
        </VStack>
        <Grid columns={{ minWidth: 240 }} gap={4}>
          {CHANNELS.map(({ channel, scope, startPath, blockedReason }) => {
            const state = stateOf(channel);
            const status = STATUS[state];
            const label = CHANNEL_LABELS[channel];
            const lookup = lookups[channel];
            const account = typeof lookup === "object" ? lookup.account : undefined;
            const disconnectTarget = DISCONNECT[channel];
            return (
              <Card key={channel} padding={5}>
                <VStack gap={4}>
                  <HStack gap={3}>
                    <Avatar name={label} size="lg" shape="rounded" tooltip={false} />
                    <VStack gap={1}>
                      <Heading level={3}>{label}</Heading>
                      <HStack gap={2}>
                        <StatusDot
                          variant={blockedReason ? "neutral" : status.variant}
                          label={blockedReason ? "준비 중" : status.label}
                        />
                        <Text type="supporting">
                          {blockedReason
                            ? "준비 중"
                            : account && state === "connected"
                              ? `${status.label} · ${account}`
                              : status.label}
                        </Text>
                      </HStack>
                    </VStack>
                  </HStack>
                  <Text type="supporting">{scope}</Text>
                  {blockedReason && <Text type="supporting">{blockedReason}</Text>}
                  {disconnectTarget && state === "connected" && confirming === channel ? (
                    <VStack gap={2}>
                      <Text type="supporting" role="alert">
                        {disconnectTarget.warning}
                      </Text>
                      <HStack gap={2}>
                        <Button
                          label="해제"
                          variant="destructive"
                          isLoading={disconnecting === channel}
                          onClick={() => {
                            void disconnect(channel);
                          }}
                        />
                        <Button
                          label="취소"
                          variant="ghost"
                          isDisabled={disconnecting === channel}
                          onClick={() => {
                            setConfirming(undefined);
                          }}
                        />
                      </HStack>
                    </VStack>
                  ) : disconnectTarget && state === "connected" ? (
                    <Button
                      label="연결 해제"
                      variant="destructive"
                      onClick={() => {
                        setConfirming(channel);
                      }}
                    />
                  ) : (
                    <Button
                      label={
                        blockedReason
                          ? "연결 준비 중"
                          : state === "connected"
                            ? `${label} 다시 연결`
                            : `${label} 연결`
                      }
                      variant={state === "connected" ? "secondary" : "primary"}
                      isDisabled={startPath === undefined}
                      href={startPath}
                    />
                  )}
                </VStack>
              </Card>
            );
          })}
        </Grid>
      </VStack>
    </LayoutContent>
  );

  return (
    <AppShell>
      <Layout header={header} content={content} contentWidth={960} padding={6} />
    </AppShell>
  );
}
