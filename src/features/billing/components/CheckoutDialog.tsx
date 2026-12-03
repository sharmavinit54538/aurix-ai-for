import React from "react";
import { CreditCard, Loader2, Lock, ShieldCheck } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { PricingBreakdown } from "./PricingBreakdown";
import { PaymentStatusBanner } from "./PaymentStatusBanner";
import type {
  AuthoritativeOrderQuote,
  EmployeeCountValidationResult,
  PaymentFlowState,
  PricingBreakdownEstimate,
  VerifiedPaymentSummary,
} from "../types/billingTypes";

export interface CheckoutDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  estimate: PricingBreakdownEstimate;
  validation: EmployeeCountValidationResult;
  paymentState: PaymentFlowState;
  statusTitle: string | null;
  statusMessage: string | null;
  authoritativeQuote: AuthoritativeOrderQuote | null;
  verifiedSummary: VerifiedPaymentSummary | null;
  isCheckingStatus: boolean;
  organizationName?: string;
  billingEmail?: string;
  onProceedToPayment: () => void;
  onCheckPendingStatus: (paymentId: string) => void;
  onDismissStatus: () => void;
  onOpenManageSubscription?: () => void;
}

export const CheckoutDialog: React.FC<CheckoutDialogProps> = ({
  open,
  onOpenChange,
  estimate,
  validation,
  paymentState,
  statusTitle,
  statusMessage,
  authoritativeQuote,
  verifiedSummary,
  isCheckingStatus,
  organizationName,
  billingEmail,
  onProceedToPayment,
  onCheckPendingStatus,
  onDismissStatus,
  onOpenManageSubscription,
}) => {
  const isBusy =
    paymentState === "creating_order" ||
    paymentState === "opening_checkout" ||
    paymentState === "verifying_payment";

  const isVerified = paymentState === "payment_verified" && Boolean(verifiedSummary);
  const isPayDisabled =
    isBusy || !validation.valid || paymentState === "already_subscribed";

  return (
    <Dialog
      open={open}
      modal={paymentState !== "opening_checkout"}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && (paymentState === "creating_order" || paymentState === "verifying_payment")) {
          return;
        }
        onOpenChange(nextOpen);
      }}
    >
      <DialogContent
        data-testid="checkout-dialog"
        className="sm:max-w-md rounded-xl border border-border bg-card text-card-foreground p-5 sm:p-6 gap-4"
      >
        <DialogHeader className="space-y-1 text-left pr-8">
          <DialogTitle className="text-lg font-semibold tracking-tight text-foreground">
            {isVerified ? "Subscription activated" : "Order Summary"}
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            {isVerified
              ? "Your payment has been verified with the OFC360 billing server."
              : `${estimate.planName} · ${estimate.selectedEmployees} employee seats · Monthly billing`}
          </DialogDescription>
        </DialogHeader>

        {/* Organization Details */}
        <div
          data-testid="checkout-organization-details"
          className="rounded-xl border border-border bg-muted/35 px-3.5 py-2.5 text-xs space-y-1.5"
        >
          {organizationName || billingEmail ? (
            <>
              {organizationName && (
                <div className="flex items-center justify-between gap-3">
                  <span className="shrink-0 text-muted-foreground">Organization</span>
                  <span className="min-w-0 truncate font-medium text-foreground text-right">
                    {organizationName}
                  </span>
                </div>
              )}
              {billingEmail && (
                <div className="flex items-center justify-between gap-3">
                  <span className="shrink-0 text-muted-foreground">Billing Account</span>
                  <span className="min-w-0 truncate font-medium text-foreground/85 text-right">
                    {billingEmail}
                  </span>
                </div>
              )}
            </>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <span className="shrink-0 text-muted-foreground">Organization</span>
              <span className="min-w-0 truncate font-medium text-muted-foreground text-right">
                Verified from signed-in account
              </span>
            </div>
          )}
        </div>

        {/* Payment Lifecycle Status / Verification Receipt / Errors */}
        {paymentState !== "loading_plans" && (
          <PaymentStatusBanner
            paymentState={paymentState}
            statusTitle={statusTitle}
            statusMessage={statusMessage}
            verifiedSummary={verifiedSummary}
            isCheckingStatus={isCheckingStatus}
            onRetryCheckout={onProceedToPayment}
            onCheckPendingStatus={onCheckPendingStatus}
            onDismiss={onDismissStatus}
          />
        )}

        {/* Breakdown before verification */}
        {!isVerified && (
          <PricingBreakdown
            estimate={estimate}
            authoritativeQuote={authoritativeQuote}
          />
        )}

        {/* Primary Action Footer */}
        {isVerified ? (
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="h-9"
            >
              Close
            </Button>
            {onOpenManageSubscription && (
              <Button
                type="button"
                onClick={() => {
                  onOpenChange(false);
                  onOpenManageSubscription();
                }}
                className="h-9"
              >
                Manage Subscription & Invoices
              </Button>
            )}
          </div>
        ) : (
          <div className="space-y-3 pt-1">
            <Button
              type="button"
              onClick={onProceedToPayment}
              disabled={isPayDisabled}
              data-testid="proceed-to-payment-btn"
              className="h-10 w-full rounded-lg bg-primary text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              {isBusy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>
                    {paymentState === "creating_order"
                      ? "Creating Secure Order..."
                      : paymentState === "opening_checkout"
                        ? "Opening Razorpay Checkout..."
                        : "Verifying Payment..."}
                  </span>
                </>
              ) : (
                <>
                  <CreditCard className="h-4 w-4" aria-hidden="true" />
                  <span>Proceed to Secure Payment</span>
                </>
              )}
            </Button>

            <div className="flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground">
              <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>Razorpay verified checkout</span>
              <span>·</span>
              <ShieldCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>Backend authoritative taxes & billing</span>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};
