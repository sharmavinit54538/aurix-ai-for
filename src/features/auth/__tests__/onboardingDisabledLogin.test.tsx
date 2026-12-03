import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LoginPage } from "../pages/LoginPage";
import { authService } from "@/api";
import { aurix } from "@/lib/aurix-store";
import { documentVerificationApi } from "@/services/documentVerificationApi";

const navigate = vi.fn();
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigate,
  Link: ({ children, ...props }: any) => <a {...props}>{children}</a>,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api")>();
  return {
    ...actual,
    authService: { ...actual.authService, login: vi.fn() },
    hasValidAccessToken: vi.fn(() => false),
  };
});
vi.mock("@/services/documentVerificationApi", () => ({
  documentVerificationApi: { getStatus: vi.fn() },
  isDigiLockerVerificationEnabled: () => true,
}));

describe("login while onboarding is disabled", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    aurix.set({ user: null, company: null, isRestoring: false });
    window.history.pushState({}, "Login", "/login");
  });

  it("sends a newly activated employee to the dashboard without checking documents", async () => {
    vi.mocked(authService.login).mockResolvedValueOnce({
      data: {
        access_token: "employee-access-token",
        user: {
          id: "employee-1",
          email: "employee@example.com",
          name: "New Employee",
          role: "employee",
          is_verified: true,
          onboarding_completed: false,
          documents_verified: false,
        },
      },
    });

    render(<LoginPage />);
    fireEvent.change(screen.getByLabelText(/work email/i), { target: { value: "employee@example.com" } });
    fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: "SecurePass123!" } });
    fireEvent.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => expect(navigate).toHaveBeenCalledWith({ to: "/dashboard/employee" }));
    expect(documentVerificationApi.getStatus).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalledWith(expect.objectContaining({ to: "/verify-documents" }));
  });
});
