export interface PolicySourceDetail {
  document: string;
  document_id?: string | null;
  section?: string;
  page?: number;
  similarity?: number;
}

export interface PolicyMessage {
  id?: string;
  conversationId?: string;
  role: "user" | "ai";
  text: string;
  confidence?: number | null;
  grounded?: boolean;
  sources?: string[];
  sourceItems?: PolicySourceDetail[];
  timestamp?: string;
}

export interface PolicyAssistantSummary {
  queriesCount?: number;
  policiesCount?: number;
  publishedPoliciesCount?: number;
  draftPoliciesCount?: number;
  chunksCount?: number;
  complianceRate?: number | null;
  lastAnalysis?: string | null;
}

export interface PolicyDocumentItem {
  document_id: string;
  title: string;
  category: string;
  snippet: string;
  created_at: string;
  updated_at?: string | null;
  chunks_count: number;
  status: string;
  processing_status: string;
  version_number: string;
  effective_date?: string | null;
  has_file?: boolean;
  file_name?: string | null;
  target_departments?: string[];
  target_roles?: string[];
}

export interface PolicyDocumentDetail extends PolicyDocumentItem {
  raw_content: string;
}

export interface PolicyCategoryCount {
  category: string;
  count: number;
  chunks: number;
}

export interface PolicyRecentActivityItem {
  type: string;
  title: string;
  status: string;
  processing_status?: string;
  timestamp: string;
}

export interface PolicySearchMatch {
  document_id: string;
  document_title: string;
  category: string;
  section: string;
  content_chunk: string;
  similarity_score: number;
}

export interface PolicyComplianceFinding {
  clause: string;
  status: "COMPLIANT" | "PARTIAL" | "NON_COMPLIANT" | string;
  finding: string;
  recommendation?: string | null;
}

export interface PolicyComplianceResult {
  overallStatus: string;
  complianceScore?: number | null;
  standardOrPolicy: string;
  findingsCount: number;
  findings: PolicyComplianceFinding[];
  summary: string;
}

export interface PolicyAssistantDashboardData {
  hasData?: boolean;
  canManagePolicies?: boolean;
  aiProviderAvailable?: boolean;
  lastUpdated?: string | null;
  totalPoliciesIndexed?: number;
  publishedPoliciesCount?: number;
  draftPoliciesCount?: number;
  totalPolicyChunks?: number;
  recentQueriesCount?: number;
  coverageCategories?: string[];
  categoryCounts?: PolicyCategoryCount[];
  topQueriedTopics?: string[];
  suggestions?: string[];
  documents?: PolicyDocumentItem[];
  recentActivity?: PolicyRecentActivityItem[];
  summary?: PolicyAssistantSummary;
  recentQueries?: Array<{
    id?: string;
    conversation_id?: string;
    question: string;
    answer?: string;
    timestamp?: string;
    confidence?: number | null;
    sources?: string[];
    sourceItems?: PolicySourceDetail[];
  }>;
  messages?: PolicyMessage[];
}

export interface PolicyAnswerResponse {
  question: string;
  answer: string;
  grounded?: boolean;
  confidence?: number | null;
  conversationId?: string;
  sources?: string[];
  sourceItems?: PolicySourceDetail[];
  followUpQuestions?: string[];
}

export interface PolicyAssistantState {
  loading: boolean;
  asking: boolean;
  uploading: boolean;
  checkingCompliance: boolean;
  error: string | null;
  actionError: string | null;
  lastUpdated: string | null;
  lastFetchedAt: number | null;
  hasData: boolean;
  canManagePolicies: boolean;
  aiProviderAvailable: boolean;
  activeConversationId: string | null;
  totalPoliciesIndexed: number;
  publishedPoliciesCount: number;
  draftPoliciesCount: number;
  totalPolicyChunks: number;
  recentQueriesCount: number;
  coverageCategories: string[];
  categoryCounts: PolicyCategoryCount[];
  topQueriedTopics: string[];
  suggestions: string[];
  documents: PolicyDocumentItem[];
  recentActivity: PolicyRecentActivityItem[];
  complianceResult: PolicyComplianceResult | null;
  summary: PolicyAssistantSummary | null;
  messages: PolicyMessage[];
}
