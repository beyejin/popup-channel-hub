"use client";

import { AppShell, Avatar, Button, Heading, HStack, Text, VStack } from "@astryxdesign/core";
import { Card } from "@astryxdesign/core/Card";
import { Center } from "@astryxdesign/core/Center";
import { Grid } from "@astryxdesign/core/Grid";
import { Layout, LayoutContent } from "@astryxdesign/core/Layout";
import { authClient } from "@/lib/auth/client";

// 한국어가 단어 중간에서 줄바꿈되지 않게 한다.
const KEEP_WORDS = { wordBreak: "keep-all" } as const;

const BRAND_PANEL = {
  background: "var(--color-accent)",
  borderRadius: "var(--radius-page)",
  padding: "var(--spacing-10)",
} as const;

const ON_BRAND = { color: "var(--color-on-accent)" } as const;

// 서로 다른 채널에서 온 같은 상대의 알림. 가짜 데이터다.
const NOTIFICATIONS = [
  { id: "n1", channel: "Gmail", time: "오전 10:30", text: "가벽 3개 기준 견적은 120만 원입니다." },
  { id: "n2", channel: "슬랙", time: "오전 11:00", text: "가벽 색상은 화이트로 확정할까요?" },
  { id: "n3", channel: "카카오톡", time: "오후 2:10", text: "내일 반입 시간 다시 알려 주세요!" },
] as const;

const OFFSETS = ["start", "center", "end"] as const;

// Google 로그인(ADR 0011). 로그인 뒤 채널 연결 화면으로 간다.
function signInWithGoogle() {
  void authClient.signIn.social({ provider: "google", callbackURL: "/connections" });
}

export default function LoginPage() {
  const brand = (
    <VStack gap={8} vAlign="center" height="100%" style={BRAND_PANEL}>
      <VStack gap={3} width="100%">
        {NOTIFICATIONS.map((item, index) => (
          <HStack key={item.id} hAlign={OFFSETS[index]} width="100%">
            <Card padding={4} elevation="med" width="80%">
              <HStack gap={3} vAlign="start">
                <Avatar name="가나 스튜디오" size="md" tooltip={false} />
                <VStack gap={1}>
                  <HStack gap={2}>
                    <Text weight="semibold">가나 스튜디오</Text>
                    <Text type="supporting" size="sm">
                      {item.channel} · {item.time}
                    </Text>
                  </HStack>
                  <Text style={KEEP_WORDS}>{item.text}</Text>
                </VStack>
              </HStack>
            </Card>
          </HStack>
        ))}
      </VStack>
      <Heading level={2} type="display-3" style={ON_BRAND}>
        채널은 달라도, 상대는 한 사람
      </Heading>
    </VStack>
  );

  const login = (
    <Center height="100%">
      <VStack gap={10} width="100%" maxWidth={400}>
        <Heading level={3} color="accent">
          팝업 채널 허브
        </Heading>
        <VStack gap={4}>
          <Heading level={1} type="display-1" style={KEEP_WORDS}>
            흩어진 대화,
            <br />
            사람별로 한 번에
          </Heading>
          <Text type="large" textWrap="pretty" style={KEEP_WORDS}>
            메일, 슬랙, 카카오톡, 인스타그램 DM에서 같은 상대와 나눈 대화를 모아 보고 검색하세요.
          </Text>
        </VStack>
        <VStack gap={3}>
          <Button
            label="Google로 계속하기"
            variant="primary"
            size="lg"
            onClick={signInWithGoogle}
          />
          <Text type="supporting" size="sm" textWrap="pretty" style={KEEP_WORDS}>
            로그인한 뒤 채널을 하나씩 직접 연결합니다. 로그인에는 이름과 이메일만 요청합니다.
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
            <Grid columns={{ minWidth: 380, max: 2 }} gap={8} height="100%">
              {/* 휴대폰처럼 한 칸으로 쌓일 때 로그인 버튼이 먼저 보이게 로그인을 앞에 둔다. */}
              {login}
              {brand}
            </Grid>
          </LayoutContent>
        }
      />
    </AppShell>
  );
}
