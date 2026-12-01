import { createSlice } from "@reduxjs/toolkit";
import {
  analyzeLeaveRequestThunk,
  applyLeaveFromAssistantThunk,
  askLeaveAssistantThunk,
  checkLeaveEligibilityThunk,
  fetchLeaveAssistantDashboard,
  reviewLeaveFromAssistantThunk,
} from "./leaveAssistantThunk";
import type { LeaveAssistantState } from "./leaveAssistantTypes";

const initialState: LeaveAssistantState = {
  loading: false,
  error: null,
  data: null,
  checkingEligibility: false,
  eligibilityResult: null,
  eligibilityError: null,
  askingChat: false,
  chatError: null,
  submittingAction: false,
  actionError: null,
  analyzingRequestId: null,
};

export const leaveAssistantSlice = createSlice({
  name: "leaveAssistant",
  initialState,
  reducers: {
    clearLeaveEligibility(state) {
      state.eligibilityResult = null;
      state.eligibilityError = null;
    },
    clearLeaveAssistantErrors(state) {
      state.error = null;
      state.eligibilityError = null;
      state.chatError = null;
      state.actionError = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchLeaveAssistantDashboard.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchLeaveAssistantDashboard.fulfilled, (state, action) => {
        state.loading = false;
        state.data = action.payload;
      })
      .addCase(fetchLeaveAssistantDashboard.rejected, (state, action) => {
        state.loading = false;
        state.error =
          action.error.message || "Failed to fetch leave assistant dashboard";
      })
      .addCase(checkLeaveEligibilityThunk.pending, (state) => {
        state.checkingEligibility = true;
        state.eligibilityError = null;
      })
      .addCase(checkLeaveEligibilityThunk.fulfilled, (state, action) => {
        state.checkingEligibility = false;
        state.eligibilityResult = action.payload;
      })
      .addCase(checkLeaveEligibilityThunk.rejected, (state, action) => {
        state.checkingEligibility = false;
        state.eligibilityError =
          action.error.message || "Failed to verify leave eligibility";
      })
      .addCase(askLeaveAssistantThunk.pending, (state) => {
        state.askingChat = true;
        state.chatError = null;
      })
      .addCase(askLeaveAssistantThunk.fulfilled, (state, action) => {
        state.askingChat = false;
        if (state.data) {
          state.data.chat_history = [
            {
              id: action.payload.id,
              prompt: action.payload.query,
              response: action.payload.answer,
              model_name: action.payload.model,
              tokens_used: action.payload.tokens_used,
              created_at: action.payload.created_at,
            },
            ...(state.data.chat_history ?? []),
          ];
        }
      })
      .addCase(askLeaveAssistantThunk.rejected, (state, action) => {
        state.askingChat = false;
        state.chatError =
          action.error.message || "AI Leave Assistant is currently unavailable";
      })
      .addCase(applyLeaveFromAssistantThunk.pending, (state) => {
        state.submittingAction = true;
        state.actionError = null;
      })
      .addCase(applyLeaveFromAssistantThunk.fulfilled, (state) => {
        state.submittingAction = false;
        state.eligibilityResult = null;
      })
      .addCase(applyLeaveFromAssistantThunk.rejected, (state, action) => {
        state.submittingAction = false;
        state.actionError =
          action.error.message || "Failed to submit leave request";
      })
      .addCase(reviewLeaveFromAssistantThunk.pending, (state) => {
        state.submittingAction = true;
        state.actionError = null;
      })
      .addCase(reviewLeaveFromAssistantThunk.fulfilled, (state) => {
        state.submittingAction = false;
      })
      .addCase(reviewLeaveFromAssistantThunk.rejected, (state, action) => {
        state.submittingAction = false;
        state.actionError =
          action.error.message || "Failed to review leave request";
      })
      .addCase(analyzeLeaveRequestThunk.pending, (state, action) => {
        state.analyzingRequestId = action.meta.arg;
        state.actionError = null;
      })
      .addCase(analyzeLeaveRequestThunk.fulfilled, (state, action) => {
        state.analyzingRequestId = null;
        if (state.data?.pending_suggestions) {
          state.data.pending_suggestions = state.data.pending_suggestions.map(
            (item) =>
              item.leave_request_id === action.payload.leave_request_id
                ? action.payload
                : item,
          );
        }
      })
      .addCase(analyzeLeaveRequestThunk.rejected, (state, action) => {
        state.analyzingRequestId = null;
        state.actionError =
          action.error.message || "AI analysis failed for leave request";
      });
  },
});

export const { clearLeaveEligibility, clearLeaveAssistantErrors } =
  leaveAssistantSlice.actions;
export default leaveAssistantSlice.reducer;
