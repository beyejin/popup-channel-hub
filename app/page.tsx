// 담당: 4번 화면. 지금은 샘플 데이터로 뼈대만 보여 줍니다.
import { AppShell, EmptyState, Heading, Stack, Text } from "@astryxdesign/core";
import { sampleSummary, sampleThreads } from "@/lib/fixtures/sample";

export default function Home() {
  const thread = sampleThreads[0];
  return (
    <AppShell>
      <Stack gap={4}>
        <Heading level={1}>팝업 채널 허브</Heading>
        <Text>{thread.contact.displayName}와의 대화 {thread.messages.length}개</Text>
        <EmptyState
          title="답장 전 요약 패널 자리"
          description={`정한 것 ${sampleSummary.decided.length} · 내 약속 ${sampleSummary.myPromises.length} · 미답 질문 ${sampleSummary.openQuestions.length}`}
        />
      </Stack>
    </AppShell>
  );
}
