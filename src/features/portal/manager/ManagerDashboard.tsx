import { statusBadgeClass, trendTextClass } from "@/lib/status-styles";
import { Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  AlertTriangle,
  Bot,
  Briefcase,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Download,
  FileText,
  MapPin,
  Package,
  Target,
  TrendingDown,
  TrendingUp,
  UserCheck,
  UserPlus,
  Users,
  X,
  Zap,
} from "lucide-react";
import { useNotifications, useArchive } from "@/features/notifications";
import { formatRelativeTime } from "@/lib/notification-utils";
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
import { useAurix } from "@/lib/aurix-store";
import { api } from "@/api";
import { toast } from "sonner";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type {
  EmployeeStatus,
  LeaveRequest,
} from "./types";
import { useManagerDashboard, usePendingApprovals } from "@/hooks/useManagerApi";

const fadeUp = {
  initial: { opacity: 0, y: 20 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.35, ease: "easeOut" as const },
};

const stagger = (i: number) => ({
  initial: { opacity: 0, y: 20 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.35, ease: "easeOut" as const, delay: i * 0.055 },
});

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
      className={`rounded-2xl border border-border bg-card shadow-sm ${noPad ? "" : "p-5"} ${className}`}
    >
      {children}
    </div>
  );
}

function SectionHeader({
  title,
  subtitle,
  link,
  linkLabel = "View More",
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
      <div>
        <h2 className="font-display text-lg font-semibold tracking-tight">{title}</h2>
        {subtitle && <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>}
      </div>
      {action ||
        (link && (
          <Link
            to={link as any}
            className="flex shrink-0 items-center gap-1 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
          >
            {linkLabel} <ChevronRight className="h-3 w-3" />
          </Link>
        ))}
    </div>
  );
}

const STATUS_CONFIG: Record<EmployeeStatus, { label: string; class: string }> = {
  present: { label: "Present", class: statusBadgeClass("active") },
  absent: { label: "Absent", class: statusBadgeClass("critical") },
  leave: { label: "On Leave", class: statusBadgeClass("warning") },
  wfh: { label: "WFH", class: statusBadgeClass("info") },
  late: { label: "Late", class: statusBadgeClass("warning") },
};

function getGreeting() {
  const hour = new Date().getHours();
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

const QUICK_ACTIONS = [
  { label: "Approve Leave", icon: FileText, link: "/dashboard/manager/leaves" },
  { label: "Approve Attendance", icon: CheckCircle2, link: "/dashboard/manager/attendance" },
  { label: "Performance Review", icon: Target, link: "/dashboard/manager/performance" },
  { label: "Assign Asset", icon: Package, link: "/dashboard/assets" },
  { label: "Schedule Interview", icon: CalendarDays, link: "/dashboard/recruitment/calendar" },
  { label: "Add Team Member", icon: UserPlus, link: "/dashboard/manager/team" },
];

function ManagerHeader({ greeting, userName, companyName }: { greeting: string; userName: string; companyName: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: -16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: "easeOut" }}
      className="rounded-2xl border border-border bg-card p-5 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div
            className="grid h-12 w-12 shrink-0 place-items-center rounded-xl shadow-lg"
            style={{ background: "var(--gradient-brand)" }}
          >
            <Users className="h-6 w-6 text-primary" />
          </div>
          <div>
            <h1 className="font-display text-xl font-semibold tracking-tight">
              {greeting}, {userName} 👋
            </h1>
            <p className="text-sm text-muted-foreground">
              {companyName} · Manager Dashboard
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="hidden text-right sm:block">
            <div className="text-sm font-semibold tabular-nums">
              {new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
            </div>
            <div className="text-xs text-muted-foreground">
              {new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}
            </div>
          </div>
          <Link to="/ai/chat-assistant" className="flex items-center gap-1.5 rounded-lg bg-primary text-primary-foreground px-3 py-2 text-xs font-semibold shadow transition-all hover:bg-primary/90">
            <Bot className="h-3.5 w-3.5" /> AI Copilot
          </Link>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {QUICK_ACTIONS.map((a, i) => {
          const Icon = a.icon;
          return (
            <motion.div key={a.label} {...stagger(i)}>
              <Link
                to={a.link as any}
                className="group flex flex-col items-center gap-2 rounded-xl border border-border bg-background/60 p-3 text-center transition-all hover:border-foreground/20 hover:shadow-md hover:-translate-y-0.5"
              >
                <div className="grid h-8 w-8 place-items-center rounded-lg bg-primary/10 text-primary">
                  <Icon className="h-4 w-4" />
                </div>
                <span className="text-[11px] font-medium leading-tight text-muted-foreground group-hover:text-foreground">
                  {a.label}
                </span>
              </Link>
            </motion.div>
          );
        })}
      </div>
    </motion.div>
  );
}

function KpiCards({ kpis }: { kpis: any[] }) {
  if (!kpis || kpis.length === 0) {
    return (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
        {[...Array(8)].map((_, i) => (
          <motion.div key={i} {...stagger(i)}>
            <Card className="animate-pulse">
              <div className="h-6 bg-muted rounded w-1/2 mb-2" />
              <div className="h-8 bg-muted rounded w-3/4" />
              <div className="h-4 bg-muted rounded w-1/2 mt-2" />
              <div className="h-8 bg-muted rounded mt-2" />
            </Card>
          </motion.div>
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
      {kpis.map((kpi, i) => (
        <motion.div key={kpi.id} {...stagger(i)}>
          <Card className="cursor-pointer transition-all hover:-translate-y-0.5 hover:shadow-md">
            <div className={`mb-3 inline-flex items-center rounded-lg p-2 ${kpi.bgAccent}`}>
              <Zap className={`h-3.5 w-3.5 ${kpi.accent}`} />
            </div>
            <div className="font-display text-xl font-bold tracking-tight">{kpi.value}</div>
            <div className="mt-0.5 text-[11px] text-muted-foreground">{kpi.label}</div>
            <div
              className={`mt-1.5 flex items-center gap-1 text-[11px] font-medium ${
                kpi.changeType === "up"
                  ? trendTextClass(true)
                  : kpi.changeType === "down"
                  ? trendTextClass(false)
                  : "text-muted-foreground"
              }`}
            >
              {kpi.changeType === "up" ? (
                <TrendingUp className="h-3 w-3" />
              ) : kpi.changeType === "down" ? (
                <TrendingDown className="h-3 w-3" />
              ) : null}
              {kpi.change}
            </div>
            <div className="mt-2 h-8 w-full opacity-60">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={kpi.spark}>
                  <Line
                    type="monotone"
                    dataKey="v"
                    stroke="var(--chart-1)"
                    strokeWidth={2}
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </motion.div>
      ))}
    </div>
  );
}

function TeamOverview({ teamMembers }: { teamMembers: any[] }) {
  const office = teamMembers?.filter((m) => m.location === "office").length || 0;
  const remote = teamMembers?.filter((m) => m.location === "remote").length || 0;
  const hybrid = teamMembers?.filter((m) => m.location === "hybrid").length || 0;

  return (
    <motion.div {...fadeUp}>
      <Card>
        <SectionHeader
          title="Team Overview"
          subtitle="Current team status and structure"
          link="/dashboard/manager/team"
        />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <p className="mb-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">Team Members</p>
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {teamMembers && teamMembers.length > 0 ? (
                teamMembers.map((m: any) => {
                  const cfg = STATUS_CONFIG[m.status as EmployeeStatus] || STATUS_CONFIG.present;
                  return (
                    <div
                      key={m.id}
                      className="flex items-center gap-3 rounded-xl border border-border bg-background/50 px-3 py-2.5 transition-colors hover:bg-accent/30"
                    >
                      <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary/10 text-primary text-sm font-semibold">
                        {m.avatar || m.name?.split(" ").map((n: string) => n[0]).join("") || "E"}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium">{m.name}</span>
                          <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${cfg.class}`}>
                            {cfg.label}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          <span>{m.designation || m.role}</span>
                          <span>·</span>
                          <span className="flex items-center gap-0.5">
                            <MapPin className="h-2.5 w-2.5" />
                            {m.location === "office" ? "Office" : m.location === "remote" ? "Remote" : "Hybrid"}
                          </span>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-sm font-semibold text-foreground">{m.performanceScore || "—"}</div>
                        <div className="text-[10px] text-muted-foreground">perf</div>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="py-8 text-center text-sm text-muted-foreground">
                  <Users className="mx-auto mb-2 h-8 w-8 text-muted-foreground" />
                  No team members found.
                </div>
              )}
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">Department Split</p>
              <div className="h-36">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={[]}
                      cx="50%"
                      cy="50%"
                      innerRadius={32}
                      outerRadius={56}
                      dataKey="count"
                      paddingAngle={4}
                    >
                      {([{ name: "Engineering", count: 5, fill: "var(--chart-1)" }, { name: "Design", count: 3, fill: "var(--chart-2)" }, { name: "Product", count: 2, fill: "var(--chart-3)" }]).map((d, i) => (
                        <Cell key={i} fill={d.fill} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 11 }}
                    />
                    <Legend iconSize={8} wrapperStyle={{ fontSize: 11 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-xl border border-border bg-background/50 p-3">
              <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">Work Location</p>
              <div className="flex items-center gap-3">
                <div className="text-center">
                  <div className="font-display text-2xl font-semibold text-foreground">{office}</div>
                  <div className="text-xs text-muted-foreground">In Office</div>
                </div>
                <div className="flex-1">
                  <div className="h-2 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{ width: teamMembers?.length ? `${(office / teamMembers.length) * 100}%` : "0%" }}
                    />
                  </div>
                </div>
                <div className="text-center">
                  <div className="font-display text-2xl font-semibold text-foreground">{remote + hybrid}</div>
                  <div className="text-xs text-muted-foreground">Remote</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </Card>
    </motion.div>
  );
}

function AttendanceCenter({ attendanceSummary, weeklyAttendance, attendanceRecords }: {
  attendanceSummary: any[];
  weeklyAttendance: any[];
  attendanceRecords: any[];
}) {
  return (
    <motion.div {...fadeUp}>
      <Card>
        <SectionHeader title="Attendance Center" subtitle="Today's team attendance" link="/dashboard/manager/attendance" />

        <div className="mb-4 flex flex-wrap gap-2">
          {attendanceSummary && attendanceSummary.length > 0 ? (
            attendanceSummary.map((s) => (
              <div
                key={s.label}
                className={`flex items-center gap-2 rounded-xl border px-4 py-2 ${s.bg} border-border`}
              >
                <span className={`font-display text-xl font-bold ${s.color}`}>{s.count}</span>
                <span className="text-xs text-muted-foreground">{s.label}</span>
              </div>
            ))
          ) : (
            <div className="flex flex-wrap gap-2">
              <div className="flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2">
                <span className="font-display text-xl font-bold text-emerald-600">—</span>
                <span className="text-xs text-muted-foreground">Present</span>
              </div>
              <div className="flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2">
                <span className="font-display text-xl font-bold text-amber-600">—</span>
                <span className="text-xs text-muted-foreground">Late</span>
              </div>
              <div className="flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2">
                <span className="font-display text-xl font-bold text-destructive">—</span>
                <span className="text-xs text-muted-foreground">Absent</span>
              </div>
              <div className="flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2">
                <span className="font-display text-xl font-bold text-blue-600">—</span>
                <span className="text-xs text-muted-foreground">On Leave</span>
              </div>
            </div>
          )}
        </div>

        <div className="mb-4 h-48">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={weeklyAttendance && weeklyAttendance.length > 0 ? weeklyAttendance : [{ day: "Mon", present: 0, wfh: 0, late: 0, absent: 0 }, { day: "Tue", present: 0, wfh: 0, late: 0, absent: 0 }, { day: "Wed", present: 0, wfh: 0, late: 0, absent: 0 }, { day: "Thu", present: 0, wfh: 0, late: 0, absent: 0 }, { day: "Fri", present: 0, wfh: 0, late: 0, absent: 0 }]} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
              <CartesianGrid stroke="oklch(0.5 0.02 264 / 0.1)" vertical={false} />
              <XAxis dataKey="day" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
              <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
              <Tooltip contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 }} />
              <Bar dataKey="present" name="Present" stackId="a" fill="var(--chart-1)" radius={[0, 0, 0, 0]} />
              <Bar dataKey="wfh" name="WFH" stackId="a" fill="var(--chart-2)" />
              <Bar dataKey="late" name="Late" stackId="a" fill="var(--chart-3)" />
              <Bar dataKey="absent" name="Absent" stackId="a" fill="var(--chart-4)" radius={[4, 4, 0, 0]} />
              <Legend iconSize={10} wrapperStyle={{ fontSize: 11 }} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
          Attendance Actions Required
        </p>
        <div className="space-y-2">
          {(attendanceRecords && attendanceRecords.length > 0
            ? attendanceRecords.filter((r) => r.status === "late" || r.status === "absent" || r.regularisationRequired)
            : []
          ).map((r) => (
            <div
              key={r.id}
              className="flex items-center gap-3 rounded-xl border border-border bg-card px-3 py-2.5"
            >
              <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-xs font-semibold bg-primary/10 text-primary">
                {r.name.split(" ").map((n: string) => n[0]).join("")}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium">{r.name}</span>
                  <Badge
                    variant="outline"
                    className={`text-[10px] capitalize ${statusBadgeClass(r.status)}`}
                  >
                    {r.status}
                  </Badge>
                </div>
                <div className="text-xs text-muted-foreground">
                  {r.date} {r.checkIn ? `· Check-in: ${r.checkIn}` : "· No check-in recorded"}
                  {r.overtime ? ` · OT: ${r.overtime}` : ""}
                </div>
              </div>
              <div className="flex shrink-0 gap-1.5">
                <Button variant="outline" size="sm" className="h-7 text-xs text-emerald-600 dark:text-emerald-400 border-border">
                  Approve
                </Button>
                <Button variant="outline" size="sm" className="h-7 text-xs border-border">
                  Correct
                </Button>
              </div>
            </div>
          ))}
          {(!attendanceRecords || attendanceRecords.length === 0) && (
            <div className="py-4 text-center text-sm text-muted-foreground">
              <CheckCircle2 className="mx-auto mb-2 h-6 w-6 text-muted-foreground" />
              No attendance actions required.
            </div>
          )}
        </div>
      </Card>
    </motion.div>
  );
}

function LeaveCenter() {
  const [tab, setTab] = useState<"Pending" | "Approved" | "Upcoming">("Pending");
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequest[]>([]);
  const [leaveLoading, setLeaveLoading] = useState(false);

  const loadLeaveRequests = useCallback(async () => {
    setLeaveLoading(true);
    try {
      const response = await api.get<any>("/leaves/pending");
      if (!response?.success) {
        throw new Error(response?.message || "Failed to load pending leave requests.");
      }

      const data = Array.isArray(response.data) ? response.data : [];
      setLeaveRequests(data.map((request: any): LeaveRequest => ({
        id: String(request.id),
        name: request.employee?.fullName || request.employee?.full_name || request.employee_name || "Employee",
        type: request.leave_type || "Leave",
        from: request.start_date,
        to: request.end_date,
        days: Number(request.total_days) || 0,
        reason: request.reason || "No reason provided",
        requestedAt: request.created_at || request.applied_at || "Recently",
        status: (String(request.status || "pending").toLowerCase() === "approved" ? "approved" : String(request.status || "pending").toLowerCase() === "rejected" ? "rejected" : "pending") as LeaveRequest["status"],
        urgent: false,
      })));
    } catch (error: any) {
      console.error("Error loading manager leave requests", error);
      toast.error(error?.message || "Failed to load pending leave requests.");
    } finally {
      setLeaveLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLeaveRequests();
  }, [loadLeaveRequests]);

  const reviewLeave = async (id: string, status: "APPROVED" | "REJECTED") => {
    try {
      const response = await api.post<any>(`/leaves/${id}/review`, { status });
      if (!response?.success) {
        throw new Error(response?.message || "Failed to review leave request.");
      }
      toast.success(status === "APPROVED" ? "Leave request approved." : "Leave request rejected.");
      await loadLeaveRequests();
    } catch (error: any) {
      console.error("Error reviewing manager leave request", error);
      toast.error(error?.message || "Failed to review leave request.");
    }
  };

  const filtered: Record<"Pending" | "Approved" | "Upcoming", LeaveRequest[]> = {
    Pending: leaveRequests.filter((l) => l.status === "pending"),
    Approved: leaveRequests.filter((l) => l.status === "approved"),
    Upcoming: leaveRequests.filter(
      (l) => l.status === "approved" && new Date(l.from) > new Date()
    ),
  };

  return (
    <motion.div {...fadeUp}>
      <Card>
        <SectionHeader title="Leave Center" subtitle="Team leave requests and approvals" link="/dashboard/manager/leaves" />
        <div className="mb-4 flex gap-2">
          {(["Pending", "Approved", "Upcoming"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                tab === t
                  ? "bg-foreground text-background"
                  : "border border-border text-muted-foreground hover:text-foreground"
              }`}
            >
              {t}
              <span
                className={`ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                  tab === t ? "bg-background/20 text-background" : "bg-muted text-muted-foreground"
                }`}
              >
                {filtered[t].length}
              </span>
            </button>
          ))}
        </div>
        <AnimatePresence mode="wait">
          <motion.div
            key={tab}
            initial={{ opacity: 0, x: 8 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -8 }}
            transition={{ duration: 0.18 }}
            className="space-y-2"
          >
            {filtered[tab].length === 0 && (
              <div className="py-8 text-center text-sm text-muted-foreground">
                <CheckCircle2 className="mx-auto mb-2 h-8 w-8 text-muted-foreground" />
                No {tab.toLowerCase()} leave requests.
              </div>
            )}
            {filtered[tab].map((req) => (
              <div
                key={req.id}
                className="flex items-center gap-3 rounded-xl border border-border bg-background/50 px-4 py-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">{req.name}</span>
                    {req.urgent && (
                      <Badge variant="destructive" className="h-4 px-1.5 text-[10px]">
                        Urgent
                      </Badge>
                    )}
                    <Badge variant="secondary" className="text-[10px]">{req.type}</Badge>
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    {req.from} → {req.to} · {req.days} day{req.days !== 1 ? "s" : ""} · "{req.reason}"
                  </div>
                </div>
                <div className="shrink-0 text-xs text-muted-foreground">{req.requestedAt}</div>
                {tab === "Pending" && (
                  <div className="flex shrink-0 gap-1.5">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void reviewLeave(req.id, "APPROVED")}
                      disabled={leaveLoading}
                      className="h-7 text-xs text-emerald-600 dark:text-emerald-400 border-border gap-1"
                    >
                      <CheckCircle2 className="h-3 w-3" /> Approve
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void reviewLeave(req.id, "REJECTED")}
                      disabled={leaveLoading}
                      className="h-7 text-xs text-destructive border-destructive/30 gap-1"
                    >
                      <X className="h-3 w-3" /> Reject
                    </Button>
                  </div>
                )}
                {tab !== "Pending" && (
                  <Badge
                    variant={req.status === "approved" ? "default" : "destructive"}
                    className="shrink-0 text-[10px] capitalize"
                  >
                    {req.status}
                  </Badge>
                )}
              </div>
            ))}
          </motion.div>
        </AnimatePresence>
      </Card>
    </motion.div>
  );
}

function PerformanceCenter({ performanceMonthly, teamGoals, topPerformers, lowPerformers }: {
  performanceMonthly: any[];
  teamGoals: any[];
  topPerformers: any[];
  lowPerformers: any[];
}) {
  const PRIORITY_COLORS = {
    high: "text-destructive",
    medium: "text-muted-foreground",
    low: "text-muted-foreground",
  };

  return (
    <motion.div {...fadeUp}>
      <Card>
        <SectionHeader title="Performance Center" subtitle="Team KPIs, goals & reviews" link="/dashboard/manager/performance" />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div>
            <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Team Score Trend
            </p>
            <div className="h-44">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={performanceMonthly && performanceMonthly.length > 0 ? performanceMonthly : [{ month: "Jan", score: 0 }, { month: "Feb", score: 0 }, { month: "Mar", score: 0 }, { month: "Apr", score: 0 }, { month: "May", score: 0 }, { month: "Jun", score: 0 }]} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="perfGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--chart-1)" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="var(--chart-1)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="oklch(0.5 0.02 264 / 0.1)" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                  <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} domain={[70, 100]} />
                  <Tooltip contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 }} />
                  <Area type="monotone" dataKey="score" stroke="var(--chart-1)" strokeWidth={2} fill="url(#perfGrad)" name="Score" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-2">
            <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Team Goal Progress
            </p>
            <div className="space-y-3">
              {(teamGoals && teamGoals.length > 0 ? teamGoals : []).map((g) => (
                <div key={g.id || g.goal}>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-medium truncate">{g.goal}</span>
                      <span className={`shrink-0 font-semibold text-[10px] uppercase ${PRIORITY_COLORS[g.priority as keyof typeof PRIORITY_COLORS] || ""}`}>
                        {g.priority}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2 ml-2">
                      <span className="text-muted-foreground">{g.owner?.split(" ")[0]}</span>
                      <span className="font-semibold text-foreground">{g.progress}%</span>
                      <span className="text-muted-foreground">· {g.dueDate}</span>
                    </div>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-muted">
                    <div
                      className={`h-full rounded-full transition-all duration-700 ${"bg-primary"}`}
                      style={{ width: `${g.progress}%` }}
                    />
                  </div>
                </div>
              ))}
              {(!teamGoals || teamGoals.length === 0) && (
                <div className="py-4 text-center text-sm text-muted-foreground">
                  <Target className="mx-auto mb-2 h-6 w-6 text-muted-foreground" />
                  No goals configured.
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div>
            <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              🏆 Top Performers
            </p>
            <div className="space-y-2">
              {(topPerformers && topPerformers.length > 0 ? topPerformers : []).map((p, i) => (
                <div key={p.name} className="flex items-center gap-3 rounded-xl border border-border bg-background/50 px-3 py-2">
                  <div className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                    {i + 1}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium">{p.name}</div>
                    <div className="text-xs text-muted-foreground">{p.role}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-semibold text-foreground">{p.score}</div>
                    <div className="text-[10px] text-muted-foreground">{p.trend}</div>
                  </div>
                </div>
              ))}
              {(!topPerformers || topPerformers.length === 0) && (
                <div className="py-4 text-center text-sm text-muted-foreground">
                  <Target className="mx-auto mb-2 h-6 w-6 text-muted-foreground" />
                  No top performers data.
                </div>
              )}
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              ⚠️ Needs Attention
            </p>
            <div className="space-y-2">
              {(lowPerformers && lowPerformers.length > 0 ? lowPerformers : []).map((p) => (
                <div key={p.name} className="rounded-xl border border-border bg-card px-3 py-2">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-sm font-medium">{p.name}</div>
                      <div className="text-xs text-muted-foreground">{p.role}</div>
                    </div>
                    <div className="text-right">
                      <div className="font-semibold text-foreground">{p.score}</div>
                      <div className="text-[10px] text-muted-foreground">{p.trend}</div>
                    </div>
                  </div>
                  <div className="mt-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Zap className="h-3 w-3" /> {p.action}
                  </div>
                </div>
              ))}
              {(!lowPerformers || lowPerformers.length === 0) && (
                <div className="py-4 text-center text-sm text-muted-foreground">
                  <CheckCircle2 className="mx-auto mb-2 h-6 w-6 text-emerald-600" />
                  All team members performing well.
                </div>
              )}
            </div>
          </div>
        </div>
      </Card>
    </motion.div>
  );
}

function RecruitmentSection({ hiringRequests, managerInterviews, candidatePipeline }: {
  hiringRequests: any[];
  managerInterviews: any[];
  candidatePipeline: any[];
}) {
  const PRIORITY_BG: Record<string, string> = {
    high: statusBadgeClass("critical"),
    medium: statusBadgeClass("warning"),
    low: statusBadgeClass("default"),
  };

  return (
    <motion.div {...fadeUp}>
      <Card>
        <SectionHeader title="Recruitment" subtitle="Team hiring requests and pipeline" link="/dashboard/recruitment" />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div>
            <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">Hiring Requests</p>
            <div className="space-y-2">
              {(hiringRequests && hiringRequests.length > 0 ? hiringRequests : []).map((r) => (
                <div key={r.id} className="flex items-center gap-3 rounded-xl border border-border bg-background/50 px-3 py-2.5">
                  <Briefcase className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium">{r.role}</div>
                    <div className="text-xs text-muted-foreground">{r.department} · Target: {r.targetDate}</div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${PRIORITY_BG[r.priority]}`}>
                      {r.priority}
                    </span>
                    <Badge
                      variant={r.status === "interviewing" ? "default" : "secondary"}
                      className="text-[10px] capitalize"
                    >
                      {r.status}
                    </Badge>
                  </div>
                </div>
              ))}
              {(!hiringRequests || hiringRequests.length === 0) && (
                <div className="py-4 text-center text-sm text-muted-foreground">
                  <Briefcase className="mx-auto mb-2 h-6 w-6 text-muted-foreground" />
                  No hiring requests.
                </div>
              )}
            </div>

            <p className="mb-2 mt-4 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Candidate Pipeline
            </p>
            <div className="h-36">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={candidatePipeline && candidatePipeline.length > 0 ? candidatePipeline : [{ stage: "Applied", count: 0 }, { stage: "Screening", count: 0 }, { stage: "Interview", count: 0 }, { stage: "Offer", count: 0 }]} layout="vertical" margin={{ left: 0, right: 16, top: 0, bottom: 0 }}>
                  <CartesianGrid stroke="oklch(0.5 0.02 264 / 0.1)" horizontal={false} />
                  <XAxis type="number" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                  <YAxis type="category" dataKey="stage" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} width={64} />
                  <Tooltip contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 }} />
                  <Bar dataKey="count" radius={[0, 6, 6, 0]} fill="var(--chart-1)" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Upcoming Interviews
            </p>
            <div className="space-y-2">
              {(managerInterviews && managerInterviews.length > 0 ? managerInterviews : []).map((iv) => (
                <div key={iv.candidate} className="flex items-center gap-3 rounded-xl border border-border bg-background/50 px-3 py-3">
                  <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                    <CalendarDays className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium">{iv.candidate}</div>
                    <div className="text-xs text-muted-foreground">{iv.role} · {iv.type}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs font-medium">{iv.time}</div>
                    <Badge variant="outline" className="mt-0.5 text-[10px]">{iv.stage}</Badge>
                  </div>
                </div>
              ))}
              {(!managerInterviews || managerInterviews.length === 0) && (
                <div className="py-4 text-center text-sm text-muted-foreground">
                  <CalendarDays className="mx-auto mb-2 h-6 w-6 text-muted-foreground" />
                  No upcoming interviews.
                </div>
              )}
            </div>

            <div className="mt-4 flex gap-2">
              <Link
                to="/dashboard/recruitment/calendar"
                className="flex-1 rounded-xl border border-border bg-background/50 py-2.5 text-center text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                View Calendar
              </Link>
              <Link
                to="/dashboard/recruitment/candidates"
                className="flex-1 rounded-xl border border-border bg-background/50 py-2.5 text-center text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                All Candidates
              </Link>
            </div>
          </div>
        </div>
      </Card>
    </motion.div>
  );
}

function AssetsSection({ assetSummary, assets }: {
  assetSummary: any[];
  assets: any[];
}) {
  const STATUS_COLORS: Record<string, string> = {
    assigned: statusBadgeClass("default"),
    "pending-return": statusBadgeClass("warning"),
    damaged: statusBadgeClass("critical"),
    returned: statusBadgeClass("approved"),
  };

  return (
    <motion.div {...fadeUp}>
      <Card>
        <SectionHeader title="Team Assets" subtitle="Asset inventory for your team" link="/dashboard/assets" />

        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {(assetSummary && assetSummary.length > 0 ? assetSummary : []).map((a) => (
            <div key={a.label} className="rounded-xl border border-border bg-card p-3 text-center">
              <div className="font-display text-2xl font-semibold text-foreground">{a.count}</div>
              <div className="mt-0.5 text-xs text-muted-foreground">{a.label}</div>
            </div>
          ))}
          {(!assetSummary || assetSummary.length === 0) && (
            <>
              <div className="rounded-xl border border-border bg-card p-3 text-center">
                <div className="font-display text-2xl font-semibold text-foreground">—</div>
                <div className="mt-0.5 text-xs text-muted-foreground">Total</div>
              </div>
              <div className="rounded-xl border border-border bg-card p-3 text-center">
                <div className="font-display text-2xl font-semibold text-foreground">—</div>
                <div className="mt-0.5 text-xs text-muted-foreground">Assigned</div>
              </div>
              <div className="rounded-xl border border-border bg-card p-3 text-center">
                <div className="font-display text-2xl font-semibold text-foreground">—</div>
                <div className="mt-0.5 text-xs text-muted-foreground">Available</div>
              </div>
              <div className="rounded-xl border border-border bg-card p-3 text-center">
                <div className="font-display text-2xl font-semibold text-foreground">—</div>
                <div className="mt-0.5 text-xs text-muted-foreground">Maintenance</div>
              </div>
            </>
          )}
        </div>

        <div className="space-y-2">
          {(assets && assets.length > 0 ? assets : []).map((a) => (
            <div key={a.id} className="flex items-center gap-3 rounded-xl border border-border bg-background/50 px-3 py-2.5">
              <Package className="h-4 w-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium">{a.name}</div>
                <div className="text-xs text-muted-foreground">
                  {a.assignedTo} · Tag: {a.tag} · Since: {a.since}
                </div>
              </div>
              <span
                className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-medium capitalize ${
                  STATUS_COLORS[a.status] ?? "bg-muted text-muted-foreground"
                }`}
              >
                {a.status.replace("-", " ")}
              </span>
            </div>
          ))}
          {(!assets || assets.length === 0) && (
            <div className="py-8 text-center text-sm text-muted-foreground">
              <Package className="mx-auto mb-2 h-8 w-8 text-muted-foreground" />
              No assets assigned to team.
            </div>
          )}
        </div>
      </Card>
    </motion.div>
  );
}

function AIInsights({ insights }: { insights: any[] }) {
  const LEVEL_BADGE: Record<string, string> = {
    high: statusBadgeClass("approved"),
    moderate: statusBadgeClass("warning"),
    low: statusBadgeClass("critical"),
    positive: statusBadgeClass("approved"),
  };

  return (
    <motion.div {...fadeUp}>
      <Card>
        <SectionHeader title="AI Insights" subtitle="AI-powered team intelligence" link="/ai/workforce-insights" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {(insights && insights.length > 0 ? insights : []).map((insight, i) => (
            <motion.div
              key={insight.category}
              {...stagger(i)}
              className="flex flex-col gap-3 rounded-xl bg-card border border-border p-4 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-semibold text-foreground">{insight.category}</span>
                </div>
                <Badge variant="outline" className={`text-[10px] capitalize border ${LEVEL_BADGE[insight.level]}`}>
                  {insight.level}
                </Badge>
              </div>
              <div className="text-xs text-muted-foreground leading-relaxed">{insight.detail}</div>
              <div className="mt-auto rounded-lg bg-muted/40 border border-border px-3 py-2 text-[11px] text-foreground">
                <span className="font-semibold text-primary">Action: </span>{insight.action}
              </div>
              <div className="flex items-center justify-between pt-1">
                <span className="text-xs text-muted-foreground">AI Score</span>
                <span className="font-display text-lg font-semibold text-foreground">{insight.score}</span>
              </div>
            </motion.div>
          ))}
          {(!insights || insights.length === 0) && (
            <div className="col-span-full py-8 text-center text-sm text-muted-foreground">
              <Bot className="mx-auto mb-2 h-8 w-8 text-muted-foreground" />
              No AI insights available.
            </div>
          )}
        </div>
      </Card>
    </motion.div>
  );
}

function NotificationsSection() {
  const { items } = useNotifications({ limit: 5 });
  const archiveMutation = useArchive();

  return (
    <motion.div {...fadeUp}>
      <Card>
        <SectionHeader
          title="Notifications"
          subtitle="Pending actions and alerts"
          link="/dashboard/notifications"
        />
        <div className="space-y-2">
          {items.map((n) => {
            const isUrgent = n.priority === "critical" || n.priority === "high";
            return (
              <div
                key={n.id}
                className={`flex items-start gap-3 rounded-xl border border-border px-3 py-2.5 ${
                  isUrgent ? "bg-destructive/5 border-destructive/20" : "bg-card border-border"
                }`}
              >
                <div
                  className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg ${
                    isUrgent ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-primary"
                  }`}
                >
                  <AlertTriangle className="h-3.5 w-3.5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">{n.title}</span>
                    {isUrgent && (
                      <Badge variant="destructive" className="h-4 px-1.5 text-[10px] uppercase font-bold">
                        {n.priority}
                      </Badge>
                    )}
                    <Badge variant="outline" className="h-4 px-1 text-[9px] capitalize">
                      {n.category.replace(/_/g, " ")}
                    </Badge>
                  </div>
                  <div className="text-xs text-muted-foreground mt-0.5">{n.body}</div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="text-xs text-muted-foreground font-mono">
                    {formatRelativeTime(n.createdAt)}
                  </span>
                  <button
                    onClick={() => archiveMutation.mutate(n.id)}
                    className="rounded-md p-1 text-muted-foreground hover:bg-background/60 hover:text-foreground cursor-pointer"
                    aria-label="Dismiss notification"
                    title="Dismiss"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              </div>
            );
          })}
          {items.length === 0 && (
            <div className="py-8 text-center text-sm text-muted-foreground">
              <CheckCircle2 className="mx-auto mb-2 h-8 w-8 text-muted-foreground" />
              All caught up! No pending notifications.
            </div>
          )}
        </div>
      </Card>
    </motion.div>
  );
}

function ReportsSection() {
  return (
    <motion.div {...fadeUp}>
      <Card>
        <SectionHeader title="Reports" subtitle="Generate team reports instantly" link="/dashboard/manager/reports" />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {[
            { label: "Team Attendance", link: "/dashboard/manager/reports/attendance" },
            { label: "Team Performance", link: "/dashboard/manager/reports/performance" },
            { label: "Leave Summary", link: "/dashboard/manager/reports/leaves" },
            { label: "Productivity", link: "/dashboard/manager/reports/productivity" },
            { label: "Hiring Status", link: "/dashboard/manager/reports/hiring" },
            { label: "Asset Report", link: "/dashboard/manager/reports/assets" },
          ].map((r) => (
            <Link key={r.label} to={r.link as any}>
              <div className="group flex flex-col items-center gap-2.5 rounded-xl bg-card border border-border p-4 text-center transition-all hover:bg-muted/50 hover:shadow-sm">
                <div className="grid h-9 w-9 place-items-center rounded-lg bg-primary/10 text-primary">
                  <Download className="h-5 w-5" />
                </div>
                <span className="text-xs font-semibold text-foreground leading-tight">{r.label}</span>
              </div>
            </Link>
          ))}
        </div>
      </Card>
    </motion.div>
  );
}

export function ManagerDashboard() {
  const ws = useAurix();
  const firstName = ws.user?.fullName?.split(" ")[0] ?? "Manager";
  const companyName = ws.company?.name ?? "OFC360";
  const hour = new Date().getHours();
  const greeting =
    hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  const { data: dashboardData, isLoading, error, refetch } = useManagerDashboard();
  const { data: pendingApprovals } = usePendingApprovals();

  useEffect(() => {
    if (error) {
      toast.error("Failed to load dashboard data. Please try again.");
    }
  }, [error]);

  if (isLoading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-32 bg-muted rounded-2xl border border-border" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
          {[...Array(8)].map((_, i) => (
            <div key={i} className="h-32 bg-muted rounded-2xl border border-border" />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 h-64 bg-muted rounded-2xl border border-border" />
          <div className="h-64 bg-muted rounded-2xl border border-border" />
        </div>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="h-64 bg-muted rounded-2xl border border-border" />
          <div className="h-64 bg-muted rounded-2xl border border-border" />
        </div>
        <div className="h-64 bg-muted rounded-2xl border border-border" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="h-64 bg-muted rounded-2xl border border-border" />
          <div className="h-64 bg-muted rounded-2xl border border-border" />
        </div>
        <div className="h-64 bg-muted rounded-2xl border border-border" />
        <div className="h-64 bg-muted rounded-2xl border border-border" />
      </div>
    );
  }

  const kpis = dashboardData?.kpis || [];
  const teamMembers = dashboardData?.teamMembers || [];
  const attendanceSummary = dashboardData?.attendanceSummary || [];
  const weeklyAttendance = dashboardData?.weeklyAttendance || [];
  const attendanceRecords = dashboardData?.attendanceRecords || [];
  const performanceMonthly = dashboardData?.performanceMonthly || [];
  const teamGoals = dashboardData?.teamGoals || [];
  const topPerformers = dashboardData?.topPerformers || [];
  const lowPerformers = dashboardData?.lowPerformers || [];
  const hiringRequests = dashboardData?.hiringRequests || [];
  const managerInterviews = dashboardData?.managerInterviews || [];
  const candidatePipeline = dashboardData?.candidatePipeline || [];
  const teamAssetSummary = dashboardData?.teamAssetSummary || [];
  const teamAssets = dashboardData?.teamAssets || [];
  const aiInsights = dashboardData?.aiInsights || [];

  return (
    <div className="space-y-6">
      <ManagerHeader greeting={greeting} userName={firstName} companyName={companyName} />

      <KpiCards kpis={kpis} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <TeamOverview teamMembers={teamMembers} />
        </div>
        <NotificationsSection />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <AttendanceCenter
          attendanceSummary={attendanceSummary}
          weeklyAttendance={weeklyAttendance}
          attendanceRecords={attendanceRecords}
        />
        <LeaveCenter />
      </div>

      <PerformanceCenter
        performanceMonthly={performanceMonthly}
        teamGoals={teamGoals}
        topPerformers={topPerformers}
        lowPerformers={lowPerformers}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <RecruitmentSection
          hiringRequests={hiringRequests}
          managerInterviews={managerInterviews}
          candidatePipeline={candidatePipeline}
        />
        <AssetsSection
          assetSummary={teamAssetSummary}
          assets={teamAssets}
        />
      </div>

      <AIInsights insights={aiInsights} />

      <ReportsSection />
    </div>
  );
}