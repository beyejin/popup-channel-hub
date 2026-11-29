"use client";

import { useState } from "react";
import { AppShell, Avatar, Button, Heading, HStack, Text, VStack } from "@astryxdesign/core";
import { Card } from "@astryxdesign/core/Card";
import { Grid } from "@astryxdesign/core/Grid";
import { Layout, LayoutContent, LayoutHeader } from "@astryxdesign/core/Layout";
import { StatusDot } from "@astryxdesign/core/StatusDot";
import { CHANNEL_LABELS } from "@/lib/conversations";
import type { SourceChannel } from "@/lib/messages";

// NOTE: 실제 OAuth 연결은 아직 없다. 연결 흐름을 보여 주는 데모 화면이다(PRD 6-1, 6-2절).
type ConnectionState = "disconnected" | "connecting" | "connected";

interface ChannelInfo {
  channel: SourceChannel;
  scope: string;
  /** 연결 방식이 정해지지 않아 아직 연결할 수 없으면 그 이유 */
  blockedReason?: string;
}

const CHANNELS: ChannelInfo[] = [
  { channel: "gmail", scope: "받은 메일과 보낸 메일, 최근 3개월" },
  { channel: "slack", scope: "DM, 그룹 DM, 채널과 스레드 답글, 최근 90일" },
  {
    channel: "kakao",
    scope: "개인·단체 대화",
    blockedReason: "연결 방식을 정하는 중입니다 (ADR 0001)",
  },
  {
    channel: "instagram",
    scope: "DM",
    blockedReason: "계정 유형별 연결 방식을 정하는 중입니다 (ADR 0006)",
  },
];

const CONNECTING_DELAY_MS = 1200;

const STATUS: Record<
  ConnectionState,
  { label: string; variant: "success" | "accent" | "neutral" }
> = {
  disconnected: { label: "연결 안 됨", variant: "neutral" },
  connecting: { label: "가져오는 중", variant: "accent" },
  connected: { label: "연결됨", variant: "success" },
};

export default function ConnectionsPage() {
  const [states, setStates] = useState<Partial<Record<SourceChannel, ConnectionState>>>({});
  const connectedCount = Object.values(states).filter((state) => state === "connected").length;

  function setState(channel: SourceChannel, state: ConnectionState) {
    setStates((current) => ({ ...current, [channel]: state }));
  }

  function connect(channel: SourceChannel) {
    setState(channel, "connecting");
    setTimeout(() => {
      setState(channel, "connected");
    }, CONNECTING_DELAY_MS);
  }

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
            메시지를 삭제합니다. 지금은 실제 계정과 연결되지 않는 데모입니다.
          </Text>
        </VStack>
        <Grid columns={{ minWidth: 240 }} gap={4}>
          {CHANNELS.map(({ channel, scope, blockedReason }) => {
            const state = states[channel] ?? "disconnected";
            const label = CHANNEL_LABELS[channel];
            return (
              <Card key={channel} padding={5}>
                <VStack gap={4}>
                  <HStack gap={3}>
                    <Avatar name={label} size="lg" shape="rounded" tooltip={false} />
                    <VStack gap={1}>
                      <Heading level={3}>{label}</Heading>
                      <HStack gap={2}>
                        <StatusDot
                          variant={blockedReason ? "neutral" : STATUS[state].variant}
                          label={blockedReason ? "준비 중" : STATUS[state].label}
                          isPulsing={state === "connecting"}
                        />
                        <Text type="supporting">
                          {blockedReason ? "준비 중" : STATUS[state].label}
                        </Text>
                      </HStack>
                    </VStack>
                  </HStack>
                  <Text type="supporting">{blockedReason ?? scope}</Text>
                  {state === "connected" ? (
                    <Button
                      label="연결 해제"
                      variant="destructive"
                      onClick={() => {
                        setState(channel, "disconnected");
                      }}
                    />
                  ) : (
                    <Button
                      label={`${label} 연결`}
                      variant="primary"
                      isLoading={state === "connecting"}
                      isDisabled={Boolean(blockedReason)}
                      onClick={() => {
                        connect(channel);
                      }}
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
