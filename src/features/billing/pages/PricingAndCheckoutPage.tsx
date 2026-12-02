import React from "react";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { useAurix } from "@/lib/aurix-store";
import { getDefaultDashboardPath } from "@/lib/role-paths";
import { PricingAndBillingExperience } from "../components/PricingAndBillingExperience";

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

export const PricingAndCheckoutPage: React.FC = () => {
  const router = useRouter();
  const navigate = useNavigate();
  const { user: currentUser } = useAurix();

  const handleBack = () => {
    if (canGoBackInRouter(router)) {
      router.history.back();
      return;
    }
    const fallback = currentUser ? getDefaultDashboardPath(currentUser) : "/";
    void navigate({ to: fallback as any });
  };

  const handleManageBilling = () => {
    void navigate({
      to: "/dashboard/billing" as any,
      search: { view: "manage" } as any,
    });
  };

  return (
    <div
      data-testid="public-pricing-page"
      className="min-h-screen bg-background text-foreground"
    >
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
        <PricingAndBillingExperience
          mode="public_pricing"
          showThemeToggle
          onBack={handleBack}
          onOpenManageSubscription={handleManageBilling}
        />
      </div>
    </div>
  );
};

export default PricingAndCheckoutPage;
