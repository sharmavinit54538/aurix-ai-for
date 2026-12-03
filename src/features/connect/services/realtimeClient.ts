import { getAccessToken } from "@/api/tokens";
import { getApiBaseUrl, refreshAccessToken } from "@/api/apiInstance";
import { useEffect, useState } from "react";

export type RealtimeEventHandler<T = unknown> = (payload: T) => void;

export interface RealtimeMessage {
  type?: string;
  event?: string;
  data?: unknown;
  timestamp?: string;
  correlation_id?: string;
  [key: string]: unknown;
}

class RealtimeClient {
  private socket: WebSocket | null = null;
  private listeners = new Map<string, Set<(payload: never) => void>>();
  private reconnectAttempt = 0;
  private maxReconnectDelay = 30000;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private isExplicitlyClosed = false;
  private processedEventIds = new Set<string>();
  private readonly maxProcessedCacheSize = 500;
  private isConnected = false;
  private hasEverConnected = false;
  private activeRooms = new Set<string>();
  private onReconnectCallbacks = new Set<() => void>();
  private statusSubscribers = new Set<(status: "connecting" | "open" | "closed") => void>();

  constructor() {
    if (typeof window !== "undefined") {
      window.addEventListener("online", () => {
        if (!this.isConnected && !this.isExplicitlyClosed) {
          this.reconnectAttempt = 0;
          this.connect();
        }
      });
      window.addEventListener("offline", () => {
        this.cleanupSocket();
        this.notifyStatusChange();
      });
    }
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", () => {
        if (
          document.visibilityState === "visible" &&
          !this.isConnected &&
          !this.isExplicitlyClosed &&
          getAccessToken()
        ) {
          this.reconnectAttempt = 0;
          this.connect();
        }
      });
    }
  }

  public connect(): void {
    if (typeof window === "undefined") return;
    if (this.socket && (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING)) {
      return;
    }

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    this.isExplicitlyClosed = false;
    const token = getAccessToken();
    if (!token || token.startsWith("mock_")) {
      return;
    }

    const apiUrl = new URL(getApiBaseUrl() || window.location.origin, window.location.origin);
    apiUrl.protocol = apiUrl.protocol === "https:" ? "wss:" : "ws:";
    apiUrl.pathname = `${apiUrl.pathname.replace(/\/$/, "")}/api/v1/connect/ws`;
    apiUrl.searchParams.set("token", token);
    const wsUrl = apiUrl.toString();

    try {
      const socket = new WebSocket(wsUrl);
      this.socket = socket;
      this.notifyStatusChange();

      socket.onopen = () => {
        if (this.socket !== socket || this.isExplicitlyClosed) return;
        this.isConnected = true;
        this.notifyStatusChange();
        const isReconnecting = this.hasEverConnected || this.reconnectAttempt > 0;
        this.hasEverConnected = true;
        this.reconnectAttempt = 0;
        this.startHeartbeat();

        // Re-join any subscribed rooms (channels/meetings/conversations)
        this.activeRooms.forEach((roomId) => {
          this.emit("join_room", { room_id: roomId });
        });

        if (isReconnecting) {
          this.onReconnectCallbacks.forEach((cb) => {
            try {
              cb();
            } catch (err) {
              console.error("[Realtime] Error in reconnect callback:", err);
            }
          });
        }
      };

      socket.onmessage = (event) => {
        if (this.socket !== socket) return;
        this.handleIncomingMessage(event.data);
      };

      socket.onerror = () => {
        if (this.socket !== socket) return;
        this.notifyStatusChange();
      };

      socket.onclose = (event) => {
        if (this.socket !== socket) return;
        this.socket = null;
        this.isConnected = false;
        this.cleanupHeartbeat();
        this.notifyStatusChange();

        if (event.code === 1008) {
          if (this.reconnectAttempt > 0) {
            this.disconnect();
            return;
          }
          this.reconnectAttempt++;
          // Token expired or policy violation -> refresh token and reconnect
          refreshAccessToken({ silent: true })
            .then(() => {
              if (!this.isExplicitlyClosed) this.scheduleReconnect();
            })
            .catch(() => {
              // Refresh failed
            });
          return;
        }

        if (!this.isExplicitlyClosed && getAccessToken()) {
          this.scheduleReconnect();
        }
      };
    } catch {
      this.notifyStatusChange();
      this.scheduleReconnect();
    }
  }

  public disconnect(): void {
    this.isExplicitlyClosed = true;
    this.cleanupSocket();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.notifyStatusChange();
  }

  public getStatus(): "connecting" | "open" | "closed" {
    if (!this.socket) return "closed";
    if (this.socket.readyState === WebSocket.OPEN) return "open";
    if (this.socket.readyState === WebSocket.CONNECTING) return "connecting";
    return "closed";
  }

  public isOpen(): boolean {
    return this.getStatus() === "open";
  }

  public onStatusChange(callback: (status: "connecting" | "open" | "closed") => void): () => void {
    this.statusSubscribers.add(callback);
    callback(this.getStatus());
    return () => {
      this.statusSubscribers.delete(callback);
    };
  }

  private notifyStatusChange(): void {
    const status = this.getStatus();
    this.statusSubscribers.forEach((cb) => {
      try {
        cb(status);
      } catch (err) {
        if (import.meta.env.DEV) {
          console.warn("[Realtime] Status listener callback error:", err);
        }
      }
    });
  }

  public on<T = unknown>(event: string, handler: RealtimeEventHandler<T>): () => void {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    const fn = handler as (payload: never) => void;
    this.listeners.get(event)!.add(fn);

    // Return unbind function
    return () => {
      this.listeners.get(event)?.delete(fn);
    };
  }

  public onReconnect(callback: () => void): () => void {
    this.onReconnectCallbacks.add(callback);
    return () => {
      this.onReconnectCallbacks.delete(callback);
    };
  }

  public emit<T = unknown>(type: string, data: T): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      return;
    }
    try {
      const payload: RealtimeMessage = {
        type,
        data,
        timestamp: new Date().toISOString(),
      };
      this.socket.send(JSON.stringify(payload));
    } catch {
      // Send failure
    }
  }

  public joinRoom(roomId: string): void {
    const trimmed = roomId.trim();
    if (!trimmed) return;
    this.activeRooms.add(trimmed);
    if (this.isOpen()) {
      this.emit("join_room", { room_id: trimmed });
    }
  }

  public leaveRoom(roomId: string): void {
    const trimmed = roomId.trim();
    if (!trimmed) return;
    this.activeRooms.delete(trimmed);
    if (this.isOpen()) {
      this.emit("leave_room", { room_id: trimmed });
    }
  }

  public reconnectNow(): void {
    if (this.isExplicitlyClosed) return;
    this.reconnectAttempt = 0;
    this.connect();
  }

  public sendTyping(target: { channelId?: string; conversationId?: string; isTyping: boolean }): void {
    this.emit("typing", {
      ...(target.channelId ? { channel_id: target.channelId, channelId: target.channelId } : {}),
      ...(target.conversationId
        ? { conversation_id: target.conversationId, conversationId: target.conversationId }
        : {}),
      is_typing: target.isTyping,
      isTyping: target.isTyping,
    });
  }

  public sendSignal(callId: string, signalData: Record<string, unknown>): void {
    this.emit("signal", { call_id: callId, ...signalData });
  }

  public getIsConnected(): boolean {
    return this.isConnected;
  }

  // ── Internal Helpers ──────────────────────────────────────

  private normalizeIncomingEventName(eventName: string): string {
    switch (eventName) {
      case "new_message":
        return "message.created";
      case "message_reaction":
        return "message.reaction";
      case "message_deleted":
        return "message.deleted";
      case "typing":
        return "typing.indicator";
      case "call:incoming":
      case "incoming_call":
      case "call.invite":
        return "call.incoming";
      case "call:accepted":
      case "call:rejected":
      case "call:cancelled":
      case "call:ended":
      case "call.accepted":
      case "call.rejected":
      case "call.cancelled":
      case "call.ended":
      case "call_status_changed":
        return "call.status";
      case "webrtc:signal":
      case "call_signal":
      case "call.signal":
        return "call.signaling";
      default:
        return eventName;
    }
  }

  private handleIncomingMessage(raw: string): void {
    try {
      const msg: RealtimeMessage = JSON.parse(raw);
      const rawEventName = msg.event || msg.type || "";
      if (!rawEventName) return;
      const eventName = this.normalizeIncomingEventName(rawEventName);

      // DEV-only WS frame inspector (Requirement 9a)
      if (import.meta.env.DEV) {
        const topLevelKeys = msg && typeof msg === "object" ? Object.keys(msg) : [];
        const dataKeys = msg.data && typeof msg.data === "object" ? Object.keys(msg.data) : [];
        console.debug(`[WS Frame Inspector] event: "${eventName}"`, {
          topLevelKeys,
          dataKeys,
        });
      }

      const msgRecord = msg as Record<string, unknown>;
      const rawDataObj =
        msg.data && typeof msg.data === "object" ? (msg.data as Record<string, unknown>) : null;
      const nestedMsgObj =
        rawDataObj?.message && typeof rawDataObj.message === "object"
          ? (rawDataObj.message as Record<string, unknown>)
          : msg.message && typeof msg.message === "object"
          ? (msg.message as Record<string, unknown>)
          : null;

      let inferredCallStatus: string | undefined;
      let uniqueKey = "";

      if (eventName === "call.incoming") {
        uniqueKey = String(
          rawDataObj?.call_id ?? rawDataObj?.callId ?? rawDataObj?.id ?? msg.id ?? ""
        );
      } else if (eventName === "call.status") {
        const statusCallId = String(
          rawDataObj?.call_id ?? rawDataObj?.callId ?? rawDataObj?.id ?? msg.id ?? ""
        );
        const rawStatus = String(rawDataObj?.status ?? msgRecord.status ?? "")
          .toLowerCase()
          .trim();
        inferredCallStatus =
          rawStatus ||
          (rawEventName === "call:accepted" || rawEventName === "call.accepted"
            ? "connected"
            : rawEventName === "call:rejected" || rawEventName === "call.rejected"
            ? "rejected"
            : rawEventName === "call:cancelled" || rawEventName === "call.cancelled"
            ? "cancelled"
            : rawEventName === "call:ended" || rawEventName === "call.ended"
            ? "ended"
            : undefined);
        if (statusCallId && inferredCallStatus) {
          uniqueKey = `${statusCallId}:${inferredCallStatus}`;
        }
      } else if (eventName === "call.signaling") {
        const sigCallId = String(
          rawDataObj?.call_id ?? rawDataObj?.callId ?? msgRecord.call_id ?? ""
        );
        const nestedSignal =
          rawDataObj?.signal && typeof rawDataObj.signal === "object"
            ? (rawDataObj.signal as Record<string, unknown>)
            : null;
        const nestedPayload =
          rawDataObj?.payload && typeof rawDataObj.payload === "object"
            ? (rawDataObj.payload as Record<string, unknown>)
            : null;
        const sigType = String(
          rawDataObj?.signal_type ??
            rawDataObj?.signalType ??
            rawDataObj?.type ??
            nestedSignal?.type ??
            nestedPayload?.type ??
            ""
        )
          .toLowerCase()
          .trim();
        const candVal =
          rawDataObj?.candidate ?? nestedPayload?.candidate ?? nestedSignal?.candidate;
        const candKey =
          typeof candVal === "string"
            ? candVal
            : candVal && typeof candVal === "object"
            ? `${String((candVal as Record<string, unknown>).candidate ?? "")}:${String(
                (candVal as Record<string, unknown>).sdpMid ?? ""
              )}:${String((candVal as Record<string, unknown>).sdpMLineIndex ?? "")}`
            : "";
        const sdpVal = rawDataObj?.sdp ?? nestedPayload?.sdp ?? nestedSignal?.sdp;
        const sdpKey =
          typeof sdpVal === "string"
            ? sdpVal.slice(0, 96)
            : sdpVal && typeof sdpVal === "object"
            ? String((sdpVal as Record<string, unknown>).sdp ?? "").slice(0, 96)
            : "";
        if (sigCallId && (candKey || sdpKey)) {
          uniqueKey = `${sigCallId}:${sigType}:${candKey || sdpKey}`;
        }
      } else if (
        eventName === "message.created" ||
        eventName === "message.deleted" ||
        eventName === "thread.reply_created" ||
        Boolean(msg.correlation_id)
      ) {
        const dataId = String(
          rawDataObj?.id ?? nestedMsgObj?.id ?? rawDataObj?.message_id ?? msg.id ?? ""
        );
        const replyId = String(
          (rawDataObj?.reply as Record<string, unknown> | undefined)?.id ?? ""
        );
        uniqueKey = String(msg.correlation_id || replyId || dataId || "");
      }

      if (uniqueKey) {
        const eventId = `${eventName}:${uniqueKey}`;
        if (this.processedEventIds.has(eventId)) {
          return;
        }
        this.processedEventIds.add(eventId);
        if (this.processedEventIds.size > this.maxProcessedCacheSize) {
          const oldest = this.processedEventIds.values().next().value;
          if (oldest) this.processedEventIds.delete(oldest);
        }
      }

      // Build normalized payload preserving top-level + data fields cleanly
      const basePayload =
        rawDataObj !== null
          ? rawDataObj
          : msgRecord;
      const dispatchPayload =
        eventName === "call.status" && inferredCallStatus && !basePayload.status
          ? { ...basePayload, status: inferredCallStatus }
          : basePayload;

      const emitTo = (name: string) => {
        const handlers = this.listeners.get(name);
        if (!handlers) return;
        handlers.forEach((h) => {
          try {
            h(dispatchPayload as never);
          } catch (err) {
            console.error(`[Realtime] Handler error for ${name}:`, err);
          }
        });
      };

      emitTo(eventName);
      if (rawEventName !== eventName) {
        emitTo(rawEventName);
      }

      // Dispatch to wildcard listeners
      const allHandlers = this.listeners.get("*");
      if (allHandlers) {
        allHandlers.forEach((h) => {
          try {
            h(msg as never);
          } catch (err) {
            console.error("[Realtime] Handler error for *:", err);
          }
        });
      }
    } catch {
      // Non-JSON frame
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer || this.isExplicitlyClosed) return;
    if (this.reconnectAttempt >= 5) return;
    this.reconnectAttempt++;

    // Exponential backoff with random jitter (1s, 2s, 4s, 8s, up to 30s)
    const baseDelay = Math.min(1000 * Math.pow(2, Math.min(this.reconnectAttempt - 1, 5)), this.maxReconnectDelay);
    const jitter = Math.floor(Math.random() * 800);
    const delay = baseDelay + jitter;

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  private startHeartbeat(): void {
    this.cleanupHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      if (this.socket && this.socket.readyState === WebSocket.OPEN) {
        try {
          this.socket.send(JSON.stringify({ type: "ping", timestamp: Date.now() }));
        } catch {
          // Heartbeat failed
        }
      }
    }, 25000);
  }

  private cleanupHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private cleanupSocket(): void {
    this.cleanupHeartbeat();
    if (this.socket) {
      this.socket.onopen = null;
      this.socket.onmessage = null;
      this.socket.onerror = null;
      this.socket.onclose = null;
      try {
        this.socket.close();
      } catch {
        // Safe close
      }
      this.socket = null;
    }
    this.isConnected = false;
  }
}

export const realtimeClient = new RealtimeClient();

export function useRealtimeStatus(): "connecting" | "open" | "closed" {
  const [status, setStatus] = useState<"connecting" | "open" | "closed">(() => realtimeClient.getStatus());

  useEffect(() => {
    return realtimeClient.onStatusChange(setStatus);
  }, []);

  return status;
}

export function useIsRealtimeOpen(): boolean {
  const status = useRealtimeStatus();
  return status === "open";
}

