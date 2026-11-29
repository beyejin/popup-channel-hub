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
// NOTE: 연결 목록 API(`/api/connections`, 예진 D작업)가 생기기 전이라 Gmail 상태는 콜백 결과(?gmail=)로만 안다.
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
    blockedReason: "개인 대화를 읽는 공식 API가 없어 내보내기 파일 방식을 검토 중입니다 (ADR 0001)",
  },
  {
    channel: "instagram",
    scope: "DM",
    blockedReason: "프로페셔널 계정 공식 API와 앱 심사를 검토 중입니다 (ADR 0006)",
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

interface SlackStatus {
  connected: boolean;
  teamName?: string;
}

function isSlackStatus(value: unknown): value is SlackStatus {
  return (
    value !== null &&
    typeof value === "object" &&
    "connected" in value &&
    typeof value.connected === "boolean"
  );
}

async function fetchSlackStatus(): Promise<SlackStatus | undefined> {
  const response = await fetch("/api/connections/slack", { cache: "no-store" });
  if (!response.ok) return undefined;
  const body: unknown = await response.json();
  return isSlackStatus(body) ? body : undefined;
}

export default function ConnectionsPage() {
  const results = useCallbackResults();
  const [slack, setSlack] = useState<SlackStatus | "failed" | undefined>();
  const [isDisconnecting, setIsDisconnecting] = useState(false);

  useEffect(() => {
    let isActive = true;
    fetchSlackStatus()
      .then((status) => {
        if (isActive) setSlack(status ?? "failed");
      })
      .catch(() => {
        if (isActive) setSlack("failed");
      });
    return () => {
      isActive = false;
    };
  }, []);

  function stateOf(channel: SourceChannel): ConnectionState {
    const callback = fromCallback(results.get(channel));
    if (channel === "slack") {
      if (slack === "failed") return "failed";
      if (slack === undefined) return callback ?? "unknown";
      if (slack.connected) return "connected";
      return callback === "failed" ? "failed" : "disconnected";
    }
    return callback ?? "disconnected";
  }

  async function disconnectSlack() {
    setIsDisconnecting(true);
    try {
      await fetch("/api/connections/slack", { method: "DELETE" });
      setSlack((await fetchSlackStatus()) ?? "failed");
    } catch {
      setSlack("failed");
    } finally {
      setIsDisconnecting(false);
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
            const teamName =
              channel === "slack" && typeof slack === "object" ? slack.teamName : undefined;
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
                            : teamName && state === "connected"
                              ? `${status.label} · ${teamName}`
                              : status.label}
                        </Text>
                      </HStack>
                    </VStack>
                  </HStack>
                  <Text type="supporting">{blockedReason ?? scope}</Text>
                  {channel === "slack" && state === "connected" ? (
                    <Button
                      label="연결 해제"
                      variant="destructive"
                      isLoading={isDisconnecting}
                      onClick={() => {
                        void disconnectSlack();
                      }}
                    />
                  ) : (
                    <Button
                      label={state === "connected" ? `${label} 다시 연결` : `${label} 연결`}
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
