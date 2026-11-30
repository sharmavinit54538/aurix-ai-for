import { Link, useLocation } from "@tanstack/react-router";
import { useState } from "react";
import { ChevronDown, ChevronRight, LogOut, Menu, X } from "lucide-react";
import { useAurix } from "@/lib/aurix-store";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useSelector } from "react-redux";
import { selectSidebarOpen, selectUserRole } from "@/store/sidebar/sidebarSelectors";
import { useDispatch } from "react-redux";
import { toggleSidebar } from "@/store/sidebar/sidebarSlice";

interface NavItem {
  label: string;
  to?: string;
  icon?: React.ReactNode;
  children?: NavItem[];
  badge?: string | number;
  permissions?: string[];
  exact?: boolean;
  matchPrefixes?: string[];
}

interface NavSection {
  title: string;
  items: NavItem[];
  permissions?: string[];
  defaultOpen?: boolean;
}

const MANAGER_NAV_SECTIONS: NavSection[] = [
  {
    title: "Overview",
    items: [
      { label: "Dashboard", to: "/dashboard/manager", icon: <Menu className="h-4 w-4" /> },
    ],
  },
  {
    title: "Team Management",
    items: [
      { label: "My Team", to: "/dashboard/manager/team", icon: <Menu className="h-4 w-4" /> },
      { label: "Team Directory", to: "/dashboard/manager/team/directory", icon: <Menu className="h-4 w-4" /> },
      { label: "Employee Profiles", to: "/dashboard/manager/team/profiles", icon: <Menu className="h-4 w-4" /> },
      { label: "Team Calendar", to: "/dashboard/manager/team/calendar", icon: <Menu className="h-4 w-4" /> },
      { label: "Reporting Hierarchy", to: "/dashboard/manager/team/hierarchy", icon: <Menu className="h-4 w-4" /> },
    ],
  },
  {
    title: "Attendance",
    items: [
      { label: "Team Attendance", to: "/dashboard/manager/attendance", icon: <Menu className="h-4 w-4" /> },
      { label: "Attendance History", to: "/dashboard/manager/attendance/history", icon: <Menu className="h-4 w-4" /> },
      { label: "Attendance Regularization", to: "/dashboard/manager/attendance/regularization", icon: <Menu className="h-4 w-4" /> },
      { label: "Shift Schedule", to: "/dashboard/manager/attendance/shifts", icon: <Menu className="h-4 w-4" /> },
      { label: "Shift Change Requests", to: "/dashboard/manager/attendance/shift-changes", icon: <Menu className="h-4 w-4" /> },
      { label: "Attendance Analytics", to: "/dashboard/manager/attendance/analytics", icon: <Menu className="h-4 w-4" /> },
    ],
  },
  {
    title: "Leave Management",
    items: [
      { label: "Leave Requests", to: "/dashboard/manager/leaves", icon: <Menu className="h-4 w-4" /> },
      { label: "Team Leave Calendar", to: "/dashboard/manager/leaves/calendar", icon: <Menu className="h-4 w-4" /> },
      { label: "Team Leave History", to: "/dashboard/manager/leaves/history", icon: <Menu className="h-4 w-4" /> },
      { label: "Leave Balance", to: "/dashboard/manager/leaves/balances", icon: <Menu className="h-4 w-4" /> },
    ],
  },
  {
    title: "Approvals",
    items: [
      { label: "Leave Approvals", to: "/dashboard/manager/approvals/leaves", icon: <Menu className="h-4 w-4" /> },
      { label: "Attendance Approvals", to: "/dashboard/manager/approvals/attendance", icon: <Menu className="h-4 w-4" /> },
      { label: "Expense Approvals", to: "/dashboard/manager/approvals/expenses", icon: <Menu className="h-4 w-4" /> },
      { label: "Travel Approvals", to: "/dashboard/manager/approvals/travel", icon: <Menu className="h-4 w-4" /> },
      { label: "Timesheet Approvals", to: "/dashboard/manager/approvals/timesheets", icon: <Menu className="h-4 w-4" /> },
      { label: "WFH Approvals", to: "/dashboard/manager/approvals/wfh", icon: <Menu className="h-4 w-4" /> },
      { label: "Shift Change Approvals", to: "/dashboard/manager/approvals/shift-changes", icon: <Menu className="h-4 w-4" /> },
    ],
  },
  {
    title: "Performance",
    items: [
      { label: "Team Performance", to: "/dashboard/manager/performance", icon: <Menu className="h-4 w-4" /> },
      { label: "Goals & OKRs", to: "/dashboard/manager/performance/goals", icon: <Menu className="h-4 w-4" /> },
      { label: "Employee Feedback", to: "/dashboard/manager/performance/feedback", icon: <Menu className="h-4 w-4" /> },
      { label: "Performance Reviews", to: "/dashboard/manager/performance/reviews", icon: <Menu className="h-4 w-4" /> },
      { label: "Training & Development", to: "/dashboard/manager/performance/training", icon: <Menu className="h-4 w-4" /> },
    ],
  },
  {
    title: "Workforce Operations",
    items: [
      { label: "Tasks & Assignments", to: "/dashboard/manager/tasks", icon: <Menu className="h-4 w-4" /> },
      { label: "Timesheets", to: "/dashboard/manager/timesheets", icon: <Menu className="h-4 w-4" /> },
      { label: "Roster Management", to: "/dashboard/manager/roster", icon: <Menu className="h-4 w-4" /> },
      { label: "Team Onboarding", to: "/dashboard/manager/onboarding", icon: <Menu className="h-4 w-4" /> },
      { label: "Team Offboarding", to: "/dashboard/manager/offboarding", icon: <Menu className="h-4 w-4" /> },
    ],
  },
  {
    title: "Reports",
    items: [
      { label: "Attendance Reports", to: "/dashboard/manager/reports/attendance", icon: <Menu className="h-4 w-4" /> },
      { label: "Leave Reports", to: "/dashboard/manager/reports/leaves", icon: <Menu className="h-4 w-4" /> },
      { label: "Performance Reports", to: "/dashboard/manager/reports/performance", icon: <Menu className="h-4 w-4" /> },
      { label: "Team Productivity Reports", to: "/dashboard/manager/reports/productivity", icon: <Menu className="h-4 w-4" /> },
    ],
  },
  {
    title: "My Workspace",
    items: [
      { label: "My Attendance", to: "/dashboard/attendance", icon: <Menu className="h-4 w-4" /> },
      { label: "My Leaves", to: "/dashboard/leaves", icon: <Menu className="h-4 w-4" /> },
      { label: "My Payslips", to: "/dashboard/payroll/payslips", icon: <Menu className="h-4 w-4" /> },
      { label: "My Documents", to: "/dashboard/documents", icon: <Menu className="h-4 w-4" /> },
      { label: "My Assets", to: "/dashboard/assets", icon: <Menu className="h-4 w-4" /> },
      { label: "My Expenses", to: "/dashboard/expenses", icon: <Menu className="h-4 w-4" /> },
      { label: "My Profile", to: "/dashboard/employee/profile", icon: <Menu className="h-4 w-4" /> },
    ],
  },
  {
    title: "Other",
    items: [
      { label: "Notifications", to: "/dashboard/notifications", icon: <Menu className="h-4 w-4" /> },
      { label: "Settings", to: "/dashboard/settings", icon: <Menu className="h-4 w-4" /> },
      { label: "Help & Support", to: "/help", icon: <Menu className="h-4 w-4" /> },
      { label: "Logout", to: "/logout", icon: <LogOut className="h-4 w-4" /> },
    ],
  },
];

function NavItemComponent({
  item,
  isActive,
  isOpen,
  onToggle,
  level = 0,
}: {
  item: NavItem;
  isActive: boolean;
  isOpen: boolean;
  onToggle: () => void;
  level?: number;
}) {
  const hasChildren = item.children && item.children.length > 0;
  const indent = level * 16;

  if (hasChildren) {
    return (
      <Collapsible open={isOpen} onOpenChange={onToggle} className="w-full">
        <CollapsibleTrigger
          className={cn(
            "flex items-center gap-2 w-full px-3 py-2 text-sm font-medium transition-colors rounded-lg",
            "hover:bg-accent hover:text-accent-foreground",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            isActive && "bg-accent text-accent-foreground",
            level > 0 && "text-muted-foreground"
          )}
          style={{ paddingLeft: `${12 + indent}px` }}
        >
          {item.icon && <span className="shrink-0">{item.icon}</span>}
          <span className="truncate flex-1">{item.label}</span>
          {item.badge && (
            <span className="shrink-0 rounded-full bg-primary/20 text-primary text-xs px-1.5 py-0.5">
              {item.badge}
            </span>
          )}
          <ChevronDown className={cn("h-4 w-4 shrink-0 transition-transform", isOpen && "rotate-180")} />
        </CollapsibleTrigger>
        <CollapsibleContent className="data-[state=open]:animate-accordion-down data-[state=closed]:animate-accordion-up overflow-hidden">
          <div className="py-1 space-y-0.5">
            {item.children!.map((child) => (
              <NavItemComponent
                key={child.to || child.label}
                item={child}
                isActive={isActive}
                isOpen={false}
                onToggle={() => {}}
                level={level + 1}
              />
            ))}
          </div>
        </CollapsibleContent>
      </Collapsible>
    );
  }

  const isExactActive = item.exact
    ? useLocation().pathname === item.to
    : item.matchPrefixes
    ? item.matchPrefixes.some((prefix) => useLocation().pathname.startsWith(prefix))
    : item.to
    ? useLocation().pathname.startsWith(item.to)
    : false;

  const isLogout = item.to === "/logout";
  const Component = isLogout ? "button" : Link;
  const componentProps = isLogout
    ? { onClick: () => { window.location.href = "/logout"; } }
    : { to: item.to || "#" };

  return (
    <Component
      {...componentProps}
      className={cn(
        "flex items-center gap-2 px-3 py-2 text-sm font-medium transition-colors rounded-lg",
        "hover:bg-accent hover:text-accent-foreground",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        isExactActive ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:text-foreground",
        level > 0 && "text-muted-foreground",
        isLogout && "w-full text-left"
      )}
      style={{ paddingLeft: `${12 + indent}px` }}
    >
      {item.icon && <span className="shrink-0">{item.icon}</span>}
      <span className="truncate flex-1">{item.label}</span>
      {item.badge && (
        <span className="shrink-0 rounded-full bg-primary/20 text-primary text-xs px-1.5 py-0.5">
          {item.badge}
        </span>
      )}
    </Component>
  );
}

function NavSectionComponent({ section, defaultOpen = true }: { section: NavSection; defaultOpen?: boolean }) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const location = useLocation();

  const hasActiveChild = section.items.some((item) => {
    if (item.children) {
      return item.children.some((child) => {
        if (child.matchPrefixes) {
          return child.matchPrefixes.some((prefix) => location.pathname.startsWith(prefix));
        }
        return child.to ? location.pathname.startsWith(child.to) : false;
      });
    }
    if (item.matchPrefixes) {
      return item.matchPrefixes.some((prefix) => location.pathname.startsWith(prefix));
    }
    return item.to ? location.pathname.startsWith(item.to) : false;
  });

  return (
    <div className="space-y-1">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={cn(
          "flex items-center gap-2 w-full px-3 py-2 text-xs font-semibold uppercase tracking-wider transition-colors",
          "hover:text-foreground",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          hasActiveChild ? "text-foreground" : "text-muted-foreground"
        )}
        style={{ paddingLeft: "12px" }}
      >
        <span className="flex-1 text-left">{section.title}</span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 transition-transform", isOpen && "rotate-180")} />
      </button>
      <Collapsible open={isOpen} onOpenChange={setIsOpen} className="w-full">
        <CollapsibleContent className="data-[state=open]:animate-accordion-down data-[state=closed]:animate-accordion-up overflow-hidden">
          <div className="space-y-0.5 pt-1">
            {section.items.map((item) => (
              <NavItemComponent
                key={item.to || item.label}
                item={item}
                isActive={hasActiveChild}
                isOpen={item.children ? hasActiveChild : false}
                onToggle={() => {}}
              />
            ))}
          </div>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}

export function ManagerSidebar() {
  const ws = useAurix();
  const dispatch = useDispatch();
  const sidebarOpen = useSelector(selectSidebarOpen);
  const userRole = useSelector(selectUserRole);
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = () => {
    dispatch({ type: "auth/logout" });
    window.location.href = "/login";
  };

  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        className="lg:hidden fixed top-4 left-4 z-50"
        onClick={() => setMobileOpen(true)}
        aria-label="Open menu"
      >
        <Menu className="h-5 w-5" />
      </Button>

      <Button
        variant="ghost"
        size="icon"
        className="lg:hidden fixed top-4 left-16 z-50"
        onClick={() => dispatch(toggleSidebar())}
        aria-label="Toggle sidebar"
      >
        <Menu className="h-5 w-5" />
      </Button>

      <aside
        className={cn(
          "fixed lg:static inset-y-0 left-0 z-40 w-64 border-r bg-card transition-all duration-300",
          "flex flex-col",
          sidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0",
          mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        )}
        style={{ width: sidebarOpen ? "16rem" : "0", minWidth: sidebarOpen ? "16rem" : "0" }}
      >
        <div className="flex h-full flex-col">
          <div className="flex h-16 items-center justify-between border-b px-4 lg:px-6">
            <Link to="/dashboard/manager" className="flex items-center gap-2">
              <div className="h-8 w-8 rounded-lg bg-primary flex items-center justify-center">
                <span className="text-primary-foreground font-bold text-sm">OFC</span>
              </div>
              <span className="font-display font-semibold text-lg hidden lg:block">OFC360</span>
            </Link>
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              onClick={() => setMobileOpen(false)}
              aria-label="Close menu"
            >
              <X className="h-5 w-5" />
            </Button>
          </div>

          <nav className="flex-1 overflow-y-auto p-3 lg:p-4 space-y-6" role="navigation" aria-label="Manager navigation">
            {MANAGER_NAV_SECTIONS.map((section) => (
              <NavSectionComponent key={section.title} section={section} defaultOpen={section.defaultOpen} />
            ))}
          </nav>

          <div className="border-t p-4 lg:p-6">
            <div className="flex items-center gap-3 px-3 py-2">
              <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center">
                {ws.user?.fullName
                  ?.split(" ")
                  .map((n) => n[0])
                  .join("")
                  .toUpperCase() || "M"}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate">{ws.user?.fullName || "Manager"}</p>
                <p className="text-xs text-muted-foreground truncate">{ws.user?.role || "Manager"}</p>
              </div>
            </div>
            <Button
              variant="outline"
              className="w-full mt-3"
              onClick={handleLogout}
              style={{ backgroundColor: "hsl(var(--destructive))", color: "hsl(var(--destructive-foreground))", borderColor: "hsl(var(--destructive))" }}
            >
              <LogOut className="mr-2 h-4 w-4" />
              Logout
            </Button>
          </div>
        </div>
      </aside>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-background/80 lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}
    </>
  );
}

export function ManagerSidebarTrigger() {
  const dispatch = useDispatch();
  return (
    <Button variant="ghost" size="icon" onClick={() => dispatch(toggleSidebar())} aria-label="Toggle sidebar">
      <Menu className="h-5 w-5" />
    </Button>
  );
}