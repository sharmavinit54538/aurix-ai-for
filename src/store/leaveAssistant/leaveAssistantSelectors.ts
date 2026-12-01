import type { RootState } from "@/redux/store";

export const selectLeaveAssistantLoading = (state: RootState) =>
  state.leaveAssistant?.loading ?? false;
export const selectLeaveAssistantError = (state: RootState) =>
  state.leaveAssistant?.error ?? null;
export const selectLeaveAssistantData = (state: RootState) =>
  state.leaveAssistant?.data ?? null;
export const selectLeaveAssistantKPIs = (state: RootState) =>
  state.leaveAssistant?.data?.kpis ?? [];
export const selectLeaveAssistantSummary = (state: RootState) =>
  state.leaveAssistant?.data?.summary ?? undefined;
export const selectLeaveAssistantForecast = (state: RootState) =>
  state.leaveAssistant?.data?.forecast ?? [];
export const selectLeaveAssistantDistribution = (state: RootState) =>
  state.leaveAssistant?.data?.distribution ?? [];
export const selectLeaveAssistantLastUpdated = (state: RootState) =>
  state.leaveAssistant?.data?.lastUpdated ?? null;
export const selectLeaveAssistantBalances = (state: RootState) =>
  state.leaveAssistant?.data?.balances ?? [];
export const selectLeaveAssistantPolicies = (state: RootState) =>
  state.leaveAssistant?.data?.policies ?? [];
export const selectLeaveAssistantSettings = (state: RootState) =>
  state.leaveAssistant?.data?.settings ?? null;
export const selectLeaveAssistantUpcomingLeaves = (state: RootState) =>
  state.leaveAssistant?.data?.upcoming_leaves ?? [];
export const selectLeaveAssistantUpcomingHolidays = (state: RootState) =>
  state.leaveAssistant?.data?.upcoming_holidays ?? [];
export const selectLeaveAssistantPendingSuggestions = (state: RootState) =>
  state.leaveAssistant?.data?.pending_suggestions ?? [];
export const selectLeaveAssistantConflicts = (state: RootState) =>
  state.leaveAssistant?.data?.conflicts ?? [];
export const selectLeaveAssistantTeamAvailability = (state: RootState) =>
  state.leaveAssistant?.data?.team_availability ?? null;
export const selectLeaveAssistantChatHistory = (state: RootState) =>
  state.leaveAssistant?.data?.chat_history ?? [];
export const selectCheckingLeaveEligibility = (state: RootState) =>
  state.leaveAssistant?.checkingEligibility ?? false;
export const selectLeaveEligibilityResult = (state: RootState) =>
  state.leaveAssistant?.eligibilityResult ?? null;
export const selectLeaveEligibilityError = (state: RootState) =>
  state.leaveAssistant?.eligibilityError ?? null;
export const selectLeaveChatAsking = (state: RootState) =>
  state.leaveAssistant?.askingChat ?? false;
export const selectLeaveChatError = (state: RootState) =>
  state.leaveAssistant?.chatError ?? null;
export const selectLeaveActionSubmitting = (state: RootState) =>
  state.leaveAssistant?.submittingAction ?? false;
export const selectLeaveActionError = (state: RootState) =>
  state.leaveAssistant?.actionError ?? null;
export const selectAnalyzingLeaveRequestId = (state: RootState) =>
  state.leaveAssistant?.analyzingRequestId ?? null;
