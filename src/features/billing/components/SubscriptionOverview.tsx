import React, { useEffect, useState } from "react";
import { ArrowUpRight, Info, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DEFAULT_INCLUDED_EMPLOYEES,
  formatINR,
  getSubscriptionPlanId,
  getSubscriptionSeatLimit,
  hasActiveSubscriptionStatus,
} from "../utils/pricingCalculator";
import { OFC360_SALES_EMAIL } from "./EnterpriseContactModal";
import type {
  OfficialPlanId,
  OrganizationSubscription,
  SavedPaymentMethod,
} from "../types/billingTypes";

export interface SubscriptionOverviewProps {
  subscription: OrganizationSubscription | null;
  paymentMethods: SavedPaymentMethod[];
  isLoading: boolean;
  error: string | null;
  onUpgradeOrChangePlan: () => void;
  onProceedWithPlanAndSeats: (planId: OfficialPlanId, targetSeats: number) => void;
}

export const SubscriptionOverview: React.FC<SubscriptionOverviewProps> = ({
  subscription,
  paymentMethods,
  isLoading,
  error,
  onUpgradeOrChangePlan,
  onProceedWithPlanAndSeats,
}) => {
  const employeeLimit = getSubscriptionSeatLimit(subscription);
  const defaultAddSeats =
    employeeLimit && employeeLimit >= DEFAULT_INCLUDED_EMPLOYEES
      ? employeeLimit + 10
      : 60;

  const [targetSeatsInput, setTargetSeatsInput] = useState<string>(
    String(defaultAddSeats)
  );

  useEffect(() => {
    setTargetSeatsInput(String(defaultAddSeats));
  }, [defaultAddSeats]);

  const rawPlanName =
    subscription?.plan_name ||
    subscription?.plan ||
    subscription?.plan_code ||
    subscription?.plan_id ||
    "";
  const planDisplayName = rawPlanName.trim() || "No active plan";

  const statusRaw = String(
    subscription?.status ||
      subscription?.access_status ||
      subscription?.payment_status ||
      "inactive"
  ).trim();
  const isNoneStatus = statusRaw.toLowerCase() === "none" || !rawPlanName.trim();
  const isActive = hasActiveSubscriptionStatus(subscription);

  const resolvedActivePlanId = getSubscriptionPlanId(subscription);
  const checkoutTargetPlan: OfficialPlanId =
    resolvedActivePlanId === "starter_hr" ? "starter_hr" : "business_hr";

  const activeEmployees =
    subscription?.active_employees ??
    subscription?.used_seats ??
    subscription?.usedSeats ??
    subscription?.activeLicenses ??
    null;

  const nextBillingDate =
    subscription?.next_billing_date ||
    subscription?.nextBillingDate ||
    subscription?.current_period_end ||
    null;

  const currentAmount =
    subscription?.amount ??
    subscription?.price ??
    subscription?.mrr ??
    subscription?.base_amount ??
    null;

  const parsedTargetSeats = Number.parseInt(targetSeatsInput, 10);
  const validTargetSeats =
    Number.isFinite(parsedTargetSeats) &&
    parsedTargetSeats >= DEFAULT_INCLUDED_EMPLOYEES
      ? parsedTargetSeats
      : defaultAddSeats;

  return (
    <section
      aria-labelledby="subscription-overview-heading"
      data-testid="subscription-overview-section"
      className="rounded-xl border border-border bg-card p-5 sm:p-6 space-y-4"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-border pb-4">
        <div>
          <h2
            id="subscription-overview-heading"
            className="text-base font-semibold text-foreground"
          >
            Subscription details
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Active plan, employee seat allocation, and renewal status
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onUpgradeOrChangePlan}
          data-testid="action-upgrade-business-btn"
          className="self-start sm:self-auto"
        >
          <span>{isActive ? "Upgrade or change plan" : "View plans"}</span>
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>
      </div>

      {isLoading ? (
        <div data-testid="subscription-loading-skeleton" className="space-y-3">
          {[1, 2, 3, 4].map((idx) => (
            <div key={idx} className="h-9 animate-pulse rounded-md bg-muted/50" />
          ))}
        </div>
      ) : error && !subscription ? (
        <div
          data-testid="subscription-error-state"
          className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-4 text-xs text-amber-800 dark:text-amber-200"
        >
          {error}
        </div>
      ) : !subscription ? (
        <div
          data-testid="subscription-empty-state"
          className="rounded-lg border border-dashed border-border bg-muted/25 p-4 text-xs text-muted-foreground"
        >
          No active subscription found for this organization. Select a plan to subscribe.
        </div>
      ) : (
        <dl className="divide-y divide-border text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
            <dt className="text-muted-foreground">Current plan</dt>
            <dd
              data-testid="sub-current-plan"
              className="font-medium text-foreground capitalize"
            >
              {planDisplayName}
              {currentAmount !== null && !isNoneStatus
                ? ` (${formatINR(currentAmount)}/${subscription.billing_cycle || subscription.billingCycle || "month"})`
                : ""}
            </dd>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
            <dt className="text-muted-foreground">Subscription status</dt>
            <dd>
              <span
                data-testid="sub-status-badge"
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${
                  isActive
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                    : "border-border bg-muted text-muted-foreground"
                }`}
              >
                {statusRaw}
              </span>
            </dd>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
            <dt className="text-muted-foreground">Active employee seats</dt>
            <dd
              data-testid="sub-employee-limit"
              className="font-medium text-foreground tabular-nums text-right"
            >
              {employeeLimit !== null ? `${employeeLimit} seats` : "50 base seats"}
              {activeEmployees !== null
                ? ` · ${activeEmployees} ${activeEmployees === 1 ? "employee" : "employees"} assigned`
                : ""}
            </dd>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
            <dt className="text-muted-foreground">Next billing date</dt>
            <dd
              data-testid="sub-next-billing-date"
              className="font-medium text-foreground tabular-nums"
            >
              {nextBillingDate || "—"}
            </dd>
          </div>

          {paymentMethods.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <dt className="text-muted-foreground">Payment method</dt>
              <dd className="font-medium text-foreground">
                {paymentMethods[0].brand || paymentMethods[0].type}
                {paymentMethods[0].last4 ? ` •••• ${paymentMethods[0].last4}` : ""}
              </dd>
            </div>
          )}
        </dl>
      )}

      {/* Add Employee Seats + Renewal Controls */}
      <div className="flex flex-col gap-3 border-t border-border pt-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <label
            htmlFor="manage-target-seats-input"
            className="text-xs font-medium text-muted-foreground"
          >
            Seat limit:
          </label>
          <input
            id="manage-target-seats-input"
            data-testid="manage-target-seats-input"
            type="number"
            min={DEFAULT_INCLUDED_EMPLOYEES}
            value={targetSeatsInput}
            onChange={(e) => setTargetSeatsInput(e.target.value)}
            className="h-8 w-24 rounded-md border border-input bg-background px-2.5 text-xs font-semibold tabular-nums text-foreground outline-none focus:border-primary"
          />
          <Button
            type="button"
            size="sm"
            onClick={() =>
              onProceedWithPlanAndSeats(checkoutTargetPlan, validTargetSeats)
            }
            data-testid="action-add-seats-btn"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add Employee Seats</span>
          </Button>

          {subscription &&
            !isNoneStatus &&
            resolvedActivePlanId &&
            resolvedActivePlanId !== "enterprise" &&
            !isActive && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                onProceedWithPlanAndSeats(
                  resolvedActivePlanId,
                  employeeLimit ?? DEFAULT_INCLUDED_EMPLOYEES
                )
              }
              data-testid="action-renew-plan-btn"
            >
              Renew Subscription
            </Button>
          )}
        </div>

        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            Need to downgrade or cancel?{" "}
            <a
              href={`mailto:${OFC360_SALES_EMAIL}?subject=${encodeURIComponent(
                `Subscription Cancellation / Change Request (${planDisplayName})`
              )}`}
              data-testid="action-cancel-support-link"
              className="font-medium text-primary hover:underline"
            >
              Request cancellation or downgrade
            </a>
          </span>
        </div>
      </div>
    </section>
  );
};
