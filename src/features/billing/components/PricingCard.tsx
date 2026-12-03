import React from "react";
import { Check, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DEFAULT_INCLUDED_EMPLOYEES,
  calculatePlanEstimate,
  formatINR,
} from "../utils/pricingCalculator";
import type { MergedPricingPlan, OfficialPlanId } from "../types/billingTypes";

export interface PricingCardProps {
  plan: MergedPricingPlan;
  employeeCount: number;
  activePlanId: OfficialPlanId | null;
  activeSeatLimit: number | null;
  isLoadingBackendPlans: boolean;
  disabled?: boolean;
  onSelectPlan: (planId: OfficialPlanId) => void;
  onManageSubscription?: () => void;
  onContactEnterpriseSales: () => void;
}

export const PricingCard: React.FC<PricingCardProps> = ({
  plan,
  employeeCount,
  activePlanId,
  activeSeatLimit,
  isLoadingBackendPlans,
  disabled = false,
  onSelectPlan,
  onManageSubscription,
  onContactEnterpriseSales,
}) => {
  const estimate = calculatePlanEstimate(plan.id, employeeCount);
  const isBusinessPopular = Boolean(plan.isPopular);
  const isEnterprise = Boolean(plan.isCustom);
  const isCurrentActivePlan = activePlanId === plan.id;

  const isExactCurrentDuplicate =
    isCurrentActivePlan &&
    !isEnterprise &&
    (activeSeatLimit === null || activeSeatLimit === employeeCount);

  const isDowngradeFromBusiness =
    activePlanId === "business_hr" && plan.id === "starter_hr";

  const handlePrimaryAction = () => {
    if (isEnterprise) {
      onContactEnterpriseSales();
      return;
    }
    if (isDowngradeFromBusiness && onManageSubscription) {
      onManageSubscription();
      return;
    }
    onSelectPlan(plan.id);
  };

  let buttonLabel = plan.ctaLabel;
  if (isExactCurrentDuplicate) {
    buttonLabel = "Your current plan";
  } else if (isCurrentActivePlan && !isEnterprise && activeSeatLimit !== null) {
    buttonLabel =
      employeeCount > activeSeatLimit
        ? `Add Seats (${employeeCount})`
        : `Update Seats (${employeeCount})`;
  } else if (isDowngradeFromBusiness) {
    buttonLabel = "Manage Plan";
  }

  const fallbackEntitlements = isEnterprise
    ? [
        "Unlimited organization entities & workflows",
        "Dedicated onboarding & custom SLA",
        "Custom security, SSO & API limits",
      ]
    : [
        `${plan.includedEmployees} employees included in base plan`,
        `${formatINR(estimate.perEmployeeRate)}/month per extra employee`,
        "Monthly billing via verified Razorpay checkout",
      ];

  const featuresToRender =
    plan.hasBackendFeatureData && plan.backendFeatures.length > 0
      ? plan.backendFeatures
      : fallbackEntitlements;

  return (
    <article
      data-testid={`pricing-card-${plan.id}`}
      className={`flex h-full min-w-0 flex-col rounded-2xl border bg-card p-6 text-card-foreground transition-colors ${
        isBusinessPopular
          ? "border-primary/65 bg-primary/[0.025] ring-1 ring-primary/20"
          : "border-border hover:border-foreground/20"
      }`}
    >
      {/* 1. Plan name + subtle pill badges */}
      <div className="flex min-h-[28px] flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold tracking-tight text-foreground">
          {plan.name}
        </h2>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          {plan.badge && !isCurrentActivePlan && (
            <span
              data-testid={`plan-badge-${plan.id}`}
              className="inline-flex items-center rounded-full border border-primary/25 bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-primary whitespace-nowrap"
            >
              {plan.badge}
            </span>
          )}
          {plan.badge && isCurrentActivePlan && (
            <span
              data-testid={`plan-badge-${plan.id}`}
              className="sr-only"
            >
              {plan.badge}
            </span>
          )}
          {isCurrentActivePlan && (
            <span
              data-testid={`active-plan-badge-${plan.id}`}
              className="inline-flex items-center rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 whitespace-nowrap"
            >
              Your current plan
            </span>
          )}
        </div>
      </div>

      {/* 2. Large value proposition heading */}
      <p className="mt-3 md:min-h-[56px] text-lg sm:text-xl font-semibold tracking-tight text-foreground leading-snug">
        {plan.valueProposition}
      </p>

      {/* 3. Short description (aligned heights across desktop columns) */}
      <p className="mt-1.5 md:min-h-[64px] lg:min-h-[44px] text-sm text-muted-foreground leading-relaxed">
        {plan.backendDescription || plan.tagline}
      </p>

      {/* 4. Full-width action button */}
      <div className="mt-5">
        <Button
          type="button"
          variant={isBusinessPopular && !isExactCurrentDuplicate ? "default" : "outline"}
          disabled={disabled || isExactCurrentDuplicate}
          onClick={handlePrimaryAction}
          data-testid={`plan-cta-${plan.id}`}
          className={`h-10 w-full rounded-xl text-sm font-medium shadow-none ${
            isExactCurrentDuplicate
              ? "border-border bg-muted/60 text-muted-foreground opacity-90"
              : isBusinessPopular
                ? "bg-primary text-primary-foreground hover:bg-primary/90"
                : "border-border bg-secondary/50 text-foreground hover:bg-secondary"
          }`}
        >
          {buttonLabel}
        </Button>
      </div>

      {/* 5. Large monthly price */}
      <div className="mt-5 min-h-[64px] border-b border-border/70 pb-4">
        <div className="flex items-baseline gap-1.5">
          <span
            data-testid={
              isEnterprise
                ? `plan-base-price-${plan.id}`
                : `plan-calculated-total-${plan.id}`
            }
            className="text-3xl font-bold tracking-tight text-foreground tabular-nums"
          >
            {isEnterprise ? "₹9,999+" : formatINR(estimate.monthlySubtotal)}
          </span>
          <span className="text-xs font-medium text-muted-foreground">
            / month
          </span>
        </div>
        {!isEnterprise && estimate.extraEmployees > 0 && (
          <p className="mt-1 text-xs text-muted-foreground tabular-nums">
            Base {formatINR(estimate.basePlanAmount)} + {estimate.extraEmployees} extra seats
          </p>
        )}
      </div>

      {/* 6. Included employee seats */}
      <div
        data-testid={`plan-included-employees-${plan.id}`}
        className="mt-4 flex items-center gap-2 text-xs font-medium text-foreground"
      >
        <Users className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
        <span>
          {isEnterprise
            ? "Custom employee limits"
            : `${typeof plan.includedEmployees === "number" ? plan.includedEmployees : DEFAULT_INCLUDED_EMPLOYEES} employees included`}
        </span>
      </div>

      {/* 7. Feature list with minimal icons */}
      <div className="mt-3 flex-1">
        <ul
          data-testid={
            plan.hasBackendFeatureData && plan.backendFeatures.length > 0
              ? `plan-features-list-${plan.id}`
              : isLoadingBackendPlans
                ? `plan-features-loading-${plan.id}`
                : `plan-features-default-${plan.id}`
          }
          className="space-y-2.5 text-[13px] text-muted-foreground"
        >
          {featuresToRender.map((feature, index) => (
            <li
              key={`${plan.id}-feat-${index}`}
              className="flex items-start gap-2.5 leading-snug"
            >
              <Check
                className={`mt-0.5 h-4 w-4 shrink-0 ${
                  isBusinessPopular ? "text-primary" : "text-foreground/70"
                }`}
                aria-hidden="true"
              />
              <span>{feature}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* 8. Additional employee pricing or relevant plan terms */}
      <div className="mt-5 border-t border-border/70 pt-3.5">
        <p
          data-testid={`plan-rate-note-${plan.id}`}
          className="text-xs text-muted-foreground tabular-nums"
        >
          {isEnterprise ? (
            "Starting at ₹9,999/month · Custom contract"
          ) : (
            <>
              Additional employee: {formatINR(estimate.perEmployeeRate)}/month ·{" "}
              {plan.includedEmployees} employees included
            </>
          )}
        </p>
      </div>
    </article>
  );
};
