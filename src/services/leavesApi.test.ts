import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/api";
import { applyLeave, getMyLeaveBalances, getMyLeaveHistory, reviewLeave } from "./leavesApi";

const leaveId = "11111111-2222-4333-8444-555555555555";

vi.mock("@/api", () => ({ api: { get: vi.fn(), post: vi.fn() } }));

describe("leave API response contract", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns authoritative pending and available balances from one API envelope", async () => {
    const balances = [{ leave_type: "Annual Leave", total_days: 12, used_days: 0, remaining_days: 12, pending_days: 3, available_days: 9 }];
    vi.mocked(api.get).mockResolvedValue({ success: true, data: balances });
    expect(await getMyLeaveBalances()).toEqual(balances);
  });

  it("preserves pagination metadata for leave history", async () => {
    vi.mocked(api.get).mockResolvedValue({ success: true, data: [], meta: { total: 20, page: 2, limit: 10 } });
    expect(await getMyLeaveHistory(2, 10)).toEqual({ items: [], meta: { total: 20, page: 2, limit: 10, pages: 2 } });
  });

  it("returns the created request and rejects a false success response", async () => {
    const payload = { leave_type: "Annual Leave", start_date: "2026-12-10", end_date: "2026-12-12", reason: "Family event" };
    vi.mocked(api.post).mockResolvedValueOnce({ success: true, data: { id: "request-1", status: "PENDING" } });
    expect((await applyLeave(payload)).id).toBe("request-1");
    vi.mocked(api.post).mockResolvedValueOnce({ success: false, message: "Allocation missing", data: null });
    await expect(applyLeave(payload)).rejects.toThrow("Allocation missing");
  });

  it("rejects malformed balance payloads instead of showing an empty allocation", async () => {
    vi.mocked(api.get).mockResolvedValue({ success: true, data: { unexpected: true } });
    await expect(getMyLeaveBalances()).rejects.toThrow("Invalid leave balance response");
  });

  it("sends exact approval and rejection bodies for the selected leave UUID", async () => {
    vi.mocked(api.post).mockResolvedValue({ success: true, data: { id: leaveId } });
    await reviewLeave(leaveId, { status: "APPROVED" });
    await reviewLeave(leaveId, { status: "REJECTED", rejection_reason: "  Valid rejection reason  " });
    expect(api.post).toHaveBeenNthCalledWith(1, `/leaves/${leaveId}/review`, { status: "APPROVED" });
    expect(api.post).toHaveBeenNthCalledWith(2, `/leaves/${leaveId}/review`, {
      status: "REJECTED", rejection_reason: "Valid rejection reason",
    });
  });

  it("blocks invalid IDs and rejection reasons before submission", async () => {
    await expect(reviewLeave("not-a-uuid", { status: "APPROVED" })).rejects.toThrow("Invalid leave request ID");
    await expect(reviewLeave(leaveId, { status: "REJECTED", rejection_reason: "  " })).rejects.toThrow("Rejection reason");
    expect(api.post).not.toHaveBeenCalled();
  });
});
