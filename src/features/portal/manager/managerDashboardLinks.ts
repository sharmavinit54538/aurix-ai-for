import {
  Banknote,
  BarChart3,
  Briefcase,
  CalendarCheck,
  CalendarDays,
  ClipboardCheck,
  ClipboardList,
  Clock,
  FileText,
  LayoutDashboard,
  LifeBuoy,
  Package,
  Receipt,
  ScrollText,
  Settings,
  Target,
  Timer,
  User,
  UserMinus,
  UserPlus,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { ModuleItem } from "@/components/aurix/ModuleHubView";
import { isPausedOnboardingDestination } from "@/lib/onboarding-feature";

export interface ManagerDashboardLink {
  label: string;
  to: string;
  icon?: LucideIcon;
}

export interface ManagerDashboardLinkGroup {
  title: string;
  icon: LucideIcon;
  links: ManagerDashboardLink[];
}

export type ManagerCategoryId =
  | "overview"
  | "my-team"
  | "attendance"
  | "leaves-approvals"
  | "tasks"
  | "performance"
  | "reports"
  | "workspace"
  | "helpdesk"
  | "settings";

export interface ManagerCategoryConfig {
  id: ManagerCategoryId;
  label: string;
  to: string;
  icon: LucideIcon;
  exact?: boolean;
  matchPrefixes?: string[];
  modules: ModuleItem[];
}

const ALL_MANAGER_CATEGORIES: ManagerCategoryConfig[] = [
  {
    id: "overview",
    label: "Overview",
    to: "/dashboard/manager",
    icon: LayoutDashboard,
    exact: true,
    modules: [
      {
        id: "manager-dashboard",
        title: "Manager Dashboard",
        description:
          "View team KPIs, attendance overview, pending leave approvals, and recent activity.",
        icon: LayoutDashboard,
        to: "/dashboard/manager",
        color: "from-blue-500/20 to-indigo-500/20 text-blue-400 border-blue-500/30",
      },
    ],
  },
  {
    id: "my-team",
    label: "My Team",
    to: "/dashboard/manager/my-team",
    icon: Users,
    matchPrefixes: [
      "/dashboard/manager/team",
      "/dashboard/manager/onboarding",
      "/dashboard/manager/offboarding",
    ],
    modules: [
      {
        id: "team-directory",
        title: "Team Directory",
        description:
          "View reporting hierarchy, team member profiles, designations, and employment status.",
        icon: Users,
        to: "/dashboard/manager/team",
        color: "from-blue-500/20 to-indigo-500/20 text-blue-400 border-blue-500/30",
      },
      {
        id: "team-onboarding",
        title: "Team Onboarding",
        description:
          "Track new joiner onboarding checklists, setup milestones, and readiness status.",
        icon: UserPlus,
        to: "/dashboard/manager/onboarding",
        color: "from-emerald-500/20 to-teal-500/20 text-emerald-400 border-emerald-500/30",
      },
      {
        id: "team-offboarding",
        title: "Team Offboarding",
        description:
          "Coordinate exit clearances, knowledge transfer, and offboarding status for departing staff.",
        icon: UserMinus,
        to: "/dashboard/manager/offboarding",
        color: "from-rose-500/20 to-pink-500/20 text-rose-400 border-rose-500/30",
      },
    ],
  },
  {
    id: "attendance",
    label: "Attendance",
    to: "/dashboard/manager/attendance-hub",
    icon: CalendarCheck,
    matchPrefixes: [
      "/dashboard/manager/attendance",
      "/dashboard/manager/timesheets",
      "/dashboard/manager/roster",
      "/dashboard/manager/calendar",
    ],
    modules: [
      {
        id: "team-attendance",
        title: "Team Attendance",
        description:
          "Monitor daily check-ins, regularizations, shift adherence, and team presence trends.",
        icon: CalendarCheck,
        to: "/dashboard/manager/attendance",
        color: "from-blue-500/20 to-indigo-500/20 text-blue-400 border-blue-500/30",
      },
      {
        id: "timesheets",
        title: "Timesheets",
        description:
          "Review and approve submitted team timesheets, logged hours, and project allocations.",
        icon: Timer,
        to: "/dashboard/manager/timesheets",
        color: "from-indigo-500/20 to-violet-500/20 text-indigo-400 border-indigo-500/30",
      },
      {
        id: "roster-management",
        title: "Roster Management",
        description:
          "Plan and update weekly or monthly rotational shift schedules across your team.",
        icon: ScrollText,
        to: "/dashboard/manager/roster",
        color: "from-emerald-500/20 to-teal-500/20 text-emerald-400 border-emerald-500/30",
      },
      {
        id: "team-calendar",
        title: "Team Calendar",
        description:
          "Track team leaves, holidays, scheduled shifts, milestones, and upcoming deadlines.",
        icon: CalendarDays,
        to: "/dashboard/manager/calendar",
        color: "from-amber-500/20 to-orange-500/20 text-amber-400 border-amber-500/30",
      },
    ],
  },
  {
    id: "leaves-approvals",
    label: "Leaves & Approvals",
    to: "/dashboard/manager/leaves-approvals",
    icon: CalendarDays,
    matchPrefixes: [
      "/dashboard/manager/leaves",
      "/dashboard/manager/approvals",
    ],
    modules: [
      {
        id: "team-leaves",
        title: "Team Leaves",
        description:
          "Review leave requests, inspect team leave history, calendar overlap, and balances.",
        icon: CalendarDays,
        to: "/dashboard/manager/leaves",
        color: "from-amber-500/20 to-orange-500/20 text-amber-400 border-amber-500/30",
      },
      {
        id: "approval-center",
        title: "Approval Center",
        description:
          "Process pending leave, attendance regularization, expense, travel, and timesheet requests.",
        icon: ClipboardCheck,
        to: "/dashboard/manager/approvals",
        color: "from-emerald-500/20 to-teal-500/20 text-emerald-400 border-emerald-500/30",
      },
    ],
  },
  {
    id: "tasks",
    label: "Tasks",
    to: "/dashboard/manager/tasks-hub",
    icon: ClipboardList,
    matchPrefixes: ["/dashboard/manager/tasks"],
    modules: [
      {
        id: "tasks-assignments",
        title: "Tasks & Assignments",
        description:
          "Create deliverables, assign priorities and owners, and monitor team task completion.",
        icon: Briefcase,
        to: "/dashboard/manager/tasks",
        color: "from-indigo-500/20 to-violet-500/20 text-indigo-400 border-indigo-500/30",
      },
    ],
  },
  {
    id: "performance",
    label: "Performance",
    to: "/dashboard/manager/performance-hub",
    icon: Target,
    matchPrefixes: ["/dashboard/manager/performance"],
    modules: [
      {
        id: "team-performance",
        title: "Team Performance",
        description:
          "Evaluate OKRs, KPI progress, appraisal cycles, 360 feedback, and training goals.",
        icon: Target,
        to: "/dashboard/manager/performance",
        color: "from-emerald-500/20 to-teal-500/20 text-emerald-400 border-emerald-500/30",
      },
    ],
  },
  {
    id: "reports",
    label: "Reports",
    to: "/dashboard/manager/reports-hub",
    icon: BarChart3,
    matchPrefixes: ["/dashboard/manager/reports"],
    modules: [
      {
        id: "team-reports",
        title: "Team Reports",
        description:
          "Generate and export attendance, absenteeism, leave utilization, and productivity reports.",
        icon: BarChart3,
        to: "/dashboard/manager/reports",
        color: "from-cyan-500/20 to-sky-500/20 text-cyan-400 border-cyan-500/30",
      },
    ],
  },
  {
    id: "workspace",
    label: "My Workspace",
    to: "/dashboard/manager/workspace",
    icon: User,
    matchPrefixes: [
      "/dashboard/attendance",
      "/dashboard/leaves",
      "/dashboard/payroll/payslips",
      "/dashboard/documents",
      "/dashboard/assets",
      "/dashboard/resources/expenses",
    ],
    modules: [
      {
        id: "my-attendance",
        title: "My Attendance",
        description:
          "Clock in and out, track daily work hours, breaks, shifts, and personal attendance logs.",
        icon: Clock,
        to: "/dashboard/attendance",
        color: "from-blue-500/20 to-indigo-500/20 text-blue-400 border-blue-500/30",
      },
      {
        id: "my-leaves",
        title: "My Leaves",
        description:
          "Check your personal leave balances, submit leave applications, and view past requests.",
        icon: CalendarDays,
        to: "/dashboard/leaves",
        color: "from-amber-500/20 to-orange-500/20 text-amber-400 border-amber-500/30",
      },
      {
        id: "my-payslips",
        title: "My Payslips",
        description:
          "Inspect and download your finalized monthly salary statements and tax breakdowns.",
        icon: Banknote,
        to: "/dashboard/payroll/payslips",
        color: "from-emerald-500/20 to-teal-500/20 text-emerald-400 border-emerald-500/30",
      },
      {
        id: "my-documents",
        title: "My Documents",
        description:
          "View your personal employment records, verified documents, and company policies.",
        icon: FileText,
        to: "/dashboard/documents",
        color: "from-violet-500/20 to-purple-500/20 text-violet-400 border-violet-500/30",
      },
      {
        id: "my-assets",
        title: "My Assets",
        description:
          "Review laptops and equipment assigned to you and submit repair or return requests.",
        icon: Package,
        to: "/dashboard/assets",
        color: "from-cyan-500/20 to-sky-500/20 text-cyan-400 border-cyan-500/30",
      },
      {
        id: "my-expenses",
        title: "My Expenses",
        description:
          "Submit personal reimbursement claims, attach receipts, and track payout status.",
        icon: Receipt,
        to: "/dashboard/resources/expenses",
        color: "from-rose-500/20 to-pink-500/20 text-rose-400 border-rose-500/30",
      },
    ],
  },
  {
    id: "helpdesk",
    label: "Helpdesk",
    to: "/dashboard/manager/helpdesk",
    icon: LifeBuoy,
    matchPrefixes: ["/dashboard/helpdesk"],
    modules: [
      {
        id: "my-tickets",
        title: "My Tickets",
        description:
          "Create HR or IT support tickets, track conversation updates, and search FAQs.",
        icon: LifeBuoy,
        to: "/dashboard/helpdesk",
        color: "from-blue-500/20 to-indigo-500/20 text-blue-400 border-blue-500/30",
      },
    ],
  },
  {
    id: "settings",
    label: "Settings",
    to: "/dashboard/manager/settings",
    icon: Settings,
    matchPrefixes: ["/dashboard/settings"],
    modules: [
      {
        id: "personal-settings",
        title: "Personal Settings",
        description:
          "Manage your profile details, security & MFA posture, and notification preferences.",
        icon: Settings,
        to: "/dashboard/settings",
        color: "from-indigo-500/20 to-violet-500/20 text-indigo-400 border-indigo-500/30",
      },
    ],
  },
];

export const MANAGER_CATEGORIES: ManagerCategoryConfig[] = ALL_MANAGER_CATEGORIES.map((category) => ({
  ...category,
  modules: category.modules.filter((module) => !isPausedOnboardingDestination(module.to)),
  matchPrefixes: category.matchPrefixes?.filter((path) => !isPausedOnboardingDestination(path)),
}));

export const managerDashboardLinkGroups: ManagerDashboardLinkGroup[] = MANAGER_CATEGORIES
  .filter((cat) => cat.id !== "overview")
  .map((cat) => ({
    title: cat.label,
    icon: cat.icon,
    links: cat.modules.map((mod) => ({
      label: mod.title,
      to: mod.to,
      icon: mod.icon,
    })),
  }));

export function getManagerCategoryById(id: ManagerCategoryId): ManagerCategoryConfig | undefined {
  return MANAGER_CATEGORIES.find((cat) => cat.id === id);
}

export function getManagerCategoryLandingBackTarget(
  pathname: string,
): { to: string; label: string } | null {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const match = MANAGER_CATEGORIES.find(
    (cat) => cat.id !== "overview" && normalized === cat.to,
  );
  if (match) {
    return { to: "/dashboard/manager", label: "Back to Overview" };
  }
  return null;
}

export function getManagerBackTarget(
  pathname: string,
  hasSearchSection = false,
): { to: string; label: string } | null {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;

  if (
    normalized === "/dashboard/attendance/shifts" ||
    normalized.startsWith("/dashboard/attendance/shifts/") ||
    normalized === "/dashboard/attendance/rosters" ||
    normalized.startsWith("/dashboard/attendance/rosters/") ||
    normalized === "/dashboard/attendance/checkin" ||
    normalized.startsWith("/dashboard/attendance/checkin/") ||
    normalized === "/dashboard/attendance/holidays" ||
    normalized.startsWith("/dashboard/attendance/holidays/")
  ) {
    return { to: "/dashboard/attendance", label: "Back to My Attendance" };
  }

  if (
    (normalized.startsWith("/dashboard/settings/") && normalized !== "/dashboard/settings/") ||
    (normalized === "/dashboard/settings" && hasSearchSection)
  ) {
    return { to: "/dashboard/settings", label: "Back to Personal Settings" };
  }

  if (normalized.startsWith("/dashboard/helpdesk/")) {
    return { to: "/dashboard/helpdesk", label: "Back to My Tickets" };
  }

  if (normalized.startsWith("/dashboard/payroll/payslips/")) {
    return { to: "/dashboard/payroll/payslips", label: "Back to My Payslips" };
  }

  if (normalized.startsWith("/dashboard/manager/reports/")) {
    return { to: "/dashboard/manager/reports", label: "Back to Team Reports" };
  }

  if (normalized === "/dashboard/employees" || normalized.startsWith("/dashboard/employees/")) {
    return { to: "/dashboard/manager/team", label: "Back to Team Directory" };
  }

  let bestMatch: { cat: ManagerCategoryConfig; prefixLength: number } | null = null;
  for (const cat of MANAGER_CATEGORIES) {
    if (cat.id === "overview") continue;
    for (const mod of cat.modules) {
      if (normalized === mod.to || normalized.startsWith(`${mod.to}/`)) {
        if (!bestMatch || mod.to.length > bestMatch.prefixLength) {
          bestMatch = { cat, prefixLength: mod.to.length };
        }
      }
    }
  }

  if (bestMatch) {
    return {
      to: bestMatch.cat.to,
      label: `Back to ${bestMatch.cat.label}`,
    };
  }

  return null;
}
