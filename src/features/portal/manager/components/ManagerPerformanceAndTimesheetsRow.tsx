import { Award, CheckCircle2, Clock, Target, XCircle } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { statusBadgeClass } from "@/lib/status-styles";
import type {
  ApprovalCategory,
  DomainState,
  TeamPerformanceOverviewData,
  TeamTimesheetsOverviewData,
} from "@/store/managerDashboard/managerDashboardTypes";
import {
  DashboardCard,
  DashboardSectionHeader,
  DomainErrorState,
} from "./ManagerDashboardShared";

const TOOLTIP_STYLE = {
  backgroundColor: "hsl(var(--card))",
  border: "1px solid hsl(var(--border))",
  borderRadius: 8,
  fontSize: 12,
  color: "hsl(var(--foreground))",
};

interface ManagerPerformanceAndTimesheetsRowProps {
  performanceDomain: DomainState<TeamPerformanceOverviewData | null>;
  timesheetsDomain: DomainState<TeamTimesheetsOverviewData | null>;
  activeReviewIds: string[];
  onReviewTimesheet: (params: {
    id: string;
    category: ApprovalCategory;
    decision: "APPROVED" | "REJECTED";
    remarks?: string;
  }) => Promise<void>;
  onRetry: () => void;
  isRetrying: boolean;
}

export function ManagerPerformanceAndTimesheetsRow({
  performanceDomain,
  timesheetsDomain,
  activeReviewIds,
  onReviewTimesheet,
  onRetry,
  isRetrying,
}: ManagerPerformanceAndTimesheetsRowProps) {
  const perf = performanceDomain.data;
  const ts = timesheetsDomain.data;

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      {/* Left: Team Performance Overview */}
      <DashboardCard className="lg:col-span-6">
        <DashboardSectionHeader
          title="Team Performance Overview"
          subtitle="Goal completion, appraisal reviews, and team KPIs"
          link="/dashboard/manager/performance"
          linkLabel="View Performance"
        />

        {performanceDomain.status === "loading" || performanceDomain.status === "idle" ? (
          <div className="space-y-3">
            <Skeleton className="h-20 rounded-xl bg-muted" />
            <Skeleton className="h-32 rounded-xl bg-muted" />
          </div>
        ) : performanceDomain.status === "error" ? (
          <DomainErrorState
            title="Could not load team performance"
            message={performanceDomain.error}
            onRetry={onRetry}
            isRetrying={isRetrying}
          />
        ) : !perf ? (
          <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
            No performance data returned for the selected period.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-lg border border-border bg-background/60 p-3">
                <div className="text-[11px] text-muted-foreground">Goal Completion</div>
                <div className="mt-0.5 font-display text-lg font-semibold tabular-nums">
                  {perf.avgCompletionRate !== null ? `${perf.avgCompletionRate}%` : "—"}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-background/60 p-3">
                <div className="text-[11px] text-muted-foreground">Avg Rating</div>
                <div className="mt-0.5 font-display text-lg font-semibold tabular-nums">
                  {perf.avgRating !== null ? perf.avgRating : "—"}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-background/60 p-3">
                <div className="text-[11px] text-muted-foreground">Reviews Pending</div>
                <div className="mt-0.5 font-display text-lg font-semibold tabular-nums text-amber-600 dark:text-amber-400">
                  {perf.reviewsPendingCount}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-background/60 p-3">
                <div className="text-[11px] text-muted-foreground">Overdue Reviews</div>
                <div className="mt-0.5 font-display text-lg font-semibold tabular-nums text-destructive">
                  {perf.reviewsOverdueCount}
                </div>
              </div>
            </div>

            {perf.goals.length > 0 ? (
              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Active Team Goals ({perf.goals.length})
                </h3>
                {perf.goals.slice(0, 4).map((goal) => (
                  <div
                    key={goal.id}
                    className="rounded-lg border border-border bg-background/50 p-3"
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-medium text-foreground">
                        {goal.title}
                      </span>
                      <span className="shrink-0 font-mono text-xs text-muted-foreground">
                        {goal.progress}%
                      </span>
                    </div>
                    <Progress value={goal.progress} className="h-1.5" />
                    <div className="mt-1.5 flex items-center justify-between text-[11px] text-muted-foreground">
                      <span>{goal.ownerName}</span>
                      <span>{goal.dueDate ? `Due ${goal.dueDate.slice(0, 10)}` : goal.status}</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-6 text-center text-xs text-muted-foreground">
                <Target className="mb-1.5 h-6 w-6 opacity-50" />
                No team goals recorded for this filter range.
              </div>
            )}

            {perf.performersWithRatings.length > 0 ? (
              <div className="space-y-2">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  <Award className="h-3.5 w-3.5 text-primary" />
                  Rated Reviews
                </h3>
                <div className="grid gap-2 sm:grid-cols-2">
                  {perf.performersWithRatings.slice(0, 4).map((p) => (
                    <div
                      key={p.employeeId || p.name}
                      className="flex items-center justify-between rounded-lg border border-border bg-background/60 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs font-medium text-foreground">
                          {p.name}
                        </div>
                        <div className="truncate text-[11px] text-muted-foreground">
                          {p.designation}
                        </div>
                      </div>
                      <Badge variant="outline" className={`shrink-0 ${statusBadgeClass("approved")}`}>
                        {p.rating}
                      </Badge>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        )}
      </DashboardCard>

      {/* Right: Timesheet Overview */}
      <DashboardCard className="lg:col-span-6">
        <DashboardSectionHeader
          title="Timesheet Overview"
          subtitle="Weekly team logged hours and approval queue"
          link="/dashboard/manager/timesheets"
          linkLabel="View Timesheets"
        />

        {timesheetsDomain.status === "loading" || timesheetsDomain.status === "idle" ? (
          <div className="space-y-3">
            <Skeleton className="h-20 rounded-xl bg-muted" />
            <Skeleton className="h-44 rounded-xl bg-muted" />
          </div>
        ) : timesheetsDomain.status === "error" ? (
          <DomainErrorState
            title="Could not load team timesheets"
            message={timesheetsDomain.error}
            onRetry={onRetry}
            isRetrying={isRetrying}
          />
        ) : !ts ? (
          <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
            No timesheet submissions found for this period.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              {[
                { label: "Hours Logged", value: `${ts.totalHoursLogged}h` },
                { label: "Submitted", value: ts.submittedCount },
                { label: "Pending", value: ts.pendingCount, cls: "text-amber-600 dark:text-amber-400" },
                { label: "Approved", value: ts.approvedCount, cls: "text-emerald-600 dark:text-emerald-400" },
                { label: "Rejected", value: ts.rejectedCount, cls: "text-destructive" },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-lg border border-border bg-background/60 px-2.5 py-2"
                >
                  <div className="text-[11px] text-muted-foreground">{stat.label}</div>
                  <div
                    className={`mt-0.5 font-display text-base font-semibold tabular-nums ${
                      stat.cls || "text-foreground"
                    }`}
                  >
                    {stat.value}
                  </div>
                </div>
              ))}
            </div>

            {ts.projectHoursChart.length > 0 ? (
              <div className="rounded-xl border border-border bg-background/40 p-3">
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Project Hours Distribution
                </h3>
                <div className="h-40">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={ts.projectHoursChart}
                      margin={{ top: 4, right: 8, left: -20, bottom: 0 }}
                    >
                      <CartesianGrid stroke="hsl(var(--border))" vertical={false} />
                      <XAxis
                        dataKey="name"
                        tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                        tickLine={false}
                        axisLine={false}
                      />
                      <YAxis
                        tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                        tickLine={false}
                        axisLine={false}
                      />
                      <Tooltip contentStyle={TOOLTIP_STYLE} />
                      <Bar
                        dataKey="hours"
                        name="Hours"
                        fill="hsl(var(--primary))"
                        radius={[4, 4, 0, 0]}
                        isAnimationActive={false}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            ) : null}

            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Pending Timesheet Reviews ({ts.pending.length})
              </h3>
              {ts.pending.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-6 text-center text-xs text-muted-foreground">
                  <Clock className="mb-1.5 h-6 w-6 opacity-50" />
                  All submitted team timesheets have been reviewed.
                </div>
              ) : (
                ts.pending.slice(0, 4).map((item) => {
                  const busy = activeReviewIds.includes(item.id);
                  return (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background/60 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs font-medium text-foreground">
                          {item.employeeName} · {item.totalHours}h
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          Week {item.weekRange}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() =>
                            void onReviewTimesheet({
                              id: item.id,
                              category: "timesheet",
                              decision: "APPROVED",
                            })
                          }
                          className="h-7 gap-1 px-2 text-xs text-emerald-600"
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          Approve
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() =>
                            void onReviewTimesheet({
                              id: item.id,
                              category: "timesheet",
                              decision: "REJECTED",
                              remarks: "Returned for correction",
                            })
                          }
                          className="h-7 gap-1 px-2 text-xs text-destructive"
                        >
                          <XCircle className="h-3 w-3" />
                          Reject
                        </Button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </DashboardCard>
    </div>
  );
}
