"use client";

import { AppShell, Avatar, Button, Heading, HStack, Text, VStack } from "@astryxdesign/core";
import { Center } from "@astryxdesign/core/Center";
import { CHANNEL_LABELS } from "@/lib/conversations";
import type { SourceChannel } from "@/lib/messages";

// NOTE: 실제 Google 로그인은 아직 없다(ADR 0011). 버튼은 연결 화면으로만 넘어간다.
// 한국어가 단어 중간에서 줄바꿈되지 않게 한다.
const KEEP_WORDS = { wordBreak: "keep-all" } as const;

const CHANNELS: SourceChannel[] = ["gmail", "slack", "kakao", "instagram"];

export default function LoginPage() {
  return (
    <AppShell>
      <Center height="100%">
        <VStack gap={8} hAlign="center" width={360}>
          <HStack gap={3}>
            {CHANNELS.map((channel) => (
              <Avatar
                key={channel}
                name={CHANNEL_LABELS[channel]}
                size={60}
                shape="rounded"
                tooltip={false}
              />
            ))}
          </HStack>
          <VStack gap={2} hAlign="center">
            <Heading level={1}>팝업 채널 허브</Heading>
            <Text type="supporting" justify="center" textWrap="balance" style={KEEP_WORDS}>
              메일, 슬랙, 카카오톡, 인스타그램 DM에 흩어진 대화를 상대별로 모아 봅니다.
            </Text>
          </VStack>
          <VStack gap={3} hAlign="stretch" width="100%">
            <Button label="Google로 계속하기" variant="primary" size="lg" href="/connections" />
            <Text
              type="supporting"
              size="sm"
              justify="center"
              textWrap="balance"
              style={KEEP_WORDS}
            >
              로그인 후 채널을 하나씩 직접 연결합니다. 지금은 실제 계정과 연결되지 않는 데모입니다.
            </Text>
          </VStack>
        </VStack>
      </Center>
    </AppShell>
  );
}
