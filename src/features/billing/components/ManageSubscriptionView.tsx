import React from "react";
import { ArrowLeft, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SubscriptionOverview } from "./SubscriptionOverview";
import { BillingHistory } from "./BillingHistory";
import { PaymentStatusBanner } from "./PaymentStatusBanner";
import type {
  BillingInvoiceRecord,
  OfficialPlanId,
  OrganizationSubscription,
  PaymentFlowState,
  PaymentHistoryRecord,
  SavedPaymentMethod,
  VerifiedPaymentSummary,
} from "../types/billingTypes";

export interface ManageSubscriptionViewProps {
  organizationName?: string;
  subscription: OrganizationSubscription | null;
  paymentMethods: SavedPaymentMethod[];
  paymentHistory: PaymentHistoryRecord[];
  invoices: BillingInvoiceRecord[];
  isLoading: boolean;
  subscriptionError: string | null;
  historyError: string | null;
  invoicesError: string | null;
  paymentState: PaymentFlowState;
  statusTitle: string | null;
  statusMessage: string | null;
  verifiedSummary: VerifiedPaymentSummary | null;
  isCheckingPendingStatus: boolean;
  onBackToPlans: () => void;
  onRefresh: () => void;
  onProceedWithPlanAndSeats: (planId: OfficialPlanId, targetSeats: number) => void;
  onInspectPayment: (paymentId: string) => void;
  onRetryCheckout: () => void;
  onDismissStatus: () => void;
}

export const ManageSubscriptionView: React.FC<ManageSubscriptionViewProps> = ({
  organizationName,
  subscription,
  paymentMethods,
  paymentHistory,
  invoices,
  isLoading,
  subscriptionError,
  historyError,
  invoicesError,
  paymentState,
  statusTitle,
  statusMessage,
  verifiedSummary,
  isCheckingPendingStatus,
  onBackToPlans,
  onRefresh,
  onProceedWithPlanAndSeats,
  onInspectPayment,
  onRetryCheckout,
  onDismissStatus,
}) => {
  return (
    <div data-testid="manage-subscription-view" className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToPlans}
          data-testid="back-to-plans-btn"
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to plans</span>
        </button>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onRefresh}
          disabled={isLoading}
          className="h-8 text-xs text-muted-foreground"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
          <span>Refresh</span>
        </Button>
      </div>

      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Manage subscription & billing
        </h1>
        <p className="text-sm text-muted-foreground">
          Review active entitlements, update employee seats, and download GST invoices
          {organizationName ? ` for ${organizationName}` : ""}.
        </p>
      </header>

      <PaymentStatusBanner
        paymentState={paymentState}
        statusTitle={statusTitle}
        statusMessage={statusMessage}
        verifiedSummary={verifiedSummary}
        isCheckingStatus={isCheckingPendingStatus}
        onRetryCheckout={onRetryCheckout}
        onCheckPendingStatus={onInspectPayment}
        onDismiss={onDismissStatus}
      />

      <SubscriptionOverview
        subscription={subscription}
        paymentMethods={paymentMethods}
        isLoading={isLoading}
        error={subscriptionError}
        onUpgradeOrChangePlan={onBackToPlans}
        onProceedWithPlanAndSeats={onProceedWithPlanAndSeats}
      />

      <BillingHistory
        paymentHistory={paymentHistory}
        invoices={invoices}
        isLoading={isLoading}
        historyError={historyError}
        invoicesError={invoicesError}
        onInspectPayment={onInspectPayment}
      />
    </div>
  );
};
