import { createAsyncThunk } from "@reduxjs/toolkit";
import { workforceInsightsApi } from "@/services/workforceInsightsApi";

export const fetchWorkforceInsightsDashboard = createAsyncThunk(
  "workforceInsights/fetchDashboard",
  async () => {
    const d = await workforceInsightsApi.getDashboard();
    return {
      kpis: d.kpi ?? [],
      summary: d.summary ?? null,
      charts: d.charts ?? null,
      headcountTrends: d.headcountTrends ?? [],
      departmentComparison: d.departmentComparison ?? [],
      lastUpdated: d.summary?.lastAnalysis ?? null,
    };
  },
);
