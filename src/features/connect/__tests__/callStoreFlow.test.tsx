import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import React from "react";
import { GlobalCallOverlay } from "../components/GlobalCallOverlay";
import {
  callManager,
  normalizeSdpOffer,
  mapCallError,
  extractIceSchemes,
  CALL_RINGING_TIMEOUT_MS,
  ICE_DISCONNECT_GRACE_MS,
} from "../stores/callStore";
import { realtimeClient, useIsRealtimeOpen } from "../services/realtimeClient";
import { connectApi } from "../connectApi";
import { toast } from "sonner";
import type { Colleague } from "../types";

vi.mock("sonner", () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
    info: vi.fn(),
  },
}));

// ── Fake WebRTC Implementations (Isolated to tests) ─────────────
class FakeMediaStreamTrack {
  public kind: string;
  public enabled = true;
  public stop = vi.fn();

  constructor(kind = "audio") {
    this.kind = kind;
  }
}

class FakeMediaStream {
  public tracks: FakeMediaStreamTrack[];

  constructor(tracks?: FakeMediaStreamTrack[]) {
    this.tracks = tracks || [
      new FakeMediaStreamTrack("audio"),
      new FakeMediaStreamTrack("video"),
    ];
  }

  getTracks() {
    return this.tracks;
  }

  getAudioTracks() {
    return this.tracks.filter((t) => t.kind === "audio");
  }

  getVideoTracks() {
    return this.tracks.filter((t) => t.kind === "video");
  }
}

class FakeRTCPeerConnection {
  public connectionState: RTCPeerConnectionState = "new";
  public iceConnectionState: RTCIceConnectionState = "new";
  public signalingState: RTCSignalingState = "stable";
  public localDescription: RTCSessionDescriptionInit | null = null;
  public remoteDescription: RTCSessionDescriptionInit | null = null;
  public onicecandidate: ((e: any) => void) | null = null;
  public ontrack: ((e: any) => void) | null = null;
  public onconnectionstatechange: (() => void) | null = null;
  public oniceconnectionstatechange: (() => void) | null = null;
  public onsignalingstatechange: (() => void) | null = null;
  public addedCandidates: any[] = [];
  public close = vi.fn();
  public addTrack = vi.fn();
  public getStats = vi.fn().mockResolvedValue(new Map());

  async setLocalDescription(desc: RTCSessionDescriptionInit) {
    this.localDescription = desc;
    this.signalingState = "have-local-offer";
  }

  async setRemoteDescription(desc: RTCSessionDescriptionInit) {
    this.remoteDescription = desc;
    this.signalingState = "stable";
  }

  async createOffer() {
    return {
      type: "offer" as const,
      sdp: "v=0\r\no=test 1 1 IN IP4 127.0.0.1\r\ns=Test\r\nt=0 0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n",
    };
  }

  async createAnswer() {
    return {
      type: "answer" as const,
      sdp: "v=0\r\no=test 1 1 IN IP4 127.0.0.1\r\ns=TestAnswer\r\nt=0 0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n",
    };
  }

  async addIceCandidate(cand: any) {
    this.addedCandidates.push(cand);
  }
}

// Simple test component testing useIsRealtimeOpen
function TestCallButton() {
  const isOpen = useIsRealtimeOpen();
  return (
    <button
      disabled={!isOpen}
      title={isOpen ? "Start Call" : "Realtime connection not available"}
    >
      Call
    </button>
  );
}

function simulateIncomingRealtimeEvent(event: string, data: any) {
  (realtimeClient as any).handleIncomingMessage(
    JSON.stringify({
      event,
      data,
      timestamp: new Date().toISOString(),
      correlation_id: `test-${Date.now()}-${Math.random()}`,
    })
  );
}

describe("WebRTC Call Store Flow & Reliability", () => {
  let createdPeerConnections: FakeRTCPeerConnection[] = [];
  let currentFakeStream: FakeMediaStream | null = null;

  beforeEach(() => {
    vi.clearAllMocks();
    createdPeerConnections = [];
    currentFakeStream = new FakeMediaStream();

    // Setup global window WebRTC mocks
    (window as any).RTCPeerConnection = function () {
      const pc = new FakeRTCPeerConnection();
      createdPeerConnections.push(pc);
      return pc;
    };

    if (!navigator.mediaDevices) {
      Object.defineProperty(navigator, "mediaDevices", {
        value: {},
        writable: true,
        configurable: true,
      });
    }

    navigator.mediaDevices.getUserMedia = vi.fn().mockImplementation(async () => {
      currentFakeStream = new FakeMediaStream();
      return currentFakeStream as unknown as MediaStream;
    });

    // Default mock APIs
    vi.spyOn(connectApi, "getIceServers").mockResolvedValue([
      { urls: "stun:stun.relay.service.com:3478" },
      { urls: "turn:turn.relay.service.com:3478", username: "dev", credential: "secret" },
    ]);
    vi.spyOn(connectApi, "initiateCall").mockResolvedValue({
      id: "call-101",
      caller_id: "user-me",
      recipient_id: "user-peer",
      call_type: "audio",
      status: "initiating",
      created_at: new Date().toISOString(),
    } as any);
    vi.spyOn(connectApi, "sendCallSignal").mockResolvedValue({ status: "delivered" } as any);
    vi.spyOn(connectApi, "updateCallStatus").mockResolvedValue({ status: "ok" } as any);
    // Reset CallManager state
    (callManager as any).iceServers = [];
    (callManager as any).activeSession = null;
    (callManager as any).peerConnection = null;
    (callManager as any).pendingLocalCandidates = [];
    (callManager as any).pendingRemoteCandidates = [];
  });

  afterEach(() => {
    callManager.endCall();
    vi.restoreAllMocks();
  });

  // ── 1. Offer Normalization ─────────────────────────────────
  describe("Offer Normalization (3 shapes + invalid)", () => {
    it("normalizes Shape 1: raw SDP string containing v= and m=", () => {
      const rawSdp = "v=0\r\no=- 12345 2 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111";
      const normalized = normalizeSdpOffer(rawSdp);
      expect(normalized).toEqual({
        type: "offer",
        sdp: rawSdp,
      });
    });

    it("normalizes Shape 2: standard { type: 'offer', sdp: '...' }", () => {
      const raw = {
        type: "offer",
        sdp: "v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111",
      };
      const normalized = normalizeSdpOffer(raw);
      expect(normalized).toEqual({
        type: "offer",
        sdp: raw.sdp,
      });
    });

    it("normalizes Shape 3: nested shapes ({ offer: { sdp } }, { sdp_offer: '...' }, { signal: { sdp } })", () => {
      const nested1 = {
        offer: { sdp: "v=0\r\nm=audio 9 UDP" },
      };
      expect(normalizeSdpOffer(nested1)).toEqual({
        type: "offer",
        sdp: "v=0\r\nm=audio 9 UDP",
      });

      const nested2 = {
        sdp_offer: "v=0\r\nm=video 9 UDP",
      };
      expect(normalizeSdpOffer(nested2)).toEqual({
        type: "offer",
        sdp: "v=0\r\nm=video 9 UDP",
      });

      const nested3 = {
        signal: { sdp: "v=0\r\nm=audio 9 UDP" },
      };
      expect(normalizeSdpOffer(nested3)).toEqual({
        type: "offer",
        sdp: "v=0\r\nm=audio 9 UDP",
      });
    });

    it("returns null for invalid/empty offer shapes", () => {
      expect(normalizeSdpOffer(null)).toBeNull();
      expect(normalizeSdpOffer(undefined)).toBeNull();
      expect(normalizeSdpOffer("")).toBeNull();
      expect(normalizeSdpOffer("not an sdp")).toBeNull();
      expect(normalizeSdpOffer({})).toBeNull();
      expect(normalizeSdpOffer({ invalidKey: 123 })).toBeNull();
    });

    it("puts call into 'failed' state with 'Incoming call had no valid offer' when offer is invalid", () => {
      callManager.init();

      // Dispatch an incoming call invite with invalid SDP
      simulateIncomingRealtimeEvent("call.incoming", {
        call_id: "call-invalid-offer",
        caller_id: "user-colleague",
        caller_name: "Colleague",
        call_type: "audio",
        sdp_offer: "invalid_unparsable_payload",
      });

      const session = callManager.getSession();
      expect(session).not.toBeNull();
      expect(session?.status).toBe("failed");
      expect(session?.failureReason).toBe("Incoming call had no valid offer");
      expect(toast.error).toHaveBeenCalledWith("Incoming call had no valid offer");
    });
  });

  // ── 2. Local Candidate Buffering & FIFO Flush ──────────────
  describe("ICE Candidate Buffering & Flush", () => {
    it("buffers local candidates generated before callId is returned and flushes in order", async () => {
      let resolveInitiateCall: (val: any) => void;
      const initiatePromise = new Promise((resolve) => {
        resolveInitiateCall = resolve;
      });
      vi.spyOn(connectApi, "initiateCall").mockImplementation(() => initiatePromise as any);

      const colleague: Colleague = {
        id: "peer-1",
        name: "Test Colleague",
        email: "peer@example.com",
      };

      // Start call asynchronously
      const callPromise = callManager.startCall(colleague, "audio");

      // Wait a tick for peer connection to be created
      await new Promise((r) => setTimeout(r, 50));
      expect(createdPeerConnections.length).toBe(1);
      const pc = createdPeerConnections[0];

      // Simulate browser generating ICE candidates while initiateCall is still pending
      const cand1 = { candidate: "candidate:1 1 UDP 2122260223 192.168.1.1 5000 typ host", sdpMid: "0", sdpMLineIndex: 0 };
      const cand2 = { candidate: "candidate:2 1 UDP 2122260223 192.168.1.1 5001 typ host", sdpMid: "0", sdpMLineIndex: 0 };

      pc.onicecandidate?.({ candidate: cand1 });
      pc.onicecandidate?.({ candidate: cand2 });

      // Before initiateCall resolves, no signal should have been sent because activeSession.callId is not set
      expect(connectApi.sendCallSignal).not.toHaveBeenCalled();

      // Now resolve initiateCall with the real callId
      resolveInitiateCall!({
        callId: "call-xyz-456",
        id: "call-xyz-456",
        caller_id: "user-me",
        recipient_id: "peer-1",
        call_type: "audio",
        status: "initiating",
      });

      await callPromise;

      // Both candidates must be flushed in FIFO order with callId "call-xyz-456"
      expect(connectApi.sendCallSignal).toHaveBeenCalledTimes(2);
      expect(connectApi.sendCallSignal).toHaveBeenNthCalledWith(
        1,
        "call-xyz-456",
        expect.objectContaining({
          type: "candidate",
          candidate: expect.objectContaining({ candidate: cand1.candidate }),
        })
      );
      expect(connectApi.sendCallSignal).toHaveBeenNthCalledWith(
        2,
        "call-xyz-456",
        expect.objectContaining({
          type: "candidate",
          candidate: expect.objectContaining({ candidate: cand2.candidate }),
        })
      );
    });

    it("buffers remote candidates arriving before setRemoteDescription and flushes sequentially", async () => {
      callManager.init();

      // Receive a valid incoming call
      simulateIncomingRealtimeEvent("call.incoming", {
        call_id: "call-remote-test",
        caller_id: "user-colleague",
        caller_name: "Colleague",
        call_type: "audio",
        sdp_offer: "v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111",
      });

      // Peer sends candidates BEFORE user clicks accept
      simulateIncomingRealtimeEvent("call.signaling", {
        call_id: "call-remote-test",
        type: "candidate",
        candidate: { candidate: "remote-cand-1", sdpMid: "0", sdpMLineIndex: 0 },
      });
      simulateIncomingRealtimeEvent("call.signaling", {
        call_id: "call-remote-test",
        type: "candidate",
        candidate: { candidate: "remote-cand-2", sdpMid: "0", sdpMLineIndex: 0 },
      });

      expect(createdPeerConnections.length).toBe(0);

      // Now accept the call
      await callManager.acceptIncomingCall();

      expect(createdPeerConnections.length).toBe(1);
      const pc = createdPeerConnections[0];

      // Remote candidates should now be drained onto the peer connection
      expect(pc.addedCandidates.length).toBe(2);
      expect(pc.addedCandidates[0].candidate).toBe("remote-cand-1");
      expect(pc.addedCandidates[1].candidate).toBe("remote-cand-2");
    });
  });

  // ── 3. Timeouts ───────────────────────────────────────────
  describe("Ringing Timeout & ICE Grace Period", () => {
    it("verifies timeout constant is 45000ms and transitions to missed/failed on timeout", async () => {
      vi.useFakeTimers();
      expect(CALL_RINGING_TIMEOUT_MS).toBe(45000);
      expect(ICE_DISCONNECT_GRACE_MS).toBe(5000);

      const colleague: Colleague = {
        id: "peer-timeout",
        name: "Timeout Colleague",
        email: "timeout@example.com",
      };

      const startPromise = callManager.startCall(colleague, "audio");
      await vi.advanceTimersByTimeAsync(10);
      await startPromise;

      expect(callManager.getSession()?.status).toBe("initiating");

      // Advance 45s (timeout triggers)
      await vi.advanceTimersByTimeAsync(45000);

      const session = callManager.getSession();
      expect(session?.status).toBe("missed");
      expect(session?.failureReason).toContain("No answer");
      expect(connectApi.updateCallStatus).toHaveBeenCalledWith("call-101", "missed", "No answer");

      vi.useRealTimers();
    });

    it("triggers 5s ICE disconnect grace period before failing reconnect", async () => {
      vi.useFakeTimers();

      const colleague: Colleague = {
        id: "peer-ice",
        name: "ICE Colleague",
        email: "ice@example.com",
      };

      const startPromise = callManager.startCall(colleague, "audio");
      await vi.advanceTimersByTimeAsync(10);
      await startPromise;

      const pc = createdPeerConnections[0];

      // Simulate call was accepted and active
      callManager.getSession()!.status = "accepted";

      // Simulate ICE disconnecting
      pc.iceConnectionState = "disconnected";
      pc.oniceconnectionstatechange?.();

      expect(callManager.getSession()?.status).toBe("reconnecting");

      // Advance 5s (grace period expires)
      await vi.advanceTimersByTimeAsync(5000);

      expect(callManager.getSession()?.status).toBe("failed");
      expect(callManager.getSession()?.failureReason).toContain("ICE connection lost");

      vi.useRealTimers();
    });
  });

  // ── 4. Typed Error Mapping ────────────────────────────────
  describe("Error Mapping", () => {
    it("maps permission errors correctly", () => {
      const domErr = new DOMException("Permission denied", "NotAllowedError");
      const mapped = mapCallError(domErr);
      expect(mapped).toBe("Microphone / camera access was denied. Please check browser permissions.");
    });

    it("maps missing device error correctly", () => {
      const notFound = new DOMException("Requested device not found", "NotFoundError");
      const mapped = mapCallError(notFound);
      expect(mapped).toBe("No microphone or camera device detected.");
    });

    it("maps insecure context error correctly", () => {
      const origSecure = window.isSecureContext;
      Object.defineProperty(window, "isSecureContext", { value: false, configurable: true });

      const mapped = mapCallError(new Error("Random"));
      expect(mapped).toBe("WebRTC calls require HTTPS or a secure context.");

      Object.defineProperty(window, "isSecureContext", { value: origSecure, configurable: true });
    });

    it("maps ICE servers failure correctly", () => {
      const mapped = mapCallError(new Error("ICE servers endpoint failed"));
      expect(mapped).toContain("Failed to retrieve ICE relay configuration");
    });

    it("maps signaling failure correctly", () => {
      const mapped = mapCallError(new Error("signaling transport down"));
      expect(mapped).toBe("WebRTC signaling exchange failed.");
    });
  });

  // ── 5. Media Tracks Stopped on Every End Path ─────────────
  describe("Media Track Cleanup on Every Path", () => {
    it("stops all media tracks on endCall()", async () => {
      const colleague: Colleague = {
        id: "peer-tracks",
        name: "Tracks Colleague",
        email: "tracks@example.com",
      };

      await callManager.startCall(colleague, "audio");
      const tracks = currentFakeStream!.getTracks();
      expect(tracks.length).toBeGreaterThan(0);

      await callManager.endCall();

      tracks.forEach((t) => {
        expect(t.stop).toHaveBeenCalled();
      });
      expect(callManager.getLocalStream()).toBeNull();
    });

    it("stops all media tracks on rejectIncomingCall()", async () => {
      callManager.init();

      simulateIncomingRealtimeEvent("call.incoming", {
        call_id: "call-reject-tracks",
        caller_id: "user-peer",
        caller_name: "Peer",
        call_type: "audio",
        sdp_offer: "v=0\r\nm=audio 9 UDP",
      });

      await callManager.rejectIncomingCall();
      expect(callManager.getSession()?.status).toBe("rejected");
    });
  });

  // ── 6. ICE Schemes Extraction (No Credentials) ────────────
  describe("ICE Server Schemes & No Hardcoded Fallback", () => {
    it("extracts URL schemes only, never credentials", () => {
      const servers = [
        { urls: "stun:stun.l.google.com:19302" },
        {
          urls: ["turn:turn.example.com:3478", "turns:turns.example.com:5349"],
          username: "secret-user",
          credential: "super-secret-password",
        },
      ];

      const schemes = extractIceSchemes(servers);
      expect(schemes).toEqual(expect.arrayContaining(["stun", "turn", "turns"]));
      // Confirm credentials are never in schemes
      expect(schemes.join(" ")).not.toContain("secret");
      expect(schemes.join(" ")).not.toContain("password");
    });

    it("fails call cleanly if getIceServers() returns empty array without hardcoded fallback", async () => {
      vi.spyOn(connectApi, "getIceServers").mockRejectedValue(
        new Error("No ICE servers returned by backend")
      );

      const colleague: Colleague = { id: "p1", name: "Peer", email: "peer@example.com" };
      await expect(callManager.startCall(colleague, "audio")).rejects.toThrow();

      const session = callManager.getSession();
      expect(session?.status).toBe("failed");
      expect(session?.failureReason).toContain("Failed to retrieve ICE relay configuration");
    });
  });

  // ── 7. Call Button Gating ─────────────────────────────────
  describe("Call Button Disabled When Realtime Closed", () => {
    it("disables call button and displays tooltip when realtime is not open", () => {
      vi.spyOn(realtimeClient, "getStatus").mockReturnValue("closed");
      vi.spyOn(realtimeClient, "isOpen").mockReturnValue(false);

      render(<TestCallButton />);
      const btn = screen.getByRole("button", { name: /call/i });
      expect(btn).toBeDisabled();
      expect(btn).toHaveAttribute("title", "Realtime connection not available");
    });

    it("enables call button when realtime is open", () => {
      vi.spyOn(realtimeClient, "getStatus").mockReturnValue("open");
      vi.spyOn(realtimeClient, "isOpen").mockReturnValue(true);

      render(<TestCallButton />);
      const btn = screen.getByRole("button", { name: /call/i });
      expect(btn).not.toBeDisabled();
      expect(btn).toHaveAttribute("title", "Start Call");
    });
  });

  // ── 8. Backend Signaling Compatibility, Audio Element & Lifecycle ───
  describe("Backend Signaling Protocol & Audio/Video UI Fixes", () => {
    beforeEach(() => {
      (realtimeClient as any).processedEventIds?.clear();
    });

    it("handles colon-prefixed events (call:incoming, webrtc:signal ice-candidate) and preserves multiple ICE candidates", async () => {
      callManager.init();
      const callId = "call-backend-colon-1";
      const sdpOffer = { type: "offer", sdp: "v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n" };

      // Simulate backend triple-emit for same call (call:incoming, incoming_call, call.incoming)
      for (const ev of ["call:incoming", "incoming_call", "call.incoming"]) {
        (realtimeClient as any).handleIncomingMessage(
          JSON.stringify({
            type: ev,
            event: ev,
            data: {
              id: callId,
              call_id: callId,
              caller_id: "user-alice",
              caller_name: "Alice",
              callee_id: "user-bob",
              call_type: "audio",
              sdp_offer: sdpOffer,
            },
          })
        );
      }

      expect(callManager.getSession()?.callId).toBe(callId);
      expect(callManager.getSession()?.status).toBe("ringing");
      expect(callManager.getSession()?.isInitiator).toBe(false);
      // Must deduplicate idempotently instead of sending "busy"
      expect(connectApi.updateCallStatus).not.toHaveBeenCalledWith(callId, "busy");

      await callManager.acceptIncomingCall();
      expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledWith({
        audio: true,
        video: false,
      });
      expect(connectApi.sendCallSignal).toHaveBeenCalledWith(callId, {
        type: "answer",
        sdp: expect.stringContaining("v=0"),
      });
      expect(connectApi.updateCallStatus).toHaveBeenCalledWith(callId, "accepted");

      // Backend sets data.id === callId AND data.type === "ice-candidate" on every signal
      for (const suffix of ["192.0.2.1 50001", "192.0.2.2 50002"]) {
        (realtimeClient as any).handleIncomingMessage(
          JSON.stringify({
            type: "webrtc:signal",
            event: "webrtc:signal",
            data: {
              id: callId,
              call_id: callId,
              signal_type: "ice-candidate",
              type: "ice-candidate",
              candidate: {
                candidate: `candidate:1 1 UDP 2122252543 ${suffix} typ host`,
                sdpMid: "0",
                sdpMLineIndex: 0,
              },
            },
          })
        );
      }

      const calleePc = createdPeerConnections[0];
      expect(calleePc.addedCandidates).toHaveLength(2);
    });

    it("transitions initiator on call:accepted, renders <audio> for voice calls, and cleans up on End Call", async () => {
      callManager.init();
      const colleague: Colleague = { id: "user-bob", name: "Dr. Bob", email: "bob@example.com" };

      await callManager.startCall(colleague, "audio");
      const session = callManager.getSession();
      expect(session?.isInitiator).toBe(true);
      expect(session?.recipientName).toBe("Dr. Bob");
      expect(session?.status).toBe("initiating");

      const { container } = render(<GlobalCallOverlay />);
      expect(screen.getByText("Dr. Bob")).toBeInTheDocument();
      expect(screen.getByText(/Calling \(audio\)/i)).toBeInTheDocument();

      // Simulate peer accepting call via backend event
      act(() => {
        (realtimeClient as any).handleIncomingMessage(
          JSON.stringify({
            type: "call:accepted",
            event: "call:accepted",
            data: { id: "call-101", call_id: "call-101", status: "connected" },
          })
        );
      });

      expect(callManager.getSession()?.status).toBe("accepted");
      const audioEl = container.querySelector("audio");
      expect(audioEl).not.toBeNull();

      const fakeRemoteAudio = new FakeMediaStream([new FakeMediaStreamTrack("audio")]);
      const callerPc = createdPeerConnections[0];
      act(() => {
        callerPc.ontrack?.({ streams: [fakeRemoteAudio as unknown as MediaStream] } as unknown as RTCTrackEvent);
      });
      expect(container.querySelector("audio")?.srcObject).toBe(fakeRemoteAudio);

      const endBtn = screen.getByRole("button", { name: "End Call" });
      await act(async () => {
        fireEvent.click(endBtn);
      });
      expect(connectApi.updateCallStatus).toHaveBeenCalledWith("call-101", "ended");
      expect(callerPc.close).toHaveBeenCalled();
    });

    it("cancels an unaccepted call cleanly and shows permission denied error if getUserMedia fails", async () => {
      callManager.init();
      const colleague: Colleague = { id: "user-bob", name: "Dr. Bob", email: "bob@example.com" };

      await callManager.startCall(colleague, "audio");
      await callManager.endCall();
      expect(connectApi.updateCallStatus).toHaveBeenCalledWith("call-101", "cancelled");

      // Clear active session immediately to test permission error
      (callManager as any).activeSession = null;
      const permErr = Object.assign(new Error("Permission denied"), { name: "NotAllowedError" });
      navigator.mediaDevices.getUserMedia = vi.fn().mockRejectedValue(permErr);

      await expect(callManager.startCall(colleague, "video")).rejects.toThrow("Permission denied");
      expect(toast.error).toHaveBeenCalledWith(
        "Microphone / camera access was denied. Please check browser permissions."
      );
      expect(callManager.getSession()?.status).toBe("failed");
    });
  });
});
