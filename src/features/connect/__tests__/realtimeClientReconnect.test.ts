import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { setTokens, clearTokens } from "@/api/tokens";
import { realtimeClient } from "../services/realtimeClient";

describe("RealtimeClient bounded reconnect behavior", () => {
  const originalWebSocket = globalThis.WebSocket;
  let constructedSockets: MockWebSocket[] = [];

  class MockWebSocket {
    static OPEN = 1;
    static CONNECTING = 0;
    readyState = MockWebSocket.CONNECTING;
    onopen: ((ev: Event) => void) | null = null;
    onmessage: ((ev: MessageEvent) => void) | null = null;
    onclose: ((ev: CloseEvent) => void) | null = null;
    onerror: ((ev: Event) => void) | null = null;
    url: string;

    constructor(url: string) {
      this.url = url;
      constructedSockets.push(this);
    }

    send = vi.fn();
    close = vi.fn();
  }

  beforeEach(() => {
    vi.useFakeTimers();
    constructedSockets = [];
    vi.stubGlobal("WebSocket", MockWebSocket);
    setTokens({ accessToken: "test-jwt-token" });
    realtimeClient.disconnect();
  });

  afterEach(() => {
    realtimeClient.disconnect();
    clearTokens();
    vi.unstubAllGlobals();
    if (originalWebSocket) {
      vi.stubGlobal("WebSocket", originalWebSocket);
    }
    vi.useRealTimers();
  });

  it("stops automatic reconnect attempts after 5 consecutive handshake failures", () => {
    realtimeClient.connect();
    expect(constructedSockets).toHaveLength(1);

    for (let i = 0; i < 6; i++) {
      const latest = constructedSockets[constructedSockets.length - 1];
      latest.readyState = 3;
      latest.onclose?.({ code: 1006 } as CloseEvent);
      vi.advanceTimersByTime(35_000);
    }

    // Initial connection + 5 automatic reconnect attempts = 6 total sockets created
    expect(constructedSockets).toHaveLength(6);
    expect(realtimeClient.getStatus()).toBe("closed");
  });
});
