// 담당: 4번 화면. 지금은 샘플 데이터로 뼈대만 보여 줍니다.
import { AppShell, EmptyState, Heading, Stack, Text } from "@astryxdesign/core";
import { sampleDashboardConfig, sampleSummary, sampleThreads } from "@/lib/fixtures/sample";

export default function Home() {
  const thread = sampleThreads[0];
  return (
    <AppShell>
      <Stack gap={4}>
        <Heading level={1}>팝업 채널 허브</Heading>
        <Text>{thread.contact.displayName}와의 대화 {thread.messages.length}개</Text>
        <EmptyState
          title="답장 전 요약 패널 자리"
          description={`블록 순서: ${sampleDashboardConfig.blocks.join(" → ")} (요약 ${sampleSummary.contactId})`}
        />
      </Stack>
    </AppShell>
  );
}
