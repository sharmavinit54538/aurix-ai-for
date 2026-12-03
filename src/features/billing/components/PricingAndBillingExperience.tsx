import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Building2,
  FileText,
  Lock,
  Moon,
  Receipt,
  Settings2,
  Sun,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { billingPaymentApi } from "@/services/billingPaymentApi";
import { useAurix } from "@/lib/aurix-store";
import { useTheme } from "@/components/site/ThemeProvider";
import {
  DEFAULT_INCLUDED_EMPLOYEES,
  MAX_SELF_SERVE_EMPLOYEES,
  MIN_EMPLOYEE_COUNT,
  calculatePlanEstimate,
  classifyBillingApiError,
  getFallbackBackendPlanId,
  getSubscriptionSeatLimit,
  hasActiveSubscriptionStatus,
  isAlreadySubscribedToSelection,
  mergeBackendPlansWithOfficialCatalog,
  normalizeVerifyPaymentResponse,
  reconcileOrderWithEstimate,
  validateEmployeeCount,
} from "../utils/pricingCalculator";
import { openRazorpayCheckoutModal } from "../utils/razorpayCheckout";
import { EmployeeCountSelector } from "./EmployeeCountSelector";
import { PricingPlans } from "./PricingPlans";
import { CheckoutDialog } from "./CheckoutDialog";
import { PaymentStatusBanner } from "./PaymentStatusBanner";
import { EnterpriseContactModal } from "./EnterpriseContactModal";
import { ManageSubscriptionView } from "./ManageSubscriptionView";
import { BillingHistory } from "./BillingHistory";
import type {
  AuthoritativeOrderQuote,
  BillingInvoiceRecord,
  MergedPricingPlan,
  OfficialPlanId,
  OrganizationSubscription,
  PaymentFlowState,
  PaymentHistoryRecord,
  SavedPaymentMethod,
  VerifiedPaymentSummary,
} from "../types/billingTypes";

export type BillingExperienceView = "plans" | "manage";

export interface PricingAndBillingExperienceProps {
  mode: "public_pricing" | "workspace_billing";
  view?: BillingExperienceView;
  onViewChange?: (nextView: BillingExperienceView) => void;
  showThemeToggle?: boolean;
  onBack?: () => void;
  backLabel?: string;
  onOpenManageSubscription?: () => void;
  initialPlanId?: OfficialPlanId;
  initialEmployeeCount?: number;
}

export const PricingAndBillingExperience: React.FC<
  PricingAndBillingExperienceProps
> = ({
  mode,
  view: controlledView,
  onViewChange,
  showThemeToggle = false,
  onBack,
  backLabel = "Back",
  onOpenManageSubscription,
  initialPlanId = "business_hr",
  initialEmployeeCount = DEFAULT_INCLUDED_EMPLOYEES,
}) => {
  const { user: currentUser, company: currentCompany } = useAurix();
  const { theme, toggle: toggleTheme } = useTheme();

  // View mode ("plans" main Upgrade Plan screen vs "manage" Manage Subscription view)
  const [internalView, setInternalView] =
    useState<BillingExperienceView>("plans");
  const activeView = controlledView ?? internalView;

  const setActiveView = useCallback(
    (nextView: BillingExperienceView) => {
      if (controlledView === undefined) {
        setInternalView(nextView);
      }
      onViewChange?.(nextView);
    },
    [controlledView, onViewChange]
  );

  // Plan catalog state
  const [mergedPlans, setMergedPlans] = useState<MergedPricingPlan[]>(() =>
    mergeBackendPlansWithOfficialCatalog([]).plans
  );
  const [isLoadingPlans, setIsLoadingPlans] = useState<boolean>(true);
  const [plansError, setPlansError] = useState<string | null>(null);

  // Calculator & Plan Selection State
  const [selectedPlanId, setSelectedPlanId] =
    useState<OfficialPlanId>(initialPlanId);
  const [rawEmployeeInput, setRawEmployeeInput] = useState<string>(
    String(initialEmployeeCount)
  );

  // Checkout Dialog, Billing Dialogs & Enterprise Contact Modal
  const [isCheckoutDialogOpen, setIsCheckoutDialogOpen] =
    useState<boolean>(false);
  const [isEnterpriseModalOpen, setIsEnterpriseModalOpen] =
    useState<boolean>(false);
  const [isPaymentHistoryOpen, setIsPaymentHistoryOpen] =
    useState<boolean>(false);
  const [isGstInvoicesOpen, setIsGstInvoicesOpen] = useState<boolean>(false);

  // Payment Flow State Machine
  const [paymentState, setPaymentState] =
    useState<PaymentFlowState>("loading_plans");
  const [statusTitle, setStatusTitle] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [authoritativeQuote, setAuthoritativeQuote] =
    useState<AuthoritativeOrderQuote | null>(null);
  const [verifiedSummary, setVerifiedSummary] =
    useState<VerifiedPaymentSummary | null>(null);
  const [isCheckingPendingStatus, setIsCheckingPendingStatus] =
    useState<boolean>(false);

  // Organization Subscription & Billing History State (for Manage Subscription view)
  const [subscription, setSubscription] =
    useState<OrganizationSubscription | null>(null);
  const [paymentMethods, setPaymentMethods] = useState<SavedPaymentMethod[]>([]);
  const [paymentHistory, setPaymentHistory] = useState<PaymentHistoryRecord[]>(
    []
  );
  const [invoices, setInvoices] = useState<BillingInvoiceRecord[]>([]);
  const [isLoadingBillingData, setIsLoadingBillingData] =
    useState<boolean>(false);
  const [subscriptionError, setSubscriptionError] = useState<string | null>(
    null
  );
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [invoicesError, setInvoicesError] = useState<string | null>(null);

  const checkoutLockRef = useRef<boolean>(false);

  const validation = useMemo(
    () => validateEmployeeCount(rawEmployeeInput),
    [rawEmployeeInput]
  );

  const effectiveEmployees = validation.valid
    ? validation.employeeCount
    : DEFAULT_INCLUDED_EMPLOYEES;

  const estimate = useMemo(
    () => calculatePlanEstimate(selectedPlanId, effectiveEmployees),
    [selectedPlanId, effectiveEmployees]
  );

  const selectedPlan = useMemo(
    () =>
      mergedPlans.find((p) => p.id === selectedPlanId) ?? mergedPlans[1],
    [mergedPlans, selectedPlanId]
  );

  // Fetch backend plans from `GET /api/v1/payments/plans`
  const fetchBackendPlans = useCallback(async () => {
    setIsLoadingPlans(true);
    setPlansError(null);
    setPaymentState((prev) =>
      prev === "payment_verified" || prev === "payment_pending"
        ? prev
        : "loading_plans"
    );

    try {
      const backendPlans = await billingPaymentApi.getPlans();
      const merged = mergeBackendPlansWithOfficialCatalog(backendPlans);
      setMergedPlans(merged.plans);
      setPaymentState((prev) =>
        prev === "loading_plans" ? "pricing_loaded" : prev
      );
    } catch (err) {
      const classified = classifyBillingApiError(err);
      setMergedPlans(mergeBackendPlansWithOfficialCatalog([]).plans);
      if (classified.statusCode && classified.statusCode >= 500) {
        setPlansError(classified.message);
      } else {
        setPlansError(null);
      }
      setPaymentState((prev) =>
        prev === "loading_plans" ? "pricing_loaded" : prev
      );
    } finally {
      setIsLoadingPlans(false);
    }
  }, []);

  // Fetch organization subscription, payment history, and invoices
  const fetchWorkspaceBillingData = useCallback(async () => {
    setIsLoadingBillingData(true);
    setSubscriptionError(null);
    setHistoryError(null);
    setInvoicesError(null);

    const [subRes, methodsRes, historyRes, invoicesRes] =
      await Promise.allSettled([
        billingPaymentApi.getSubscription(),
        billingPaymentApi.getPaymentMethods(),
        billingPaymentApi.getPaymentHistory(),
        billingPaymentApi.getInvoices(),
      ]);

    if (subRes.status === "fulfilled") {
      setSubscription(subRes.value);
    } else {
      try {
        const settingsSub = await billingPaymentApi.getBillingSettings();
        setSubscription(settingsSub);
      } catch (fallbackErr) {
        const classified = classifyBillingApiError(subRes.reason || fallbackErr);
        setSubscriptionError(classified.message);
      }
    }

    if (methodsRes.status === "fulfilled") {
      setPaymentMethods(methodsRes.value);
    }

    if (historyRes.status === "fulfilled") {
      setPaymentHistory(historyRes.value);
    } else {
      const classified = classifyBillingApiError(historyRes.reason);
      setHistoryError(classified.message);
    }

    if (invoicesRes.status === "fulfilled") {
      setInvoices(invoicesRes.value);
    } else {
      const classified = classifyBillingApiError(invoicesRes.reason);
      setInvoicesError(classified.message);
    }

    setIsLoadingBillingData(false);
  }, []);

  useEffect(() => {
    void fetchBackendPlans();
    if (mode === "workspace_billing" || currentUser) {
      void fetchWorkspaceBillingData();
    }
  }, [fetchBackendPlans, fetchWorkspaceBillingData, mode, currentUser]);

  const clearTransientOrderQuote = useCallback(() => {
    setAuthoritativeQuote(null);
    setVerifiedSummary(null);
    setPaymentState((prev) => {
      if (prev === "loading_plans") return prev;
      return "pricing_loaded";
    });
    setStatusTitle(null);
    setStatusMessage(null);
  }, []);

  const handleEmployeeInputChange = (nextRaw: string) => {
    setRawEmployeeInput(nextRaw);
    setAuthoritativeQuote(null);
    const check = validateEmployeeCount(nextRaw);
    if (!check.valid) {
      setPaymentState("validation_error");
      setStatusTitle("Invalid Employee Count");
      setStatusMessage(check.error);
    } else if (paymentState === "validation_error") {
      setPaymentState("pricing_loaded");
      setStatusTitle(null);
      setStatusMessage(null);
    }
  };

  const handleEmployeeStepChange = (delta: number) => {
    const base = validation.valid
      ? validation.employeeCount
      : DEFAULT_INCLUDED_EMPLOYEES;
    const next = Math.min(
      MAX_SELF_SERVE_EMPLOYEES,
      Math.max(DEFAULT_INCLUDED_EMPLOYEES, base + delta)
    );
    handleEmployeeInputChange(String(next));
  };

  const handleSelectPlan = (planId: OfficialPlanId) => {
    if (planId === "enterprise") {
      setIsEnterpriseModalOpen(true);
      return;
    }

    if (!validation.valid) {
      setPaymentState("validation_error");
      setStatusTitle("Invalid Employee Count");
      setStatusMessage(
        validation.error || "Please enter a valid employee count before checkout."
      );
      return;
    }

    setSelectedPlanId(planId);
    clearTransientOrderQuote();
    setIsCheckoutDialogOpen(true);
  };

  const handleProceedWithPlanAndSeatsFromManage = (
    planId: OfficialPlanId,
    targetSeats: number
  ) => {
    setSelectedPlanId(planId);
    setRawEmployeeInput(
      String(Math.max(MIN_EMPLOYEE_COUNT, Math.round(targetSeats)))
    );
    clearTransientOrderQuote();
    setIsCheckoutDialogOpen(true);
  };

  const handleCheckPendingPaymentStatus = async (paymentId: string) => {
    if (!paymentId || isCheckingPendingStatus) return;
    setIsCheckingPendingStatus(true);
    try {
      const details = await billingPaymentApi.getPaymentDetails(paymentId);
      const summary = normalizeVerifyPaymentResponse(
        details,
        selectedPlan.name,
        effectiveEmployees,
        verifiedSummary?.orderId || authoritativeQuote?.orderId || "",
        paymentId
      );
      setVerifiedSummary(summary);
      if (summary.status === "verified") {
        setPaymentState("payment_verified");
        setStatusTitle("Payment Verified");
        setStatusMessage(summary.message);
        void fetchWorkspaceBillingData();
      } else if (summary.status === "failed") {
        setPaymentState("payment_failed");
        setStatusTitle("Payment Failed");
        setStatusMessage(summary.message);
      } else {
        setPaymentState("payment_pending");
        setStatusTitle("Payment Still Pending");
        setStatusMessage(summary.message);
      }
    } catch (err) {
      const classified = classifyBillingApiError(err);
      setStatusTitle(classified.title);
      setStatusMessage(classified.message);
    } finally {
      setIsCheckingPendingStatus(false);
    }
  };

  const handleProceedToPayment = async () => {
    if (checkoutLockRef.current) return;

    if (selectedPlanId === "enterprise") {
      setIsCheckoutDialogOpen(false);
      setIsEnterpriseModalOpen(true);
      return;
    }

    if (!validation.valid) {
      setPaymentState("validation_error");
      setStatusTitle("Invalid Employee Count");
      setStatusMessage(
        validation.error || "Please enter a valid employee count before checkout."
      );
      return;
    }

    if (
      isAlreadySubscribedToSelection(
        subscription,
        selectedPlanId,
        validation.employeeCount
      )
    ) {
      setPaymentState("already_subscribed");
      setStatusTitle("Already Subscribed");
      setStatusMessage(
        `Your organization already has an active ${selectedPlan.name} subscription for ${validation.employeeCount} employees.`
      );
      return;
    }

    checkoutLockRef.current = true;
    setVerifiedSummary(null);
    setPaymentState("creating_order");
    setStatusTitle("Creating Payment Order");
    setStatusMessage(
      `Requesting authoritative order for ${selectedPlan.name} (${validation.employeeCount} employees)...`
    );

    const idempotencyKey = `ofc360_${selectedPlanId}_${validation.employeeCount}_${Date.now()}`;
    const planBackendIdentifier =
      selectedPlan.backendPlanId || getFallbackBackendPlanId(selectedPlan.id);

    try {
      const rawOrder = await billingPaymentApi.createOrder(
        {
          plan_id: planBackendIdentifier,
          plan_code: selectedPlan.id,
          plan_name: selectedPlan.name,
          employee_count: validation.employeeCount,
          employees: validation.employeeCount,
          billing_cycle: "monthly",
          ...(currentCompany?.id ? { organization_id: currentCompany.id } : {}),
        },
        idempotencyKey
      );

      const envKeyId =
        typeof import.meta !== "undefined" && import.meta.env
          ? (import.meta.env.VITE_RAZORPAY_KEY_ID as string | undefined)
          : undefined;

      const quote = reconcileOrderWithEstimate(rawOrder, estimate, envKeyId);
      setAuthoritativeQuote(quote);

      if (!quote.orderId) {
        setPaymentState("backend_unavailable");
        setStatusTitle("Invalid Order Response");
        setStatusMessage(
          "Backend order creation succeeded but did not return a valid Razorpay order ID."
        );
        checkoutLockRef.current = false;
        return;
      }

      if (!quote.razorpayKeyId) {
        setPaymentState("backend_unavailable");
        setStatusTitle("Missing Gateway Configuration");
        setStatusMessage(
          "Backend order response did not include a Razorpay key ID and VITE_RAZORPAY_KEY_ID is not configured."
        );
        checkoutLockRef.current = false;
        return;
      }

      setPaymentState("opening_checkout");
      setStatusTitle("Opening Razorpay Checkout");
      setStatusMessage(
        "Complete payment authorization in the Razorpay Checkout window."
      );

      await openRazorpayCheckoutModal({
        razorpayKeyId: quote.razorpayKeyId,
        orderId: quote.orderId,
        amountInSubunits: quote.amountInSubunits,
        currency: quote.currency,
        planName: quote.confirmedPlanName,
        employeeCount: quote.confirmedEmployeeCount,
        organizationName:
          currentCompany?.name ||
          currentUser?.company_name ||
          currentUser?.companyName,
        prefill: {
          name: currentUser?.fullName,
          email: currentUser?.email,
          contact: currentUser?.phone,
        },
        onCancelled: () => {
          checkoutLockRef.current = false;
          setPaymentState("payment_cancelled");
          setStatusTitle("Payment Cancelled");
          setStatusMessage(
            "You dismissed the Razorpay checkout modal before completing payment. Your subscription was not changed."
          );
        },
        onFailed: (failReason) => {
          checkoutLockRef.current = false;
          setPaymentState("payment_failed");
          setStatusTitle("Payment Authorization Failed");
          setStatusMessage(failReason);
        },
        onSuccessCallback: async (rzpPayload) => {
          setPaymentState("verifying_payment");
          setStatusTitle("Verifying Payment with Server");
          setStatusMessage(
            "Validating cryptographic Razorpay signature with the billing server..."
          );

          try {
            const verifyResponse = await billingPaymentApi.verifyPayment({
              razorpay_order_id: rzpPayload.razorpay_order_id,
              razorpay_payment_id: rzpPayload.razorpay_payment_id,
              razorpay_signature: rzpPayload.razorpay_signature,
              order_id: rzpPayload.razorpay_order_id,
              payment_id: rzpPayload.razorpay_payment_id,
              signature: rzpPayload.razorpay_signature,
              plan_id: planBackendIdentifier,
              plan_code: selectedPlan.id,
              employee_count: quote.confirmedEmployeeCount,
            });

            const summary = normalizeVerifyPaymentResponse(
              verifyResponse,
              quote.confirmedPlanName,
              quote.confirmedEmployeeCount,
              rzpPayload.razorpay_order_id,
              rzpPayload.razorpay_payment_id
            );

            setVerifiedSummary(summary);

            if (summary.status === "verified") {
              setPaymentState("payment_verified");
              setStatusTitle("Payment Verified");
              setStatusMessage(summary.message);
              void fetchWorkspaceBillingData();
            } else if (summary.status === "pending") {
              setPaymentState("payment_pending");
              setStatusTitle("Payment Verification Pending");
              setStatusMessage(summary.message);
            } else {
              setPaymentState("payment_failed");
              setStatusTitle("Payment Verification Failed");
              setStatusMessage(summary.message);
            }
          } catch (verifyErr) {
            try {
              const paymentCheck = await billingPaymentApi.getPaymentDetails(
                rzpPayload.razorpay_payment_id
              );
              const fallbackSummary = normalizeVerifyPaymentResponse(
                paymentCheck,
                quote.confirmedPlanName,
                quote.confirmedEmployeeCount,
                rzpPayload.razorpay_order_id,
                rzpPayload.razorpay_payment_id
              );
              setVerifiedSummary(fallbackSummary);
              if (fallbackSummary.status === "verified") {
                setPaymentState("payment_verified");
                setStatusTitle("Payment Verified");
                setStatusMessage(fallbackSummary.message);
                void fetchWorkspaceBillingData();
              } else if (fallbackSummary.status === "pending") {
                setPaymentState("payment_pending");
                setStatusTitle("Payment Verification Pending");
                setStatusMessage(fallbackSummary.message);
              } else {
                setPaymentState("payment_failed");
                setStatusTitle("Payment Verification Failed");
                setStatusMessage(fallbackSummary.message);
              }
            } catch {
              const classified = classifyBillingApiError(verifyErr);
              setPaymentState("payment_failed");
              setStatusTitle("Verification Failed on Server");
              setStatusMessage(
                `${classified.message} (Reference Payment ID: ${rzpPayload.razorpay_payment_id})`
              );
            }
          } finally {
            checkoutLockRef.current = false;
          }
        },
      });
    } catch (orderErr) {
      checkoutLockRef.current = false;
      const classified = classifyBillingApiError(orderErr);
      setPaymentState(classified.state);
      setStatusTitle(classified.title);
      setStatusMessage(classified.message);
    }
  };

  const organizationDisplayName =
    currentCompany?.name ||
    currentUser?.company_name ||
    currentUser?.companyName ||
    undefined;

  const handleDefaultBack = () => {
    if (onBack) {
      onBack();
      return;
    }
    if (typeof window !== "undefined" && window.history.length > 1) {
      window.history.back();
    }
  };

  const handleManageLinkClick = () => {
    if (onOpenManageSubscription) {
      onOpenManageSubscription();
      return;
    }
    setActiveView("manage");
  };

  const dismissBanner = () => {
    setPaymentState("pricing_loaded");
    setStatusTitle(null);
    setStatusMessage(null);
  };

  const hasTransientPageAlert =
    !isCheckoutDialogOpen &&
    paymentState !== "loading_plans" &&
    paymentState !== "pricing_loaded" &&
    paymentState !== "validation_error";

  return (
    <div data-testid="ofc360-pricing-billing-experience">
      {activeView === "manage" ? (
        <ManageSubscriptionView
          organizationName={organizationDisplayName}
          subscription={subscription}
          paymentMethods={paymentMethods}
          paymentHistory={paymentHistory}
          invoices={invoices}
          isLoading={isLoadingBillingData}
          subscriptionError={subscriptionError}
          historyError={historyError}
          invoicesError={invoicesError}
          paymentState={paymentState}
          statusTitle={statusTitle}
          statusMessage={statusMessage}
          verifiedSummary={verifiedSummary}
          isCheckingPendingStatus={isCheckingPendingStatus}
          onBackToPlans={() => setActiveView("plans")}
          onRefresh={() => void fetchWorkspaceBillingData()}
          onProceedWithPlanAndSeats={handleProceedWithPlanAndSeatsFromManage}
          onInspectPayment={handleCheckPendingPaymentStatus}
          onRetryCheckout={handleProceedToPayment}
          onDismissStatus={dismissBanner}
        />
      ) : (
        <div className="space-y-8">
          {/* 1. Small Back Navigation (+ non-overlapping theme toggle on public view) */}
          <div className="flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={handleDefaultBack}
              data-testid="pricing-back-button"
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{backLabel}</span>
            </button>

            {showThemeToggle && (
              <button
                type="button"
                onClick={toggleTheme}
                aria-label="Toggle theme"
                data-testid="pricing-theme-toggle"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground transition-colors hover:bg-accent hover:text-foreground cursor-pointer"
              >
                {theme === "dark" ? (
                  <Sun className="h-4 w-4" />
                ) : (
                  <Moon className="h-4 w-4" />
                )}
              </button>
            )}
          </div>

          {/* 2 & 3. Center-Aligned Heading & Short Subtitle */}
          <header className="mx-auto max-w-2xl text-center space-y-2">
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-foreground">
              Upgrade your plan
            </h1>
            <p className="text-sm text-muted-foreground">
              Choose the right plan for your organization's workforce.
            </p>
          </header>

          {/* Compact Current Subscription Status Pill (only when real backend subscription exists) */}
          {(() => {
            const subPlanLabel = String(
              subscription?.plan_name ||
                subscription?.plan ||
                subscription?.plan_code ||
                subscription?.plan_id ||
                ""
            ).trim();
            const subStatusRaw = String(
              subscription?.status ||
                subscription?.access_status ||
                subscription?.payment_status ||
                ""
            ).trim();
            const hasRealSub =
              Boolean(subscription) &&
              Boolean(subPlanLabel) &&
              subStatusRaw.toLowerCase() !== "none" &&
              subStatusRaw.toLowerCase() !== "";

            if (!hasRealSub) return null;

            const isSubActive = hasActiveSubscriptionStatus(subscription);
            const seatLimit = getSubscriptionSeatLimit(subscription);
            const nextBilling =
              subscription?.next_billing_date ||
              subscription?.nextBillingDate ||
              subscription?.current_period_end ||
              null;

            return (
              <div className="flex justify-center">
                <div
                  data-testid="active-subscription-strip"
                  className="inline-flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 rounded-full border border-border bg-card px-4 py-1.5 text-xs text-muted-foreground"
                >
                  <span className="font-medium text-foreground capitalize">
                    {subPlanLabel}
                  </span>
                  <span
                    className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ${
                      isSubActive
                        ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                        : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {subStatusRaw}
                  </span>
                  {seatLimit !== null && (
                    <span className="tabular-nums">{seatLimit} seats</span>
                  )}
                  {nextBilling && (
                    <span className="tabular-nums">
                      Next billing: {nextBilling}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={handleManageLinkClick}
                    className="font-medium text-primary hover:underline cursor-pointer"
                  >
                    Manage Subscription
                  </button>
                </div>
              </div>
            );
          })()}

          {/* Ephemeral payment notification if checkout modal was closed mid-flow */}
          {hasTransientPageAlert && (
            <div className="mx-auto max-w-2xl">
              <PaymentStatusBanner
                paymentState={paymentState}
                statusTitle={statusTitle}
                statusMessage={statusMessage}
                verifiedSummary={verifiedSummary}
                isCheckingStatus={isCheckingPendingStatus}
                onRetryCheckout={() => {
                  setIsCheckoutDialogOpen(true);
                  void handleProceedToPayment();
                }}
                onCheckPendingStatus={handleCheckPendingPaymentStatus}
                onDismiss={dismissBanner}
              />
            </div>
          )}

          {/* 4. Compact Employee Seat Selector */}
          <EmployeeCountSelector
            rawEmployeeInput={rawEmployeeInput}
            validation={validation}
            onInputChange={handleEmployeeInputChange}
            onStepChange={handleEmployeeStepChange}
            disabled={
              paymentState === "creating_order" ||
              paymentState === "opening_checkout" ||
              paymentState === "verifying_payment"
            }
          />

          {/* 5. Three Equally Sized Pricing Cards */}
          <PricingPlans
            plans={mergedPlans}
            employeeCount={effectiveEmployees}
            isEmployeeCountValid={validation.valid}
            currentSubscription={subscription}
            isLoadingPlans={isLoadingPlans}
            plansError={plansError}
            disabled={
              paymentState === "creating_order" ||
              paymentState === "opening_checkout" ||
              paymentState === "verifying_payment"
            }
            onSelectPlan={handleSelectPlan}
            onManageSubscription={handleManageLinkClick}
            onContactEnterpriseSales={() => setIsEnterpriseModalOpen(true)}
            onRetryPlans={fetchBackendPlans}
          />

          {/* 6. Compact Billing Management Links */}
          <footer className="space-y-3 border-t border-border/70 pt-5 text-center">
            <nav
              aria-label="Billing management"
              data-testid="billing-management-nav"
              className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs"
            >
              {(mode === "workspace_billing" || Boolean(currentUser)) && (
                <>
                  <button
                    type="button"
                    onClick={handleManageLinkClick}
                    data-testid="manage-subscription-link"
                    className="inline-flex items-center gap-1.5 font-medium text-foreground/85 hover:text-primary transition-colors cursor-pointer"
                  >
                    <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Manage Subscription</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsPaymentHistoryOpen(true)}
                    data-testid="open-payment-history-link"
                    className="inline-flex items-center gap-1.5 font-medium text-foreground/85 hover:text-primary transition-colors cursor-pointer"
                  >
                    <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Payment History</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsGstInvoicesOpen(true)}
                    data-testid="open-gst-invoices-link"
                    className="inline-flex items-center gap-1.5 font-medium text-foreground/85 hover:text-primary transition-colors cursor-pointer"
                  >
                    <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Download GST Invoices</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => setIsEnterpriseModalOpen(true)}
                data-testid="open-contact-sales-link"
                className="inline-flex items-center gap-1.5 font-medium text-foreground/85 hover:text-primary transition-colors cursor-pointer"
              >
                <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Contact Sales</span>
              </button>
            </nav>

            <p className="inline-flex flex-wrap items-center justify-center gap-1.5 text-[11px] text-muted-foreground">
              <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>Secured by Razorpay · Applicable GST calculated at checkout</span>
            </p>
          </footer>
        </div>
      )}

      {/* Payment History Dialog */}
      <Dialog open={isPaymentHistoryOpen} onOpenChange={setIsPaymentHistoryOpen}>
        <DialogContent
          data-testid="payment-history-dialog"
          className="sm:max-w-2xl rounded-2xl border border-border bg-card text-card-foreground p-5 sm:p-6"
        >
          <DialogHeader className="space-y-1 text-left pr-8">
            <DialogTitle className="text-lg font-semibold text-foreground">
              Payment History
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Transaction history and payment verification status from the OFC360 billing server.
            </DialogDescription>
          </DialogHeader>
          <BillingHistory
            viewSection="payments"
            paymentHistory={paymentHistory}
            invoices={invoices}
            isLoading={isLoadingBillingData}
            historyError={historyError}
            invoicesError={invoicesError}
            onInspectPayment={(paymentId) => {
              setIsPaymentHistoryOpen(false);
              void handleCheckPendingPaymentStatus(paymentId);
            }}
          />
        </DialogContent>
      </Dialog>

      {/* Download GST Invoices Dialog */}
      <Dialog open={isGstInvoicesOpen} onOpenChange={setIsGstInvoicesOpen}>
        <DialogContent
          data-testid="gst-invoices-dialog"
          className="sm:max-w-2xl rounded-2xl border border-border bg-card text-card-foreground p-5 sm:p-6"
        >
          <DialogHeader className="space-y-1 text-left pr-8">
            <DialogTitle className="text-lg font-semibold text-foreground">
              GST & Subscription Invoices
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Download issued GST invoices for verified subscription payments.
            </DialogDescription>
          </DialogHeader>
          <BillingHistory
            viewSection="invoices"
            paymentHistory={paymentHistory}
            invoices={invoices}
            isLoading={isLoadingBillingData}
            historyError={historyError}
            invoicesError={invoicesError}
          />
        </DialogContent>
      </Dialog>

      {/* Compact Checkout Dialog (replaces permanent 4th checkout summary column) */}
      <CheckoutDialog
        open={isCheckoutDialogOpen}
        onOpenChange={setIsCheckoutDialogOpen}
        estimate={estimate}
        validation={validation}
        paymentState={paymentState}
        statusTitle={statusTitle}
        statusMessage={statusMessage}
        authoritativeQuote={authoritativeQuote}
        verifiedSummary={verifiedSummary}
        isCheckingStatus={isCheckingPendingStatus}
        organizationName={organizationDisplayName}
        billingEmail={currentUser?.email}
        onProceedToPayment={handleProceedToPayment}
        onCheckPendingStatus={handleCheckPendingPaymentStatus}
        onDismissStatus={dismissBanner}
        onOpenManageSubscription={handleManageLinkClick}
      />

      {/* Enterprise Sales Enquiry Modal */}
      <EnterpriseContactModal
        isOpen={isEnterpriseModalOpen}
        initialEmployeeCount={effectiveEmployees}
        initialCompanyName={organizationDisplayName || ""}
        initialContactName={currentUser?.fullName || ""}
        initialEmail={currentUser?.email || ""}
        onClose={() => setIsEnterpriseModalOpen(false)}
      />
    </div>
  );
};
