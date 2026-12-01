import apiInstance from "@/api/apiInstance";
import type {
  PolicyAnswerResponse,
  PolicyAssistantDashboardData,
  PolicyAssistantSummary,
  PolicyComplianceResult,
  PolicyDocumentDetail,
  PolicyDocumentItem,
  PolicyMessage,
  PolicySearchMatch,
  PolicySourceDetail,
} from "@/store/policyAssistant/policyAssistantTypes";

let inflightDashboardRequest: Promise<PolicyAssistantDashboardData> | null = null;

function formatSources(rawSources: unknown): { labels: string[]; items: PolicySourceDetail[] } {
  if (!Array.isArray(rawSources)) {
    return { labels: [], items: [] };
  }
  const labels: string[] = [];
  const items: PolicySourceDetail[] = [];

  for (const s of rawSources) {
    if (typeof s === "string") {
      labels.push(s);
      items.push({ document: s });
    } else if (s && typeof s === "object") {
      const obj = s as Record<string, unknown>;
      const docName = String(obj.document ?? obj.documentTitle ?? "Policy Document");
      const sec = obj.section ? String(obj.section) : undefined;
      const pageNum = typeof obj.page === "number" ? obj.page : undefined;
      labels.push(
        `${docName}${sec ? ` (${sec})` : ""}${pageNum ? ` · p.${pageNum}` : ""}`,
      );
      items.push({
        document: docName,
        document_id: obj.document_id ? String(obj.document_id) : obj.documentId ? String(obj.documentId) : null,
        section: sec,
        page: pageNum,
        similarity: typeof obj.similarity === "number" ? obj.similarity : undefined,
      });
    }
  }
  return { labels, items };
}

export function normalizePolicyAssistantData(
  data: any,
): PolicyAssistantDashboardData {
  if (!data || typeof data !== "object") {
    return {
      hasData: false,
      canManagePolicies: false,
      aiProviderAvailable: false,
      totalPoliciesIndexed: 0,
      publishedPoliciesCount: 0,
      draftPoliciesCount: 0,
      totalPolicyChunks: 0,
      recentQueriesCount: 0,
      coverageCategories: [],
      categoryCounts: [],
      topQueriedTopics: [],
      suggestions: [],
      documents: [],
      recentActivity: [],
      summary: undefined,
      recentQueries: [],
    };
  }

  let summary: PolicyAssistantSummary | undefined = undefined;
  if (data.summary && typeof data.summary === "object") {
    summary = {
      queriesCount:
        data.summary.queriesCount == null ? undefined : Number(data.summary.queriesCount),
      policiesCount:
        data.summary.policiesCount == null ? undefined : Number(data.summary.policiesCount),
      publishedPoliciesCount:
        data.summary.publishedPoliciesCount == null
          ? undefined
          : Number(data.summary.publishedPoliciesCount),
      draftPoliciesCount:
        data.summary.draftPoliciesCount == null
          ? undefined
          : Number(data.summary.draftPoliciesCount),
      chunksCount:
        data.summary.chunksCount == null ? undefined : Number(data.summary.chunksCount),
      complianceRate:
        data.summary.complianceRate == null ? null : Number(data.summary.complianceRate),
      lastAnalysis: data.summary.lastAnalysis ?? null,
    };
  } else if (
    data.queriesCount !== undefined ||
    data.complianceRate !== undefined ||
    data.totalPoliciesIndexed !== undefined
  ) {
    summary = {
      queriesCount: Number(data.queriesCount ?? data.recentQueriesCount ?? 0),
      policiesCount:
        data.totalPoliciesIndexed == null ? undefined : Number(data.totalPoliciesIndexed),
      chunksCount:
        data.totalPolicyChunks == null ? undefined : Number(data.totalPolicyChunks),
      complianceRate: data.complianceRate == null ? null : Number(data.complianceRate),
      lastAnalysis: data.lastAnalysis ?? data.lastUpdated ?? null,
    };
  }

  return {
    hasData: Boolean(data.hasData),
    canManagePolicies: Boolean(data.canManagePolicies),
    aiProviderAvailable: Boolean(data.aiProviderAvailable),
    lastUpdated: data.lastUpdated ?? summary?.lastAnalysis ?? null,
    totalPoliciesIndexed: Number(data.totalPoliciesIndexed ?? summary?.policiesCount ?? 0),
    publishedPoliciesCount: Number(data.publishedPoliciesCount ?? summary?.publishedPoliciesCount ?? 0),
    draftPoliciesCount: Number(data.draftPoliciesCount ?? summary?.draftPoliciesCount ?? 0),
    totalPolicyChunks: Number(data.totalPolicyChunks ?? summary?.chunksCount ?? 0),
    recentQueriesCount: Number(data.recentQueriesCount ?? summary?.queriesCount ?? 0),
    coverageCategories: Array.isArray(data.coverageCategories) ? data.coverageCategories : [],
    categoryCounts: Array.isArray(data.categoryCounts) ? data.categoryCounts : [],
    topQueriedTopics: Array.isArray(data.topQueriedTopics) ? data.topQueriedTopics : [],
    suggestions: Array.isArray(data.suggestions) ? data.suggestions : [],
    documents: Array.isArray(data.documents) ? data.documents : [],
    recentActivity: Array.isArray(data.recentActivity) ? data.recentActivity : [],
    summary,
    recentQueries: Array.isArray(data.recentQueries) ? data.recentQueries : [],
  };
}

export const policyAssistantApi = {
  async getDashboard(): Promise<PolicyAssistantDashboardData> {
    if (inflightDashboardRequest) {
      return inflightDashboardRequest;
    }

    const reqPromise = (async () => {
      const response = await apiInstance.get("/api/v1/ai-hub/policy-assistant");
      const data = response.data?.data ?? response.data;
      const dashboard = normalizePolicyAssistantData(data);

      const recentMessages: PolicyMessage[] = (dashboard.recentQueries ?? []).flatMap((query, index) => {
        const { labels, items } = formatSources(query.sourceItems ?? query.sources);
        const list: PolicyMessage[] = [
          {
            id: `query-${query.id ?? index}`,
            conversationId: query.conversation_id,
            role: "user",
            text: query.question,
            timestamp: query.timestamp,
          },
        ];
        if (query.answer) {
          list.push({
            id: `answer-${query.id ?? index}`,
            conversationId: query.conversation_id,
            role: "ai",
            text: query.answer,
            confidence: query.confidence,
            sources: labels,
            sourceItems: items,
            timestamp: query.timestamp,
          });
        }
        return list;
      });

      const messages: PolicyMessage[] = Array.isArray(data?.messages)
        ? data.messages.flatMap((item: unknown): PolicyMessage[] => {
            if (!item || typeof item !== "object") return [];
            const message = item as Record<string, unknown>;
            const text = message.text ?? message.content ?? message.answer;
            if (typeof text !== "string") return [];
            const role =
              message.role === "user" || message.sender === "user" ? "user" : "ai";
            const { labels, items } = formatSources(message.sourceItems ?? message.sources);
            return [
              {
                id: String(message.id ?? ""),
                conversationId: message.conversationId ? String(message.conversationId) : undefined,
                role,
                text,
                sources: labels,
                sourceItems: items,
              },
            ];
          })
        : recentMessages;

      return {
        ...dashboard,
        messages,
      };
    })();

    inflightDashboardRequest = reqPromise;
    try {
      return await reqPromise;
    } finally {
      inflightDashboardRequest = null;
    }
  },

  /**
   * Submit query to real AI Policy Assistant chat endpoint.
   * Calls POST /api/v1/ai/policy/chat.
   */
  async askQuestion(
    question: string,
    conversationId?: string,
  ): Promise<PolicyAnswerResponse> {
    const response = await apiInstance.post("/ai/policy/chat", {
      query: question,
      conversation_id: conversationId,
    });
    const data = response.data?.data ?? response.data;
    const { labels, items } = formatSources(data?.sources);

    const answer = [data?.answer, data?.reply, data?.message].find(
      (value): value is string => typeof value === "string" && value.trim().length > 0,
    );
    if (!answer) {
      throw new Error("Policy assistant returned no answer");
    }
    return {
      question: data?.question ?? data?.query ?? question,
      answer,
      grounded: data?.grounded ?? true,
      confidence: data?.confidence ?? null,
      conversationId: data?.conversationId ?? data?.conversation_id,
      sources: labels,
      sourceItems: items,
      followUpQuestions: Array.isArray(data?.followUpQuestions)
        ? data.followUpQuestions
        : Array.isArray(data?.follow_up_questions)
          ? data.follow_up_questions
          : [],
    };
  },

  async listDocuments(params?: {
    category?: string;
    status?: string;
    search?: string;
  }): Promise<PolicyDocumentItem[]> {
    const response = await apiInstance.get("/api/v1/ai/policy/documents", {
      params,
    });
    const data = response.data?.data ?? response.data;
    return Array.isArray(data?.documents) ? data.documents : [];
  },

  async searchPolicies(payload: {
    query: string;
    category?: string;
    top_k?: number;
  }): Promise<PolicySearchMatch[]> {
    const response = await apiInstance.post("/api/v1/ai/policy/search", payload);
    const data = response.data?.data ?? response.data;
    return Array.isArray(data?.matches) ? data.matches : [];
  },

  async uploadDocument(formData: FormData): Promise<PolicyDocumentItem> {
    const response = await apiInstance.post("/api/v1/ai/policy/documents", formData, {
      headers: { "Content-Type": "multipart/form-data" },
      timeout: 60_000,
    });
    const data = response.data?.data ?? response.data;
    return data as PolicyDocumentItem;
  },

  async previewDocument(documentId: string): Promise<PolicyDocumentDetail> {
    const response = await apiInstance.get(`/api/v1/ai/policy/document/${documentId}`);
    return (response.data?.data ?? response.data) as PolicyDocumentDetail;
  },

  async downloadDocumentBlob(documentId: string, download = true): Promise<{
    blob: Blob;
    filename: string;
  }> {
    const response = await apiInstance.get(
      `/api/v1/ai/policy/document/${documentId}/download`,
      {
        params: { download },
        responseType: "blob",
      },
    );
    const disp = String(response.headers?.["content-disposition"] ?? "");
    const match = /filename="?([^";]+)"?/i.exec(disp);
    const filename = match?.[1] || `policy-${documentId}.txt`;
    return {
      blob: response.data as Blob,
      filename,
    };
  },

  async publishDocument(documentId: string): Promise<PolicyDocumentItem> {
    const response = await apiInstance.post(
      `/api/v1/ai/policy/document/${documentId}/publish`,
    );
    return (response.data?.data ?? response.data) as PolicyDocumentItem;
  },

  async deleteDocument(documentId: string): Promise<void> {
    await apiInstance.delete(`/api/v1/ai/policy/document/${documentId}`);
  },

  async deleteConversation(conversationId: string): Promise<void> {
    await apiInstance.delete(`/api/v1/ai/policy/history/${conversationId}`);
  },

  async checkCompliance(payload: {
    documentText?: string;
    policyId?: string;
    standard?: string;
  }): Promise<PolicyComplianceResult> {
    const response = await apiInstance.post(
      "/api/v1/ai-hub/policy-assistant/check-compliance",
      payload,
    );
    return (response.data?.data ?? response.data) as PolicyComplianceResult;
  },
};

export default policyAssistantApi;
