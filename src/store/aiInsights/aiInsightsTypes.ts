export interface KpiItem {
  id?: string;
  title?: string;
  label?: string;
  value: string | number;
  change?: string;
  trend?: "up" | "down" | "neutral" | number;
  subtitle?: string;
  category?: string;
  score?: number | string | null;
  hint?: string;
  icon?: string;
  invert?: boolean;
}

export interface DocumentItem {
  id: string;
  name: string;
  label?: string;
  type?: string;
  status?: string;
  size?: string;
}

export interface PayrollAlertItem {
  id: string;
  message: string;
  title?: string;
  who?: string;
  delta?: string;
  severity: "high" | "medium" | "low";
}

export interface AIInsightsDashboardData {
  lastUpdated?: string | null;
  summary?: {
    totalEmployees?: number;
    healthScore?: number;
    attritionRisk?: string;
    overallMood?: string;
    totalInsights?: number;
    actionedCount?: number;
  };
  kpis?: KpiItem[];
  alerts?: any[];
  attendance?: any[];
  attrition?: any[];
  burnout?: any[];
  candidates?: any[];
  documents?: DocumentItem[];
  headcountForecast?: any[];
  hiringDemand?: any[];
  payroll?: { payrollHealth?: number | string; savingsOpportunities?: string; anomaliesDetected?: number };
  payrollAlerts?: PayrollAlertItem[];
  payrollTrend?: any[];
  recruitment?: { openPositions?: number; recommendedCandidatesCount?: number; pipelineHealth?: string };
  charts?: { headcountForecast?: unknown[]; hiringDemand?: unknown[] };
  recommendations?: any[];
  satisfactionTrend?: any[];
  skillGap?: any[];
  supportPerformers?: any[];
  topPerformers?: any[];
  hasDataFlag?: boolean;
  partial?: boolean;
  partialErrors?: any[];
}

export interface AIInsightsState {
  data: AIInsightsDashboardData | null;
  loading: boolean;
  error: string | null;
}
