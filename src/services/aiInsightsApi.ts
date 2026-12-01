import { api } from "@/api/client";

export const aiInsightsApi = {
  getWorkforcePlanning: async () => {
    const res = await api.get<any>("/api/v1/ai/workforce/dashboard");
    return res?.data ?? res;
  },
  getDashboard: async () => {
    const res = await api.get<any>("/api/v1/ai/analytics/dashboard");
    return res?.data ?? res;
  },
};

export default aiInsightsApi;
