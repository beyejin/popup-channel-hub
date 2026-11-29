"use client";

import { AppShell, Avatar, Badge, Button, Heading, HStack, Text, VStack } from "@astryxdesign/core";
import { Card } from "@astryxdesign/core/Card";
import { Center } from "@astryxdesign/core/Center";
import { ChatMessage, ChatMessageBubble, ChatMessageList } from "@astryxdesign/core/Chat";
import { Grid } from "@astryxdesign/core/Grid";
import { Layout, LayoutContent } from "@astryxdesign/core/Layout";

// NOTE: 실제 Google 로그인은 아직 없다(ADR 0011). 버튼은 연결 화면으로만 넘어간다.

// 한국어가 단어 중간에서 줄바꿈되지 않게 한다.
const KEEP_WORDS = { wordBreak: "keep-all" } as const;

// 왼쪽 미리보기: 서로 다른 채널의 대화가 한 사람 아래 모이는 모습. 가짜 데이터다.
const PREVIEW = [
  { id: "p1", channel: "Gmail", isMine: false, text: "가벽 3개 기준 견적은 120만 원입니다." },
  { id: "p2", channel: "슬랙", isMine: false, text: "가벽 색상은 화이트로 확정할까요?" },
  { id: "p3", channel: "슬랙", isMine: true, text: "네, 화이트로 확정해 주세요." },
];

export default function LoginPage() {
  const preview = (
    <Card variant="blue" padding={8} height="100%">
      <Center height="100%">
        <VStack gap={5} width="100%" maxWidth={420}>
          <HStack gap={3}>
            <Avatar name="가나 스튜디오" size="lg" tooltip={false} />
            <VStack gap={1}>
              <Text weight="semibold">가나 스튜디오</Text>
              <HStack gap={1}>
                <Badge label="Gmail" />
                <Badge label="슬랙" />
              </HStack>
            </VStack>
          </HStack>
          <ChatMessageList align="top">
            {PREVIEW.map((message) => (
              <ChatMessage
                key={message.id}
                sender={message.isMine ? "user" : "assistant"}
                name={message.isMine ? "나" : `가나 스튜디오 (${message.channel})`}
              >
                <ChatMessageBubble>
                  <Text>{message.text}</Text>
                </ChatMessageBubble>
              </ChatMessage>
            ))}
          </ChatMessageList>
        </VStack>
      </Center>
    </Card>
  );

  const login = (
    <Center height="100%">
      <VStack gap={8} width="100%" maxWidth={380}>
        <VStack gap={4}>
          <Heading level={1} type="display-3" style={KEEP_WORDS}>
            흩어진 협업 대화를 사람별로
          </Heading>
          <Text type="supporting" textWrap="pretty" style={KEEP_WORDS}>
            메일, 슬랙, 카카오톡, 인스타그램 DM에서 같은 상대와 나눈 대화를 한 곳에 모아 보고
            검색합니다.
          </Text>
        </VStack>
        <VStack gap={3}>
          <Button label="Google로 계속하기" variant="primary" size="lg" href="/connections" />
          <Text type="supporting" size="sm" textWrap="pretty" style={KEEP_WORDS}>
            로그인한 뒤 채널을 하나씩 직접 연결합니다. 읽기 권한만 요청합니다. 지금은 실제 계정과
            연결되지 않는 데모입니다.
          </Text>
        </VStack>
      </VStack>
    </Center>
  );

  return (
    <AppShell>
      <Layout
        height="fill"
        content={
          <LayoutContent padding={4}>
            <Grid columns={{ minWidth: 360, max: 2 }} gap={4} height="100%">
              {preview}
              {login}
            </Grid>
          </LayoutContent>
        }
      />
    </AppShell>
  );
}
