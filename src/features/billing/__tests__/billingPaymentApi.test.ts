import { describe, it, expect, vi, beforeEach } from "vitest";
import apiInstance from "@/api/apiInstance";
import { billingPaymentApi } from "@/services/billingPaymentApi";

vi.mock("@/api/apiInstance", () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
  },
}));

const mockedAxios = vi.mocked(apiInstance);

describe("billingPaymentApi response unwrapping", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("unwraps nested paginated data.items for payment history and invoices", async () => {
    mockedAxios.get.mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          items: [
            {
              id: "txn_1",
              razorpay_order_id: "order_123",
              razorpay_payment_id: "pay_123",
              plan_id: "starter",
              amount: 4999,
              currency: "INR",
              status: "CAPTURED",
            },
          ],
          page: 1,
          page_size: 20,
          total: 1,
          pages: 1,
        },
      },
    });

    const history = await billingPaymentApi.getPaymentHistory();
    expect(history).toHaveLength(1);
    expect(history[0].razorpay_payment_id).toBe("pay_123");

    mockedAxios.get.mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          items: [
            {
              id: "INV-202612-001",
              invoice_number: "INV-202612-001",
              invoice_date: "2026-12-01",
              amount: 4999,
              currency: "INR",
              status: "paid",
            },
          ],
          page: 1,
          page_size: 20,
          total: 1,
          pages: 1,
        },
      },
    });

    const invoices = await billingPaymentApi.getInvoices();
    expect(invoices).toHaveLength(1);
    expect(invoices[0].invoice_number).toBe("INV-202612-001");
  });
});
