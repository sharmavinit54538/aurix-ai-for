import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BackButton } from "../BackButton";

const mockNavigate = vi.fn();
const mockHistoryBack = vi.fn();
const mockCanGoBack = vi.fn(() => true);
let mockPathname = "/dashboard/manager/performance";
let mockSearch: Record<string, unknown> = {};
let mockHistoryState: Record<string, unknown> | undefined = undefined;
let mockRole: string | null = "manager";

vi.mock("@tanstack/react-router", () => ({
  useRouter: () => ({
    history: {
      back: mockHistoryBack,
      canGoBack: mockCanGoBack,
      location: { state: mockHistoryState },
    },
  }),
  useNavigate: () => mockNavigate,
  useLocation: () => ({
    pathname: mockPathname,
    search: mockSearch,
  }),
}));

vi.mock("@/lib/use-current-role", () => ({
  useCurrentRole: () => mockRole,
}));

describe("BackButton", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPathname = "/dashboard/manager/performance";
    mockSearch = {};
    mockHistoryState = undefined;
    mockRole = "manager";
    mockCanGoBack.mockReturnValue(true);
  });

  it("navigates from a manager module page back to its category landing page and clears query params", () => {
    mockPathname = "/dashboard/manager/attendance";
    mockSearch = { status: "present" };

    render(<BackButton />);
    const btn = screen.getByRole("button", { name: "Back to Attendance" });
    fireEvent.click(btn);

    expect(mockNavigate).toHaveBeenCalledWith({
      to: "/dashboard/manager/attendance-hub",
      search: {},
    });
    expect(mockHistoryBack).not.toHaveBeenCalled();
  });

  it("prevents child ping-pong loops on manager category landing pages by navigating to Overview", () => {
    mockPathname = "/dashboard/manager/performance-hub";
    mockHistoryState = { __TSR_index: 3 };

    render(<BackButton />);
    const btn = screen.getByRole("button", { name: "Back to Overview" });
    fireEvent.click(btn);

    expect(mockNavigate).toHaveBeenCalledWith({
      to: "/dashboard/manager",
      search: {},
    });
    expect(mockHistoryBack).not.toHaveBeenCalled();
  });

  it("navigates from /dashboard/settings?section=profile back to Settings hub before Manager Settings category", () => {
    mockPathname = "/dashboard/settings";
    mockSearch = { section: "profile" };

    const { rerender } = render(<BackButton />);
    fireEvent.click(screen.getByRole("button", { name: "Back to Personal Settings" }));

    expect(mockNavigate).toHaveBeenNthCalledWith(1, {
      to: "/dashboard/settings",
      search: {},
    });

    mockSearch = {};
    rerender(<BackButton />);
    fireEvent.click(screen.getByRole("button", { name: "Back to Settings" }));

    expect(mockNavigate).toHaveBeenNthCalledWith(2, {
      to: "/dashboard/manager/settings",
      search: {},
    });
  });

  it("does not rely on broken router.history.canGoBack() when __TSR_index is missing on direct page load", () => {
    mockRole = "hr_admin";
    mockPathname = "/dashboard/workforce";
    mockHistoryState = undefined;
    window.history.replaceState({}, "");

    render(<BackButton />);
    fireEvent.click(screen.getByRole("button", { name: "Back" }));

    expect(mockHistoryBack).not.toHaveBeenCalled();
    expect(mockNavigate).toHaveBeenCalledWith({
      to: "/dashboard",
      search: {},
    });
  });

  it("calls router.history.back() on non-hierarchical routes when __TSR_index > 0", () => {
    mockRole = "hr_admin";
    mockPathname = "/dashboard/workforce";
    mockHistoryState = { __TSR_index: 2 };

    render(<BackButton />);
    fireEvent.click(screen.getByRole("button", { name: "Back" }));

    expect(mockHistoryBack).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("routes payroll sub-reports cleanly back to All Reports", () => {
    mockRole = "hr_admin";
    mockPathname = "/dashboard/payroll/reports/variance";

    render(<BackButton />);
    fireEvent.click(screen.getByRole("button", { name: "Back to All Reports" }));

    expect(mockNavigate).toHaveBeenCalledWith({
      to: "/dashboard/payroll/reports",
      search: {},
    });
  });
});
