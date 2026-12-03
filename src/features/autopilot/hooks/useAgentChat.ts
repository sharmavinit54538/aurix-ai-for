import { useState, useCallback, useRef } from "react";
import { toast } from "sonner";
import { parseApiError } from "@/api/utils";
import { normalizeChatTables, normalizePaginationMeta } from "@/services/aiHub.api";
import { autopilotApi } from "../services/autopilotApi";
import type {
  AgentChatMessage,
  AgentToolCall,
  ChatChart,
  ChatDataStatus,
  ChatResponseType,
  ChatSourceCitation,
} from "../types";

export const AGENT_SUGGESTIONS = [
  "Apply 2 days casual leave from Monday",
  "Send my last payslip to my email",
  "I need an experience letter generated",
  "Regularize attendance for missed check-in yesterday",
  "Submit ₹2,400 client dinner travel expense",
];

const INITIAL_WELCOME: AgentChatMessage = {
  id: "msg-welcome",
  role: "assistant",
  content:
    "Hello! I am your OneHR Agent. Unlike basic chatbots that only give advice, I can autonomously perform HR tasks for you — like applying leaves, pulling payslips, generating employment letters, or regularizing attendance.\n\nTell me what you need done, and I will prepare the action for your confirmation.",
  timestamp: new Date().toISOString(),
};

export function useAgentChat() {
  const [messages, setMessages] = useState<AgentChatMessage[]>([INITIAL_WELCOME]);
  const [isSending, setIsSending] = useState(false);
  const [backendUnavailable, setBackendUnavailable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const conversationIdRef = useRef<string>(`conv-${Date.now()}`);

  const sendMessage = useCallback(async (text: string, options?: { page?: number; limit?: number }) => {
    const trimmed = text.trim();
    if (!trimmed) return;

    setError(null);
    const userMsg: AgentChatMessage = {
      id: `msg-${Date.now()}`,
      role: "user",
      content: trimmed,
      timestamp: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setIsSending(true);

    try {
      const response = await autopilotApi.sendAgentMessage({
        message: trimmed,
        conversationId: conversationIdRef.current,
        ...(options?.page !== undefined ? { page: options.page } : {}),
        ...(options?.limit !== undefined ? { limit: options.limit } : {}),
      });

      const respObj = (response && typeof response === "object" ? response : {}) as Record<string, unknown>;
      const payload =
        respObj.data &&
        typeof respObj.data === "object" &&
        !Array.isArray(respObj.data) &&
        !("content" in respObj) &&
        !("response" in respObj) &&
        !("toolCall" in respObj) &&
        !("tool_call" in respObj)
          ? (respObj.data as Record<string, unknown>)
          : respObj;

      let assistantContent = "";
      let toolCall: AgentToolCall | undefined;

      const rawText = payload.response ?? payload.content ?? payload.answer ?? payload.message;
      if (typeof rawText === "string") {
        assistantContent = rawText;
      }

      if (payload.toolCall && typeof payload.toolCall === "object") {
        toolCall = payload.toolCall as AgentToolCall;
      } else if (payload.tool_call && typeof payload.tool_call === "object") {
        const raw = payload.tool_call as {
          id?: string;
          tool?: string;
          action?: string;
          parameters?: Record<string, unknown>;
          expected_effect?: string;
          expectedEffect?: string;
        };
        toolCall = {
          id: raw.id || `tc-${Date.now()}`,
          tool: raw.tool || raw.action,
          action: raw.action,
          parameters: raw.parameters || {},
          expectedEffect: raw.expected_effect || raw.expectedEffect || "",
          status: "proposed",
        };
      }

      const tables = normalizeChatTables(payload.tables);
      const charts = Array.isArray(payload.charts) ? (payload.charts as ChatChart[]) : undefined;
      const sources = Array.isArray(payload.sources)
        ? (payload.sources as ChatSourceCitation[])
        : undefined;
      const rawSuggestions =
        payload.suggestions ?? payload.followUpQuestions ?? payload.follow_up_questions;
      const suggestions = Array.isArray(rawSuggestions)
        ? rawSuggestions.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
        : undefined;
      const responseTypeRaw = payload.responseType ?? payload.response_type;
      const responseType =
        typeof responseTypeRaw === "string" ? (responseTypeRaw as ChatResponseType) : undefined;
      const dataStatusRaw = payload.dataStatus ?? payload.data_status;
      let dataStatus =
        typeof dataStatusRaw === "string" ? (dataStatusRaw as ChatDataStatus) : undefined;
      const asOfRaw = payload.asOf ?? payload.as_of;
      const asOf = typeof asOfRaw === "string" ? asOfRaw : undefined;
      const source = typeof payload.source === "string" ? payload.source : undefined;
      const pagination = normalizePaginationMeta(payload.pagination);
      const warnings = Array.isArray(payload.warnings)
        ? payload.warnings.filter((w): w is string => typeof w === "string" && w.trim().length > 0)
        : undefined;

      if (!assistantContent.trim() && !toolCall && !(tables && tables.length > 0) && !(charts && charts.length > 0)) {
        if (dataStatus === "denied") {
          assistantContent = "Access restricted: you do not have permission to view this information.";
        } else if (dataStatus === "empty") {
          assistantContent = "No matching records were found in your authorized scope.";
        } else {
          dataStatus = dataStatus ?? "error";
          assistantContent =
            "Unable to retrieve a response from the HR Agent service. Please try again.";
        }
      }

      const assistantMsg: AgentChatMessage = {
        id: `msg-resp-${Date.now()}`,
        role: "assistant",
        content: assistantContent,
        timestamp: new Date().toISOString(),
        toolCall,
        tables,
        charts,
        sources,
        suggestions,
        responseType,
        dataStatus,
        asOf,
        source,
        pagination,
        warnings,
      };

      setMessages((prev) => [...prev, assistantMsg]);
      setBackendUnavailable(false);
    } catch (err: unknown) {
      const { status, message: msg } = parseApiError(err, "Failed to send message to agent");
      if (status === 404 || status === 501) {
        setBackendUnavailable(true);
        // Render system notice without fake responses
        const pendingMsg: AgentChatMessage = {
          id: `msg-err-${Date.now()}`,
          role: "assistant",
          content:
            "Feature unavailable — backend pending (/api/v2/autopilot/agent/chat). The autonomous agent backend endpoint is scheduled for deployment. See docs/AUTOPILOT_BACKEND_CONTRACT.md for the API contract.",
          timestamp: new Date().toISOString(),
          dataStatus: "error",
        };
        setMessages((prev) => [...prev, pendingMsg]);
      } else {
        setError(msg);
        toast.error(msg);
        setMessages((prev) => [
          ...prev,
          {
            id: `msg-err-${Date.now()}`,
            role: "assistant",
            content: msg,
            timestamp: new Date().toISOString(),
            dataStatus: status === 403 ? "denied" : "error",
          },
        ]);
      }
    } finally {
      setIsSending(false);
    }
  }, []);

  const confirmAction = useCallback(async (toolCallId: string) => {
    // Optimistically update toolCall status to running
    setMessages((prev) =>
      prev.map((m) =>
        m.toolCall?.id === toolCallId
          ? { ...m, toolCall: { ...m.toolCall, status: "running" } }
          : m,
      ),
    );

    try {
      const result = await autopilotApi.confirmAgentAction(toolCallId);
      setMessages((prev) =>
        prev.map((m) =>
          m.toolCall?.id === toolCallId
            ? {
                ...m,
                toolCall: {
                  ...m.toolCall,
                  status: "done",
                  result: {
                    success: result.success,
                    recordId: result.recordId,
                    recordType: result.recordType,
                    recordUrl: result.recordUrl,
                    message: result.message || "Action executed successfully.",
                    canUndo: result.canUndo ?? true,
                    undoActionId: result.undoActionId,
                  },
                },
              }
            : m,
        ),
      );
      toast.success(result.message || "Action executed successfully.");
    } catch (err: unknown) {
      const { status, message } = parseApiError(err, "Action execution failed");
      const errMsg =
        status === 404 || status === 501
          ? "Feature unavailable — backend pending (/api/v2/autopilot/agent/actions/confirm)"
          : message;

      setMessages((prev) =>
        prev.map((m) =>
          m.toolCall?.id === toolCallId
            ? {
                ...m,
                toolCall: {
                  ...m.toolCall,
                  status: "failed",
                  error: errMsg,
                },
              }
            : m,
        ),
      );
      toast.error(errMsg);
    }
  }, []);

  const cancelAction = useCallback(async (toolCallId: string) => {
    try {
      await autopilotApi.cancelAgentAction(toolCallId);
    } catch {
      // Graceful local cancellation even if backend is pending
    }

    setMessages((prev) =>
      prev.map((m) =>
        m.toolCall?.id === toolCallId
          ? {
              ...m,
              toolCall: {
                ...m.toolCall,
                status: "failed",
                error: "Action cancelled by user.",
              },
            }
          : m,
      ),
    );
    toast.info("Action cancelled");
  }, []);

  const undoAction = useCallback(async (actionId: string, reason: string) => {
    try {
      const res = await autopilotApi.undoAuditAction(actionId, reason);
      toast.success(res.message || "Action undone successfully");
      // Update the toolCall in messages to reflect undone
      setMessages((prev) =>
        prev.map((m) =>
          m.toolCall?.result?.undoActionId === actionId || m.toolCall?.id === actionId
            ? {
                ...m,
                toolCall: {
                  ...m.toolCall,
                  status: "done",
                  result: {
                    ...m.toolCall.result!,
                    canUndo: false,
                    message: `Undone: ${reason}`,
                  },
                },
              }
            : m,
        ),
      );
    } catch (err: unknown) {
      const { status, message } = parseApiError(err, "Failed to undo action");
      if (status === 404 || status === 501) {
        toast.error("Feature unavailable — backend pending");
      } else {
        toast.error(message);
      }
    }
  }, []);

  const resetChat = useCallback(() => {
    conversationIdRef.current = `conv-${Date.now()}`;
    setMessages([INITIAL_WELCOME]);
    setError(null);
    setBackendUnavailable(false);
  }, []);

  return {
    messages,
    isSending,
    backendUnavailable,
    error,
    sendMessage,
    confirmAction,
    cancelAction,
    undoAction,
    resetChat,
  };
}
