import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import React from "react";
import {
  MANAGER_CATEGORIES,
  getManagerBackTarget,
  getManagerCategoryById,
  managerDashboardLinkGroups,
  type ManagerCategoryId,
} from "../managerDashboardLinks";
import { ManagerCategoryPage } from "../pages/ManagerCategoryPage";
import { checkRouteAccess } from "@/lib/route-guards";
import { isEmployeeAttendanceRole } from "@/lib/hrms/attendance-helpers";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, className }: { children: React.ReactNode; to: string; className?: string }) => (
    <a href={to} className={className}>
      {children}
    </a>
  ),
}));

vi.mock("@/lib/auth-bootstrap", () => ({
  useAuthReady: () => true,
}));

vi.mock("@/lib/use-current-role", () => ({
  useCurrentRole: () => "manager",
}));

describe("Manager Sidebar & Category Navigation", () => {
  it("defines exactly 10 sidebar categories in the required order", () => {
    expect(MANAGER_CATEGORIES.map((c) => c.label)).toEqual([
      "Overview",
      "My Team",
      "Attendance",
      "Leaves & Approvals",
      "Tasks",
      "Performance",
      "Reports",
      "My Workspace",
      "Helpdesk",
      "Settings",
    ]);
  });

  it("preserves all 21 manager navigation destinations across the 10 categories", () => {
    const allModules = MANAGER_CATEGORIES.flatMap((c) => c.modules);
    expect(allModules).toHaveLength(21);
    expect(allModules.map((m) => m.to)).toEqual([
      "/dashboard/manager",
      "/dashboard/manager/team",
      "/dashboard/manager/onboarding",
      "/dashboard/manager/offboarding",
      "/dashboard/manager/attendance",
      "/dashboard/manager/timesheets",
      "/dashboard/manager/roster",
      "/dashboard/manager/calendar",
      "/dashboard/manager/leaves",
      "/dashboard/manager/approvals",
      "/dashboard/manager/tasks",
      "/dashboard/manager/performance",
      "/dashboard/manager/reports",
      "/dashboard/attendance",
      "/dashboard/leaves",
      "/dashboard/payroll/payslips",
      "/dashboard/documents",
      "/dashboard/assets",
      "/dashboard/resources/expenses",
      "/dashboard/helpdesk",
      "/dashboard/settings",
    ]);
    expect(managerDashboardLinkGroups).toHaveLength(9);
  });

  it.each<[Exclude<ManagerCategoryId, "overview">, string[]]>([
    ["my-team", ["Team Directory", "Team Onboarding", "Team Offboarding"]],
    ["attendance", ["Team Attendance", "Timesheets", "Roster Management", "Team Calendar"]],
    ["leaves-approvals", ["Team Leaves", "Approval Center"]],
    ["tasks", ["Tasks & Assignments"]],
    ["performance", ["Team Performance"]],
    ["reports", ["Team Reports"]],
    [
      "workspace",
      ["My Attendance", "My Leaves", "My Payslips", "My Documents", "My Assets", "My Expenses"],
    ],
    ["helpdesk", ["My Tickets"]],
    ["settings", ["Personal Settings"]],
  ])("renders category landing cards for %s in a responsive 2-column grid", (categoryId, expectedTitles) => {
    const { container } = render(<ManagerCategoryPage categoryId={categoryId} />);

    const grid = container.querySelector(".sm\\:grid-cols-2");
    expect(grid).not.toBeNull();
    expect(grid?.className).toContain("max-w-4xl");
    expect(grid?.className).not.toContain("lg:grid-cols-3");

    const category = getManagerCategoryById(categoryId)!;
    for (const title of expectedTitles) {
      expect(screen.getByText(title)).toBeInTheDocument();
    }

    for (const mod of category.modules) {
      const link = screen.getByRole("link", { name: new RegExp(mod.title, "i") });
      expect(link).toHaveAttribute("href", mod.to);
    }
  });

  it("maps every module route back to its parent category landing page", () => {
    expect(getManagerBackTarget("/dashboard/manager/team")).toEqual({
      to: "/dashboard/manager/my-team",
      label: "Back to My Team",
    });
    expect(getManagerBackTarget("/dashboard/manager/attendance")).toEqual({
      to: "/dashboard/manager/attendance-hub",
      label: "Back to Attendance",
    });
    expect(getManagerBackTarget("/dashboard/manager/approvals")).toEqual({
      to: "/dashboard/manager/leaves-approvals",
      label: "Back to Leaves & Approvals",
    });
    expect(getManagerBackTarget("/dashboard/manager/tasks")).toEqual({
      to: "/dashboard/manager/tasks-hub",
      label: "Back to Tasks",
    });
    expect(getManagerBackTarget("/dashboard/manager/performance")).toEqual({
      to: "/dashboard/manager/performance-hub",
      label: "Back to Performance",
    });
    expect(getManagerBackTarget("/dashboard/manager/reports")).toEqual({
      to: "/dashboard/manager/reports-hub",
      label: "Back to Reports",
    });
    expect(getManagerBackTarget("/dashboard/payroll/payslips")).toEqual({
      to: "/dashboard/manager/workspace",
      label: "Back to My Workspace",
    });
    expect(getManagerBackTarget("/dashboard/attendance/shifts")).toEqual({
      to: "/dashboard/attendance",
      label: "Back to My Attendance",
    });
    expect(getManagerBackTarget("/dashboard/helpdesk")).toEqual({
      to: "/dashboard/manager/helpdesk",
      label: "Back to Helpdesk",
    });
    expect(getManagerBackTarget("/dashboard/settings")).toEqual({
      to: "/dashboard/manager/settings",
      label: "Back to Settings",
    });
    expect(getManagerBackTarget("/dashboard/settings/profile")).toEqual({
      to: "/dashboard/settings",
      label: "Back to Personal Settings",
    });
    expect(getManagerBackTarget("/dashboard/manager/my-team")).toBeNull();
  });

  it("enforces RBAC route guards for manager category landing routes", () => {
    for (const category of MANAGER_CATEGORIES) {
      if (category.id === "overview") continue;
      expect(checkRouteAccess(category.to, "manager").allowed).toBe(true);
      expect(checkRouteAccess(category.to, "hr_admin").allowed).toBe(true);
      expect(checkRouteAccess(category.to, "employee").allowed).toBe(false);
      expect(checkRouteAccess(category.to, "it_admin").allowed).toBe(false);
      expect(checkRouteAccess(category.to, "executive").allowed).toBe(false);
      expect(checkRouteAccess(category.to, "recruiter").allowed).toBe(false);
      expect(checkRouteAccess(category.to, "super_admin").allowed).toBe(false);
    }
  });

  it("treats manager as personal attendance scope on /dashboard/attendance", () => {
    expect(isEmployeeAttendanceRole("manager")).toBe(true);
    expect(isEmployeeAttendanceRole("employee")).toBe(true);
    expect(isEmployeeAttendanceRole("hr_admin")).toBe(false);
  });
});
