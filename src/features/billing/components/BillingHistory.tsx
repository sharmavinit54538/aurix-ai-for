import React from "react";
import { FileText, Download, Receipt, ExternalLink } from "lucide-react";
import { buildApiUrl } from "@/api/apiInstance";
import { formatINR } from "../utils/pricingCalculator";
import type {
  BillingInvoiceRecord,
  PaymentHistoryRecord,
} from "../types/billingTypes";

export interface BillingHistoryProps {
  paymentHistory: PaymentHistoryRecord[];
  invoices: BillingInvoiceRecord[];
  isLoading: boolean;
  historyError: string | null;
  invoicesError: string | null;
  onInspectPayment?: (paymentId: string) => void;
  viewSection?: "all" | "payments" | "invoices";
}

function resolveInvoiceDownloadUrl(rawUrl?: string): string | undefined {
  if (!rawUrl || !rawUrl.trim()) return undefined;
  const trimmed = rawUrl.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  try {
    return buildApiUrl(trimmed);
  } catch {
    return trimmed;
  }
}

export const BillingHistory: React.FC<BillingHistoryProps> = ({
  paymentHistory,
  invoices,
  isLoading,
  historyError,
  invoicesError,
  onInspectPayment,
  viewSection = "all",
}) => {
  const showPayments = viewSection === "all" || viewSection === "payments";
  const showInvoices = viewSection === "all" || viewSection === "invoices";

  return (
    <div
      className={
        viewSection === "all"
          ? "grid grid-cols-1 gap-5 lg:grid-cols-2"
          : "grid grid-cols-1 gap-5"
      }
    >
      {/* Payment Transaction History (`GET /api/v1/payments/history`) */}
      {showPayments && (
      <section
        aria-labelledby="payment-history-heading"
        data-testid="payment-history-section"
        className="min-w-0 rounded-xl border border-border bg-card p-5 space-y-4"
      >
        <div className="flex items-center justify-between border-b border-border pb-3">
          <div className="flex items-center gap-2">
            <Receipt className="h-4 w-4 text-primary" aria-hidden="true" />
            <h3
              id="payment-history-heading"
              className="text-sm font-semibold text-foreground"
            >
              Payment History
            </h3>
          </div>
          <span className="text-xs text-muted-foreground tabular-nums">
            {paymentHistory.length} records
          </span>
        </div>

        {isLoading ? (
          <div className="space-y-2.5">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-11 animate-pulse rounded-lg bg-muted/60" />
            ))}
          </div>
        ) : historyError ? (
          <div
            data-testid="payment-history-empty"
            className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-center text-xs text-amber-800 dark:text-amber-200"
          >
            {historyError}
          </div>
        ) : paymentHistory.length === 0 ? (
          <div
            data-testid="payment-history-empty"
            className="rounded-lg border border-dashed border-border bg-muted/30 p-6 text-center text-xs text-muted-foreground"
          >
            No payment transactions recorded for this organization yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[460px] text-left text-xs">
              <thead>
                <tr className="border-b border-border text-muted-foreground">
                  <th className="pb-2.5 pr-2 font-medium">Payment / Order ID</th>
                  <th className="pb-2.5 pr-2 font-medium">Plan & Seats</th>
                  <th className="pb-2.5 pr-2 font-medium">Amount</th>
                  <th className="pb-2.5 pr-2 font-medium">Status</th>
                  <th className="pb-2.5 text-right font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {paymentHistory.map((item) => {
                  const paymentId =
                    item.razorpay_payment_id || item.payment_id || item.id;
                  const orderId = item.razorpay_order_id || item.order_id;
                  const planLabel = item.plan_name || item.plan_id || "Subscription";
                  const statusLower = String(item.status || "").toLowerCase();
                  const isSuccess =
                    statusLower === "captured" ||
                    statusLower === "paid" ||
                    statusLower === "verified" ||
                    statusLower === "success";

                  return (
                    <tr
                      key={item.id || paymentId}
                      className="text-foreground transition hover:bg-muted/30"
                    >
                      <td className="py-3 pr-2 font-mono text-[11px]">
                        <div>{paymentId}</div>
                        {orderId && (
                          <div className="text-muted-foreground">{orderId}</div>
                        )}
                      </td>
                      <td className="py-3 pr-2">
                        <div className="font-medium capitalize">
                          {planLabel}
                        </div>
                        {item.employee_count && (
                          <div className="text-[11px] text-muted-foreground tabular-nums">
                            {item.employee_count} employees
                          </div>
                        )}
                      </td>
                      <td className="py-3 pr-2 font-semibold tabular-nums whitespace-nowrap">
                        {formatINR(item.amount)}
                      </td>
                      <td className="py-3 pr-2">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ${
                            isSuccess
                              ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                              : "bg-amber-500/12 text-amber-700 dark:text-amber-300"
                          }`}
                        >
                          {item.status}
                        </span>
                      </td>
                      <td className="py-3 text-right">
                        {onInspectPayment && paymentId ? (
                          <button
                            type="button"
                            onClick={() => onInspectPayment(paymentId)}
                            className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-[11px] font-medium text-foreground hover:bg-accent whitespace-nowrap cursor-pointer"
                          >
                            <span>Verify</span>
                            <ExternalLink className="h-3 w-3" />
                          </button>
                        ) : (
                          <span className="text-muted-foreground">
                            {item.payment_date || item.created_at || "—"}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      )}

      {/* GST & Subscription Invoices (`GET /api/v1/billing/invoices`) */}
      {showInvoices && (
      <section
        aria-labelledby="billing-invoices-heading"
        data-testid="billing-invoices-section"
        className="min-w-0 rounded-xl border border-border bg-card p-5 space-y-4"
      >
        <div className="flex items-center justify-between border-b border-border pb-3">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-primary" aria-hidden="true" />
            <h3
              id="billing-invoices-heading"
              className="text-sm font-semibold text-foreground"
            >
              GST & Subscription Invoices
            </h3>
          </div>
          <span className="text-xs text-muted-foreground tabular-nums">
            {invoices.length} invoices
          </span>
        </div>

        {isLoading ? (
          <div className="space-y-2.5">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-11 animate-pulse rounded-lg bg-muted/60" />
            ))}
          </div>
        ) : invoicesError ? (
          <div
            data-testid="billing-invoices-empty"
            className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-center text-xs text-amber-800 dark:text-amber-200"
          >
            {invoicesError}
          </div>
        ) : invoices.length === 0 ? (
          <div
            data-testid="billing-invoices-empty"
            className="rounded-lg border border-dashed border-border bg-muted/30 p-6 text-center text-xs text-muted-foreground"
          >
            No billing invoices available yet. Invoices appear automatically once a payment order is verified.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[460px] text-left text-xs">
              <thead>
                <tr className="border-b border-border text-muted-foreground">
                  <th className="pb-2.5 pr-2 font-medium">Invoice #</th>
                  <th className="pb-2.5 pr-2 font-medium">Date</th>
                  <th className="pb-2.5 pr-2 font-medium">Amount</th>
                  <th className="pb-2.5 pr-2 font-medium">Status</th>
                  <th className="pb-2.5 text-right font-medium">Document</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {invoices.map((inv) => {
                  const downloadHref = resolveInvoiceDownloadUrl(
                    inv.pdf_url || inv.download_url
                  );
                  return (
                    <tr
                      key={inv.id || inv.invoice_number}
                      className="text-foreground transition hover:bg-muted/30"
                    >
                      <td className="py-3 pr-2 font-mono text-[11px] font-semibold">
                        {inv.invoice_number || inv.id}
                      </td>
                      <td className="py-3 pr-2 text-muted-foreground tabular-nums whitespace-nowrap">
                        {inv.date || inv.invoice_date || inv.paid_at || "—"}
                      </td>
                      <td className="py-3 pr-2 font-semibold tabular-nums whitespace-nowrap">
                        {formatINR(inv.amount)}
                      </td>
                      <td className="py-3 pr-2">
                        <span className="inline-flex rounded-full bg-emerald-500/12 px-2 py-0.5 text-[11px] font-medium capitalize text-emerald-700 dark:text-emerald-300">
                          {inv.status || "Paid"}
                        </span>
                      </td>
                      <td className="py-3 text-right">
                        {downloadHref ? (
                          <a
                            href={downloadHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            download
                            data-testid={`invoice-download-${inv.id || inv.invoice_number}`}
                            className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1 text-[11px] font-medium text-primary hover:bg-accent whitespace-nowrap"
                          >
                            <Download className="h-3 w-3" />
                            <span>Download PDF</span>
                          </a>
                        ) : (
                          <span className="text-[11px] text-muted-foreground">
                            Issued by server
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      )}
    </div>
  );
};
