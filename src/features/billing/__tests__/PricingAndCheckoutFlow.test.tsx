import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { PricingAndBillingExperience } from "../components/PricingAndBillingExperience";
import { billingPaymentApi } from "@/services/billingPaymentApi";
import { aurix } from "@/lib/aurix-store";
import {
  setRazorpaySdkLoaderForTests,
  type RazorpayOptions,
} from "../utils/razorpayCheckout";

vi.mock("@/services/billingPaymentApi", () => ({
  billingPaymentApi: {
    getPlans: vi.fn(),
    createOrder: vi.fn(),
    verifyPayment: vi.fn(),
    getPaymentDetails: vi.fn(),
    getPaymentHistory: vi.fn(),
    getSubscription: vi.fn(),
    getBillingSettings: vi.fn(),
    updateBillingSettings: vi.fn(),
    getInvoices: vi.fn(),
    getPaymentMethods: vi.fn(),
  },
}));

const mockedApi = vi.mocked(billingPaymentApi);

describe("OFC360 Redesigned Pricing, Checkout Dialog & Manage Subscription Flow (Vitest)", () => {
  let lastRazorpayOptions: RazorpayOptions | null = null;

  beforeEach(() => {
    vi.clearAllMocks();
    lastRazorpayOptions = null;
    aurix.reset();

    mockedApi.getPlans.mockResolvedValue([
      {
        id: "plan_starter_hr",
        code: "starter_hr",
        name: "Starter HR",
        features: ["Employee Directory", "Attendance & Leave", "Self-Service Portal"],
      },
      {
        id: "plan_business_hr",
        code: "business_hr",
        name: "Business HR",
        features: [
          "Full Payroll & Statutory Compliance",
          "Multi-stage Approval Workflows",
          "Biometric & Shift Roster Sync",
        ],
      },
      {
        id: "plan_enterprise",
        code: "enterprise",
        name: "Enterprise",
        features: [
          "Multi-entity HR & Payroll",
          "Custom SLA & Dedicated Support",
          "Custom SSO & API Limits",
        ],
      },
    ]);

    mockedApi.getSubscription.mockResolvedValue(null);
    mockedApi.getPaymentMethods.mockResolvedValue([]);
    mockedApi.getPaymentHistory.mockResolvedValue([]);
    mockedApi.getInvoices.mockResolvedValue([]);

    setRazorpaySdkLoaderForTests(async () => true);

    class MockRazorpay {
      options: RazorpayOptions;
      constructor(opts: RazorpayOptions) {
        this.options = opts;
        lastRazorpayOptions = opts;
      }
      on() {
        // event registration mock
      }
      open() {
        // modal open mock
      }
    }

    window.Razorpay = MockRazorpay as unknown as typeof window.Razorpay;
  });

  afterEach(() => {
    setRazorpaySdkLoaderForTests(null);
    delete window.Razorpay;
    aurix.reset();
  });

  it("renders clean Upgrade your plan layout without permanent checkout column or heavy billing sections", async () => {
    render(<PricingAndBillingExperience mode="workspace_billing" />);

    await waitFor(() => {
      expect(mockedApi.getPlans).toHaveBeenCalledTimes(1);
    });

    // Main screen elements
    expect(screen.getByTestId("pricing-back-button")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Upgrade your plan" })).toBeInTheDocument();
    expect(
      screen.getByText("Choose the right plan for your organization's workforce.")
    ).toBeInTheDocument();
    expect(screen.getByTestId("employee-seat-selector")).toBeInTheDocument();
    expect(screen.getByTestId("billing-management-nav")).toBeInTheDocument();
    expect(screen.getByTestId("manage-subscription-link")).toBeInTheDocument();
    expect(screen.getByTestId("open-payment-history-link")).toBeInTheDocument();
    expect(screen.getByTestId("open-gst-invoices-link")).toBeInTheDocument();
    expect(screen.getByTestId("open-contact-sales-link")).toBeInTheDocument();

    // No fake active subscription strip when subscription is null
    expect(screen.queryByTestId("active-subscription-strip")).not.toBeInTheDocument();

    // Heavy dashboard sections & permanent checkout summary must NOT appear on main screen
    expect(screen.queryByTestId("checkout-dialog")).not.toBeInTheDocument();
    expect(screen.queryByTestId("subscription-overview-section")).not.toBeInTheDocument();
    expect(screen.queryByTestId("payment-history-section")).not.toBeInTheDocument();
    expect(screen.queryByTestId("billing-invoices-section")).not.toBeInTheDocument();

    // Verify Plan 1: Starter HR
    expect(screen.getByTestId("plan-calculated-total-starter_hr")).toHaveTextContent("₹2,499");
    expect(screen.getByTestId("plan-included-employees-starter_hr")).toHaveTextContent("50 employees included");
    expect(screen.getByTestId("plan-rate-note-starter_hr")).toHaveTextContent("50 employees included");
    expect(screen.getByTestId("plan-cta-starter_hr")).toHaveTextContent("Get Started");
    expect(screen.getByTestId("plan-features-list-starter_hr")).toHaveTextContent("Employee Directory");

    // Verify Plan 2: Business HR ("Most Popular")
    expect(screen.getByTestId("plan-badge-business_hr")).toHaveTextContent("Most Popular");
    expect(screen.getByTestId("plan-calculated-total-business_hr")).toHaveTextContent("₹4,999");
    expect(screen.getByTestId("plan-cta-business_hr")).toHaveTextContent("Upgrade to Business");
    expect(screen.getByTestId("plan-features-list-business_hr")).toHaveTextContent("Full Payroll");

    // Verify Plan 3: Enterprise
    expect(screen.getByTestId("plan-base-price-enterprise")).toHaveTextContent("₹9,999+");
    expect(screen.getByTestId("plan-included-employees-enterprise")).toHaveTextContent("Custom employee limits");
    expect(screen.getByTestId("plan-rate-note-enterprise")).toHaveTextContent("Custom contract");
    expect(screen.getByTestId("plan-cta-enterprise")).toHaveTextContent("Contact Sales");
  });

  it("updates card pricing immediately via compact seat selector and direct input", async () => {
    render(<PricingAndBillingExperience mode="public_pricing" />);
    await waitFor(() => expect(mockedApi.getPlans).toHaveBeenCalled());

    const input = screen.getByTestId("employee-count-input") as HTMLInputElement;
    const decBtn = screen.getByTestId("employee-count-decrement");
    const incBtn = screen.getByTestId("employee-count-increment");

    expect(input.value).toBe("50");
    expect(decBtn).toBeDisabled();

    // Increment by 1 -> 51 seats: Starter ₹2,538, Business ₹5,068
    fireEvent.click(incBtn);
    expect(input.value).toBe("51");
    expect(decBtn).not.toBeDisabled();
    expect(screen.getByTestId("plan-calculated-total-starter_hr")).toHaveTextContent("₹2,538");
    expect(screen.getByTestId("plan-calculated-total-business_hr")).toHaveTextContent("₹5,068");

    // Direct input -> 80 seats: Starter ₹3,669, Business ₹7,069
    fireEvent.change(input, { target: { value: "80" } });
    expect(screen.getByTestId("plan-calculated-total-starter_hr")).toHaveTextContent("₹3,669");
    expect(screen.getByTestId("plan-calculated-total-business_hr")).toHaveTextContent("₹7,069");

    // Decrement back by 1 -> 79 seats
    fireEvent.click(decBtn);
    expect(input.value).toBe("79");
  });

  it("handles fewer than 50 employees and invalid employee inputs cleanly", async () => {
    render(<PricingAndBillingExperience mode="public_pricing" />);
    await waitFor(() => expect(mockedApi.getPlans).toHaveBeenCalled());
    const input = screen.getByTestId("employee-count-input");

    // Fewer than 50 employees (30) -> base price, no extra charges, note shown
    fireEvent.change(input, { target: { value: "30" } });
    expect(screen.getByTestId("employee-count-min-note")).toBeInTheDocument();
    expect(screen.getByTestId("plan-calculated-total-business_hr")).toHaveTextContent("₹4,999");

    // Invalid: 0, decimal, negative, > 100,000
    fireEvent.change(input, { target: { value: "0" } });
    expect(screen.getByTestId("employee-count-error")).toBeInTheDocument();
    expect(screen.getByTestId("plan-cta-business_hr")).toBeDisabled();

    fireEvent.change(input, { target: { value: "55.5" } });
    expect(screen.getByTestId("employee-count-error")).toHaveTextContent(/whole number/i);

    fireEvent.change(input, { target: { value: "-10" } });
    expect(screen.getByTestId("employee-count-error")).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "150000" } });
    expect(screen.getByTestId("employee-count-error")).toHaveTextContent(/Enterprise Sales/i);
  });

  it("handles failed GET /api/v1/payments/plans gracefully", async () => {
    mockedApi.getPlans.mockRejectedValueOnce({
      response: { status: 500, data: { message: "Plan catalog temporarily offline" } },
    });

    render(<PricingAndBillingExperience mode="public_pricing" />);

    await waitFor(() => {
      expect(screen.getByTestId("plans-api-warning")).toBeInTheDocument();
    });
    expect(screen.getByTestId("plan-calculated-total-starter_hr")).toHaveTextContent("₹2,499");
    expect(screen.getByTestId("plan-calculated-total-business_hr")).toHaveTextContent("₹4,999");
  });

  it("opens Checkout Dialog on plan click with organization, seats, charges, GST, and completes Razorpay verification", async () => {
    aurix.set({
      user: {
        id: "u1",
        fullName: "Aarav Sharma",
        email: "aarav@acme.in",
        phone: "+919876543210",
        role: "hr_admin",
        companyId: "c1",
        companyName: "Acme India Pvt Ltd",
        emailVerified: true,
        onboardingComplete: true,
        createdAt: "2026-01-01",
      },
      company: {
        id: "c1",
        name: "Acme India Pvt Ltd",
      },
    });

    mockedApi.createOrder.mockResolvedValueOnce({
      order_id: "order_live_80",
      key_id: "rzp_live_key",
      amount: 834142,
      subtotal: 7069,
      tax_amount: 1272.42,
      total_amount: 8341.42,
      currency: "INR",
      plan_name: "Business HR",
      employee_count: 80,
    });

    mockedApi.verifyPayment.mockResolvedValueOnce({
      verified: true,
      status: "verified",
      order_id: "order_live_80",
      payment_id: "pay_live_80",
      plan_name: "Business HR",
      employee_count: 80,
      verified_amount: 8341.42,
      subscription_status: "active",
      next_billing_date: "2026-12-14",
      message: "Payment verified and Business HR (80 seats) activated.",
    });

    render(
      <PricingAndBillingExperience
        mode="workspace_billing"
        initialEmployeeCount={80}
      />
    );
    await waitFor(() => expect(mockedApi.getPlans).toHaveBeenCalled());

    // Click Upgrade to Business -> opens compact Checkout Dialog
    fireEvent.click(screen.getByTestId("plan-cta-business_hr"));

    expect(screen.getByTestId("checkout-dialog")).toBeInTheDocument();
    expect(screen.getByTestId("checkout-dialog")).toHaveTextContent("Order Summary");
    expect(screen.getByTestId("checkout-organization-details")).toHaveTextContent("Acme India Pvt Ltd");
    expect(screen.getByTestId("checkout-organization-details")).toHaveTextContent("aarav@acme.in");
    expect(screen.getByTestId("breakdown-selected-plan")).toHaveTextContent("Business HR");
    expect(screen.getByTestId("breakdown-included-employees")).toHaveTextContent("50 seats");
    expect(screen.getByTestId("breakdown-extra-employees")).toHaveTextContent("30 seats");
    expect(screen.getByTestId("breakdown-selected-employees")).toHaveTextContent("80 seats");
    expect(screen.getByTestId("breakdown-base-amount")).toHaveTextContent("₹4,999");
    expect(screen.getByTestId("breakdown-extra-amount")).toHaveTextContent("₹2,070");
    expect(screen.getByTestId("breakdown-monthly-subtotal")).toHaveTextContent("₹7,069/month");
    expect(screen.getByTestId("breakdown-taxes")).toHaveTextContent("Calculated by server at checkout");
    expect(screen.getByTestId("proceed-to-payment-btn")).toHaveTextContent("Proceed to Secure Payment");

    fireEvent.click(screen.getByTestId("proceed-to-payment-btn"));

    await waitFor(() => {
      expect(mockedApi.createOrder).toHaveBeenCalledWith(
        expect.objectContaining({
          plan_code: "business_hr",
          employee_count: 80,
          billing_cycle: "monthly",
          organization_id: "c1",
        }),
        expect.stringMatching(/^ofc360_business_hr_80_/)
      );
      expect(lastRazorpayOptions).not.toBeNull();
    });

    expect(screen.getByTestId("breakdown-taxes")).toHaveTextContent("₹1,272.42");
    expect(screen.getByTestId("breakdown-final-payable")).toHaveTextContent("₹8,341.42");
    expect(screen.getByTestId("backend-estimate-discrepancy-notice")).toBeInTheDocument();

    await act(async () => {
      await lastRazorpayOptions!.handler({
        razorpay_order_id: "order_live_80",
        razorpay_payment_id: "pay_live_80",
        razorpay_signature: "valid_hmac_sig_80",
      });
    });

    await waitFor(() => {
      expect(screen.getByTestId("payment-state-payment_verified")).toBeInTheDocument();
    });

    expect(screen.getByTestId("verified-plan-name")).toHaveTextContent("Business HR");
    expect(screen.getByTestId("verified-employee-quantity")).toHaveTextContent("80 Employees");
    expect(screen.getByTestId("verified-amount")).toHaveTextContent("₹8,341.42");
    expect(screen.getByTestId("verified-transaction-ids")).toHaveTextContent(
      "pay_live_80 / order_live_80"
    );
    expect(screen.getByTestId("verified-next-billing-date")).toHaveTextContent("2026-12-14");
  });

  it("handles create-order errors, Razorpay cancellation, pending status, and duplicate clicks inside Checkout Dialog", async () => {
    mockedApi.createOrder.mockRejectedValueOnce({
      response: { status: 401, data: { detail: "Session expired" } },
    });

    render(<PricingAndBillingExperience mode="public_pricing" />);
    await waitFor(() => expect(mockedApi.getPlans).toHaveBeenCalled());

    fireEvent.click(screen.getByTestId("plan-cta-starter_hr"));
    expect(screen.getByTestId("breakdown-selected-plan")).toHaveTextContent("Starter HR");

    fireEvent.click(screen.getByTestId("proceed-to-payment-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("payment-state-auth_expired")).toBeInTheDocument();
    });

    // Cancellation flow
    mockedApi.createOrder.mockResolvedValueOnce({
      order_id: "order_cancel_1",
      key_id: "rzp_test_1",
      amount: 249900,
      currency: "INR",
    });

    fireEvent.click(screen.getByTestId("proceed-to-payment-btn"));
    await waitFor(() => expect(lastRazorpayOptions).not.toBeNull());

    await act(async () => {
      lastRazorpayOptions?.modal?.ondismiss?.();
    });

    await waitFor(() => {
      expect(screen.getByTestId("payment-state-payment_cancelled")).toBeInTheDocument();
    });
    expect(mockedApi.verifyPayment).not.toHaveBeenCalled();

    // Pending -> Verified flow
    mockedApi.createOrder.mockResolvedValueOnce({
      order_id: "order_pend_1",
      key_id: "rzp_test_1",
      amount: 249900,
      currency: "INR",
    });
    mockedApi.verifyPayment.mockResolvedValueOnce({
      status: "pending",
      order_id: "order_pend_1",
      payment_id: "pay_pend_1",
      message: "Bank confirmation pending.",
    });
    mockedApi.getPaymentDetails.mockResolvedValueOnce({
      verified: true,
      status: "captured",
      order_id: "order_pend_1",
      payment_id: "pay_pend_1",
      plan_name: "Starter HR",
      employee_count: 50,
      verified_amount: 2499,
      subscription_status: "active",
      next_billing_date: "2026-12-20",
    });

    fireEvent.click(screen.getByTestId("proceed-to-payment-btn"));
    await waitFor(() => expect(lastRazorpayOptions?.order_id).toBe("order_pend_1"));

    await act(async () => {
      await lastRazorpayOptions!.handler({
        razorpay_order_id: "order_pend_1",
        razorpay_payment_id: "pay_pend_1",
        razorpay_signature: "sig_pend_1",
      });
    });

    await waitFor(() => {
      expect(screen.getByTestId("payment-state-payment_pending")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("check-pending-payment-btn"));
    await waitFor(() => {
      expect(mockedApi.getPaymentDetails).toHaveBeenCalledWith("pay_pend_1");
      expect(screen.getByTestId("payment-state-payment_verified")).toBeInTheDocument();
    });
  });

  it("prevents duplicate checkout submissions when pay button is clicked rapidly", async () => {
    let resolveOrder: ((value: Record<string, unknown>) => void) | null = null;
    mockedApi.createOrder.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveOrder = resolve;
        }) as ReturnType<typeof mockedApi.createOrder>
    );

    render(<PricingAndBillingExperience mode="public_pricing" />);
    await waitFor(() => expect(mockedApi.getPlans).toHaveBeenCalled());

    fireEvent.click(screen.getByTestId("plan-cta-business_hr"));
    const btn = screen.getByTestId("proceed-to-payment-btn");
    fireEvent.click(btn);
    fireEvent.click(btn);
    fireEvent.click(btn);

    expect(mockedApi.createOrder).toHaveBeenCalledTimes(1);
    expect(btn).toBeDisabled();

    resolveOrder!({
      order_id: "order_single_1",
      key_id: "rzp_test_1",
      amount: 499900,
      currency: "INR",
    });

    await waitFor(() => expect(lastRazorpayOptions).not.toBeNull());
  });

  it("opens Manage Subscription view with current plan, seat expansion, payment history, and GST invoice downloads", async () => {
    mockedApi.getSubscription.mockResolvedValueOnce({
      plan_name: "Business HR",
      status: "active",
      employee_limit: 80,
      active_employees: 64,
      next_billing_date: "2026-12-31",
      amount: 7069,
    });
    mockedApi.getPaymentHistory.mockResolvedValueOnce([
      {
        id: "pay_hist_1",
        payment_id: "pay_hist_1",
        order_id: "order_hist_1",
        plan_name: "Business HR",
        employee_count: 80,
        amount: 8341.42,
        currency: "INR",
        status: "captured",
      },
    ]);
    mockedApi.getInvoices.mockResolvedValueOnce([
      {
        id: "inv_1",
        invoice_number: "INV-2026-001",
        date: "2026-12-01",
        amount: 8341.42,
        currency: "INR",
        status: "paid",
        pdf_url: "https://api.ofc360.com/invoices/inv_1.pdf",
      },
    ]);

    render(<PricingAndBillingExperience mode="workspace_billing" />);
    await waitFor(() => expect(mockedApi.getSubscription).toHaveBeenCalled());

    fireEvent.click(screen.getByTestId("manage-subscription-link"));

    expect(screen.getByTestId("manage-subscription-view")).toBeInTheDocument();
    expect(screen.getByTestId("sub-current-plan")).toHaveTextContent("Business HR");
    expect(screen.getByTestId("sub-status-badge")).toHaveTextContent("active");
    expect(screen.getByTestId("sub-employee-limit")).toHaveTextContent("80 seats");
    expect(screen.getByTestId("sub-next-billing-date")).toHaveTextContent("2026-12-31");
    expect(screen.getByTestId("payment-history-section")).toHaveTextContent("pay_hist_1");
    expect(screen.getByTestId("invoice-download-inv_1")).toHaveAttribute(
      "href",
      "https://api.ofc360.com/invoices/inv_1.pdf"
    );

    // Add Employee Seats opens Checkout Dialog with updated seats (90)
    fireEvent.click(screen.getByTestId("action-add-seats-btn"));
    expect(screen.getByTestId("checkout-dialog")).toBeInTheDocument();
    expect(screen.getByTestId("breakdown-selected-employees")).toHaveTextContent("90 seats");
  });

  it("opens Enterprise Contact Sales modal and prepares direct sales handoff", async () => {
    render(<PricingAndBillingExperience mode="public_pricing" />);
    await waitFor(() => expect(mockedApi.getPlans).toHaveBeenCalled());

    fireEvent.click(screen.getByTestId("plan-cta-enterprise"));
    expect(screen.getByTestId("enterprise-contact-modal")).toBeInTheDocument();

    fireEvent.change(screen.getByTestId("ent-contact-name"), {
      target: { value: "Vikramaditya Rao" },
    });
    fireEvent.change(screen.getByTestId("ent-business-email"), {
      target: { value: "vikram@enterprise-india.in" },
    });
    fireEvent.change(screen.getByTestId("ent-company-name"), {
      target: { value: "Indus Tech Enterprise Ltd" },
    });
    fireEvent.change(screen.getByTestId("ent-employee-count"), {
      target: { value: "650" },
    });
    fireEvent.change(screen.getByTestId("ent-phone"), {
      target: { value: "+91 98201 12345" },
    });
    fireEvent.change(screen.getByTestId("ent-requirements"), {
      target: {
        value: "Multi-entity payroll for 4 subsidiaries with custom SAML SSO and SLA.",
      },
    });

    fireEvent.click(screen.getByTestId("ent-prepare-enquiry-btn"));

    const handoffPanel = await screen.findByTestId("ent-handoff-panel");
    expect(handoffPanel).toBeInTheDocument();
    expect(screen.getByTestId("ent-mailto-link")).toHaveAttribute(
      "href",
      expect.stringContaining("mailto:sales@ofc360.com")
    );
  });

  it("maps fallback backend plan_id to growth when getPlans fails and displays Razorpay history fields", async () => {
    mockedApi.getPlans.mockRejectedValueOnce(new Error("timeout"));
    mockedApi.createOrder.mockResolvedValueOnce({
      order_id: "order_fallback_1",
      key_id: "rzp_test_1",
      amount: 1499900,
      currency: "INR",
      billing_cycle: "monthly",
    });
    mockedApi.getSubscription.mockResolvedValueOnce({
      plan_code: "growth",
      plan_name: "Growth Pro Tier",
      status: "active",
      total_seats: 150,
      used_seats: 42,
      price: 14999,
      next_billing_date: "2026-12-31",
    });
    mockedApi.getPaymentHistory.mockResolvedValueOnce([
      {
        id: "uuid-txn-1",
        razorpay_payment_id: "pay_rzp_999",
        razorpay_order_id: "order_rzp_999",
        plan_id: "growth",
        amount: 14999,
        currency: "INR",
        status: "CAPTURED",
      },
    ]);
    mockedApi.getInvoices.mockResolvedValueOnce([
      {
        id: "INV-202612-ABC123",
        invoice_number: "INV-202612-ABC123",
        invoice_date: "2026-12-01",
        amount: 14999,
        currency: "INR",
        status: "paid",
      },
    ]);

    render(<PricingAndBillingExperience mode="workspace_billing" />);
    await waitFor(() => expect(mockedApi.getPlans).toHaveBeenCalled());

    fireEvent.click(screen.getByTestId("plan-cta-business_hr"));
    fireEvent.click(screen.getByTestId("proceed-to-payment-btn"));

    await waitFor(() => {
      expect(mockedApi.createOrder).toHaveBeenCalledWith(
        expect.objectContaining({
          plan_id: "growth",
          plan_code: "business_hr",
        }),
        expect.any(String)
      );
    });

    await act(async () => {
      lastRazorpayOptions?.modal?.ondismiss?.();
    });

    fireEvent.click(screen.getByRole("button", { name: /close/i }));
    fireEvent.click(screen.getByTestId("manage-subscription-link"));

    expect(screen.getByTestId("sub-employee-limit")).toHaveTextContent("150 seats");
    expect(screen.getByTestId("sub-current-plan")).toHaveTextContent("₹14,999");
    expect(screen.getByTestId("payment-history-section")).toHaveTextContent("pay_rzp_999");
    expect(screen.getByTestId("payment-history-section")).toHaveTextContent("order_rzp_999");
    expect(screen.getByTestId("billing-invoices-section")).toHaveTextContent("2026-12-01");
  });

  it("displays Your current plan cleanly, prevents duplicate active purchases, and opens Payment History / GST Invoices dialogs", async () => {
    mockedApi.getSubscription.mockResolvedValueOnce({
      plan_code: "starter",
      plan_name: "Starter HR",
      status: "active",
      employee_limit: 50,
      next_billing_date: "2026-12-31",
      amount: 2499,
    });
    mockedApi.getPaymentHistory.mockResolvedValueOnce([
      {
        id: "pay_dlg_1",
        payment_id: "pay_dlg_1",
        order_id: "order_dlg_1",
        plan_name: "Starter HR",
        employee_count: 50,
        amount: 2948.82,
        currency: "INR",
        status: "captured",
      },
    ]);
    mockedApi.getInvoices.mockResolvedValueOnce([
      {
        id: "inv_dlg_1",
        invoice_number: "INV-2026-888",
        date: "2026-12-02",
        amount: 2948.82,
        currency: "INR",
        status: "paid",
        pdf_url: "https://api.ofc360.com/invoices/inv_dlg_1.pdf",
      },
    ]);

    render(<PricingAndBillingExperience mode="workspace_billing" />);
    await waitFor(() => {
      expect(screen.getByTestId("active-subscription-strip")).toBeInTheDocument();
    });

    // Status strip shows actual plan, status, seat count, and next billing date
    const strip = screen.getByTestId("active-subscription-strip");
    expect(strip).toHaveTextContent("Starter HR");
    expect(strip).toHaveTextContent("active");
    expect(strip).toHaveTextContent("50 seats");
    expect(strip).toHaveTextContent("2026-12-31");

    // Current plan badge and disabled CTA at matching seat count
    expect(screen.getByTestId("active-plan-badge-starter_hr")).toHaveTextContent("Your current plan");
    const starterCta = screen.getByTestId("plan-cta-starter_hr");
    expect(starterCta).toHaveTextContent("Your current plan");
    expect(starterCta).toBeDisabled();

    // Higher tier upgrade CTA remains enabled
    const businessCta = screen.getByTestId("plan-cta-business_hr");
    expect(businessCta).toHaveTextContent("Upgrade to Business");
    expect(businessCta).not.toBeDisabled();

    // Increasing seats enables Starter seat expansion
    fireEvent.change(screen.getByTestId("employee-count-input"), {
      target: { value: "65" },
    });
    expect(screen.getByTestId("plan-cta-starter_hr")).toHaveTextContent("Add Seats (65)");
    expect(screen.getByTestId("plan-cta-starter_hr")).not.toBeDisabled();

    // Bottom navigation opens Payment History Dialog cleanly
    fireEvent.click(screen.getByTestId("open-payment-history-link"));
    expect(screen.getByTestId("payment-history-dialog")).toBeInTheDocument();
    expect(screen.getByTestId("payment-history-section")).toHaveTextContent("pay_dlg_1");
    expect(screen.queryByTestId("billing-invoices-section")).not.toBeInTheDocument();

    // Close dialog and open GST Invoices Dialog cleanly
    fireEvent.click(screen.getByRole("button", { name: /close/i }));
    fireEvent.click(screen.getByTestId("open-gst-invoices-link"));
    expect(screen.getByTestId("gst-invoices-dialog")).toBeInTheDocument();
    expect(screen.getByTestId("billing-invoices-section")).toHaveTextContent("INV-2026-888");
    expect(screen.getByTestId("invoice-download-inv_dlg_1")).toHaveAttribute(
      "href",
      "https://api.ofc360.com/invoices/inv_dlg_1.pdf"
    );
  });
});
