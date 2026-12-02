import React from "react";
import { useLocation, useNavigate, useRouter } from "@tanstack/react-router";
import { useAurix } from "@/lib/aurix-store";
import { getDefaultDashboardPath } from "@/lib/role-paths";
import {
  PricingAndBillingExperience,
  type BillingExperienceView,
} from "../components/PricingAndBillingExperience";

function canGoBackInRouter(router: ReturnType<typeof useRouter>): boolean {
  if (typeof window === "undefined") return false;
  try {
    const tsrIndex =
      (router?.history?.location?.state as { __TSR_index?: unknown } | undefined)?.__TSR_index ??
      (window.history?.state as { __TSR_index?: unknown } | undefined)?.__TSR_index;
    return typeof tsrIndex === "number" && tsrIndex > 0;
  } catch {
    return false;
  }
}

export const BillingSubscriptionPage: React.FC = () => {
  const router = useRouter();
  const navigate = useNavigate();
  const location = useLocation();
  const { user: currentUser } = useAurix();

  const pathname = location?.pathname ?? "/dashboard/billing";
  const normalizedPath = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const searchObj = (location?.search ?? {}) as Record<string, unknown>;
  const activeView: BillingExperienceView =
    searchObj.view === "manage" ? "manage" : "plans";

  const isSettingsBilling = normalizedPath.startsWith("/dashboard/settings/billing");
  const backLabel = isSettingsBilling ? "Back to Settings" : "Back";

  const handleBack = () => {
    if (isSettingsBilling) {
      void navigate({ to: "/dashboard/settings" as any, search: {} as any });
      return;
    }
    if (canGoBackInRouter(router)) {
      router.history.back();
      return;
    }
    void navigate({
      to: getDefaultDashboardPath(currentUser) as any,
      search: {} as any,
    });
  };

  const handleViewChange = (nextView: BillingExperienceView) => {
    void navigate({
      to: normalizedPath as any,
      search: (nextView === "manage" ? { view: "manage" } : {}) as any,
    });
  };

  return (
    <div
      data-testid="workspace-billing-subscription-page"
      className="mx-auto w-full max-w-5xl pb-10"
    >
      <PricingAndBillingExperience
        mode="workspace_billing"
        view={activeView}
        onViewChange={handleViewChange}
        onBack={handleBack}
        backLabel={backLabel}
      />
    </div>
  );
};

export default BillingSubscriptionPage;
