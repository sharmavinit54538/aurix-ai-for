import { createAsyncThunk } from "@reduxjs/toolkit";
import { policyAssistantApi } from "@/services/policyAssistantApi";
import type { PolicyAssistantState } from "./policyAssistantTypes";

const DASHBOARD_CACHE_TTL_MS = 30_000;

export const fetchPolicyAssistantDashboard = createAsyncThunk(
  "policyAssistant/fetchDashboard",
  async (_arg?: { force?: boolean } | void) => {
    return await policyAssistantApi.getDashboard();
  },
  {
    condition: (arg, { getState }) => {
      const root = getState() as { policyAssistant?: PolicyAssistantState } | undefined;
      const sliceState = root?.policyAssistant;
      if (!sliceState) return true;
      if (arg && typeof arg === "object" && arg.force) return true;
      if (sliceState.loading) return false;
      if (
        sliceState.lastFetchedAt &&
        Date.now() - sliceState.lastFetchedAt < DASHBOARD_CACHE_TTL_MS
      ) {
        return false;
      }
      return true;
    },
  },
);

export const askPolicyQuestion = createAsyncThunk(
  "policyAssistant/askQuestion",
  async (arg: string | { question: string; conversationId?: string }) => {
    const question = typeof arg === "string" ? arg : arg.question;
    const convId = typeof arg === "string" ? undefined : arg.conversationId;
    const d = await policyAssistantApi.askQuestion(question, convId);
    return {
      id: `msg-${Date.now()}`,
      conversationId: d.conversationId,
      role: "ai" as const,
      text: d.answer,
      grounded: d.grounded,
      confidence: d.confidence,
      sources: d.sources,
      sourceItems: d.sourceItems,
      timestamp: new Date().toISOString(),
    };
  },
);

export const uploadPolicyDocumentThunk = createAsyncThunk(
  "policyAssistant/uploadDocument",
  async (formData: FormData, { dispatch }) => {
    const doc = await policyAssistantApi.uploadDocument(formData);
    await dispatch(fetchPolicyAssistantDashboard({ force: true }));
    return doc;
  },
);

export const publishPolicyDocumentThunk = createAsyncThunk(
  "policyAssistant/publishDocument",
  async (documentId: string, { dispatch }) => {
    const doc = await policyAssistantApi.publishDocument(documentId);
    await dispatch(fetchPolicyAssistantDashboard({ force: true }));
    return doc;
  },
);

export const deletePolicyDocumentThunk = createAsyncThunk(
  "policyAssistant/deleteDocument",
  async (documentId: string, { dispatch }) => {
    await policyAssistantApi.deleteDocument(documentId);
    await dispatch(fetchPolicyAssistantDashboard({ force: true }));
    return documentId;
  },
);

export const deletePolicyConversationThunk = createAsyncThunk(
  "policyAssistant/deleteConversation",
  async (conversationId: string, { dispatch }) => {
    await policyAssistantApi.deleteConversation(conversationId);
    await dispatch(fetchPolicyAssistantDashboard({ force: true }));
    return conversationId;
  },
);

export const checkPolicyComplianceThunk = createAsyncThunk(
  "policyAssistant/checkCompliance",
  async (payload: { documentText?: string; policyId?: string; standard?: string }) => {
    return await policyAssistantApi.checkCompliance(payload);
  },
);
