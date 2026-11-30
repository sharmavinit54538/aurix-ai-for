import { createAsyncThunk } from "@reduxjs/toolkit";
import { employeeHealthApi } from "@/services/employeeHealthApi";

export const fetchEmployeeHealthDashboard = createAsyncThunk(
  "employeeHealth/fetchDashboard",
  async () => {
    const d = await employeeHealthApi.getDashboard();
    return {
      kpis: d.kpi ?? [],
      summary: d.summary ?? null,
      burnoutTrend: d.burnoutRiskTrend ?? [],
      overtimeByTeam: Array.isArray(d.overtimeByTeam) ? d.overtimeByTeam : [],
      lastUpdated: d.summary?.lastAnalysis ?? null,
    };
  },
);
