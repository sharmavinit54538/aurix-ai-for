import { requireAuth } from "@/lib/require-auth.server";
import { checkRateLimit } from "@/lib/rate-limiter.server";
import { createFileRoute } from "@tanstack/react-router";
import type { UIMessage } from "ai";

interface BrainRequestBody {
  messages?: UIMessage[];
  agentId?: string;
  model?: string;
}

const MAX_PAYLOAD_BYTES = 100 * 1024; // 100KB
const MAX_MESSAGES_COUNT = 40;
const UPSTREAM_TIMEOUT_MS = 120_000;

function resolveBackendBaseUrl(): string | null {
  const raw = (process.env.VITE_API_URL || process.env.API_BASE_URL || "").trim();
  if (!raw) return null;
  let url = raw.replace(/\/+$/, "").replace(/\/api(\/v1)?$/, "");
  if (!url.startsWith("http://") && !url.startsWith("https://")) {
    url = `https://${url}`;
  }
  return url;
}

export const Route = createFileRoute("/api/ai-brain")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // ── 1. Authentication Guard ─────────────────────────────────
        const auth = await requireAuth(request);
        if (auth.error) {
          return auth.error;
        }

        // ── 2. Rate Limiting (per authenticated user) ───────────────
        const rateLimit = checkRateLimit(auth.user.id);
        if (!rateLimit.allowed) {
          return new Response(
            JSON.stringify({
              error: rateLimit.reason || "Too Many Requests",
            }),
            {
              status: 429,
              headers: {
                "Content-Type": "application/json",
                "Retry-After": String(rateLimit.retryAfterSeconds ?? 60),
                "X-RateLimit-Limit": String(rateLimit.limit ?? 20),
                "X-RateLimit-Remaining": "0",
              },
            },
          );
        }

        // ── 3. Payload Extraction & Parsing with Size Check ─────────
        let body: BrainRequestBody;
        try {
          const rawText = await request.text();
          if (rawText.length > MAX_PAYLOAD_BYTES) {
            return new Response(
              JSON.stringify({ error: "Payload too large (maximum allowed size is 100KB)" }),
              { status: 400, headers: { "Content-Type": "application/json" } },
            );
          }
          body = JSON.parse(rawText) as BrainRequestBody;
        } catch {
          return new Response(
            JSON.stringify({ error: "Malformed or invalid JSON in request body" }),
            { status: 400, headers: { "Content-Type": "application/json" } },
          );
        }

        const { messages, agentId, model } = body;

        // ── 4. Message Validation ───────────────────────────────────
        if (!Array.isArray(messages) || messages.length === 0) {
          return new Response(
            JSON.stringify({ error: "Messages array is required and must not be empty" }),
            { status: 400, headers: { "Content-Type": "application/json" } },
          );
        }

        if (messages.length > MAX_MESSAGES_COUNT) {
          return new Response(
            JSON.stringify({
              error: `Too many messages in conversation (maximum allowed is ${MAX_MESSAGES_COUNT})`,
            }),
            { status: 400, headers: { "Content-Type": "application/json" } },
          );
        }

        // ── 5. Backend Proxy (never send HR data to external OpenAI/Google keys) ──
        const backendBase = resolveBackendBaseUrl();
        if (!backendBase) {
          return new Response(
            JSON.stringify({ error: "AI Brain backend service is not configured." }),
            { status: 503, headers: { "Content-Type": "application/json" } },
          );
        }

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
        const onAbort = () => controller.abort();
        request.signal?.addEventListener("abort", onAbort, { once: true });

        try {
          const upstreamHeaders: Record<string, string> = {
            "Content-Type": "application/json",
            Authorization: `Bearer ${auth.token}`,
            Accept: request.headers.get("accept") || "text/event-stream, application/json",
          };
          const reqId = request.headers.get("x-request-id");
          if (reqId) {
            upstreamHeaders["X-Request-ID"] = reqId;
          }

          const upstream = await fetch(`${backendBase}/api/v1/ai-brain`, {
            method: "POST",
            headers: upstreamHeaders,
            body: JSON.stringify({
              messages,
              agentId,
              model,
            }),
            signal: controller.signal,
          });

          const responseHeaders = new Headers();
          const contentType = upstream.headers.get("content-type");
          if (contentType) {
            responseHeaders.set("Content-Type", contentType);
          }
          const cacheControl = upstream.headers.get("cache-control");
          if (cacheControl) {
            responseHeaders.set("Cache-Control", cacheControl);
          }

          return new Response(upstream.body, {
            status: upstream.status,
            headers: responseHeaders,
          });
        } catch (err) {
          console.error("[ai-brain] Backend proxy error:", err);
          return new Response(
            JSON.stringify({ error: "AI Brain backend service is temporarily unavailable." }),
            { status: 503, headers: { "Content-Type": "application/json" } },
          );
        } finally {
          clearTimeout(timer);
          request.signal?.removeEventListener("abort", onAbort);
        }
      },
    },
  },
});