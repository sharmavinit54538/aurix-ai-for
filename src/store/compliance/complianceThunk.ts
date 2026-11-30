import { createAsyncThunk } from "@reduxjs/toolkit";
import { complianceApi } from "@/services/complianceApi";

export const fetchComplianceDashboard = createAsyncThunk(
  "compliance/fetchDashboard",
  async () => {
    const d = await complianceApi.getDashboard();
    return {
      kpis: d.kpi ?? [],
      summary: d.summary ?? null,
      trend: d.complianceTrend ?? [],
      risksByCategory: d.risksByCategory ?? [],
      lastUpdated: d.summary?.lastAnalysis ?? null,
    };
  },
);
