import React from "react";
import { useLocation, useNavigate, useRouter } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  getManagerBackTarget,
  getManagerCategoryLandingBackTarget,
} from "@/features/portal/manager/managerDashboardLinks";
import { getDefaultDashboardPath } from "@/lib/role-paths";
import { useCurrentRole } from "@/lib/use-current-role";
import { cn } from "@/lib/utils";

/**
 * Routes where the global BackButton should NOT be rendered.
 * Easy to extend with new paths or RegExp patterns.
 */
export const EXCLUDED_BACK_BUTTON_ROUTES: (string | RegExp)[] = [
  // Root / Home
  "/",
  // Dashboard Home / Overviews (user portal home screens)
  "/dashboard",
  "/dashboard/",
  "/dashboard/employee",
  "/dashboard/manager",
  "/dashboard/executive/ceo",
  "/dashboard/executive/cio",
  "/dashboard/executive/cto",
  "/dashboard/recruitment/templates",
  "/dashboard/recruitment/templates/",
  // Auth Pages
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
  "/verify-email",
  "/verify-reset-otp",
  // Onboarding
  "/onboarding",
  "/employee-onboarding",
  // Billing & Subscription (uses dedicated inline back navigation)
  "/dashboard/billing",
  "/dashboard/settings/billing",
  // Connect Chat & DM (uses dedicated inline mobile back navigation)
  /^\/dashboard\/connect(\/|$)/,
  // Top-level Public Marketing Pages
  "/about",
  "/pricing",
  "/features",
  "/faq",
  "/contact",
  "/privacy",
  "/terms",
  "/blog",
  "/blog/",
];

export function isRouteExcluded(
  pathname: string,
  _search?: Record<string, unknown> | string,
  excludedList: (string | RegExp)[] = EXCLUDED_BACK_BUTTON_ROUTES
): boolean {
  if (!pathname) return true;
  // Normalize trailing slash (unless it's just "/")
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;

  return excludedList.some((item) => {
    if (typeof item === "string") {
      const normalizedItem = item.length > 1 ? item.replace(/\/+$/, "") : item;
      return normalized === normalizedItem;
    }
    if (item instanceof RegExp) {
      return item.test(pathname) || item.test(normalized);
    }
    return false;
  });
}

function getSensibleFallback(pathname: string, role?: string | null): string {
  if (!pathname) return "/";
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (normalized.startsWith("/dashboard/settings")) {
    return "/dashboard/settings";
  }
  if (normalized.startsWith("/dashboard/payroll/reports/")) {
    return "/dashboard/payroll/reports";
  }
  if (normalized.startsWith("/dashboard")) {
    return getDefaultDashboardPath(role);
  }
  if (normalized.startsWith("/blog/")) {
    return "/blog";
  }
  return "/";
}

export interface BackButtonProps {
  /** Optional custom label (defaults to "Back") */
  label?: string;
  /** Whether to render the label text alongside the icon (defaults to true) */
  showLabel?: boolean;
  /** Custom route to navigate to if no in-app history exists */
  fallbackTo?: string;
  /** Additional CSS classes for styling or container margins */
  className?: string;
  /** Custom click handler (overrides default back navigation) */
  onClick?: () => void;
  /** Custom excluded routes override */
  excludedRoutes?: (string | RegExp)[];
}

export const BackButton: React.FC<BackButtonProps> = ({
  label = "Back",
  showLabel = true,
  fallbackTo,
  className,
  onClick,
  excludedRoutes = EXCLUDED_BACK_BUTTON_ROUTES,
}) => {
  const router = useRouter();
  const navigate = useNavigate();
  const location = useLocation();
  const currentRole = useCurrentRole();
  const pathname = location?.pathname ?? "";
  const search = (location?.search ?? {}) as any;

  // Normalize pathname: remove trailing slashes (unless it's just "/")
  const normalizedPath = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;

  // Don't render if current path is on the excluded routes list
  if (isRouteExcluded(pathname, search, excludedRoutes)) {
    return null;
  }

  const hasSectionParam = Boolean(
    search && typeof search === "object"
      ? (search as any).section
      : typeof search === "string"
      ? search.includes("section=")
      : false
  );

  const isSettingsSubroute =
    normalizedPath.startsWith("/dashboard/settings/") && normalizedPath !== "/dashboard/settings/";

  const isSettingsSection = isSettingsSubroute || (normalizedPath === "/dashboard/settings" && hasSectionParam);

  const managerBackTarget =
    currentRole === "manager"
      ? getManagerBackTarget(normalizedPath, hasSectionParam) ??
        getManagerCategoryLandingBackTarget(normalizedPath)
      : null;

  const isPayrollSubReport =
    normalizedPath.startsWith("/dashboard/payroll/reports/") &&
    normalizedPath !== "/dashboard/payroll/reports";

  const defaultHierarchicalTarget = isSettingsSection
    ? { to: "/dashboard/settings", label: "Back to Settings" }
    : normalizedPath === "/dashboard/settings"
      ? {
          to: getDefaultDashboardPath(currentRole),
          label: "Back to Overview",
        }
      : isPayrollSubReport
        ? { to: "/dashboard/payroll/reports", label: "Back to All Reports" }
        : null;

  const resolvedTarget = managerBackTarget ?? defaultHierarchicalTarget;

  const effectiveLabel =
    label === "Back" ? resolvedTarget?.label ?? label : label;

  const canGoBackInApp = (): boolean => {
    if (typeof window === "undefined") return false;
    try {
      // Strictly require a positive numeric TanStack Router history index.
      // Note: router.history.canGoBack() returns `state.__TSR_index !== 0`,
      // which falsely evaluates to `true` when __TSR_index is `undefined`
      // (for instance on page refresh or direct URL entry).
      const tsrIndex =
        (router?.history?.location?.state as any)?.__TSR_index ??
        (window.history?.state as any)?.__TSR_index;
      return typeof tsrIndex === "number" && tsrIndex > 0;
    } catch {
      return false;
    }
  };

  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();

    if (onClick) {
      onClick();
      return;
    }

    const roleFallback = getSensibleFallback(pathname, currentRole);

    try {
      if (resolvedTarget) {
        navigate({
          to: resolvedTarget.to as any,
          search: {} as any,
        });
        return;
      }

      if (canGoBackInApp()) {
        router.history.back();
      } else {
        const targetFallback = fallbackTo || roleFallback;
        navigate({ to: targetFallback as any, search: {} as any });
      }
    } catch (error) {
      console.error("BackButton navigation error:", error);
      try {
        const targetFallback = resolvedTarget?.to || fallbackTo || roleFallback;
        navigate({ to: targetFallback as any, search: {} as any });
      } catch {
        if (typeof window !== "undefined") {
          window.location.href = resolvedTarget?.to || fallbackTo || roleFallback;
        }
      }
    }
  };

  return (
    <div className={cn("flex items-center", className)}>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={handleClick}
        className="group -ml-2 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground cursor-pointer"
        aria-label={effectiveLabel}
      >
        <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-0.5" />
        {showLabel && <span>{effectiveLabel}</span>}
      </Button>
    </div>
  );
};

export default BackButton;
