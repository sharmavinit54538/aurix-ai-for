import { Link } from "@tanstack/react-router";
import React, { useState, useEffect, Component, memo, type ReactNode } from "react";
import {
  AlertTriangle,
  Award,
  Briefcase,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Clock,
  CreditCard,
  Download,
  FileCheck,
  FileText,
  LogOut,
  MessageSquare,
  Package,
  RefreshCw,
  UserCheck,
  UserPlus,
  Wrench,
  X,
  Zap,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  useExecutiveDashboardData,
  type ApprovalTab,
  type DashboardLiveData,
} from "./hooks/useExecutiveDashboardData";
import { ExecutiveKpiCards } from "./components/ExecutiveKpiCards";
import { LatestAnnouncementsWidget } from "@/features/announcements/components/LatestAnnouncementsWidget";
import { useNotifications, useArchive } from "@/features/notifications";
import { formatRelativeTime } from "@/lib/notification-utils";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { GeminiIcon } from "@/components/icons/GeminiIcon";
import { statusBadgeClass } from "@/lib/status-styles";
import { getEventTypeDot } from "@/lib/color-maps";
import { toast } from "sonner";
import type {
  ApprovalItem,
  CalendarEvent,
} from "./types/executiveDashboardTypes";

// ── UI navigation config (not backend data) ───────────────────
const AI_FEATURES = [
  { title: "HR Copilot", desc: "AI-powered HR Q&A and policy guidance", link: "/ai/chat-assistant" },
  { title: "Resume Screening", desc: "Automated resume parsing & scoring", link: "/ai/recruiter" },
  { title: "AI Analytics", desc: "Predictive workforce intelligence", link: "/ai/analytics-center" },
  { title: "Policy Assistant", desc: "Instant policy answers & summaries", link: "/ai/policy-assistant" },
  { title: "AI Chat", desc: "Multi-modal HR assistant", link: "/ai/chat-assistant" },
];

const WORLD_CLOCKS = [
  { city: "Bengaluru (HQ)", tz: "Asia/Kolkata", flag: "🇮🇳" },
  { city: "London", tz: "Europe/London", flag: "🇬🇧" },
  { city: "Singapore", tz: "Asia/Singapore", flag: "🇸🇬" },
  { city: "San Francisco", tz: "America/Los_Angeles", flag: "🇺🇸" },
];


// ── Shared chart tooltip style ────────────────────────────────
const chartTooltipStyle = {
  backgroundColor: "hsl(var(--card))",
  border: "1px solid hsl(var(--border))",
  borderRadius: 8,
  fontSize: 12,
  color: "hsl(var(--foreground))",
};

// ── Shared card wrapper ───────────────────────────────────────
function Card({
  children,
  className = "",
  noPad = false,
}: {
  children: React.ReactNode;
  className?: string;
  noPad?: boolean;
}) {
  return (
    <div
      className={`rounded-xl border border-border bg-card shadow-xs ${
        noPad ? "" : "p-5"
      } ${className}`}
    >
      {children}
    </div>
  );
}

// ── Resilient Widget Error Boundary ───────────────────────────
interface WidgetErrorBoundaryProps {
  name?: string;
  children: ReactNode;
}

interface WidgetErrorBoundaryState {
  hasError: boolean;
}

class WidgetErrorBoundary extends Component<WidgetErrorBoundaryProps, WidgetErrorBoundaryState> {
  constructor(props: WidgetErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): WidgetErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error(`Error in widget "${this.props.name || "DashboardWidget"}":`, error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="rounded-xl border border-destructive/20 bg-destructive/10 p-4 text-center">
          <div className="flex flex-col items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-destructive" />
            <p className="text-xs font-medium text-destructive">
              Unable to load {this.props.name || "this section"}
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => this.setState({ hasError: false })}
              className="h-7 border-destructive/30 text-xs text-destructive hover:bg-destructive/20 cursor-pointer"
            >
              Retry
            </Button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function SectionHeader({
  title,
  subtitle,
  link,
  linkLabel = "View more",
  action,
}: {
  title: string;
  subtitle?: string;
  link?: string;
  linkLabel?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-4 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="font-display text-base sm:text-lg font-semibold tracking-tight text-foreground">{title}</h2>
        {subtitle && (
          <p className="mt-0.5 text-sm text-muted-foreground">{subtitle}</p>
        )}
      </div>
      {action ||
        (link && (
          <Link
            to={link as any}
            className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground/80 transition-colors hover:border-primary/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {linkLabel} <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        ))}
    </div>
  );
}

const ICON_MAP: Record<string, React.ElementType> = {
  Package, UserCheck, CheckCircle2, AlertTriangle, Clock, Wrench,
  UserPlus, Briefcase, FileText, CreditCard, MessageSquare, ClipboardCheck,
  LogOut, FileCheck, Award,
};

function EmptyStateBlock({ message, className = "min-h-[140px]" }: { message: string; className?: string }) {
  return (
    <div
      className={`flex h-full items-center justify-center rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground ${className}`}
    >
      {message}
    </div>
  );
}

function ListSkeletonBlock({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className="h-12 animate-pulse rounded-lg bg-muted/45" />
      ))}
    </div>
  );
}

function formatEventDate(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value || "TBD";
  return parsed.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

// ── 2. Quick Actions Strip ────────────────────────────────────
const QUICK_ACTIONS = [
  { label: "Add Employee", icon: UserPlus, link: "/dashboard/employees?action=add" },
  { label: "Create Job", icon: Briefcase, link: "/dashboard/recruitment/jobs/new" },
  { label: "Run Payroll", icon: CreditCard, link: "/dashboard/payroll" },
  { label: "Start Onboarding", icon: UserCheck, link: "/dashboard/onboarding-checklist" },
  { label: "Approve Leave", icon: FileText, link: "/dashboard/leaves" },
  { label: "Assign Asset", icon: Package, link: "/dashboard/assets" },
  { label: "Generate Report", icon: Download, link: "/dashboard/reports" },
  { label: "AI Copilot", icon: GeminiIcon, link: "/ai/chat-assistant" },
];

const QuickActions = memo(function QuickActions() {
  return (
    <section aria-label="Quick actions">
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-8">
        {QUICK_ACTIONS.map((a) => {
          const Icon = a.icon;
          return (
            <Link
              key={a.label}
              to={a.link as any}
              className="group flex min-h-[84px] flex-col items-center justify-center gap-2 rounded-xl border border-border bg-card p-3 text-center shadow-xs transition-colors hover:border-primary/35 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                <Icon className="h-4 w-4" />
              </div>
              <span className="text-[13px] font-medium leading-snug text-foreground/90 group-hover:text-foreground break-words">
                {a.label}
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
});

// ── 3. KPI Cards -> ExecutiveKpiCards ────────────────────────

// ── 4. HR Operations Center (Approvals) ──────────────────────
const APPROVAL_TABS: readonly ApprovalTab[] = ["Leave", "Attendance", "Recruitment", "Onboarding", "Exit", "Assets", "Documents", "Expenses"];

function ApprovalCenter({
  approvals,
  processingId,
  onDecision,
  loading,
}: {
  approvals: Record<ApprovalTab, ApprovalItem[]>;
  processingId: string | null;
  onDecision: (tab: ApprovalTab, item: ApprovalItem, decision: "approved" | "rejected") => Promise<void>;
  loading: boolean;
}) {
  const [activeTab, setActiveTab] = useState<ApprovalTab>("Leave");
  const items = approvals[activeTab] ?? [];

  async function handleAction(item: ApprovalItem, decision: "approved" | "rejected") {
    try {
      await onDecision(activeTab, item, decision);
      if (decision === "approved") {
        toast.success(`Approved ${activeTab.toLowerCase()} request for ${item.name}`);
      } else {
        toast.info(`Rejected ${activeTab.toLowerCase()} request for ${item.name}`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : `Unable to process ${activeTab.toLowerCase()} request`);
    }
  }

  return (
    <div>
      <Card>
        <SectionHeader
          title="HR Operations Center"
          subtitle="Unified approval hub across all modules"
          link="/dashboard/hr-ops"
        />
        {/* Tabs */}
        <div className="mb-4 flex gap-1.5 overflow-x-auto rounded-lg bg-muted p-1">
          {APPROVAL_TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`shrink-0 rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                activeTab === tab
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {tab}
              {(approvals[tab]?.length ?? 0) > 0 && (
                <span
                  className={`ml-1.5 rounded-full px-1.5 py-0.5 text-xs font-semibold tabular-nums ${
                    activeTab === tab ? "bg-primary/15 text-primary" : "bg-background/70 text-muted-foreground"
                  }`}
                >
                  {approvals[tab]?.length ?? 0}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Pending Approvals List */}
        <div key={activeTab}>
          {loading && items.length === 0 ? (
            <ListSkeletonBlock rows={3} />
          ) : items.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border py-6 text-center text-sm text-muted-foreground">
              All {activeTab.toLowerCase()} approvals are cleared.
            </div>
          ) : (
            <div className="divide-y divide-border rounded-lg border border-border">
              {items.map((item) => {
                const isBusy = processingId === item.id;
                return (
                  <div
                    key={item.id}
                    className="flex flex-col gap-3 px-4 py-3 transition-colors hover:bg-muted/35 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium text-foreground">{item.name}</span>
                        {item.urgent && (
                          <Badge variant="destructive" className="px-1.5 py-0 text-xs">
                            Urgent
                          </Badge>
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                        <span>{item.department}</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.type}</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.detail}</span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
                      <span className="text-xs text-muted-foreground">{item.requestedAt}</span>
                      <div className="flex shrink-0 gap-1.5">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => void handleAction(item, "approved")}
                          className="h-8 border-emerald-300 text-[13px] text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800/60 dark:text-emerald-300 dark:hover:bg-emerald-950/40"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => void handleAction(item, "rejected")}
                          className="h-8 border-destructive/35 text-[13px] text-destructive hover:bg-destructive/10"
                        >
                          <X className="h-3.5 w-3.5" /> Reject
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}

// ── 5. Recruitment Dashboard ──────────────────────────────────
function RecruitmentDashboard({
  pipeline,
  activeJobs,
  interviewsToday,
  loading,
}: {
  pipeline: DashboardLiveData["recruitment"]["pipeline"];
  activeJobs: DashboardLiveData["activeJobsList"];
  interviewsToday: DashboardLiveData["recruitment"]["interviewsToday"];
  loading: boolean;
}) {
  const hasPipeline = pipeline.some((p) => p.count > 0);

  return (
    <div>
      <Card>
        <SectionHeader
          title="Recruitment Dashboard"
          subtitle="Hiring pipeline and active roles"
          link="/dashboard/recruitment"
        />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Pipeline funnel */}
          <div>
            <p className="mb-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">Candidate Pipeline</p>
            <div className="h-56">
              {loading && pipeline.length === 0 ? (
                <div className="h-full animate-pulse rounded-lg bg-muted/45" />
              ) : !hasPipeline ? (
                <EmptyStateBlock message="No active candidates in the recruitment pipeline yet." />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={pipeline} layout="vertical" margin={{ left: 0, right: 16, top: 0, bottom: 0 }}>
                    <CartesianGrid stroke="hsl(var(--border))" horizontal={false} />
                    <XAxis type="number" stroke="hsl(var(--muted-foreground))" tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={false} />
                    <YAxis type="category" dataKey="stage" stroke="hsl(var(--muted-foreground))" tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={false} width={72} />
                    <Tooltip
                      contentStyle={chartTooltipStyle}
                      itemStyle={{ color: "hsl(var(--foreground))" }}
                      labelStyle={{ color: "hsl(var(--foreground))" }}
                    />
                    <Bar dataKey="count" radius={[0, 6, 6, 0]} fill="hsl(var(--primary))" />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* Active jobs + today's interviews */}
          <div className="space-y-4">
            <div>
              <p className="mb-2 text-xs font-medium text-muted-foreground uppercase tracking-wider">Active Jobs</p>
              {loading && activeJobs.length === 0 ? (
                <ListSkeletonBlock rows={2} />
              ) : activeJobs.length === 0 ? (
                <EmptyStateBlock message="No active job openings." className="min-h-[84px]" />
              ) : (
                <div className="divide-y divide-border rounded-lg border border-border">
                  {activeJobs.map((job) => (
                    <div
                      key={job.id}
                      className="flex items-center justify-between gap-2 px-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-foreground">{job.title}</div>
                        <div className="text-xs text-muted-foreground">{job.dept} · {job.posted}</div>
                      </div>
                      <Badge variant="outline" className={`shrink-0 ${statusBadgeClass(job.status || "active")}`}>
                        {job.applicants} applicants
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <p className="mb-2 text-xs font-medium text-muted-foreground uppercase tracking-wider">Interviews Today</p>
              {loading && interviewsToday.length === 0 ? (
                <ListSkeletonBlock rows={2} />
              ) : interviewsToday.length === 0 ? (
                <EmptyStateBlock message="No interviews scheduled for today." className="min-h-[84px]" />
              ) : (
                <div className="divide-y divide-border rounded-lg border border-border">
                  {interviewsToday.map((iv) => (
                    <div
                      key={iv.id}
                      className="flex items-center gap-3 px-3 py-2.5"
                    >
                      <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                        <CalendarDays className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium text-foreground">{iv.candidate}</div>
                        <div className="truncate text-xs text-muted-foreground">{iv.role} · {iv.type}</div>
                      </div>
                      <div className="shrink-0 text-xs font-medium text-muted-foreground">{iv.time}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}

// ── 6. Attendance Analytics ───────────────────────────────────
const AttendanceAnalytics = memo(function AttendanceAnalytics({
  data,
  loading,
}: {
  data: DashboardLiveData["attendanceAnalytics"];
  loading: boolean;
}) {
  return (
    <div>
      <Card>
        <SectionHeader
          title="Attendance Analytics"
          subtitle="Weekly trends and department breakdown"
          link="/dashboard/attendance"
        />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div>
            <p className="mb-2 text-xs font-medium text-muted-foreground uppercase tracking-wider">Daily Attendance — This Week</p>
            <div className="h-52">
              {loading && data.weekly.length === 0 ? (
                <div className="h-full animate-pulse rounded-lg bg-muted/45" />
              ) : data.weekly.length === 0 ? (
                <EmptyStateBlock message="No weekly attendance records yet." />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.weekly} margin={{ top: 6, right: 8, left: -16, bottom: 0 }}>
                    <defs>
                      <linearGradient id="attGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="hsl(var(--border))" vertical={false} />
                    <XAxis dataKey="day" stroke="hsl(var(--muted-foreground))" tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={false} />
                    <YAxis stroke="hsl(var(--muted-foreground))" tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={false} />
                    <Tooltip contentStyle={chartTooltipStyle} itemStyle={{ color: "hsl(var(--foreground))" }} labelStyle={{ color: "hsl(var(--foreground))" }} />
                    <Area type="monotone" dataKey="present" stroke="hsl(var(--primary))" strokeWidth={2} fill="url(#attGrad)" name="Present" />
                    <Area type="monotone" dataKey="late" stroke="hsl(var(--muted-foreground))" strokeWidth={1.5} fill="transparent" name="Late" />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-medium text-muted-foreground uppercase tracking-wider">Dept Attendance %</p>
            <div className="h-52">
              {loading && data.byDepartment.length === 0 ? (
                <div className="h-full animate-pulse rounded-lg bg-muted/45" />
              ) : data.byDepartment.length === 0 ? (
                <EmptyStateBlock message="No department attendance metrics yet." />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.byDepartment} margin={{ top: 6, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid stroke="hsl(var(--border))" vertical={false} />
                    <XAxis dataKey="name" stroke="hsl(var(--muted-foreground))" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={false} />
                    <YAxis stroke="hsl(var(--muted-foreground))" tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={false} domain={[0, 100]} />
                    <Tooltip contentStyle={chartTooltipStyle} itemStyle={{ color: "hsl(var(--foreground))" }} labelStyle={{ color: "hsl(var(--foreground))" }} formatter={(v) => [`${v}%`, "Attendance"]} />
                    <Bar dataKey="value" radius={[6, 6, 0, 0]} fill="hsl(var(--primary))" />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
});

// ── 7. Payroll Overview ───────────────────────────────────────
const PayrollOverview = memo(function PayrollOverview({
  data,
  loading,
}: {
  data: DashboardLiveData["payrollOverview"];
  loading: boolean;
}) {
  const statusItems = data.payrollStatus;
  const totalCostText = data.totalCostFormatted;
  const chartData = data.monthlySalaryCostChart;

  return (
    <div>
      <Card>
        <SectionHeader title="Payroll Overview" subtitle="Monthly salary cost & status" link="/dashboard/payroll" />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {/* Status summary */}
          <div className="space-y-2.5">
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Payroll Status</p>
            {statusItems.map((s) => (
              <div
                key={s.label}
                className="flex items-center justify-between rounded-lg bg-muted/40 px-4 py-3"
              >
                <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                  <span className="h-2 w-2 rounded-full bg-primary shrink-0" />
                  {s.label}
                </div>
                <span className="font-display text-lg font-semibold tabular-nums text-foreground">{s.value}</span>
              </div>
            ))}
            <div className="rounded-lg border border-border bg-muted/25 px-4 py-3">
              <div className="text-xs text-muted-foreground">Total Cost This Month</div>
              <div className="mt-1 font-display text-2xl font-bold tabular-nums text-foreground">{totalCostText}</div>
            </div>
          </div>

          {/* Monthly chart */}
          <div className="lg:col-span-2">
            <p className="mb-2 text-xs font-medium text-muted-foreground uppercase tracking-wider">Monthly Salary Cost (Lakhs ₹)</p>
            <div className="h-56">
              {loading && chartData.length === 0 ? (
                <div className="h-full animate-pulse rounded-lg bg-muted/45" />
              ) : chartData.length === 0 ? (
                <EmptyStateBlock message="No monthly payroll runs recorded yet." />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 6, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid stroke="hsl(var(--border))" vertical={false} />
                    <XAxis dataKey="month" stroke="hsl(var(--muted-foreground))" tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={false} />
                    <YAxis stroke="hsl(var(--muted-foreground))" tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={false} />
                    <Tooltip
                      contentStyle={chartTooltipStyle}
                      itemStyle={{ color: "hsl(var(--foreground))" }}
                      labelStyle={{ color: "hsl(var(--foreground))" }}
                      formatter={(v) => [`₹${v}L`, "Payroll"]}
                    />
                    <Bar dataKey="cost" radius={[6, 6, 0, 0]} fill="hsl(var(--primary))" />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
});

// ── 8. Asset Management Overview ─────────────────────────────
function AssetOverview({
  items,
  loading,
}: {
  items: DashboardLiveData["assetStats"];
  loading: boolean;
}) {
  return (
    <div>
      <Card>
        <SectionHeader title="Asset Management" subtitle="Company asset inventory at a glance" link="/dashboard/assets" />
        {loading && items.length === 0 ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="h-28 animate-pulse rounded-lg bg-muted/45" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <EmptyStateBlock message="No asset records found yet." />
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {items.map((a) => {
              const Icon = ICON_MAP[a.icon] ?? Package;
              return (
                <div
                  key={a.label}
                  className="flex flex-col items-center gap-2 rounded-lg bg-muted/35 p-4 text-center"
                >
                  <div className="grid h-9 w-9 place-items-center rounded-lg bg-primary/10 text-primary">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="font-display text-2xl font-bold tabular-nums text-foreground">{a.value}</div>
                  <div className="text-xs font-medium leading-snug text-muted-foreground">{a.label}</div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}

// ── 9. Onboarding Center ──────────────────────────────────────
function OnboardingCenter({
  stages,
  loading,
}: {
  stages: DashboardLiveData["onboardingStages"];
  loading: boolean;
}) {
  const total = stages.reduce((s, o) => s + o.count, 0);
  return (
    <div>
      <Card>
        <SectionHeader title="Onboarding Center" subtitle="New employee journey tracking" link="/dashboard/onboarding-checklist" />
        {loading && stages.length === 0 ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div key={idx} className="h-24 animate-pulse rounded-lg bg-muted/45" />
            ))}
          </div>
        ) : stages.length === 0 ? (
          <EmptyStateBlock message="No onboarding records found yet." />
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {stages.map((s) => (
              <div key={s.label} className="rounded-lg bg-muted/35 p-3.5 text-center">
                <div className="font-display text-2xl font-bold tabular-nums text-foreground">{s.count}</div>
                <div className="mt-1 text-xs font-medium text-muted-foreground">{s.label}</div>
                <div className="mt-2">
                  <Progress
                    value={total > 0 ? (s.count / total) * 100 : 0}
                    className="h-1.5 w-full"
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

// ── 10. Exit Management ───────────────────────────────────────
function ExitManagement({
  stages,
  loading,
}: {
  stages: DashboardLiveData["exitStages"];
  loading: boolean;
}) {
  return (
    <div>
      <Card>
        <SectionHeader title="Exit Management" subtitle="Offboarding pipeline status" link="/dashboard/exit" />
        {loading && stages.length === 0 ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div key={idx} className="h-24 animate-pulse rounded-lg bg-muted/45" />
            ))}
          </div>
        ) : stages.length === 0 ? (
          <EmptyStateBlock message="No exit requests recorded yet." />
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {stages.map((s) => {
              const Icon = ICON_MAP[s.icon] ?? Clock;
              return (
                <div key={s.label} className="rounded-lg bg-muted/35 p-3.5 text-center">
                  <div className="mx-auto mb-2 grid h-9 w-9 place-items-center rounded-lg bg-primary/10 text-primary">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="font-display text-2xl font-bold tabular-nums text-foreground">{s.count}</div>
                  <div className="mt-1 text-xs font-medium text-muted-foreground">{s.label}</div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}

// ── 11. Documents Center ──────────────────────────────────────
function DocumentsCenter({
  data,
  loading,
}: {
  data: DashboardLiveData["documentsOverview"];
  loading: boolean;
}) {
  const recent = data.recent ?? [];

  return (
    <div>
      <Card>
        <SectionHeader title="Documents Center" subtitle="Document status and verifications" link="/dashboard/documents" />
        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { label: "Missing/Rejected", value: data.missing },
            { label: "Pending Review", value: data.pending },
            { label: "Expiring Soon", value: data.expiring },
            { label: "Total Documents", value: data.total },
          ].map((s) => (
            <div key={s.label} className="rounded-lg bg-muted/35 p-3.5 text-center">
              <div className="font-display text-2xl font-bold tabular-nums text-foreground">{s.value}</div>
              <div className="mt-1 text-xs text-muted-foreground">{s.label}</div>
            </div>
          ))}
        </div>
        <p className="mb-2 text-xs font-medium text-muted-foreground uppercase tracking-wider">Recent Uploads</p>
        <div>
          {loading && recent.length === 0 ? (
            <ListSkeletonBlock rows={3} />
          ) : recent.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border py-6 text-center">
              <FileText className="mb-1.5 h-7 w-7 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">No recent documents uploaded</p>
              <Link to="/dashboard/documents" className="mt-2 text-[13px] font-medium text-primary hover:underline">
                Upload or manage documents &rarr;
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-border rounded-lg border border-border">
              {recent.map((d) => (
                <div key={d.id} className="flex items-center gap-3 px-3 py-2.5 transition-colors hover:bg-muted/35">
                  <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-foreground">{d.name}</div>
                    <div className="text-xs text-muted-foreground">{d.uploadDate || "Recent"}</div>
                  </div>
                  <Badge
                    variant="outline"
                    className={`shrink-0 text-xs ${statusBadgeClass(d.status)}`}
                  >
                    {d.status}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}

// ── 12. AI Command Center ─────────────────────────────────────
function AICommandCenter({
  data,
  loading,
}: {
  data: DashboardLiveData["aiCommandCenter"];
  loading: boolean;
}) {
  return (
    <div>
      <Card>
        <SectionHeader title="AI Command Center" subtitle="Powered by OFC360" link="/ai" />
        {/* Metrics row */}
        <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {loading && data.metrics.length === 0
            ? Array.from({ length: 4 }).map((_, idx) => (
                <div key={idx} className="h-20 animate-pulse rounded-lg bg-muted/45" />
              ))
            : data.metrics.map((m) => (
                <div key={m.label} className="rounded-lg bg-muted/35 p-3.5 text-center">
                  <div className="font-display text-xl font-bold tabular-nums text-foreground">{m.value}</div>
                  <div className="mt-0.5 text-xs text-muted-foreground">{m.label}</div>
                  {m.change && <div className="mt-1 text-xs font-medium text-primary">{m.change}</div>}
                </div>
              ))}
        </div>

        {/* Feature cards */}
        <div className="mb-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
          {AI_FEATURES.map((f) => (
            <Link key={f.title} to={f.link as any} className="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg">
              <div className="group flex h-full flex-col gap-2 rounded-lg border border-border bg-background/50 p-3.5 transition-colors hover:border-primary/35 hover:bg-muted/40">
                <div className="grid h-8 w-8 place-items-center rounded-lg bg-primary/10 text-primary">
                  <GeminiIcon className="h-4 w-4" />
                </div>
                <div className="text-[13px] font-semibold text-foreground">{f.title}</div>
                <div className="text-xs text-muted-foreground leading-relaxed">{f.desc}</div>
              </div>
            </Link>
          ))}
        </div>

        {/* Recent activity */}
        <p className="mb-2 text-xs font-medium text-muted-foreground uppercase tracking-wider">Recent AI Activity</p>
        {loading && data.recent.length === 0 ? (
          <ListSkeletonBlock rows={2} />
        ) : data.recent.length === 0 ? (
          <EmptyStateBlock message="No recent AI activity recorded yet." className="min-h-[84px]" />
        ) : (
          <div className="divide-y divide-border rounded-lg border border-border">
            {data.recent.map((r, i) => (
              <div key={`${r.action}_${i}`} className="flex items-center gap-3 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <span className="text-sm font-medium text-foreground">{r.action}: </span>
                  <span className="text-sm text-muted-foreground">{r.detail}</span>
                </div>
                <div className="shrink-0 text-xs text-muted-foreground">{r.time}</div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

// ── 13. Executive Analytics ───────────────────────────────────
function ExecutiveAnalytics({
  data,
  loading,
}: {
  data: DashboardLiveData["executiveAnalytics"];
  loading: boolean;
}) {
  return (
    <div>
      <Card>
        <SectionHeader title="Executive Analytics" subtitle="Key workforce metrics and trends" link="/dashboard/reports" />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {/* Headcount Growth */}
          <div>
            <p className="mb-2 text-xs font-medium text-muted-foreground uppercase tracking-wider">Headcount Growth</p>
            <div className="h-44">
              {loading && data.headcountGrowth.length === 0 ? (
                <div className="h-full animate-pulse rounded-lg bg-muted/45" />
              ) : data.headcountGrowth.length === 0 ? (
                <EmptyStateBlock message="No headcount history available yet." />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.headcountGrowth} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                    <defs>
                      <linearGradient id="hcGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="hsl(var(--border))" vertical={false} />
                    <XAxis dataKey="month" stroke="hsl(var(--muted-foreground))" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={false} />
                    <YAxis stroke="hsl(var(--muted-foreground))" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={false} allowDecimals={false} />
                    <Tooltip contentStyle={chartTooltipStyle} itemStyle={{ color: "hsl(var(--foreground))" }} labelStyle={{ color: "hsl(var(--foreground))" }} />
                    <Area type="monotone" dataKey="headcount" stroke="hsl(var(--primary))" strokeWidth={2} fill="url(#hcGrad)" />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* Attrition Rate */}
          <div>
            <p className="mb-2 text-xs font-medium text-muted-foreground uppercase tracking-wider">Attrition Rate (%)</p>
            <div className="h-44">
              {loading && data.attritionRate.length === 0 ? (
                <div className="h-full animate-pulse rounded-lg bg-muted/45" />
              ) : data.attritionRate.length === 0 ? (
                <EmptyStateBlock message="No attrition trend data available yet." />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.attritionRate} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid stroke="hsl(var(--border))" vertical={false} />
                    <XAxis dataKey="month" stroke="hsl(var(--muted-foreground))" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={false} />
                    <YAxis stroke="hsl(var(--muted-foreground))" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={false} />
                    <Tooltip contentStyle={chartTooltipStyle} itemStyle={{ color: "hsl(var(--foreground))" }} labelStyle={{ color: "hsl(var(--foreground))" }} formatter={(v) => [`${v}%`, "Attrition"]} />
                    <Line type="monotone" dataKey="rate" stroke="hsl(var(--destructive))" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* Gender Diversity donut */}
          <div>
            <p className="mb-2 text-xs font-medium text-muted-foreground uppercase tracking-wider">Gender Diversity</p>
            <div className="h-44">
              {loading && data.genderDiversity.length === 0 ? (
                <div className="h-full animate-pulse rounded-lg bg-muted/45" />
              ) : data.genderDiversity.length === 0 ? (
                <EmptyStateBlock message="No diversity metrics available yet." />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.genderDiversity}
                      cx="50%"
                      cy="50%"
                      innerRadius={40}
                      outerRadius={65}
                      dataKey="value"
                      paddingAngle={3}
                    >
                      {data.genderDiversity.map((_, i) => (
                        <Cell key={i} fill={i === 0 ? "hsl(var(--primary))" : i === 1 ? "hsl(var(--muted-foreground))" : "hsl(var(--chart-2))"} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={chartTooltipStyle} itemStyle={{ color: "hsl(var(--foreground))" }} labelStyle={{ color: "hsl(var(--foreground))" }} />
                    <Legend iconSize={10} wrapperStyle={{ fontSize: 12, color: "hsl(var(--muted-foreground))" }} />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* Salary Distribution */}
          <div>
            <p className="mb-2 text-xs font-medium text-muted-foreground uppercase tracking-wider">Salary Distribution</p>
            <div className="h-44">
              {loading && data.salaryDistribution.length === 0 ? (
                <div className="h-full animate-pulse rounded-lg bg-muted/45" />
              ) : data.salaryDistribution.length === 0 ? (
                <EmptyStateBlock message="No salary structure distribution yet." />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.salaryDistribution} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid stroke="hsl(var(--border))" vertical={false} />
                    <XAxis dataKey="band" stroke="hsl(var(--muted-foreground))" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={false} />
                    <YAxis stroke="hsl(var(--muted-foreground))" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={false} allowDecimals={false} />
                    <Tooltip contentStyle={chartTooltipStyle} itemStyle={{ color: "hsl(var(--foreground))" }} labelStyle={{ color: "hsl(var(--foreground))" }} />
                    <Bar dataKey="employees" radius={[4, 4, 0, 0]} fill="hsl(var(--primary))" />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* Dept Distribution */}
          <div className="lg:col-span-2">
            <p className="mb-2 text-xs font-medium text-muted-foreground uppercase tracking-wider">Department Distribution</p>
            <div className="h-44">
              {loading && data.deptDistribution.length === 0 ? (
                <div className="h-full animate-pulse rounded-lg bg-muted/45" />
              ) : data.deptDistribution.length === 0 ? (
                <EmptyStateBlock message="No department headcount breakdown yet." />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.deptDistribution} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid stroke="hsl(var(--border))" vertical={false} />
                    <XAxis dataKey="dept" stroke="hsl(var(--muted-foreground))" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={false} />
                    <YAxis stroke="hsl(var(--muted-foreground))" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={false} allowDecimals={false} />
                    <Tooltip contentStyle={chartTooltipStyle} itemStyle={{ color: "hsl(var(--foreground))" }} labelStyle={{ color: "hsl(var(--foreground))" }} />
                    <Bar dataKey="employees" radius={[4, 4, 0, 0]} fill="hsl(var(--primary))" />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}

// ── 14. Company Calendar ──────────────────────────────────────
function CompanyCalendar({
  events,
  loading,
}: {
  events: CalendarEvent[];
  loading: boolean;
}) {
  return (
    <div>
      <Card>
        <SectionHeader title="Company Calendar" subtitle="Upcoming meetings, holidays & key dates" link="/dashboard/attendance/holidays" />
        {loading && events.length === 0 ? (
          <ListSkeletonBlock rows={3} />
        ) : events.length === 0 ? (
          <EmptyStateBlock message="No upcoming holidays or company events." />
        ) : (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {events.map((ev) => (
              <div
                key={ev.id}
                className="flex items-start gap-3 rounded-lg bg-muted/35 px-3.5 py-2.5"
              >
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${getEventTypeDot(ev.type)}`} />
                <CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-foreground">{ev.title}</div>
                  <div className="text-xs text-muted-foreground">
                    {formatEventDate(ev.date)}
                    {ev.time ? ` · ${ev.time}` : ""}
                  </div>
                </div>
                <Badge variant="outline" className={`ml-auto shrink-0 capitalize text-xs ${statusBadgeClass(ev.type)}`}>
                  {ev.type}
                </Badge>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

// ── 15. Live Activity Feed ────────────────────────────────────
function ActivityFeed({
  items,
  loading,
}: {
  items: DashboardLiveData["activityFeed"];
  loading: boolean;
}) {
  return (
    <div>
      <Card>
        <SectionHeader title="Live Activity Feed" subtitle="Real-time HR system activity" link="/dashboard/hr-operations/timeline" />
        {loading && items.length === 0 ? (
          <ListSkeletonBlock rows={4} />
        ) : items.length === 0 ? (
          <EmptyStateBlock message="No recent HR activity recorded yet." />
        ) : (
          <div className="divide-y divide-border rounded-lg border border-border max-h-96 overflow-y-auto">
            {items.map((a) => {
              const Icon = ICON_MAP[a.icon] ?? Zap;
              return (
                <div
                  key={a.id}
                  className="flex items-start gap-3 px-3.5 py-3"
                >
                  <div className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                    <Icon className="h-3.5 w-3.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-foreground">{a.text}</p>
                    <p className="text-xs text-muted-foreground">{a.user}</p>
                  </div>
                  <div className="shrink-0 text-xs text-muted-foreground">{a.time}</div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}

// ── 16. Smart Notification Center ────────────────────────────
function NotificationCenter() {
  const { items } = useNotifications({ priority: "high,critical", limit: 5 });
  const archiveMutation = useArchive();

  return (
    <div>
      <Card>
        <SectionHeader
          title="Priority Alerts"
          subtitle="Compliance notices & system exceptions"
          link="/dashboard/notifications"
        />
        <div>
          {items.length > 0 ? (
            <div className="divide-y divide-border rounded-lg border border-border">
              {items.map((n) => (
                <div
                  key={n.id}
                  className="flex items-start gap-3 px-3.5 py-3"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-foreground">{n.title}</span>
                      <Badge variant="outline" className={`shrink-0 text-xs capitalize ${statusBadgeClass(n.priority)}`}>
                        {n.category.replace(/_/g, " ")}
                      </Badge>
                    </div>
                    <div className="mt-0.5 text-xs text-muted-foreground">{n.body}</div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="text-xs text-muted-foreground font-mono">
                      {formatRelativeTime(n.createdAt)}
                    </span>
                    <button
                      type="button"
                      onClick={() => archiveMutation.mutate(n.id)}
                      className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                      aria-label="Dismiss notification"
                      title="Dismiss"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-8 text-center text-sm text-muted-foreground">
              <CheckCircle2 className="mx-auto mb-2 h-8 w-8 text-primary" />
              All caught up! No active high-priority alerts.
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}

// ── 17. Department Performance Cards ─────────────────────────
function DepartmentPerformance({
  items,
  loading,
}: {
  items: DashboardLiveData["deptPerformance"];
  loading: boolean;
}) {
  return (
    <div>
      <Card>
        <SectionHeader title="Department Performance" subtitle="Workforce metrics by department" link="/dashboard/departments" />
        {loading && items.length === 0 ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div key={idx} className="h-36 animate-pulse rounded-lg bg-muted/45" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <EmptyStateBlock message="No department metrics available yet." />
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((d) => (
              <div
                key={d.name}
                className="rounded-lg border border-border bg-muted/20 p-4"
              >
                <div className="mb-3 flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-foreground">{d.name}</span>
                  <Badge variant="outline" className="text-xs">
                    {d.headcount} employees
                  </Badge>
                </div>
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">Attendance</span>
                    <span className="font-medium text-foreground">{d.attendance}%</span>
                  </div>
                  <Progress value={d.attendance} className="h-1.5" />
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">Productivity</span>
                    <span className="font-medium text-foreground">{d.productivity}%</span>
                  </div>
                  <Progress value={d.productivity} className="h-1.5" />
                  <div className="mt-1 flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">Open Positions</span>
                    <span className="font-semibold text-foreground">{d.openPositions} open</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

// ── 18. Reports Center ────────────────────────────────────────
const REPORT_CARD_ITEMS = [
  { label: "Attendance", link: "/dashboard/attendance" },
  { label: "Payroll", link: "/dashboard/payroll/reports" },
  { label: "Recruitment", link: "/dashboard/recruitment/reports", isLong: true },
  { label: "Assets", link: "/dashboard/assets" },
  { label: "Leave", link: "/dashboard/leaves" },
  { label: "Exit", link: "/dashboard/exit" },
  { label: "Analytics", link: "/dashboard/recruitment/analytics" },
];

function ReportsCenter() {
  return (
    <div>
      <Card>
        <SectionHeader
          title="Reports Center"
          subtitle="One-click report generation"
          link="/dashboard/reports"
        />

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
          {REPORT_CARD_ITEMS.map((r) => (
            <Link
              key={r.label}
              to={r.link as any}
              className="group flex min-h-[82px] flex-col items-center justify-center gap-2 rounded-lg border border-border bg-background/50 px-3 py-3 text-center transition-colors hover:border-primary/35 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                <Download className="h-4 w-4" />
              </div>
              <span className="text-[13px] font-medium leading-snug text-foreground break-words">
                {r.label}
              </span>
            </Link>
          ))}
        </div>
      </Card>
    </div>
  );
}

// ── 19. Enterprise Widgets ────────────────────────────────────
function WorldClock() {
  const [clocks, setClocks] = useState<{ city: string; time: string; flag: string }[]>([]);
  useEffect(() => {
    if (WORLD_CLOCKS.length === 0) return;
    function update() {
      setClocks(
        WORLD_CLOCKS.map((wc) => ({
          city: wc.city,
          flag: wc.flag,
          time: new Date().toLocaleTimeString("en-US", {
            timeZone: wc.tz,
            hour: "2-digit",
            minute: "2-digit",
            hour12: false,
          }),
        }))
      );
    }
    update();
    const t = setInterval(update, 30_000);
    return () => clearInterval(t);
  }, []);

  return (
    <Card>
      <SectionHeader title="World Clock" />
      <div className="grid grid-cols-2 gap-2.5">
        {clocks.map((c) => (
          <div key={c.city} className="flex items-center gap-2.5 rounded-lg bg-muted/35 px-3 py-2.5">
            <span className="text-lg">{c.flag}</span>
            <div>
              <div className="text-xs text-muted-foreground">{c.city}</div>
              <div className="font-display text-base font-semibold tabular-nums text-foreground">{c.time}</div>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

function ScoreWidgets({
  items,
  loading,
}: {
  items: DashboardLiveData["companyScores"];
  loading: boolean;
}) {
  return (
    <Card>
      <SectionHeader title="Company Scores" subtitle="Health, Satisfaction & Productivity" />
      {loading && items.length === 0 ? (
        <ListSkeletonBlock rows={3} />
      ) : items.length === 0 ? (
        <EmptyStateBlock message="No company health scores computed yet." />
      ) : (
        <div className="space-y-4">
          {items.map((w) => (
            <div key={w.label}>
              <div className="mb-1 flex items-center justify-between text-[13px]">
                <span className="font-medium text-foreground">{w.label}</span>
                <span className="font-semibold tabular-nums text-foreground">
                  {w.value}/{w.max}
                </span>
              </div>
              <Progress
                value={w.max > 0 ? (w.value / w.max) * 100 : 0}
                className="h-2 w-full"
              />
              <p className="mt-1 text-xs text-muted-foreground">{w.description}</p>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

// ── Main Executive Dashboard ──────────────────────────────────
export function ExecutiveDashboard() {
  const live = useExecutiveDashboardData();

  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <Button asChild size="sm">
          <Link to={"/dashboard/employees?action=add" as any}>
            <UserPlus className="h-4 w-4" />
            Add employee
          </Link>
        </Button>
      </div>

      {/* Live Error Banner if an API had issues */}
      {live.error && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" />
            <span>Some live metrics could not be loaded ({live.error}).</span>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={live.refetch}
            disabled={live.loading}
            className="h-8 border-destructive/30 text-[13px] text-destructive hover:bg-destructive/15"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${live.loading ? "animate-spin" : ""}`} />
            Retry
          </Button>
        </div>
      )}

      {/* Priority KPI Metrics */}
      <WidgetErrorBoundary name="KPI Metrics">
        <ExecutiveKpiCards details={live.kpiDetails} loading={live.loading} />
      </WidgetErrorBoundary>

      {/* Exceptions & Pending Approvals */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <WidgetErrorBoundary name="HR Approvals">
            <ApprovalCenter
              approvals={live.approvals}
              processingId={live.processingApprovalId}
              onDecision={live.handleApprovalDecision}
              loading={live.loading}
            />
          </WidgetErrorBoundary>
        </div>
        <WidgetErrorBoundary name="Priority Alerts">
          <NotificationCenter />
        </WidgetErrorBoundary>
      </div>

      {/* Quick Actions */}
      <WidgetErrorBoundary name="Quick Actions">
        <QuickActions />
      </WidgetErrorBoundary>

      {/* Activity + Announcements */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <WidgetErrorBoundary name="Activity Feed">
          <ActivityFeed items={live.activityFeed} loading={live.loading} />
        </WidgetErrorBoundary>
        <WidgetErrorBoundary name="Latest Announcements">
          <LatestAnnouncementsWidget />
        </WidgetErrorBoundary>
      </div>

      {/* Dept Performance */}
      <WidgetErrorBoundary name="Department Performance">
        <DepartmentPerformance items={live.deptPerformance} loading={live.loading} />
      </WidgetErrorBoundary>

      {/* Recruitment */}
      <WidgetErrorBoundary name="Recruitment Pipeline">
        <RecruitmentDashboard
          pipeline={live.recruitment.pipeline}
          activeJobs={live.activeJobsList}
          interviewsToday={live.recruitment.interviewsToday}
          loading={live.loading}
        />
      </WidgetErrorBoundary>

      {/* Attendance */}
      <WidgetErrorBoundary name="Attendance Analytics">
        <AttendanceAnalytics data={live.attendanceAnalytics} loading={live.loading} />
      </WidgetErrorBoundary>

      {/* Payroll + Onboarding + Exit */}
      <div className="grid grid-cols-1 gap-6">
        <WidgetErrorBoundary name="Payroll Overview">
          <PayrollOverview data={live.payrollOverview} loading={live.loading} />
        </WidgetErrorBoundary>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <WidgetErrorBoundary name="Onboarding Center">
          <OnboardingCenter stages={live.onboardingStages} loading={live.loading} />
        </WidgetErrorBoundary>
        <WidgetErrorBoundary name="Exit Management">
          <ExitManagement stages={live.exitStages} loading={live.loading} />
        </WidgetErrorBoundary>
      </div>

      {/* Assets + Documents */}
      <div className="grid grid-cols-1 gap-6">
        <WidgetErrorBoundary name="Assets Overview">
          <AssetOverview items={live.assetStats} loading={live.loading} />
        </WidgetErrorBoundary>
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <WidgetErrorBoundary name="Documents Center">
            <DocumentsCenter data={live.documentsOverview} loading={live.loading} />
          </WidgetErrorBoundary>
        </div>
        <div className="space-y-6">
          <WidgetErrorBoundary name="World Clock">
            <WorldClock />
          </WidgetErrorBoundary>
          <WidgetErrorBoundary name="Company Scores">
            <ScoreWidgets items={live.companyScores} loading={live.loading} />
          </WidgetErrorBoundary>
        </div>
      </div>

      {/* AI Command Center */}
      <WidgetErrorBoundary name="AI Command Center">
        <AICommandCenter data={live.aiCommandCenter} loading={live.loading} />
      </WidgetErrorBoundary>

      {/* Executive Analytics */}
      <WidgetErrorBoundary name="Executive Analytics">
        <ExecutiveAnalytics data={live.executiveAnalytics} loading={live.loading} />
      </WidgetErrorBoundary>

      {/* Calendar + Reports */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <WidgetErrorBoundary name="Company Calendar">
          <CompanyCalendar events={live.calendarEvents} loading={live.loading} />
        </WidgetErrorBoundary>
        <WidgetErrorBoundary name="Reports Center">
          <ReportsCenter />
        </WidgetErrorBoundary>
      </div>
    </div>
  );
}

export default ExecutiveDashboard;
