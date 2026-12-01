import { beforeEach, describe, expect, it, vi } from "vitest";
import apiInstance from "@/api/apiInstance";
import { api } from "@/api/client";
import { aiInsightsApi } from "../aiInsightsApi";
import { leaveAssistantApi, normalizeLeaveAssistantData } from "../leaveAssistantApi";
import { normalizePolicyAssistantData, policyAssistantApi } from "../policyAssistantApi";
import { normalizeComplianceDashboardData } from "../complianceApi";
import { normalizePerformanceCoachData } from "../performanceCoachApi";

vi.mock("@/api/apiInstance", () => ({
  default: { get: vi.fn(), post: vi.fn(), delete: vi.fn() },
}));
vi.mock("@/api/client", () => ({ api: { get: vi.fn(), post: vi.fn() } }));

describe("AI module API integrations", () => {
  beforeEach(() => vi.clearAllMocks());

  it("loads policy data from the declared AI Hub route without inventing metrics", async () => {
    vi.mocked(apiInstance.get).mockResolvedValueOnce({ data: { data: { messages: [] } } });
    const minimal = await policyAssistantApi.getDashboard();
    expect(apiInstance.get).toHaveBeenCalledWith("/api/v1/ai-hub/policy-assistant");
    expect(minimal.summary).toBeUndefined();
    expect(minimal.messages).toEqual([]);

    vi.mocked(apiInstance.get).mockResolvedValueOnce({
      data: {
        data: {
          hasData: false,
          totalPoliciesIndexed: 0,
          totalPolicyChunks: 0,
          recentQueriesCount: 0,
          coverageCategories: [],
          topQueriedTopics: [],
          documents: [],
          recentQueries: [],
          messages: [],
        },
      },
    });
    const full = await policyAssistantApi.getDashboard();
    expect(full.totalPoliciesIndexed).toBe(0);
    expect(full.summary?.complianceRate).toBeNull();
    expect(full.messages).toEqual([]);
  });

  it("normalizes Policy Assistant null/empty overview honestly without fabricating numbers", () => {
    const empty = normalizePolicyAssistantData(null);
    expect(empty.hasData).toBe(false);
    expect(empty.totalPoliciesIndexed).toBe(0);
    expect(empty.coverageCategories).toEqual([]);
    expect(empty.documents).toEqual([]);
  });

  it("wires Policy Assistant documents, search, and deletion to canonical /api/v1/ai/policy routes", async () => {
    vi.mocked(apiInstance.get).mockResolvedValueOnce({
      data: { data: { documents: [{ document_id: "d1", title: "Leave Policy" }] } },
    });
    const docs = await policyAssistantApi.listDocuments({ category: "LEAVE" });
    expect(apiInstance.get).toHaveBeenCalledWith("/api/v1/ai/policy/documents", {
      params: { category: "LEAVE" },
    });
    expect(docs).toHaveLength(1);

    vi.mocked(apiInstance.post).mockResolvedValueOnce({
      data: { data: { matches: [{ document_id: "d1", document_title: "Leave Policy", similarity_score: 0.88 }] } },
    });
    const matches = await policyAssistantApi.searchPolicies({ query: "casual leave" });
    expect(apiInstance.post).toHaveBeenCalledWith("/api/v1/ai/policy/search", { query: "casual leave" });
    expect(matches[0].document_title).toBe("Leave Policy");
  });

  it("keeps the policy answer and citations returned by the backend", async () => {
    vi.mocked(apiInstance.post).mockResolvedValueOnce({ data: { data: {
      answer: "See the leave policy.", sources: [{ document: "Leave Policy", section: "2" }],
    } } });
    const result = await policyAssistantApi.askQuestion("What is the leave policy?");
    expect(apiInstance.post).toHaveBeenCalledWith("/ai/policy/chat", {
      query: "What is the leave policy?", conversation_id: undefined,
    });
    expect(result.answer).toBe("See the leave policy.");
    expect(result.sources).toEqual(["Leave Policy (2)"]);
  });

  it("rejects an empty AI response instead of displaying a blank answer", async () => {
    vi.mocked(apiInstance.post).mockResolvedValueOnce({ data: { data: { answer: "  " } } });
    await expect(policyAssistantApi.askQuestion("Policy?"))
      .rejects.toThrow("Policy assistant returned no answer");
  });

  it("uses the declared analytics dashboard endpoint", async () => {
    vi.mocked(api.get).mockResolvedValueOnce({ data: { kpis: [{ label: "Headcount", value: 10 }] } });
    const result = await aiInsightsApi.getDashboard();
    expect(api.get).toHaveBeenCalledWith("/api/v1/ai/analytics/dashboard");
    expect(result.kpis[0].value).toBe(10);
  });

  it("leaves unavailable compliance metrics blank", () => {
    const result = normalizeComplianceDashboardData({ summary: { openRisks: 2 } } as any);
    expect(result.summary?.openRisks).toBe(2);
    expect(result.summary?.complianceScore).toBeNull();
  });

  it("does not invent a top-quartile performance trend", () => {
    const result = normalizePerformanceCoachData({ performanceTrend: [{ q: "Q1", team: 4.1 }] } as any);
    expect(result.performanceTrend?.[0].team).toBe(4.1);
    expect(result.performanceTrend?.[0].top).toBeUndefined();
  });

  it("loads Leave Assistant workspace from canonical /api/v1/ai/leave-assistant with honest empty states", async () => {
    vi.mocked(api.get).mockResolvedValueOnce({
      success: true,
      data: {
        has_data: false,
        scope: "self",
        role: "employee",
        can_approve: false,
        can_view_team: false,
        kpis: [],
        forecast: [],
        distribution: [],
        balances: [],
        policies: [],
        upcoming_leaves: [],
        upcoming_holidays: [],
        pending_suggestions: [],
        conflicts: [],
        chat_history: [],
      },
    });
    const result = await leaveAssistantApi.getDashboard();
    expect(api.get).toHaveBeenCalledWith("/api/v1/ai/leave-assistant", {
      headers: { "x-skip-cache": "true" },
    });
    expect(result.has_data).toBe(false);
    expect(result.forecast).toEqual([]);
    expect(result.distribution).toEqual([]);
  });

  it("normalizes Leave Assistant zero metrics cleanly without fabricating defaults", () => {
    const empty = normalizeLeaveAssistantData(null);
    expect(empty.has_data).toBe(false);
    expect(empty.balances).toEqual([]);
    expect(empty.team_availability).toBeNull();
  });
});
