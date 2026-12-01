import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  AlertCircle,
  BookOpen,
  Download,
  Eye,
  FileText,
  FolderOpen,
  Layers,
  Loader2,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { KpiGrid, type AIKpi } from "@/components/aurix/AIModule";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useAppDispatch, useAppSelector } from "@/redux/hooks";
import { policyAssistantApi } from "@/services/policyAssistantApi";
import {
  clearPolicyErrors,
  startNewConversation,
} from "@/store/policyAssistant/policyAssistantSlice";
import {
  askPolicyQuestion,
  deletePolicyDocumentThunk,
  fetchPolicyAssistantDashboard,
  publishPolicyDocumentThunk,
  uploadPolicyDocumentThunk,
} from "@/store/policyAssistant/policyAssistantThunk";
import {
  selectPolicyAssistantActionError,
  selectPolicyAssistantActiveConvId,
  selectPolicyAssistantAsking,
  selectPolicyAssistantCanManage,
  selectPolicyAssistantCategories,
  selectPolicyAssistantDocuments,
  selectPolicyAssistantError,
  selectPolicyAssistantLoading,
  selectPolicyAssistantMessages,
  selectPolicyAssistantMetrics,
  selectPolicyAssistantSuggestions,
  selectPolicyAssistantSummary,
  selectPolicyAssistantUploading,
} from "@/store/policyAssistant/policyAssistantSelectors";
import type {
  PolicyDocumentDetail,
  PolicySearchMatch,
  PolicySourceDetail,
} from "@/store/policyAssistant/policyAssistantTypes";

export const Route = createFileRoute("/ai/policy-assistant")({
  head: () => ({ meta: [{ title: "AI Policy Assistant — OFC360" }] }),
  component: Page,
});

const POLICY_CATEGORIES = [
  "GENERAL",
  "LEAVE",
  "TRAVEL",
  "IT",
  "SECURITY",
  "PAYROLL",
  "COMPLIANCE",
] as const;

function Page() {
  const dispatch = useAppDispatch();
  const loading = useAppSelector(selectPolicyAssistantLoading);
  const asking = useAppSelector(selectPolicyAssistantAsking);
  const uploading = useAppSelector(selectPolicyAssistantUploading);
  const error = useAppSelector(selectPolicyAssistantError);
  const actionError = useAppSelector(selectPolicyAssistantActionError);
  const msgs = useAppSelector(selectPolicyAssistantMessages);
  const summary = useAppSelector(selectPolicyAssistantSummary);
  const documents = useAppSelector(selectPolicyAssistantDocuments);
  const canManage = useAppSelector(selectPolicyAssistantCanManage);
  const categoryCounts = useAppSelector(selectPolicyAssistantCategories);
  const suggestions = useAppSelector(selectPolicyAssistantSuggestions);
  const activeConvId = useAppSelector(selectPolicyAssistantActiveConvId);
  const metrics = useAppSelector(selectPolicyAssistantMetrics);

  const [input, setInput] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchMatches, setSearchMatches] = useState<PolicySearchMatch[] | null>(null);

  // Upload form state (Admin only)
  const [showUpload, setShowUpload] = useState(false);
  const [uploadTitle, setUploadTitle] = useState("");
  const [uploadCategory, setUploadCategory] = useState<string>("GENERAL");
  const [uploadVersion, setUploadVersion] = useState("1.0");
  const [uploadPublish, setUploadPublish] = useState(true);
  const [uploadContent, setUploadContent] = useState("");
  const [uploadFile, setUploadFile] = useState<File | null>(null);

  // Preview / Download state
  const [previewDoc, setPreviewDoc] = useState<PolicyDocumentDetail | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void dispatch(fetchPolicyAssistantDashboard());
  }, [dispatch]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [msgs.length, asking]);

  const totalPolicies = metrics?.totalPoliciesIndexed ?? summary?.policiesCount ?? 0;
  const publishedPolicies =
    metrics?.publishedPoliciesCount ?? summary?.publishedPoliciesCount ?? 0;
  const draftPolicies = metrics?.draftPoliciesCount ?? summary?.draftPoliciesCount ?? 0;
  const totalChunks = metrics?.totalPolicyChunks ?? summary?.chunksCount ?? 0;
  const queriesCount = metrics?.recentQueriesCount ?? summary?.queriesCount ?? 0;
  const aiAvailable = metrics?.aiProviderAvailable ?? false;

  const kpis: AIKpi[] = useMemo(
    () => [
      {
        label: "Policies Indexed",
        value: totalPolicies,
        hint: `${publishedPolicies} published · ${draftPolicies} draft`,
        icon: FileText,
      },
      {
        label: "Policy Chunks",
        value: totalChunks,
        hint: "Searchable RAG excerpts",
        icon: Layers,
      },
      {
        label: "Policy Categories",
        value: categoryCounts.length,
        hint:
          categoryCounts.length > 0
            ? categoryCounts
                .slice(0, 3)
                .map((c) => c.category)
                .join(", ")
            : "No categories indexed",
        icon: FolderOpen,
      },
      {
        label: "Recent Queries",
        value: queriesCount,
        hint: aiAvailable ? "AI Provider Online" : "AI Provider Offline",
        icon: MessageSquare,
      },
    ],
    [
      totalPolicies,
      publishedPolicies,
      draftPolicies,
      totalChunks,
      categoryCounts,
      queriesCount,
      aiAvailable,
    ],
  );

  const filteredDocuments = useMemo(() => {
    if (selectedCategory === "ALL") return documents;
    return documents.filter(
      (d) => (d.category || "").toUpperCase() === selectedCategory.toUpperCase(),
    );
  }, [documents, selectedCategory]);

  function ask(q: string) {
    if (!q.trim() || asking) return;
    void dispatch(
      askPolicyQuestion({
        question: q.trim(),
        conversationId: activeConvId ?? undefined,
      }),
    );
    setInput("");
  }

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchError("Enter at least 2 characters to search policies.");
      return;
    }
    setSearching(true);
    setSearchError(null);
    try {
      const matches = await policyAssistantApi.searchPolicies({
        query: q,
        category: selectedCategory === "ALL" ? undefined : selectedCategory,
        top_k: 8,
      });
      setSearchMatches(matches);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : "Policy search failed.");
    } finally {
      setSearching(false);
    }
  }

  async function handleUploadSubmit(e: React.FormEvent) {
    e.preventDefault();
    dispatch(clearPolicyErrors());
    const fd = new FormData();
    fd.append("title", uploadTitle.trim());
    fd.append("category", uploadCategory);
    fd.append("version_number", uploadVersion.trim() || "1.0");
    fd.append("publish", String(uploadPublish));
    if (uploadContent.trim()) {
      fd.append("raw_content", uploadContent.trim());
    }
    if (uploadFile) {
      fd.append("file", uploadFile);
    }

    const res = await dispatch(uploadPolicyDocumentThunk(fd));
    if (uploadPolicyDocumentThunk.fulfilled.match(res)) {
      setUploadTitle("");
      setUploadContent("");
      setUploadFile(null);
      toast.success(
        `Uploaded "${res.payload.title}" (${res.payload.chunks_count} chunks · ${res.payload.status}).`,
      );
      setShowUpload(false);
    }
  }

  async function handlePreview(docId: string) {
    setPreviewLoading(true);
    setPreviewError(null);
    try {
      const detail = await policyAssistantApi.previewDocument(docId);
      setPreviewDoc(detail);
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : "Could not load document preview.");
    } finally {
      setPreviewLoading(false);
    }
  }

  async function handleDownload(docId: string) {
    if (typeof window === "undefined") return;
    setDownloadingId(docId);
    try {
      const { blob, filename } = await policyAssistantApi.downloadDocumentBlob(docId, true);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : "Download failed.");
    } finally {
      setDownloadingId(null);
    }
  }

  if (loading && (!msgs || msgs.length === 0) && !summary && documents.length === 0) {
    return (
      <div className="space-y-6 p-6">
        <Skeleton className="h-[520px] w-full rounded-2xl" />
      </div>
    );
  }

  const displayError = error || actionError || previewError;

  return (
    <div>
      <KpiGrid items={kpis} />

      {displayError ? (
        <div className="mb-4 flex items-center justify-between rounded-xl border border-destructive/20 bg-destructive/10 p-4 text-xs text-destructive">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{displayError}</span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setPreviewError(null);
                dispatch(clearPolicyErrors());
                void dispatch(fetchPolicyAssistantDashboard({ force: true }));
              }}
              className="gap-1.5"
            >
              <RefreshCw className="h-3 w-3" /> Retry
            </Button>
          </div>
        </div>
      ) : null}

      {/* Main Column: AI Policy Chat + Policy Knowledge Base */}
      <div className="space-y-4">
          <div className="flex h-[520px] flex-col rounded-2xl border border-border bg-card/60 backdrop-blur-xl">
            <div className="flex items-center justify-between border-b border-border px-5 py-3">
              <div className="flex items-center gap-2">
                <span className="font-display text-sm font-semibold">
                  Policy Q&amp;A Assistant
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => dispatch(startNewConversation())}
                  className="h-7 px-2 text-xs"
                >
                  New Chat
                </Button>
              </div>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-5">
              {msgs.length === 0 && !asking ? (
                <div className="flex h-full flex-col items-center justify-center text-center">
                  <BookOpen className="mb-2 h-8 w-8 text-muted-foreground/60" />
                  <p className="text-sm font-medium text-foreground">
                    {publishedPolicies > 0
                      ? "Ask anything about your published company policies"
                      : "No published company policies uploaded yet"}
                  </p>
                  <p className="mt-1 max-w-md text-xs text-muted-foreground">
                    {publishedPolicies > 0
                      ? "Answers are strictly grounded in authorized company policy documents with source citations."
                      : canManage
                        ? "Upload and publish a policy manual below to start answering employee questions."
                        : "Ask HR Admin to publish policy handbooks for your organization."}
                  </p>
                  {suggestions.length > 0 ? (
                    <div className="mt-4 flex flex-wrap justify-center gap-2">
                      {suggestions.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => ask(s)}
                          className="rounded-full border border-border bg-background/60 px-3 py-1.5 text-xs text-foreground transition hover:border-primary/40 hover:bg-accent"
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {msgs.map((m, i) => (
                <div
                  key={m.id ?? i}
                  className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm ${
                      m.role === "user"
                        ? "bg-foreground text-background"
                        : "bg-accent text-foreground"
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{m.text}</p>
                    {m.role === "ai" && m.confidence != null ? (
                      <div className="mt-1 text-[10px] text-muted-foreground">
                        Match confidence: {Math.round(m.confidence * 100)}%
                      </div>
                    ) : null}
                    {m.sources && m.sources.length > 0 && (
                      <div className="mt-2 flex flex-wrap items-center gap-1 border-t border-border/40 pt-1.5 text-[11px] text-muted-foreground">
                        <span className="font-semibold">Citations:</span>
                        {(m.sourceItems && m.sourceItems.length > 0
                          ? m.sourceItems
                          : m.sources.map((s): PolicySourceDetail => ({ document: s }))
                        ).map((src, idx) => (
                          <button
                            key={idx}
                            type="button"
                            disabled={!src.document_id}
                            onClick={() => src.document_id && void handlePreview(src.document_id)}
                            className="rounded bg-background/60 px-1.5 py-0.5 text-left transition hover:bg-background disabled:cursor-default"
                          >
                            {src.document}
                            {src.section ? ` (${src.section})` : ""}
                            {src.page ? ` · p.${src.page}` : ""}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {asking && (
                <div className="flex justify-start">
                  <div className="flex items-center gap-2 rounded-2xl bg-accent px-4 py-2.5 text-sm text-muted-foreground">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Searching company policies…</span>
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                ask(input);
              }}
              className="flex items-center gap-2 border-t border-border p-3"
            >
              <Input
                value={input}
                disabled={asking}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask about leave, payroll, HR policy…"
              />
              <Button type="submit" disabled={asking || !input.trim()} className="gap-1.5">
                {asking ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                Send
              </Button>
            </form>
          </div>

          {/* Policy Documents Repository & Semantic Search */}
          <div className="rounded-2xl border border-border bg-card/60 p-5 backdrop-blur-xl">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold tracking-tight">
                  Policy Knowledge Base
                </h2>
                <p className="text-xs text-muted-foreground">
                  Search indexed policies, preview content, download manuals, and manage uploads.
                </p>
              </div>
              {canManage ? (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setShowUpload((v) => !v)}
                  className="gap-1.5"
                >
                  {showUpload ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                  {showUpload ? "Cancel Upload" : "Upload Policy"}
                </Button>
              ) : null}
            </div>

            {showUpload && canManage ? (
              <form
                onSubmit={handleUploadSubmit}
                className="mt-4 space-y-3 rounded-xl border border-border bg-background/50 p-4"
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium">Policy Title</label>
                    <Input
                      required
                      minLength={2}
                      value={uploadTitle}
                      onChange={(e) => setUploadTitle(e.target.value)}
                      placeholder="e.g. Employee Leave & WFH Policy 2026"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Category</label>
                    <select
                      value={uploadCategory}
                      onChange={(e) => setUploadCategory(e.target.value)}
                      className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                    >
                      {POLICY_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium">Version</label>
                    <Input
                      value={uploadVersion}
                      onChange={(e) => setUploadVersion(e.target.value)}
                      placeholder="1.0"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium">
                      Policy File (.pdf, .docx, .txt, .md)
                    </label>
                    <input
                      type="file"
                      accept=".pdf,.docx,.txt,.md"
                      onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
                      className="block w-full text-xs text-muted-foreground file:mr-3 file:rounded-md file:border file:border-border file:bg-accent file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-foreground"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium">
                    Policy Content (optional if uploading a file)
                  </label>
                  <textarea
                    rows={4}
                    value={uploadContent}
                    onChange={(e) => setUploadContent(e.target.value)}
                    placeholder="Paste policy rules or leave blank to extract text automatically from the uploaded file..."
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="flex items-center gap-2 text-xs text-muted-foreground">
                    <input
                      type="checkbox"
                      checked={uploadPublish}
                      onChange={(e) => setUploadPublish(e.target.checked)}
                    />
                    Publish immediately for employees
                  </label>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={
                      uploading ||
                      uploadTitle.trim().length < 2 ||
                      (!uploadFile && uploadContent.trim().length < 10)
                    }
                    className="gap-1.5"
                  >
                    {uploading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" />
                    )}
                    Upload &amp; Index
                  </Button>
                </div>
              </form>
            ) : null}

            {/* Policy Search */}
            <form onSubmit={handleSearch} className="mt-4 flex flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] flex-1">
                <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search clauses across published policies..."
                  className="pl-8 text-xs"
                />
              </div>
              <Button type="submit" size="sm" variant="secondary" disabled={searching}>
                {searching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Search"}
              </Button>
              {searchMatches !== null ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setSearchMatches(null);
                    setSearchQuery("");
                    setSearchError(null);
                  }}
                >
                  Reset
                </Button>
              ) : null}
            </form>

            {searchError ? (
              <p className="mt-2 text-xs text-destructive">{searchError}</p>
            ) : null}

            {searchMatches !== null ? (
              <div className="mt-3 space-y-2 rounded-xl border border-border bg-background/40 p-3">
                <div className="text-xs font-semibold">
                  Search Matches ({searchMatches.length})
                </div>
                {searchMatches.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No matching policy clauses found for "{searchQuery}".
                  </p>
                ) : (
                  searchMatches.map((m, idx) => (
                    <div
                      key={`${m.document_id}-${idx}`}
                      className="rounded-lg border border-border/60 bg-card/70 p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold">{m.document_title}</span>
                        <Badge variant="outline" className="text-[10px]">
                          {m.category} · {Math.round(m.similarity_score * 100)}% match
                        </Badge>
                      </div>
                      <p className="mt-1 text-muted-foreground">{m.content_chunk}</p>
                    </div>
                  ))
                )}
              </div>
            ) : null}

            {/* Category filter chips */}
            {categoryCounts.length > 0 ? (
              <div className="mt-3 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedCategory("ALL")}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                    selectedCategory === "ALL"
                      ? "bg-foreground text-background"
                      : "border border-border bg-background/40 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  All ({documents.length})
                </button>
                {categoryCounts.map((c) => (
                  <button
                    key={c.category}
                    type="button"
                    onClick={() => setSelectedCategory(c.category)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                      selectedCategory === c.category
                        ? "bg-foreground text-background"
                        : "border border-border bg-background/40 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {c.category} ({c.count})
                  </button>
                ))}
              </div>
            ) : null}

            {/* Document Cards */}
            <div className="mt-4 space-y-2.5">
              {filteredDocuments.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                  No policy documents uploaded for this view yet.
                </div>
              ) : (
                filteredDocuments.map((doc) => (
                  <div
                    key={doc.document_id}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-background/40 p-3.5 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-display text-sm font-semibold">
                          {doc.title}
                        </span>
                        <Badge variant="outline" className="text-[10px]">
                          {doc.category}
                        </Badge>
                        <Badge
                          variant={doc.status === "PUBLISHED" ? "secondary" : "outline"}
                          className="text-[10px]"
                        >
                          {doc.status}
                        </Badge>
                        <Badge variant="outline" className="text-[10px]">
                          {doc.processing_status} ({doc.chunks_count} chunks)
                        </Badge>
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                        {doc.snippet}
                      </p>
                      <div className="mt-1 text-[11px] text-muted-foreground/80">
                        v{doc.version_number} · Added{" "}
                        {new Date(doc.created_at).toLocaleDateString()}
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={previewLoading}
                        onClick={() => void handlePreview(doc.document_id)}
                        className="h-8 gap-1 px-2.5 text-xs"
                      >
                        <Eye className="h-3.5 w-3.5" /> Preview
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={downloadingId === doc.document_id}
                        onClick={() => void handleDownload(doc.document_id)}
                        className="h-8 gap-1 px-2.5 text-xs"
                      >
                        {downloadingId === doc.document_id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Download className="h-3.5 w-3.5" />
                        )}
                        Download
                      </Button>
                      {canManage && doc.status !== "PUBLISHED" ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => void dispatch(publishPolicyDocumentThunk(doc.document_id))}
                          className="h-8 px-2.5 text-xs"
                        >
                          Publish
                        </Button>
                      ) : null}
                      {canManage ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => void dispatch(deletePolicyDocumentThunk(doc.document_id))}
                          className="h-8 px-2 text-xs text-destructive hover:bg-destructive/10"
                          aria-label={`Delete ${doc.title}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
      </div>

      {/* Document Preview Modal */}
      {previewDoc ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl border border-border bg-card shadow-2xl">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <div>
                <h3 className="font-display text-base font-semibold">{previewDoc.title}</h3>
                <div className="mt-1 flex flex-wrap gap-1.5 text-[11px] text-muted-foreground">
                  <Badge variant="outline">{previewDoc.category}</Badge>
                  <Badge variant="secondary">{previewDoc.status}</Badge>
                  <span>v{previewDoc.version_number}</span>
                  <span>· {previewDoc.chunks_count} chunks</span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void handleDownload(previewDoc.document_id)}
                  className="gap-1.5"
                >
                  <Download className="h-3.5 w-3.5" /> Download
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setPreviewDoc(null)}
                  aria-label="Close preview"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-5">
              <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-foreground">
                {previewDoc.raw_content || "No content available."}
              </pre>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
