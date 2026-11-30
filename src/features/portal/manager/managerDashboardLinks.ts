import {
  BarChart3,
  Bell,
  Briefcase,
  CalendarCheck,
  CalendarDays,
  ClipboardCheck,
  LifeBuoy,
  LogOut,
  Settings,
  Target,
  User,
  Users,
  type LucideIcon,
} from "lucide-react";

export interface ManagerDashboardLink {
  label: string;
  to?: string;
  icon?: LucideIcon;
}

export interface ManagerDashboardLinkGroup {
  title: string;
  icon: LucideIcon;
  links: ManagerDashboardLink[];
}

const group = (title: string, icon: LucideIcon, links: [string, string][]): ManagerDashboardLinkGroup => ({
  title,
  icon,
  links: links.map(([label, to]) => ({ label, to })),
});

export const managerDashboardLinkGroups: ManagerDashboardLinkGroup[] = [
  group("Team Management", Users, [
    ["My Team", "/dashboard/manager/team"],
    ["Team Directory", "/dashboard/manager/team"],
    ["Employee Profiles", "/dashboard/manager/team"],
    ["Team Calendar", "/dashboard/manager/calendar"],
    ["Reporting Hierarchy", "/dashboard/manager/team"],
  ]),
  group("Attendance", CalendarCheck, [
    ["Team Attendance", "/dashboard/manager/attendance"],
    ["Attendance History", "/dashboard/manager/attendance"],
    ["Attendance Regularization", "/dashboard/manager/attendance"],
    ["Shift Schedule", "/dashboard/manager/attendance"],
    ["Shift Change Requests", "/dashboard/manager/attendance"],
    ["Attendance Analytics", "/dashboard/manager/attendance"],
  ]),
  group("Leave Management", CalendarDays, [
    ["Leave Requests", "/dashboard/manager/leaves"],
    ["Team Leave Calendar", "/dashboard/manager/leaves"],
    ["Team Leave History", "/dashboard/manager/leaves"],
    ["Leave Balance", "/dashboard/manager/leaves"],
  ]),
  group("Approvals", ClipboardCheck, [
    ["Leave Approvals", "/dashboard/manager/approvals"],
    ["Attendance Approvals", "/dashboard/manager/approvals"],
    ["Expense Approvals", "/dashboard/manager/approvals"],
    ["Travel Approvals", "/dashboard/manager/approvals"],
    ["Timesheet Approvals", "/dashboard/manager/approvals"],
    ["WFH Approvals", "/dashboard/manager/approvals"],
    ["Shift Change Approvals", "/dashboard/manager/approvals"],
  ]),
  group("Performance", Target, [
    ["Team Performance", "/dashboard/manager/performance"],
    ["Goals & OKRs", "/dashboard/manager/performance"],
    ["Employee Feedback", "/dashboard/manager/performance"],
    ["Performance Reviews", "/dashboard/manager/performance"],
    ["Training & Development", "/dashboard/manager/performance"],
  ]),
  group("Workforce Operations", Briefcase, [
    ["Tasks & Assignments", "/dashboard/manager/tasks"],
    ["Timesheets", "/dashboard/manager/timesheets"],
    ["Roster Management", "/dashboard/manager/roster"],
    ["Team Onboarding", "/dashboard/manager/onboarding"],
    ["Team Offboarding", "/dashboard/manager/offboarding"],
  ]),
  group("Reports", BarChart3, [
    ["Attendance Reports", "/dashboard/manager/reports"],
    ["Leave Reports", "/dashboard/manager/reports"],
    ["Performance Reports", "/dashboard/manager/reports"],
    ["Team Productivity Reports", "/dashboard/manager/reports"],
  ]),
  group("My Workspace", User, [
    ["My Attendance", "/dashboard/attendance"],
    ["My Leaves", "/dashboard/leaves"],
    ["My Payslips", "/dashboard/payroll/payslips"],
    ["My Documents", "/dashboard/documents"],
    ["My Assets", "/dashboard/assets"],
    ["My Expenses", "/dashboard/resources/expenses"],
    ["My Profile", "/dashboard/settings/profile"],
  ]),
  {
    title: "Other",
    icon: Bell,
    links: [
      { label: "Notifications", to: "/dashboard/notifications", icon: Bell },
      { label: "Settings", to: "/dashboard/settings", icon: Settings },
      { label: "Help & Support", to: "/dashboard/helpdesk", icon: LifeBuoy },
      { label: "Logout", icon: LogOut },
    ],
  },
];
