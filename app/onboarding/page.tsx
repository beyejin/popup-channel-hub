"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AppShell, Heading, Stack, Text } from "@astryxdesign/core";
import { buildDashboardConfig, onboardingQuestions } from "@/lib/onboarding";
import type { OnboardingAnswers } from "@/lib/types";

export default function OnboardingPage() {
  const router = useRouter();
  const [answers, setAnswers] = useState<OnboardingAnswers>({});
  const [error, setError] = useState("");

  function handleSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      localStorage.setItem("dashboardConfig", JSON.stringify(buildDashboardConfig(answers)));
      localStorage.setItem("onboardingAnswers", JSON.stringify(answers));
      router.push("/demo");
    } catch {
      setError("설정을 저장하지 못했습니다. 브라우저 저장 공간을 확인해 주세요.");
    }
  }

  return (
    <AppShell>
      <div style={{ maxWidth: 640, margin: "0 auto", padding: "32px 20px" }}>
        <Stack gap={4}>
          <Heading level={1}>대화 확인 방식 알려주기</Heading>
          <Text>최근 경험을 바탕으로 답해 주세요. 답변에 맞춰 대시보드를 구성합니다.</Text>
          <form onSubmit={handleSubmit}>
            {onboardingQuestions.map((question) => (
              <fieldset key={question.id} style={{ border: 0, padding: 0, margin: "0 0 28px" }}>
                <legend style={{ fontWeight: 700, marginBottom: 12 }}>{question.text}</legend>
                {question.options.map((option) => (
                  <label
                    key={option.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                      padding: "10px 0",
                      cursor: "pointer",
                    }}
                  >
                    <input
                      type="radio"
                      name={question.id}
                      value={option.id}
                      required
                      checked={answers[question.id] === option.id}
                      onChange={() => {
                        setAnswers((current) => ({ ...current, [question.id]: option.id }));
                      }}
                    />
                    {option.label}
                  </label>
                ))}
              </fieldset>
            ))}
            {error && <p role="alert">{error}</p>}
            <button type="submit" style={{ padding: "12px 20px", cursor: "pointer" }}>
              시작하기
            </button>
          </form>
        </Stack>
      </div>
    </AppShell>
  );
}
