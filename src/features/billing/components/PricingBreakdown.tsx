import React from "react";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { formatINR } from "../utils/pricingCalculator";
import type {
  AuthoritativeOrderQuote,
  PricingBreakdownEstimate,
} from "../types/billingTypes";

export interface PricingBreakdownProps {
  estimate: PricingBreakdownEstimate;
  authoritativeQuote?: AuthoritativeOrderQuote | null;
}

export const PricingBreakdown: React.FC<PricingBreakdownProps> = ({
  estimate,
  authoritativeQuote,
}) => {
  if (estimate.isCustom) {
    return (
      <div
        data-testid="pricing-breakdown-enterprise"
        className="rounded-xl border border-border bg-muted/40 p-4 space-y-2.5 text-xs"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-muted-foreground">Selected Plan</span>
          <span className="font-semibold text-foreground">Enterprise</span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-muted-foreground">Starting Base</span>
          <span className="font-semibold text-foreground tabular-nums">₹9,999+/month</span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-muted-foreground">Target Seats</span>
          <span className="font-semibold text-foreground tabular-nums">
            {estimate.selectedEmployees.toLocaleString("en-IN")} employees
          </span>
        </div>
      </div>
    );
  }

  const hasOrderQuote = Boolean(authoritativeQuote);

  return (
    <div
      data-testid="pricing-breakdown-panel"
      className="rounded-xl border border-border bg-muted/35 p-4 space-y-3"
    >
      <dl className="space-y-2 text-xs sm:text-[13px]">
        <div className="flex items-center justify-between gap-3">
          <dt className="text-muted-foreground">Selected Plan</dt>
          <dd
            data-testid="breakdown-selected-plan"
            className="font-semibold text-foreground text-right"
          >
            {estimate.planName}
          </dd>
        </div>

        <div className="flex items-center justify-between gap-3">
          <dt className="text-muted-foreground">Included Employee Seats</dt>
          <dd
            data-testid="breakdown-included-employees"
            className="font-medium text-foreground tabular-nums text-right"
          >
            {estimate.includedEmployees} seats
          </dd>
        </div>

        <div className="flex items-center justify-between gap-3">
          <dt className="text-muted-foreground">Additional Seats</dt>
          <dd
            data-testid="breakdown-extra-employees"
            className="font-medium text-foreground tabular-nums text-right"
          >
            {estimate.extraEmployees} seats
          </dd>
        </div>

        <div className="flex items-center justify-between gap-3">
          <dt className="text-muted-foreground">Total Selected Seats</dt>
          <dd
            data-testid="breakdown-selected-employees"
            className="font-semibold text-foreground tabular-nums text-right"
          >
            {estimate.selectedEmployees} seats
          </dd>
        </div>

        <div className="border-t border-border pt-2 flex items-center justify-between gap-3">
          <dt className="text-muted-foreground">
            Base Plan ({estimate.includedEmployees} incl.)
          </dt>
          <dd
            data-testid="breakdown-base-amount"
            className="font-medium text-foreground tabular-nums text-right shrink-0"
          >
            {formatINR(estimate.basePlanAmount)}
          </dd>
        </div>

        <div className="flex items-center justify-between gap-3">
          <dt className="text-muted-foreground">
            Additional Seat Charges ({estimate.extraEmployees} ×{" "}
            {formatINR(estimate.perEmployeeRate)})
          </dt>
          <dd
            data-testid="breakdown-extra-amount"
            className="font-medium text-foreground tabular-nums text-right shrink-0"
          >
            {formatINR(estimate.additionalEmployeeAmount)}
          </dd>
        </div>

        <div className="border-t border-border pt-2 flex items-center justify-between gap-3">
          <dt className="font-medium text-foreground">Monthly Subscription Amount</dt>
          <dd
            data-testid="breakdown-monthly-subtotal"
            className="font-semibold text-foreground tabular-nums text-right shrink-0"
          >
            {formatINR(estimate.monthlySubtotal)}/month
          </dd>
        </div>

        <div className="flex items-start justify-between gap-3 text-xs">
          <dt className="text-muted-foreground shrink-0">Applicable GST</dt>
          <dd
            data-testid="breakdown-taxes"
            className="font-medium text-muted-foreground tabular-nums text-right"
          >
            {hasOrderQuote &&
            authoritativeQuote?.taxesRupees !== null &&
            authoritativeQuote?.taxesRupees !== undefined
              ? formatINR(authoritativeQuote.taxesRupees)
              : "Calculated by server at checkout"}
          </dd>
        </div>

        {hasOrderQuote &&
          authoritativeQuote?.discountRupees !== null &&
          authoritativeQuote?.discountRupees !== undefined &&
          authoritativeQuote.discountRupees > 0 && (
            <div className="flex items-center justify-between gap-3 text-xs text-emerald-700 dark:text-emerald-300">
              <dt>Discount / Proration</dt>
              <dd className="font-semibold tabular-nums text-right">
                -{formatINR(authoritativeQuote.discountRupees)}
              </dd>
            </div>
          )}

        <div className="mt-1 flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2.5">
          <div className="min-w-0">
            <dt className="text-xs font-semibold text-foreground">
              Final Payable Amount
            </dt>
            <p className="text-[11px] text-muted-foreground">
              {hasOrderQuote
                ? `Order ${authoritativeQuote?.orderId}`
                : "Confirmed by server before payment"}
            </p>
          </div>
          <dd
            data-testid="breakdown-final-payable"
            className="shrink-0 text-base font-bold text-foreground tabular-nums"
          >
            {hasOrderQuote && authoritativeQuote
              ? formatINR(authoritativeQuote.finalPayableRupees)
              : `${formatINR(estimate.monthlySubtotal)}*`}
          </dd>
        </div>
      </dl>

      {hasOrderQuote && authoritativeQuote?.differsFromEstimate && (
        <div
          role="status"
          data-testid="backend-estimate-discrepancy-notice"
          className="flex items-start gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 p-2.5 text-xs text-amber-800 dark:text-amber-200"
        >
          <AlertTriangle
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400"
            aria-hidden="true"
          />
          <div className="space-y-0.5">
            <p className="font-semibold">
              Final total updated to {formatINR(authoritativeQuote.finalPayableRupees)}
            </p>
            <p className="opacity-90">
              {authoritativeQuote.differenceReason ||
                "Backend billing engine applied applicable taxes or adjustments."}
            </p>
          </div>
        </div>
      )}

      {hasOrderQuote && authoritativeQuote && !authoritativeQuote.differsFromEstimate && (
        <div className="flex items-center gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span>Backend order total matches estimate.</span>
        </div>
      )}
    </div>
  );
};
