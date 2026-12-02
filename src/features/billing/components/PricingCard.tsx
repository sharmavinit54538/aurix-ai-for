import React from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { calculatePlanEstimate, formatINR } from "../utils/pricingCalculator";
import type { MergedPricingPlan, OfficialPlanId } from "../types/billingTypes";

export interface PricingCardProps {
  plan: MergedPricingPlan;
  employeeCount: number;
  isCurrentActivePlan: boolean;
  isLoadingBackendPlans: boolean;
  disabled?: boolean;
  onSelectPlan: (planId: OfficialPlanId) => void;
  onContactEnterpriseSales: () => void;
}

export const PricingCard: React.FC<PricingCardProps> = ({
  plan,
  employeeCount,
  isCurrentActivePlan,
  isLoadingBackendPlans,
  disabled = false,
  onSelectPlan,
  onContactEnterpriseSales,
}) => {
  const estimate = calculatePlanEstimate(plan.id, employeeCount);
  const isBusinessPopular = Boolean(plan.isPopular);
  const isEnterprise = Boolean(plan.isCustom);

  const handlePrimaryAction = () => {
    if (isEnterprise) {
      onContactEnterpriseSales();
    } else {
      onSelectPlan(plan.id);
    }
  };

  const fallbackEntitlements = isEnterprise
    ? [
        "Custom employee limits",
        "Custom contract and volume pricing",
        "Dedicated onboarding and SLA",
      ]
    : [
        `${plan.includedEmployees} employees included`,
        plan.additionalEmployeeDisplay,
        "Monthly billing via Razorpay",
      ];

  const featuresToRender =
    plan.hasBackendFeatureData && plan.backendFeatures.length > 0
      ? plan.backendFeatures
      : fallbackEntitlements;

  return (
    <article
      data-testid={`pricing-card-${plan.id}`}
      className={`flex h-full min-w-0 flex-col rounded-xl border bg-card p-5 lg:p-6 text-card-foreground transition-colors ${
        isBusinessPopular
          ? "border-primary/45 ring-1 ring-primary/15"
          : "border-border hover:border-foreground/20"
      }`}
    >
      {/* Plan Title + Subtle Badges */}
      <div className="flex min-h-[28px] flex-wrap items-center justify-between gap-1.5">
        <h2 className="text-base lg:text-lg font-semibold tracking-tight text-foreground">
          {plan.name}
        </h2>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          {plan.badge && (
            <span
              data-testid={`plan-badge-${plan.id}`}
              className="inline-flex items-center rounded-full border border-primary/20 bg-primary/10 px-2 lg:px-2.5 py-0.5 text-[10px] lg:text-[11px] font-medium text-primary whitespace-nowrap"
            >
              {plan.badge}
            </span>
          )}
          {isCurrentActivePlan && (
            <span
              data-testid={`active-plan-badge-${plan.id}`}
              className="inline-flex items-center rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 lg:px-2.5 py-0.5 text-[10px] lg:text-[11px] font-medium text-emerald-700 dark:text-emerald-300 whitespace-nowrap"
            >
              Current Plan
            </span>
          )}
        </div>
      </div>

      {/* Horizontally Aligned Prominent Price Block */}
      <div className="mt-4 min-h-[60px] md:min-h-[76px] lg:min-h-[62px]">
        <div className="flex items-baseline gap-1.5">
          <span
            data-testid={
              isEnterprise
                ? `plan-base-price-${plan.id}`
                : `plan-calculated-total-${plan.id}`
            }
            className="text-2xl lg:text-3xl font-bold tracking-tight text-foreground tabular-nums"
          >
            {isEnterprise ? "₹9,999+" : formatINR(estimate.monthlySubtotal)}
          </span>
          <span className="text-xs font-medium text-muted-foreground">
            / month
          </span>
        </div>

        <p
          data-testid={`plan-rate-note-${plan.id}`}
          className="mt-1.5 text-xs text-muted-foreground tabular-nums"
        >
          {isEnterprise ? (
            "Starting at ₹9,999/mo · Custom contract"
          ) : estimate.extraEmployees > 0 ? (
            <>
              Base {formatINR(estimate.basePlanAmount)} + {estimate.extraEmployees} ×{" "}
              {formatINR(estimate.perEmployeeRate)} ({estimate.selectedEmployees} seats)
            </>
          ) : (
            <>
              {plan.includedEmployees} employees included ·{" "}
              {formatINR(estimate.perEmployeeRate)}/extra seat
            </>
          )}
        </p>
      </div>

      {/* Short Description (fixed height for horizontal CTA alignment) */}
      <p className="mt-3 min-h-[40px] md:min-h-[60px] lg:min-h-[42px] text-sm text-muted-foreground leading-snug">
        {plan.backendDescription || plan.tagline}
      </p>

      {/* Full-Width Action Button Directly Below Description */}
      <div className="mt-5">
        <Button
          type="button"
          variant={isBusinessPopular ? "default" : "outline"}
          disabled={disabled}
          onClick={handlePrimaryAction}
          data-testid={`plan-cta-${plan.id}`}
          className={`h-10 w-full rounded-lg text-sm font-medium ${
            isBusinessPopular
              ? "bg-primary text-primary-foreground hover:bg-primary/90 shadow-none"
              : "border-border bg-secondary/50 text-foreground hover:bg-secondary shadow-none"
          }`}
        >
          {plan.ctaLabel}
        </Button>
      </div>

      {/* Compact Feature List Below Action Button */}
      <div className="mt-5 flex-1 border-t border-border/70 pt-4">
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
                className="mt-0.5 h-4 w-4 shrink-0 text-foreground/70"
                aria-hidden="true"
              />
              <span>{feature}</span>
            </li>
          ))}
        </ul>
      </div>
    </article>
  );
};
