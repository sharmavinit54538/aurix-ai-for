import { createAsyncThunk } from "@reduxjs/toolkit";
import { policyAssistantApi } from "@/services/policyAssistantApi";

export const fetchPolicyAssistantDashboard = createAsyncThunk(
  "policyAssistant/fetchDashboard",
  async () => {
    const d = await policyAssistantApi.getDashboard();
    return {
      messages: d.messages ?? [],
      summary: d.summary ?? null,
    };
  },
);

export const askPolicyQuestion = createAsyncThunk(
  "policyAssistant/askQuestion",
  async (question: string) => {
    const d = await policyAssistantApi.askQuestion(question);
    return {
      id: `msg-${Date.now()}`,
      role: "ai" as const,
      text: d.answer,
      sources: d.sources,
    };
  },
);
