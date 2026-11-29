import { useEffect, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { hasValidAccessToken } from "@/api";
import { useAurix } from "@/lib/aurix-store";
import { useAuthReady } from "@/lib/auth-bootstrap";
import { getDefaultDashboardPath } from "@/lib/role-routing";
import { isDocumentVerificationDevBypassEnabled } from "../devBypass";

export function DocumentVerificationDevBypass({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const ws = useAurix();
  const authReady = useAuthReady();
  const bypassEnabled = isDocumentVerificationDevBypassEnabled();

  useEffect(() => {
    if (!bypassEnabled || !authReady || ws.isRestoring) return;

    if (!ws.user || !hasValidAccessToken()) {
      navigate({ to: "/login", replace: true });
      return;
    }

    navigate({ to: getDefaultDashboardPath(ws.user) as never, replace: true });
  }, [authReady, bypassEnabled, navigate, ws.isRestoring, ws.user]);

  if (!bypassEnabled) return <>{children}</>;

  // Keep verification screens and their hooks unmounted until auth is resolved;
  // the redirect runs client-side, so this remains safe during SSR.
  return null;
}
