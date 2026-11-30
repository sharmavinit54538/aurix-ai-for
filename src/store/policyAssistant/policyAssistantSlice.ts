import { createSlice } from "@reduxjs/toolkit";
import {
  askPolicyQuestion,
  fetchPolicyAssistantDashboard,
} from "./policyAssistantThunk";
import type { PolicyMessage } from "./policyAssistantTypes";

export interface PolicyAssistantState {
  asking: boolean;
  loading: boolean;
  error: string | null;
  messages: PolicyMessage[];
  summary: any;
}

const initialState: PolicyAssistantState = {
  asking: false,
  loading: false,
  error: null,
  messages: [],
  summary: null,
};

export const policyAssistantSlice = createSlice({
  name: "policyAssistant",
  initialState,
  reducers: {
    addMessage(state, action) {
      state.messages.push(action.payload);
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
        if (Array.isArray(action.payload?.messages)) {
          state.messages = action.payload.messages;
        }
        state.summary = action.payload?.summary ?? null;
      })
      .addCase(fetchPolicyAssistantDashboard.rejected, (state, action) => {
        state.loading = false;
        state.error =
          action.error.message || "Failed to load policy assistant";
      })
      .addCase(askPolicyQuestion.pending, (state) => {
        state.asking = true;
        state.error = null;
      })
      .addCase(askPolicyQuestion.fulfilled, (state, action) => {
        state.asking = false;
        if (action.payload) {
          state.messages.push(action.payload);
        }
      })
      .addCase(askPolicyQuestion.rejected, (state, action) => {
        state.asking = false;
        state.error = action.error.message || "Could not answer the policy question";
      });
  },
});

export const { addMessage } = policyAssistantSlice.actions;
export default policyAssistantSlice.reducer;
