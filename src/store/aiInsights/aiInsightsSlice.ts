import { createSlice } from "@reduxjs/toolkit";
import type { AIInsightsState } from "./aiInsightsTypes";
import { fetchAIInsightsDashboard } from "./aiInsightsThunk";

const initialState: AIInsightsState = {
  data: null,
  loading: false,
  error: null,
};

export const aiInsightsSlice = createSlice({
  name: "aiInsights",
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchAIInsightsDashboard.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchAIInsightsDashboard.fulfilled, (state, action) => {
        state.loading = false;
        state.data = action.payload;
      })
      .addCase(fetchAIInsightsDashboard.rejected, (state, action) => {
        state.loading = false;
        state.error = action.error.message || "Failed to load AI Insights";
      });
  },
});

export default aiInsightsSlice.reducer;
