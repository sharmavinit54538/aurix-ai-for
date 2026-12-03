import React from "react";
import { RefreshCw, AlertTriangle } from "lucide-react";
import { PricingCard } from "./PricingCard";
import type {
  MergedPricingPlan,
  OfficialPlanId,
  OrganizationSubscription,
} from "../types/billingTypes";
import {
  getSubscriptionPlanId,
  getSubscriptionSeatLimit,
  hasActiveSubscriptionStatus,
} from "../utils/pricingCalculator";

export interface PricingPlansProps {
  plans: MergedPricingPlan[];
  employeeCount: number;
  isEmployeeCountValid?: boolean;
  currentSubscription?: OrganizationSubscription | null;
  isLoadingPlans: boolean;
  plansError: string | null;
  disabled?: boolean;
  onSelectPlan: (planId: OfficialPlanId) => void;
  onManageSubscription?: () => void;
  onContactEnterpriseSales: () => void;
  onRetryPlans?: () => void;
}

export const PricingPlans: React.FC<PricingPlansProps> = ({
  plans,
  employeeCount,
  isEmployeeCountValid = true,
  currentSubscription,
  isLoadingPlans,
  plansError,
  disabled = false,
  onSelectPlan,
  onManageSubscription,
  onContactEnterpriseSales,
  onRetryPlans,
}) => {
  const isSubscriptionActive = hasActiveSubscriptionStatus(currentSubscription);
  const activePlanId = isSubscriptionActive
    ? getSubscriptionPlanId(currentSubscription)
    : null;
  const activeSeatLimit = isSubscriptionActive
    ? getSubscriptionSeatLimit(currentSubscription)
    : null;

  return (
    <section aria-label="Subscription plans" className="space-y-4">
      {plansError && onRetryPlans && (
        <div
          data-testid="plans-api-warning"
          className="mx-auto flex max-w-xl flex-wrap items-center justify-center gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-800 dark:text-amber-200"
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-500 dark:text-amber-400" />
          <span>{plansError}</span>
          <button
            type="button"
            onClick={onRetryPlans}
            className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium hover:bg-amber-500/25 cursor-pointer"
          >
            <RefreshCw className="h-3 w-3" />
            Retry
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 md:grid-cols-3 md:items-stretch">
        {plans.map((plan) => (
          <PricingCard
            key={plan.id}
            plan={plan}
            employeeCount={employeeCount}
            activePlanId={activePlanId}
            activeSeatLimit={activeSeatLimit}
            isLoadingBackendPlans={isLoadingPlans}
            disabled={disabled || (!plan.isCustom && !isEmployeeCountValid)}
            onSelectPlan={onSelectPlan}
            onManageSubscription={onManageSubscription}
            onContactEnterpriseSales={onContactEnterpriseSales}
          />
        ))}
      </div>
    </section>
  );
};
