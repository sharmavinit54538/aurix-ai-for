import { AlertTriangle, CalendarOff, Clock } from "lucide-react";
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
import { Skeleton } from "@/components/ui/skeleton";
import { statusBadgeClass } from "@/lib/status-styles";
import type {
  DomainState,
  TeamLeavesOverviewData,
  TeamRosterOverviewData,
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

interface ManagerLeavesAndRosterRowProps {
  leavesDomain: DomainState<TeamLeavesOverviewData | null>;
  rosterDomain: DomainState<TeamRosterOverviewData | null>;
  onRetry: () => void;
  isRetrying: boolean;
}

export function ManagerLeavesAndRosterRow({
  leavesDomain,
  rosterDomain,
  onRetry,
  isRetrying,
}: ManagerLeavesAndRosterRowProps) {
  const leaves = leavesDomain.data;
  const roster = rosterDomain.data;

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      {/* Left: Team Leaves Summary */}
      <DashboardCard className="lg:col-span-6">
        <DashboardSectionHeader
          title="Team Leaves Summary"
          subtitle="Today's absences, upcoming approved leaves, and coverage trends"
          link="/dashboard/manager/leaves"
          linkLabel="Manage Team Leaves"
        />

        {leavesDomain.status === "loading" || leavesDomain.status === "idle" ? (
          <div className="space-y-3">
            <Skeleton className="h-16 rounded-xl bg-muted" />
            <Skeleton className="h-44 rounded-xl bg-muted" />
          </div>
        ) : leavesDomain.status === "error" ? (
          <DomainErrorState
            title="Could not load team leaves"
            message={leavesDomain.error}
            onRetry={onRetry}
            isRetrying={isRetrying}
          />
        ) : !leaves ? (
          <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
            No leave summary available.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-lg border border-border bg-background/60 p-3">
                <div className="text-[11px] text-muted-foreground">On Leave Today</div>
                <div className="mt-0.5 font-display text-lg font-semibold tabular-nums text-blue-600 dark:text-blue-400">
                  {leaves.onLeaveTodayCount}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-background/60 p-3">
                <div className="text-[11px] text-muted-foreground">Upcoming Leaves</div>
                <div className="mt-0.5 font-display text-lg font-semibold tabular-nums">
                  {leaves.upcomingLeavesCount}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-background/60 p-3">
                <div className="text-[11px] text-muted-foreground">Pending Review</div>
                <div className="mt-0.5 font-display text-lg font-semibold tabular-nums text-amber-600 dark:text-amber-400">
                  {leaves.pendingCount}
                </div>
              </div>
            </div>

            {leaves.conflicts.length > 0 ? (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs">
                <div className="flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-300">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Leave Coverage Conflicts ({leaves.conflicts.length})
                </div>
                <p className="mt-1 text-muted-foreground">{leaves.conflicts[0].message}</p>
              </div>
            ) : null}

            {(leaves.trendSeries.length > 0 || leaves.typeDistribution.length > 0) ? (
              <div className="rounded-xl border border-border bg-background/40 p-3">
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  {leaves.trendSeries.length > 0 ? "Leave Trend" : "Leave Type Breakdown"}
                </h3>
                <div className="h-40">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={
                        leaves.trendSeries.length > 0
                          ? leaves.trendSeries
                          : leaves.typeDistribution.map((d) => ({
                              label: d.name,
                              count: d.count,
                            }))
                      }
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
                        allowDecimals={false}
                        tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                        tickLine={false}
                        axisLine={false}
                      />
                      <Tooltip contentStyle={TOOLTIP_STYLE} />
                      <Bar
                        dataKey="count"
                        name="Leaves"
                        fill="#6366f1"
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
                Active & Upcoming Approved Leaves ({leaves.upcomingAndActive.length})
              </h3>
              {leaves.upcomingAndActive.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-5 text-center text-xs text-muted-foreground">
                  <CalendarOff className="mb-1.5 h-5 w-5 opacity-50" />
                  Full team available — no approved upcoming leaves scheduled.
                </div>
              ) : (
                leaves.upcomingAndActive.slice(0, 4).map((l) => (
                  <div
                    key={l.id}
                    className="flex items-center justify-between rounded-lg border border-border bg-background/60 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium text-foreground">
                        {l.employeeName} · {l.leaveType}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {l.startDate} to {l.endDate} ({l.days}d)
                      </div>
                    </div>
                    <Badge variant="outline" className={`text-[10px] ${statusBadgeClass("approved")}`}>
                      Approved
                    </Badge>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </DashboardCard>

      {/* Right: Roster Management Overview */}
      <DashboardCard className="lg:col-span-6">
        <DashboardSectionHeader
          title="Roster Management Overview"
          subtitle="Assigned team shifts and AI shift schedule exceptions"
          link="/dashboard/manager/roster"
          linkLabel="Manage Roster"
        />

        {rosterDomain.status === "loading" || rosterDomain.status === "idle" ? (
          <div className="space-y-3">
            <Skeleton className="h-16 rounded-xl bg-muted" />
            <Skeleton className="h-44 rounded-xl bg-muted" />
          </div>
        ) : rosterDomain.status === "error" ? (
          <DomainErrorState
            title="Could not load roster overview"
            message={rosterDomain.error}
            onRetry={onRetry}
            isRetrying={isRetrying}
          />
        ) : !roster ? (
          <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
            No roster data available.
          </div>
        ) : (
          <div className="space-y-4">
            {roster.shiftDistribution.length > 0 ? (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {roster.shiftDistribution.map((s) => (
                  <div
                    key={s.shiftName}
                    className="rounded-lg border border-border bg-background/60 p-3"
                  >
                    <div className="truncate text-[11px] text-muted-foreground">
                      {s.shiftName}
                    </div>
                    <div className="mt-0.5 font-display text-lg font-semibold tabular-nums">
                      {s.count}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-6 text-center text-xs text-muted-foreground">
                <Clock className="mb-1.5 h-6 w-6 opacity-50" />
                No explicit shift assignments present on team roster records.
              </div>
            )}

            {roster.assignedShifts.length > 0 ? (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Assigned Shifts ({roster.assignedShifts.length})
                </h3>
                {roster.assignedShifts.slice(0, 4).map((item) => (
                  <div
                    key={item.employeeId}
                    className="flex items-center justify-between rounded-lg border border-border bg-background/60 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium text-foreground">
                        {item.employeeName}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {item.department}
                      </div>
                    </div>
                    <Badge variant="outline" className="text-[11px]">
                      {item.shiftName}
                    </Badge>
                  </div>
                ))}
              </div>
            ) : null}

            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Shift Coverage & Violations ({roster.violations.length})
              </h3>
              {roster.violations.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border px-3 py-3 text-xs text-muted-foreground">
                  No shift schedule violations reported.
                </div>
              ) : (
                roster.violations.slice(0, 3).map((v) => (
                  <div
                    key={v.id}
                    className="flex items-start justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs"
                  >
                    <div>
                      <div className="font-medium text-foreground">{v.employeeName}</div>
                      <div className="text-muted-foreground">{v.description}</div>
                    </div>
                    {v.date ? (
                      <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                        {v.date}
                      </span>
                    ) : null}
                  </div>
                ))
              )}
            </div>

            <p className="rounded-lg bg-muted/40 px-3 py-2 text-[11px] text-muted-foreground">
              {roster.missingEndpointsNote}
            </p>
          </div>
        )}
      </DashboardCard>
    </div>
  );
}
