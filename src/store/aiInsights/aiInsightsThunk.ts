import { createAsyncThunk } from "@reduxjs/toolkit";
import { aiInsightsApi } from "@/services/aiInsightsApi";
import type { AIInsightsDashboardData } from "./aiInsightsTypes";

export const fetchAIInsightsDashboard = createAsyncThunk<
  AIInsightsDashboardData,
  void
>("aiInsights/fetchDashboard", async () => {
  const res = await aiInsightsApi.getDashboard();
  const d = (res as any)?.data ?? res ?? {};
  return {
    summary: d.summary ?? undefined,
    kpis: (Array.isArray(d.kpis) ? d.kpis : Array.isArray(d.kpi) ? d.kpi : [])
      .filter((item: unknown) => item && typeof item === "object")
      .map((item: Record<string, unknown>) => ({
        ...item,
        label: String(item.label ?? item.title ?? ""),
        value: item.value ?? item.score ?? "—",
      }))
      .filter((item: { label: string }) => item.label.length > 0),
    alerts: Array.isArray(d.alerts) ? d.alerts : [],
    attendance: Array.isArray(d.attendance) ? d.attendance : [],
    attrition: Array.isArray(d.attrition) ? d.attrition : [],
    burnout: Array.isArray(d.burnout) ? d.burnout : [],
    candidates: Array.isArray(d.candidates) ? d.candidates : [],
    documents: Array.isArray(d.documents) ? d.documents : [],
    headcountForecast: Array.isArray(d.headcountForecast)
      ? d.headcountForecast
      : [],
    hiringDemand: Array.isArray(d.hiringDemand) ? d.hiringDemand : [],
    payroll: d.payroll && typeof d.payroll === "object" && !Array.isArray(d.payroll) ? d.payroll : undefined,
    payrollAlerts: Array.isArray(d.payrollAlerts) ? d.payrollAlerts : [],
    payrollTrend: Array.isArray(d.payrollTrend) ? d.payrollTrend : [],
    recruitment: d.recruitment && typeof d.recruitment === "object" && !Array.isArray(d.recruitment) ? d.recruitment : undefined,
    charts: d.charts && typeof d.charts === "object" && !Array.isArray(d.charts) ? d.charts : undefined,
    recommendations: Array.isArray(d.recommendations)
      ? d.recommendations
      : [],
    satisfactionTrend: Array.isArray(d.satisfactionTrend)
      ? d.satisfactionTrend
      : [],
    skillGap: Array.isArray(d.skillGap) ? d.skillGap : [],
    supportPerformers: Array.isArray(d.supportPerformers)
      ? d.supportPerformers
      : [],
    topPerformers: Array.isArray(d.topPerformers) ? d.topPerformers : [],
    hasDataFlag: Boolean(
      d.hasDataFlag ??
        ((Array.isArray(d.kpis) && d.kpis.length > 0) ||
          (Array.isArray(d.kpi) && d.kpi.length > 0) ||
          (d.summary && Object.keys(d.summary).length > 0) ||
          (Array.isArray(d.headcountForecast) && d.headcountForecast.length > 0) ||
          (Array.isArray(d.alerts) && d.alerts.length > 0)),
    ),
    partial: Boolean(d.partial ?? false),
    partialErrors: Array.isArray(d.partialErrors) ? d.partialErrors : [],
    lastUpdated: d.lastUpdated ?? d.last_updated ?? null,
  };
});
