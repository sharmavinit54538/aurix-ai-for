import { useState, useRef, useEffect, useMemo } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  AlertCircle,
  AlertTriangle,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Clock,
  Database,
  FileText,
  HelpCircle,
  Info,
  Loader2,
  Plus,
  RefreshCw,
  ShieldAlert,
  User,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { GeminiIcon } from "@/components/icons/GeminiIcon";
import { formatMarkdownForRender } from "@/services/aiHub.api";
import { AgentToolCallCard } from "../components/AgentToolCallCard";
import { useAgentChat } from "../hooks/useAgentChat";
import type { AgentChatMessage, ChatPaginationMeta, ChatTable } from "../types";

const CLIENT_TABLE_PAGE_SIZE = 10;

function sanitizeMarkdownHref(href?: string): string | null {
  if (!href) return null;
  const trimmed = href.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/") || trimmed.startsWith("#")) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:" || parsed.protocol === "mailto:") {
      return trimmed;
    }
    return null;
  } catch {
    return null;
  }
}

function formatAsOfTime(asOf?: string): string | null {
  if (!asOf) return null;
  const parsed = new Date(asOf);
  if (Number.isNaN(parsed.getTime())) return asOf;
  return parsed.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatTableCell(cell: unknown): string {
  if (cell === null || cell === undefined || cell === "") return "—";
  if (typeof cell === "object") {
    try {
      return JSON.stringify(cell);
    } catch {
      return String(cell);
    }
  }
  return String(cell);
}

function getOriginatingUserQuery(messages: AgentChatMessage[], idx: number): string {
  for (let i = idx - 1; i >= 0; i--) {
    if (messages[i].role === "user" && messages[i].content.trim()) {
      return messages[i].content.trim();
    }
  }
  return "";
}

function AgentTableCard({
  table,
  pagination,
  isSending,
  onServerPageChange,
}: {
  table: ChatTable;
  pagination?: ChatPaginationMeta;
  isSending: boolean;
  onServerPageChange?: (page: number, limit?: number) => void;
}) {
  const [clientPage, setClientPage] = useState(1);
  const headers = table.headers?.length ? table.headers : table.columns ?? [];
  const rows = useMemo(() => (Array.isArray(table.rows) ? table.rows : []), [table.rows]);

  useEffect(() => {
    setClientPage(1);
  }, [rows]);

  const serverTotalPages = pagination
    ? pagination.totalPages ??
      pagination.total_pages ??
      Math.max(1, Math.ceil((pagination.total || rows.length) / Math.max(1, pagination.limit || 10)))
    : 1;
  const serverHasMore = Boolean(pagination?.hasMore ?? pagination?.has_more);
  const serverPage = pagination?.page ?? 1;
  const useServerPagination = Boolean(
    pagination &&
      onServerPageChange &&
      (serverHasMore || serverPage > 1 || serverTotalPages > 1),
  );

  const clientTotalPages = Math.max(1, Math.ceil(rows.length / CLIENT_TABLE_PAGE_SIZE));
  const useClientPagination = !useServerPagination && rows.length > CLIENT_TABLE_PAGE_SIZE;

  const visibleRows = useClientPagination
    ? rows.slice((clientPage - 1) * CLIENT_TABLE_PAGE_SIZE, clientPage * CLIENT_TABLE_PAGE_SIZE)
    : rows;

  const totalCount = table.total ?? pagination?.total;
  const activePage = useServerPagination ? serverPage : clientPage;
  const activeTotalPages = useServerPagination
    ? Math.max(serverTotalPages, serverHasMore ? serverPage + 1 : serverPage)
    : clientTotalPages;
  const canPrev = activePage > 1 && (!useServerPagination || !isSending);
  const canNext = useServerPagination
    ? !isSending && (serverHasMore || serverPage < serverTotalPages)
    : clientPage < clientTotalPages;

  return (
    <div className="mt-2.5 w-full min-w-0 rounded-xl border border-border bg-background/85 shadow-xs overflow-hidden">
      {(table.title || totalCount !== undefined) && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-border/50 bg-muted/30">
          <span className="text-xs font-semibold text-foreground truncate min-w-0">
            {table.title || "HR Data"}
          </span>
          {totalCount !== undefined && (
            <Badge variant="secondary" className="text-[10px] shrink-0">
              {totalCount} {totalCount === 1 ? "record" : "records"}
            </Badge>
          )}
        </div>
      )}
      <div className="w-full overflow-x-auto">
        <table
          aria-label={table.title || "HR Data Table"}
          className="w-full text-[11px] text-left border-collapse"
        >
          {headers.length > 0 && (
            <thead>
              <tr className="border-b border-border/50 text-muted-foreground bg-muted/20">
                {headers.map((h, hIdx) => (
                  <th key={hIdx} scope="col" className="px-2.5 py-1.5 font-semibold whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
          )}
          <tbody>
            {visibleRows.length === 0 ? (
              <tr>
                <td
                  colSpan={Math.max(1, headers.length)}
                  className="px-2.5 py-3 text-center text-muted-foreground"
                >
                  No rows available
                </td>
              </tr>
            ) : (
              visibleRows.map((row, rIdx) => (
                <tr key={rIdx} className="border-b border-border/30 last:border-0 hover:bg-muted/40">
                  {row.map((cell, cIdx) => (
                    <td key={cIdx} className="px-2.5 py-1.5 align-top whitespace-nowrap">
                      {formatTableCell(cell)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {(useServerPagination || useClientPagination) && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-t border-border/50 bg-muted/20 text-[11px] text-muted-foreground">
          <span>
            Page {activePage} of {activeTotalPages}
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-label="Previous page"
              disabled={!canPrev}
              onClick={() => {
                if (useServerPagination && onServerPageChange) {
                  onServerPageChange(serverPage - 1, pagination?.limit);
                } else {
                  setClientPage((p) => Math.max(1, p - 1));
                }
              }}
              className="h-6 px-2 text-[10px] gap-1 cursor-pointer"
            >
              <ChevronLeft className="h-3 w-3" />
              Previous
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-label="Next page"
              disabled={!canNext}
              onClick={() => {
                if (useServerPagination && onServerPageChange) {
                  onServerPageChange(serverPage + 1, pagination?.limit);
                } else {
                  setClientPage((p) => Math.min(clientTotalPages, p + 1));
                }
              }}
              className="h-6 px-2 text-[10px] gap-1 cursor-pointer"
            >
              Next
              <ChevronRight className="h-3 w-3" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AgentChatPage() {
  const {
    messages,
    isSending,
    sendMessage,
    confirmAction,
    cancelAction,
    undoAction,
    resetChat,
  } = useAgentChat();

  const [input, setInput] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const scrollToBottom = () => {
    if (typeof messagesEndRef.current?.scrollIntoView === "function") {
      messagesEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [input]);

  const handleSend = async () => {
    if (!input.trim() || isSending) return;
    const text = input;
    setInput("");
    await sendMessage(text);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-16 min-w-0 w-full">
      {/* ── Chat Container ──────────────────────────────────────────── */}
      <Card className="rounded-3xl border border-border bg-card/60 backdrop-blur-xl shadow-md overflow-hidden flex flex-col h-[650px] min-w-0">
        {/* Chat Header Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-5 py-3 border-b border-border/40 bg-card/40">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-8 w-8 shrink-0 rounded-full bg-gradient-to-br from-sky-500/15 via-violet-500/15 to-rose-500/15 border border-violet-500/25 flex items-center justify-center shadow-2xs">
              <GeminiIcon gradient className="h-4 w-4" />
            </div>
            <span className="font-semibold text-xs text-foreground truncate">HR Agent Chat</span>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={resetChat}
            className="rounded-xl h-7 gap-1 text-xs text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            New Conversation
          </Button>
        </div>

        {/* Messages Feed */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden p-3 sm:p-5 space-y-5 text-xs">
          {messages.map((msg, mIdx) => {
            const isUser = msg.role === "user";
            const originatingQuery = !isUser ? getOriginatingUserQuery(messages, mIdx) : "";
            const formattedAsOf = !isUser ? formatAsOfTime(msg.asOf) : null;
            const isDataError = !isUser && msg.dataStatus === "error";

            return (
              <div
                key={msg.id}
                className={`flex gap-2.5 sm:gap-3 min-w-0 ${isUser ? "justify-end" : "justify-start"}`}
              >
                {!isUser && (
                  <div className="h-8 w-8 rounded-full bg-gradient-to-br from-sky-500/15 via-violet-500/15 to-rose-500/15 border border-violet-500/25 flex items-center justify-center shrink-0 mt-0.5 shadow-2xs">
                    <GeminiIcon gradient className="h-4 w-4" />
                  </div>
                )}

                <div
                  className={`min-w-0 max-w-[88%] sm:max-w-[85%] rounded-2xl p-3 sm:p-4 leading-relaxed break-words ${
                    isUser
                      ? "bg-foreground text-background font-medium shadow-xs"
                      : "bg-accent/70 text-foreground border border-border/60 shadow-2xs"
                  }`}
                >
                  {!isUser && msg.dataStatus === "denied" && (
                    <div
                      role="status"
                      className="mb-2.5 flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300"
                    >
                      <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <div className="font-semibold">Permission Restricted</div>
                      </div>
                    </div>
                  )}

                  {!isUser && msg.dataStatus === "empty" && (
                    <div
                      role="status"
                      className="mb-2.5 flex items-start gap-2 rounded-xl border border-border bg-muted/60 px-3 py-2 text-xs text-muted-foreground"
                    >
                      <Info className="h-4 w-4 shrink-0 mt-0.5 text-primary" />
                      <div className="min-w-0">
                        <div className="font-semibold text-foreground">No Matching Records</div>
                      </div>
                    </div>
                  )}

                  {!isUser && msg.dataStatus === "ambiguous" && (
                    <div
                      role="status"
                      className="mb-2.5 flex items-start gap-2 rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-700 dark:text-sky-300"
                    >
                      <HelpCircle className="h-4 w-4 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <div className="font-semibold">Clarification Needed</div>
                      </div>
                    </div>
                  )}

                  {!isUser &&
                    (msg.dataStatus === "partial" ||
                      (msg.warnings && msg.warnings.length > 0 && !isDataError)) && (
                      <div
                        role="status"
                        className="mb-2.5 flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300"
                      >
                        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                        <div className="min-w-0 space-y-1">
                          <div className="font-semibold">Partial Results</div>
                          {msg.warnings && msg.warnings.length > 0 && (
                            <ul className="list-disc pl-4 text-[11px] space-y-0.5">
                              {msg.warnings.map((w, wIdx) => (
                                <li key={wIdx}>{w}</li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>
                    )}

                  {isDataError && (
                    <div
                      role="alert"
                      className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/35 bg-destructive/10 px-3 py-2 text-xs text-destructive"
                    >
                      <div className="flex items-start gap-2 min-w-0">
                        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                        <span className="text-[11px]">
                          {msg.content || "Unable to complete request."}
                        </span>
                      </div>
                      {originatingQuery && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isSending}
                          onClick={() => void sendMessage(originatingQuery)}
                          className="h-6 px-2 text-[10px] gap-1 border-destructive/40 text-destructive hover:bg-destructive/15 shrink-0 cursor-pointer"
                        >
                          <RefreshCw className="h-2.5 w-2.5" />
                          Retry
                        </Button>
                      )}
                    </div>
                  )}

                  {isUser ? (
                    <div className="whitespace-pre-wrap">{msg.content}</div>
                  ) : isDataError ? null : msg.content.trim() ? (
                    <div className="prose dark:prose-invert max-w-none text-xs text-foreground leading-relaxed">
                      <ReactMarkdown
                        remarkPlugins={[remarkGfm]}
                        components={{
                          h1: ({ children }) => (
                            <h1 className="text-base font-bold my-2 text-foreground">{children}</h1>
                          ),
                          h2: ({ children }) => (
                            <h2 className="text-sm font-bold my-1.5 text-foreground">{children}</h2>
                          ),
                          h3: ({ children }) => (
                            <h3 className="text-xs font-semibold my-1 text-foreground">{children}</h3>
                          ),
                          p: ({ children }) => (
                            <p className="my-1 text-xs text-foreground leading-relaxed">{children}</p>
                          ),
                          ul: ({ children }) => (
                            <ul className="my-1.5 ml-4 list-disc space-y-0.5">{children}</ul>
                          ),
                          ol: ({ children }) => (
                            <ol className="my-1.5 ml-4 list-decimal space-y-0.5">{children}</ol>
                          ),
                          li: ({ children }) => <li className="text-xs leading-relaxed">{children}</li>,
                          strong: ({ children }) => (
                            <strong className="font-semibold text-foreground">{children}</strong>
                          ),
                          a: ({ href, children }) => {
                            const safeHref = sanitizeMarkdownHref(href);
                            if (!safeHref) return <span>{children}</span>;
                            const isExternal = /^https?:\/\//i.test(safeHref);
                            return (
                              <a
                                href={safeHref}
                                className="text-primary underline underline-offset-2 hover:opacity-80 break-all"
                                {...(isExternal ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                              >
                                {children}
                              </a>
                            );
                          },
                          code: ({ children }) => (
                            <code className="rounded bg-muted/60 px-1 py-0.5 font-mono text-[11px] text-foreground break-words">
                              {children}
                            </code>
                          ),
                          table: ({ children }) => (
                            <div className="overflow-x-auto max-w-full my-2 rounded-lg border border-border">
                              <table className="w-full text-[11px] text-left">{children}</table>
                            </div>
                          ),
                          th: ({ children }) => (
                            <th scope="col" className="px-2 py-1 bg-muted/40 font-semibold border-b border-border whitespace-nowrap">
                              {children}
                            </th>
                          ),
                          td: ({ children }) => (
                            <td className="px-2 py-1 border-b border-border/40">{children}</td>
                          ),
                        }}
                      >
                        {formatMarkdownForRender(msg.content)}
                      </ReactMarkdown>
                    </div>
                  ) : null}

                  {/* Structured Tables */}
                  {!isDataError && msg.tables && msg.tables.length > 0 && (
                    <div className="mt-2 space-y-2 w-full min-w-0">
                      {msg.tables.map((tbl, tIdx) => (
                        <AgentTableCard
                          key={tIdx}
                          table={tbl}
                          pagination={tIdx === 0 ? msg.pagination : undefined}
                          isSending={isSending}
                          onServerPageChange={
                            originatingQuery
                              ? (nextPage, limit) => {
                                  void sendMessage(originatingQuery, { page: nextPage, limit });
                                }
                              : undefined
                          }
                        />
                      ))}
                    </div>
                  )}

                  {/* Document Sources */}
                  {!isUser && msg.sources && msg.sources.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {msg.sources.map((src, sIdx) => (
                        <Badge
                          key={sIdx}
                          variant="outline"
                          className="text-[10px] text-muted-foreground gap-1 bg-background/50"
                        >
                          <FileText className="h-3 w-3 text-primary" />
                          {src.document} {src.section ? `(${src.section})` : ""}
                        </Badge>
                      ))}
                    </div>
                  )}

                  {/* Render Tool Call Card if Agent Proposed / Executed an Action */}
                  {msg.toolCall && (
                    <div className="mt-2 text-foreground">
                      <AgentToolCallCard
                        toolCall={msg.toolCall}
                        onConfirm={confirmAction}
                        onCancel={cancelAction}
                        onUndo={undoAction}
                      />
                    </div>
                  )}

                  {/* Follow-up Suggestion Chips */}
                  {!isUser && msg.suggestions && msg.suggestions.length > 0 && (
                    <div className="mt-3 pt-2 border-t border-border/40">
                      <div className="text-[10px] font-medium text-muted-foreground mb-1.5">
                        {msg.dataStatus === "ambiguous"
                          ? "Select an option to clarify:"
                          : "Suggested follow-ups:"}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {msg.suggestions.map((sug, sIdx) => (
                          <button
                            key={sIdx}
                            type="button"
                            disabled={isSending}
                            onClick={() => void sendMessage(sug)}
                            className="text-[11px] px-2.5 py-1 rounded-full bg-background/75 hover:bg-background border border-border text-foreground/85 hover:text-foreground transition-colors text-left cursor-pointer max-w-full break-words"
                          >
                            {sug}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Data Freshness & Source Footer */}
                  {!isUser && (formattedAsOf || msg.source) && (
                    <div className="mt-2 pt-2 border-t border-border/30 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-muted-foreground">
                      {formattedAsOf && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3 shrink-0" />
                          As of {formattedAsOf}
                        </span>
                      )}
                      {msg.source && (
                        <span className="inline-flex items-center gap-1">
                          <Database className="h-3 w-3 shrink-0" />
                          Source: {msg.source}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {isUser && (
                  <div className="p-2 rounded-full bg-foreground/10 text-foreground h-8 w-8 flex items-center justify-center shrink-0 mt-0.5">
                    <User className="h-4 w-4" />
                  </div>
                )}
              </div>
            );
          })}

          {isSending && (
            <div className="flex gap-3 justify-start">
              <div className="h-8 w-8 rounded-full bg-gradient-to-br from-sky-500/15 via-violet-500/15 to-rose-500/15 border border-violet-500/25 flex items-center justify-center shrink-0">
                <GeminiIcon gradient className="h-4 w-4 animate-pulse" />
              </div>
              <div className="rounded-2xl p-4 bg-accent/70 text-foreground border border-border/60 flex items-center gap-2">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                <span className="text-xs text-muted-foreground">Evaluating policies and preparing action...</span>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* ChatGPT-style Composer Bar */}
        <div className="px-4 pb-4 pt-2 bg-gradient-to-t from-card/90 via-card/60 to-transparent">
          <div className="mx-auto max-w-3xl rounded-[26px] border border-border/80 bg-muted/40 dark:bg-muted/30 px-4 py-2 shadow-sm transition-colors focus-within:border-foreground/30 focus-within:bg-background/80">
            <div className="flex items-end gap-2">
              <textarea
                ref={textareaRef}
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Ask HR Agent anything..."
                className="flex-1 max-h-40 min-h-[40px] resize-none border-0 bg-transparent py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none leading-relaxed"
              />
              <Button
                type="button"
                aria-label="Send message"
                onClick={() => void handleSend()}
                disabled={!input.trim() || isSending}
                className="mb-0.5 h-9 w-9 shrink-0 rounded-full bg-foreground p-0 text-background hover:bg-foreground/90 disabled:opacity-30 cursor-pointer transition-opacity"
              >
                {isSending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ArrowUp className="h-4 w-4 stroke-[2.5]" />
                )}
              </Button>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
