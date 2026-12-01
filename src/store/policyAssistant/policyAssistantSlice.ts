import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import {
  askPolicyQuestion,
  checkPolicyComplianceThunk,
  deletePolicyConversationThunk,
  deletePolicyDocumentThunk,
  fetchPolicyAssistantDashboard,
  publishPolicyDocumentThunk,
  uploadPolicyDocumentThunk,
} from "./policyAssistantThunk";
import type { PolicyAssistantState, PolicyMessage } from "./policyAssistantTypes";

const initialState: PolicyAssistantState = {
  asking: false,
  loading: false,
  uploading: false,
  checkingCompliance: false,
  error: null,
  actionError: null,
  lastUpdated: null,
  lastFetchedAt: null,
  hasData: false,
  canManagePolicies: false,
  aiProviderAvailable: false,
  activeConversationId: null,
  totalPoliciesIndexed: 0,
  publishedPoliciesCount: 0,
  draftPoliciesCount: 0,
  totalPolicyChunks: 0,
  recentQueriesCount: 0,
  coverageCategories: [],
  categoryCounts: [],
  topQueriedTopics: [],
  suggestions: [],
  documents: [],
  recentActivity: [],
  complianceResult: null,
  summary: null,
  messages: [],
};

export const policyAssistantSlice = createSlice({
  name: "policyAssistant",
  initialState,
  reducers: {
    addMessage(state, action: PayloadAction<PolicyMessage>) {
      state.messages.push(action.payload);
    },
    startNewConversation(state) {
      state.activeConversationId = null;
    },
    clearPolicyErrors(state) {
      state.error = null;
      state.actionError = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchPolicyAssistantDashboard.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchPolicyAssistantDashboard.fulfilled, (state, action) => {
        state.loading = false;
        state.lastFetchedAt = Date.now();
        const p = action.payload;
        if (Array.isArray(p?.messages)) {
          state.messages = p.messages;
        }
        state.summary = p?.summary ?? null;
        state.lastUpdated = p?.lastUpdated ?? p?.summary?.lastAnalysis ?? null;
        state.hasData = Boolean(p?.hasData);
        state.canManagePolicies = Boolean(p?.canManagePolicies);
        state.aiProviderAvailable = Boolean(p?.aiProviderAvailable);
        state.totalPoliciesIndexed = Number(p?.totalPoliciesIndexed ?? 0);
        state.publishedPoliciesCount = Number(p?.publishedPoliciesCount ?? 0);
        state.draftPoliciesCount = Number(p?.draftPoliciesCount ?? 0);
        state.totalPolicyChunks = Number(p?.totalPolicyChunks ?? 0);
        state.recentQueriesCount = Number(p?.recentQueriesCount ?? 0);
        state.coverageCategories = Array.isArray(p?.coverageCategories) ? p.coverageCategories : [];
        state.categoryCounts = Array.isArray(p?.categoryCounts) ? p.categoryCounts : [];
        state.topQueriedTopics = Array.isArray(p?.topQueriedTopics) ? p.topQueriedTopics : [];
        state.suggestions = Array.isArray(p?.suggestions) ? p.suggestions : [];
        state.documents = Array.isArray(p?.documents) ? p.documents : [];
        state.recentActivity = Array.isArray(p?.recentActivity) ? p.recentActivity : [];
      })
      .addCase(fetchPolicyAssistantDashboard.rejected, (state, action) => {
        state.loading = false;
        state.error =
          action.error.message || "Failed to load policy assistant";
      })
      .addCase(askPolicyQuestion.pending, (state, action) => {
        state.asking = true;
        state.error = null;
        const arg = action.meta.arg;
        const question = typeof arg === "string" ? arg : arg.question;
        const convId = typeof arg === "string" ? state.activeConversationId : arg.conversationId;
        state.messages.push({
          id: action.meta.requestId,
          conversationId: convId ?? undefined,
          role: "user",
          text: question,
          timestamp: new Date().toISOString(),
        });
      })
      .addCase(askPolicyQuestion.fulfilled, (state, action) => {
        state.asking = false;
        if (action.payload) {
          state.messages.push(action.payload);
          if (action.payload.conversationId) {
            state.activeConversationId = action.payload.conversationId;
          }
          state.recentQueriesCount += 1;
          state.hasData = true;
        }
      })
      .addCase(askPolicyQuestion.rejected, (state, action) => {
        state.asking = false;
        state.error =
          action.error.message || "Could not answer the policy question";
      })
      .addCase(uploadPolicyDocumentThunk.pending, (state) => {
        state.uploading = true;
        state.actionError = null;
      })
      .addCase(uploadPolicyDocumentThunk.fulfilled, (state) => {
        state.uploading = false;
      })
      .addCase(uploadPolicyDocumentThunk.rejected, (state, action) => {
        state.uploading = false;
        state.actionError = action.error.message || "Failed to upload policy document";
      })
      .addCase(publishPolicyDocumentThunk.rejected, (state, action) => {
        state.actionError = action.error.message || "Failed to publish policy document";
      })
      .addCase(deletePolicyDocumentThunk.rejected, (state, action) => {
        state.actionError = action.error.message || "Failed to delete policy document";
      })
      .addCase(deletePolicyConversationThunk.rejected, (state, action) => {
        state.actionError = action.error.message || "Failed to delete conversation";
      })
      .addCase(checkPolicyComplianceThunk.pending, (state) => {
        state.checkingCompliance = true;
        state.actionError = null;
      })
      .addCase(checkPolicyComplianceThunk.fulfilled, (state, action) => {
        state.checkingCompliance = false;
        state.complianceResult = action.payload;
      })
      .addCase(checkPolicyComplianceThunk.rejected, (state, action) => {
        state.checkingCompliance = false;
        state.actionError = action.error.message || "Compliance check failed";
      });
  },
});

export const { addMessage, startNewConversation, clearPolicyErrors } =
  policyAssistantSlice.actions;
export default policyAssistantSlice.reducer;
