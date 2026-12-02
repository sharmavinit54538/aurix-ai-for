import React from "react";
import {
  CheckCircle2,
  AlertCircle,
  Clock,
  Loader2,
  XCircle,
  WifiOff,
  ServerCrash,
  Lock,
  Info,
  RefreshCw,
} from "lucide-react";
import { formatINR } from "../utils/pricingCalculator";
import type {
  PaymentFlowState,
  VerifiedPaymentSummary,
} from "../types/billingTypes";

export interface PaymentStatusBannerProps {
  paymentState: PaymentFlowState;
  statusTitle?: string | null;
  statusMessage?: string | null;
  verifiedSummary?: VerifiedPaymentSummary | null;
  isCheckingStatus?: boolean;
  onRetryCheckout?: () => void;
  onCheckPendingStatus?: (paymentId: string) => void;
  onDismiss?: () => void;
}

export const PaymentStatusBanner: React.FC<PaymentStatusBannerProps> = ({
  paymentState,
  statusTitle,
  statusMessage,
  verifiedSummary,
  isCheckingStatus = false,
  onRetryCheckout,
  onCheckPendingStatus,
  onDismiss,
}) => {
  if (paymentState === "pricing_loaded" && !statusMessage) {
    return null;
  }

  if (paymentState === "loading_plans") {
    return null;
  }

  if (paymentState === "payment_verified" && verifiedSummary) {
    return (
      <section
        role="status"
        aria-live="polite"
        data-testid="payment-state-payment_verified"
        className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-4 space-y-3"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <CheckCircle2
              className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
              aria-hidden="true"
            />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-foreground">
                  Payment Verified & Subscription Activated
                </h3>
                <span
                  data-testid="verified-status-badge"
                  className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300"
                >
                  {verifiedSummary.status}
                </span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {verifiedSummary.message}
              </p>
            </div>
          </div>

          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              className="rounded-md border border-border bg-background px-2.5 py-1 text-[11px] font-medium text-muted-foreground hover:text-foreground whitespace-nowrap cursor-pointer"
            >
              Dismiss
            </button>
          )}
        </div>

        <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
          <div className="rounded-lg border border-border bg-card p-2.5">
            <dt className="text-muted-foreground">Purchased Plan</dt>
            <dd
              data-testid="verified-plan-name"
              className="mt-0.5 font-semibold text-foreground"
            >
              {verifiedSummary.planName}
            </dd>
          </div>

          <div className="rounded-lg border border-border bg-card p-2.5">
            <dt className="text-muted-foreground">Employee Seats</dt>
            <dd
              data-testid="verified-employee-quantity"
              className="mt-0.5 font-semibold text-foreground tabular-nums"
            >
              {verifiedSummary.employeeQuantity} Employees
            </dd>
          </div>

          <div className="rounded-lg border border-border bg-card p-2.5">
            <dt className="text-muted-foreground">Verified Amount</dt>
            <dd
              data-testid="verified-amount"
              className="mt-0.5 font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums"
            >
              {verifiedSummary.verifiedAmountRupees !== null
                ? formatINR(verifiedSummary.verifiedAmountRupees)
                : "Confirmed by Backend"}
            </dd>
          </div>

          <div className="rounded-lg border border-border bg-card p-2.5">
            <dt className="text-muted-foreground">Subscription Status</dt>
            <dd
              data-testid="verified-subscription-status"
              className="mt-0.5 font-semibold capitalize text-emerald-700 dark:text-emerald-300"
            >
              {verifiedSummary.subscriptionStatus || "Active"}
            </dd>
          </div>

          <div className="rounded-lg border border-border bg-card p-2.5 sm:col-span-2">
            <dt className="text-muted-foreground">Payment & Order Reference</dt>
            <dd
              data-testid="verified-transaction-ids"
              className="mt-0.5 font-mono text-[11px] font-medium text-foreground break-all"
            >
              {verifiedSummary.paymentId} / {verifiedSummary.orderId}
            </dd>
          </div>

          <div className="rounded-lg border border-border bg-card p-2.5 sm:col-span-2">
            <dt className="text-muted-foreground">Next Billing Date</dt>
            <dd
              data-testid="verified-next-billing-date"
              className="mt-0.5 font-medium text-foreground tabular-nums"
            >
              {verifiedSummary.nextBillingDate || "Updated in Manage Subscription"}
            </dd>
          </div>
        </dl>
      </section>
    );
  }

  if (paymentState === "payment_pending") {
    return (
      <section
        role="status"
        aria-live="polite"
        data-testid="payment-state-payment_pending"
        className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 space-y-2.5 text-xs"
      >
        <div className="flex items-start gap-2.5">
          <Clock
            className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
            aria-hidden="true"
          />
          <div className="min-w-0 flex-1">
            <h3 className="font-semibold text-foreground">
              {statusTitle || "Payment Verification Pending"}
            </h3>
            <p className="mt-0.5 text-muted-foreground">
              {statusMessage ||
                verifiedSummary?.message ||
                "Your payment is being processed by the gateway. Subscription access updates once confirmed."}
            </p>
            {verifiedSummary?.paymentId && (
              <p className="mt-1 font-mono text-[11px] text-muted-foreground break-all">
                Payment ID: {verifiedSummary.paymentId} | Order ID: {verifiedSummary.orderId}
              </p>
            )}
          </div>
        </div>

        {verifiedSummary?.paymentId && onCheckPendingStatus && (
          <button
            type="button"
            disabled={isCheckingStatus}
            onClick={() => onCheckPendingStatus(verifiedSummary.paymentId)}
            data-testid="check-pending-payment-btn"
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/35 bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isCheckingStatus ? "animate-spin" : ""}`} />
            <span>{isCheckingStatus ? "Checking Status..." : "Refresh Payment Status"}</span>
          </button>
        )}
      </section>
    );
  }

  if (
    paymentState === "creating_order" ||
    paymentState === "opening_checkout" ||
    paymentState === "verifying_payment"
  ) {
    const labelMap: Record<string, { title: string; detail: string }> = {
      creating_order: {
        title: "Creating Payment Order",
        detail: "Calculating final taxes and generating Razorpay order...",
      },
      opening_checkout: {
        title: "Razorpay Checkout Open",
        detail: "Complete payment in the Razorpay window.",
      },
      verifying_payment: {
        title: "Verifying Payment",
        detail: "Validating cryptographic payment signature with OFC360 server...",
      },
    };
    const info = labelMap[paymentState];

    return (
      <div
        role="status"
        aria-live="polite"
        data-testid={`payment-state-${paymentState}`}
        className="flex items-start gap-2.5 rounded-xl border border-primary/30 bg-primary/8 p-3 text-xs text-foreground"
      >
        <Loader2
          className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-primary"
          aria-hidden="true"
        />
        <div>
          <p className="font-semibold">{statusTitle || info.title}</p>
          <p className="mt-0.5 text-muted-foreground">{statusMessage || info.detail}</p>
        </div>
      </div>
    );
  }

  const configByState: Record<
    string,
    {
      icon: React.ReactNode;
      borderClass: string;
      defaultTitle: string;
      defaultMessage: string;
    }
  > = {
    validation_error: {
      icon: <AlertCircle className="h-4 w-4 text-destructive" />,
      borderClass: "border-destructive/35 bg-destructive/10 text-foreground",
      defaultTitle: "Invalid Employee Count",
      defaultMessage: "Enter a valid whole number of employees before checkout.",
    },
    payment_cancelled: {
      icon: <XCircle className="h-4 w-4 text-amber-600 dark:text-amber-400" />,
      borderClass: "border-amber-500/35 bg-amber-500/10 text-foreground",
      defaultTitle: "Payment Cancelled",
      defaultMessage: "You closed Razorpay checkout before completing payment. No charge was made.",
    },
    payment_failed: {
      icon: <XCircle className="h-4 w-4 text-destructive" />,
      borderClass: "border-destructive/35 bg-destructive/10 text-foreground",
      defaultTitle: "Payment Failed",
      defaultMessage:
        "The payment could not be completed or verified. Check payment history or retry.",
    },
    backend_unavailable: {
      icon: <ServerCrash className="h-4 w-4 text-destructive" />,
      borderClass: "border-destructive/35 bg-destructive/10 text-foreground",
      defaultTitle: "Billing Service Unavailable",
      defaultMessage:
        "The billing service could not process the order right now. No charge has been made.",
    },
    network_failure: {
      icon: <WifiOff className="h-4 w-4 text-destructive" />,
      borderClass: "border-destructive/35 bg-destructive/10 text-foreground",
      defaultTitle: "Network Connection Error",
      defaultMessage: "Unable to reach the OFC360 billing server. Check connection and retry.",
    },
    auth_expired: {
      icon: <Lock className="h-4 w-4 text-amber-600 dark:text-amber-400" />,
      borderClass: "border-amber-500/35 bg-amber-500/10 text-foreground",
      defaultTitle: "Authentication Required",
      defaultMessage:
        "Please sign in with an authorized Organization Admin / HR Admin account to continue.",
    },
    already_subscribed: {
      icon: <Info className="h-4 w-4 text-primary" />,
      borderClass: "border-primary/30 bg-primary/8 text-foreground",
      defaultTitle: "Already Subscribed",
      defaultMessage:
        "Your organization already has an active subscription matching this plan and seat limit.",
    },
    unsupported_change: {
      icon: <AlertCircle className="h-4 w-4 text-amber-600 dark:text-amber-400" />,
      borderClass: "border-amber-500/35 bg-amber-500/10 text-foreground",
      defaultTitle: "Plan Change Not Supported",
      defaultMessage:
        "This transition is not supported directly via self-serve checkout.",
    },
  };

  const visual = configByState[paymentState] || configByState.backend_unavailable;

  return (
    <div
      role="alert"
      data-testid={`payment-state-${paymentState}`}
      className={`flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between rounded-xl border p-3.5 text-xs ${visual.borderClass}`}
    >
      <div className="flex items-start gap-2.5">
        <div className="mt-0.5 shrink-0">{visual.icon}</div>
        <div className="min-w-0">
          <p className="font-semibold text-foreground">{statusTitle || visual.defaultTitle}</p>
          <p className="mt-0.5 text-muted-foreground">
            {statusMessage || visual.defaultMessage}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 self-start sm:self-center">
        {onRetryCheckout &&
          (paymentState === "payment_cancelled" ||
            paymentState === "payment_failed" ||
            paymentState === "backend_unavailable" ||
            paymentState === "network_failure") && (
            <button
              type="button"
              onClick={onRetryCheckout}
              data-testid="retry-checkout-btn"
              className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:bg-accent whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Retry</span>
            </button>
          )}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            className="rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium text-muted-foreground hover:text-foreground whitespace-nowrap cursor-pointer"
          >
            Dismiss
          </button>
        )}
      </div>
    </div>
  );
};
