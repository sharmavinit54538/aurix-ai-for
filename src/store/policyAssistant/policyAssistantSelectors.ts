import type { RootState } from "@/redux/store";
import type {
  PolicyCategoryCount,
  PolicyDocumentItem,
  PolicyMessage,
  PolicyRecentActivityItem,
} from "./policyAssistantTypes";

const EMPTY_MESSAGES: PolicyMessage[] = [];
const EMPTY_STRINGS: string[] = [];
const EMPTY_CATEGORY_COUNTS: PolicyCategoryCount[] = [];
const EMPTY_DOCS: PolicyDocumentItem[] = [];
const EMPTY_ACTIVITY: PolicyRecentActivityItem[] = [];

export const selectPolicyAssistantAsking = (state: RootState) =>
  state.policyAssistant?.asking ?? false;
export const selectPolicyAssistantLoading = (state: RootState) =>
  state.policyAssistant?.loading ?? false;
export const selectPolicyAssistantUploading = (state: RootState) =>
  state.policyAssistant?.uploading ?? false;
export const selectPolicyAssistantCheckingCompliance = (state: RootState) =>
  state.policyAssistant?.checkingCompliance ?? false;
export const selectPolicyAssistantError = (state: RootState) =>
  state.policyAssistant?.error ?? null;
export const selectPolicyAssistantActionError = (state: RootState) =>
  state.policyAssistant?.actionError ?? null;
export const selectPolicyAssistantMessages = (state: RootState) =>
  state.policyAssistant?.messages ?? EMPTY_MESSAGES;
export const selectPolicyAssistantSummary = (state: RootState) =>
  state.policyAssistant?.summary ?? null;
export const selectPolicyAssistantDocuments = (state: RootState) =>
  state.policyAssistant?.documents ?? EMPTY_DOCS;
export const selectPolicyAssistantCanManage = (state: RootState) =>
  state.policyAssistant?.canManagePolicies ?? false;
export const selectPolicyAssistantCategories = (state: RootState) =>
  state.policyAssistant?.categoryCounts ?? EMPTY_CATEGORY_COUNTS;
export const selectPolicyAssistantTopics = (state: RootState) =>
  state.policyAssistant?.topQueriedTopics ?? EMPTY_STRINGS;
export const selectPolicyAssistantSuggestions = (state: RootState) =>
  state.policyAssistant?.suggestions ?? EMPTY_STRINGS;
export const selectPolicyAssistantActivity = (state: RootState) =>
  state.policyAssistant?.recentActivity ?? EMPTY_ACTIVITY;
export const selectPolicyAssistantActiveConvId = (state: RootState) =>
  state.policyAssistant?.activeConversationId ?? null;
export const selectPolicyAssistantCompliance = (state: RootState) =>
  state.policyAssistant?.complianceResult ?? null;
export const selectPolicyAssistantMetrics = (state: RootState) =>
  state.policyAssistant;
