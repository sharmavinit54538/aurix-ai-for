import { Link } from "@tanstack/react-router";
import { Clock, UserCheck } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { statusBadgeClass } from "@/lib/status-styles";
import type {
  DomainState,
  TeamAttendanceOverviewData,
  TeamAttendanceStatus,
} from "@/store/managerDashboard/managerDashboardTypes";
import {
  DashboardCard,
  DashboardSectionHeader,
  DomainErrorState,
} from "./ManagerDashboardShared";

const STATUS_META: Record<
  TeamAttendanceStatus,
  { label: string; className: string }
> = {
  present: { label: "Present", className: statusBadgeClass("approved") },
  late: { label: "Late", className: statusBadgeClass("warning") },
  wfh: { label: "WFH", className: statusBadgeClass("info") },
  on_leave: { label: "On Leave", className: statusBadgeClass("info") },
  half_day: { label: "Half Day", className: statusBadgeClass("warning") },
  early_checkout: { label: "Early Out", className: statusBadgeClass("warning") },
  absent: { label: "Absent", className: statusBadgeClass("critical") },
  not_checked_in: { label: "Pending Cutoff", className: statusBadgeClass("default") },
};

const TOOLTIP_STYLE = {
  backgroundColor: "hsl(var(--card))",
  border: "1px solid hsl(var(--border))",
  borderRadius: 8,
  fontSize: 12,
  color: "hsl(var(--foreground))",
};

interface ManagerAttendanceWidgetProps {
  domain: DomainState<TeamAttendanceOverviewData | null>;
  onRetry: () => void;
  isRetrying: boolean;
}

export function ManagerAttendanceWidget({
  domain,
  onRetry,
  isRetrying,
}: ManagerAttendanceWidgetProps) {
  const { status, data, error } = domain;

  return (
    <DashboardCard>
      <DashboardSectionHeader
        title="Team Attendance Overview"
        subtitle="Real-time team attendance, shift adherence, and punch logs"
        link="/dashboard/manager/attendance"
        linkLabel="View Team Attendance"
      />

      {status === "loading" || status === "idle" ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-16 rounded-lg bg-muted" />
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Skeleton className="h-56 rounded-xl bg-muted" />
            <Skeleton className="h-56 rounded-xl bg-muted" />
          </div>
        </div>
      ) : status === "error" ? (
        <DomainErrorState
          title="Could not load team attendance overview"
          message={error}
          onRetry={onRetry}
          isRetrying={isRetrying}
        />
      ) : !data ? (
        <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
          No attendance summary available for the selected filters.
        </div>
      ) : (
        <div className="space-y-5">
          {/* Summary strip */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
            {[
              { label: "Scheduled", value: data.totalScheduled },
              { label: "Present", value: data.present, cls: "text-emerald-600 dark:text-emerald-400" },
              { label: "Late Check-ins", value: data.late, cls: "text-amber-600 dark:text-amber-400" },
              { label: "Absent", value: data.absent, cls: "text-destructive" },
              { label: "On Leave", value: data.onLeave, cls: "text-blue-600 dark:text-blue-400" },
              { label: "Not Checked In", value: data.notCheckedIn },
              { label: "Early Check-outs", value: data.earlyCheckout },
              { label: "Work From Home", value: data.wfh },
              {
                label: "Avg Work Hours",
                value: data.avgWorkingHours !== null ? `${data.avgWorkingHours}h` : "—",
              },
              {
                label: "Attendance %",
                value:
                  data.attendancePercentage !== null ? `${data.attendancePercentage}%` : "—",
                cls: "text-primary",
              },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-lg border border-border bg-background/60 px-3 py-2.5"
              >
                <div className="text-[11px] font-medium text-muted-foreground">
                  {stat.label}
                </div>
                <div
                  className={`mt-0.5 font-display text-lg font-semibold tabular-nums ${
                    stat.cls || "text-foreground"
                  }`}
                >
                  {stat.value}
                </div>
              </div>
            ))}
          </div>

          {/* Visualizations */}
          <div className="grid gap-4 lg:grid-cols-12">
            <div className="rounded-xl border border-border bg-background/40 p-4 lg:col-span-5">
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Attendance Distribution
              </h3>
              {data.distribution.length > 0 ? (
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={data.distribution}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="48%"
                        innerRadius={48}
                        outerRadius={76}
                        paddingAngle={3}
                        isAnimationActive={false}
                      >
                        {data.distribution.map((slice) => (
                          <Cell key={slice.key} fill={slice.color} />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={TOOLTIP_STYLE} />
                      <Legend iconSize={8} wrapperStyle={{ fontSize: 11 }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="flex h-56 flex-col items-center justify-center text-center text-xs text-muted-foreground">
                  <UserCheck className="mb-2 h-7 w-7 opacity-50" />
                  No marked attendance distribution for today yet.
                </div>
              )}
            </div>

            <div className="rounded-xl border border-border bg-background/40 p-4 lg:col-span-7">
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Present vs Absent Trend
              </h3>
              {data.weeklyTrend.length > 0 ? (
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={data.weeklyTrend}
                      margin={{ top: 4, right: 8, left: -20, bottom: 0 }}
                    >
                      <CartesianGrid stroke="hsl(var(--border))" vertical={false} />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                        tickLine={false}
                        axisLine={false}
                      />
                      <YAxis
                        tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                        tickLine={false}
                        axisLine={false}
                        allowDecimals={false}
                      />
                      <Tooltip contentStyle={TOOLTIP_STYLE} />
                      <Legend iconSize={8} wrapperStyle={{ fontSize: 11 }} />
                      <Bar
                        dataKey="present"
                        name="Present"
                        fill="#10b981"
                        radius={[4, 4, 0, 0]}
                        isAnimationActive={false}
                      />
                      <Bar
                        dataKey="late"
                        name="Late"
                        fill="#f59e0b"
                        radius={[4, 4, 0, 0]}
                        isAnimationActive={false}
                      />
                      <Bar
                        dataKey="absent"
                        name="Absent"
                        fill="#ef4444"
                        radius={[4, 4, 0, 0]}
                        isAnimationActive={false}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="flex h-56 flex-col items-center justify-center text-center text-xs text-muted-foreground">
                  <Clock className="mb-2 h-7 w-7 opacity-50" />
                  Historical attendance trend points not returned by backend for this window.
                </div>
              )}
            </div>
          </div>

          {/* Employee Attendance Table */}
          <div className="rounded-xl border border-border">
            <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Reporting Team Attendance ({data.records.length})
              </h3>
              <Link
                to={"/dashboard/manager/attendance" as any}
                className="text-xs font-medium text-primary hover:underline"
              >
                Open full attendance sheet
              </Link>
            </div>
            {data.records.length === 0 ? (
              <div className="p-6 text-center text-sm text-muted-foreground">
                No employee attendance logs recorded for the selected filters.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Employee</TableHead>
                      <TableHead>ID</TableHead>
                      <TableHead>Designation</TableHead>
                      <TableHead>Shift</TableHead>
                      <TableHead>Check In</TableHead>
                      <TableHead>Check Out</TableHead>
                      <TableHead>Hours</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.records.slice(0, 8).map((row) => {
                      const badge = STATUS_META[row.status] ?? STATUS_META.not_checked_in;
                      const initials = row.name
                        .split(" ")
                        .map((part) => part[0])
                        .join("")
                        .slice(0, 2)
                        .toUpperCase();
                      return (
                        <TableRow key={row.id}>
                          <TableCell>
                            <div className="flex items-center gap-2.5">
                              {row.avatarUrl ? (
                                <img
                                  src={row.avatarUrl}
                                  alt={row.name}
                                  className="h-7 w-7 rounded-full object-cover"
                                />
                              ) : (
                                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary/10 text-[11px] font-semibold text-primary">
                                  {initials || "TM"}
                                </span>
                              )}
                              <span className="font-medium text-foreground">{row.name}</span>
                            </div>
                          </TableCell>
                          <TableCell className="font-mono text-xs text-muted-foreground">
                            {row.employeeCode || "—"}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {row.designation}
                          </TableCell>
                          <TableCell className="text-xs">{row.shiftName}</TableCell>
                          <TableCell className="font-mono text-xs">
                            {row.checkInTime || "—"}
                          </TableCell>
                          <TableCell className="font-mono text-xs">
                            {row.checkOutTime || "—"}
                          </TableCell>
                          <TableCell className="font-mono text-xs">
                            {row.workingHours !== null ? `${row.workingHours}h` : "—"}
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className={`text-[11px] ${badge.className}`}>
                              {badge.label}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>
        </div>
      )}
    </DashboardCard>
  );
}
