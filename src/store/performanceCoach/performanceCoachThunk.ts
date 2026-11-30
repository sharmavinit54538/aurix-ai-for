import { createAsyncThunk } from "@reduxjs/toolkit";
import { performanceCoachApi } from "@/services/performanceCoachApi";

export const fetchPerformanceCoachDashboard = createAsyncThunk(
  "performanceCoach/fetchDashboard",
  async () => {
    const d = await performanceCoachApi.getDashboard();
    return {
      kpis: d.kpi ?? [],
      summary: d.summary ?? null,
      progressTrend: d.performanceTrend ?? [],
      attainment: d.kpiAttainment ?? [],
      lastUpdated: d.summary?.lastAnalysis ?? null,
    };
  },
);
