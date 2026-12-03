import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Briefcase,
  Calendar,
  CheckCircle2,
  Gift,
  Home,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { statusBadgeClass } from "@/lib/status-styles";
import { isOnboardingFlowEnabled } from "@/lib/onboarding-feature";
import type {
  ApprovalCategory,
  DomainState,
  TeamCalendarEventItem,
  TeamLeavesOverviewData,
  TeamLifecycleOverviewData,
} from "@/store/managerDashboard/managerDashboardTypes";
import {
  DashboardCard,
  DashboardSectionHeader,
  DomainErrorState,
} from "./ManagerDashboardShared";

interface ManagerLifecycleAndCalendarRowProps {
  lifecycleDomain: DomainState<TeamLifecycleOverviewData | null>;
  calendarDomain: DomainState<TeamCalendarEventItem[]>;
  leavesData: TeamLeavesOverviewData | null;
  activeReviewIds: string[];
  onApproveExit: (params: {
    id: string;
    category: ApprovalCategory;
    decision: "APPROVED" | "REJECTED";
    remarks?: string;
  }) => Promise<void>;
  onCompleteKT: (exitId: string) => Promise<void>;
  onRetry: () => void;
  isRetrying: boolean;
}

const CALENDAR_BADGE_MAP: Record<
  TeamCalendarEventItem["category"],
  { label: string; icon: typeof Calendar; tone: string }
> = {
  holiday: { label: "Holiday", icon: Gift, tone: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" },
  meeting: { label: "Meeting", icon: Users, tone: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400" },
  birthday: { label: "Birthday", icon: Gift, tone: "bg-pink-500/10 text-pink-600 dark:text-pink-400" },
  anniversary: { label: "Anniversary", icon: Briefcase, tone: "bg-amber-500/10 text-amber-600 dark:text-amber-400" },
  event: { label: "Event", icon: Calendar, tone: "bg-primary/10 text-primary" },
  leave: { label: "Team Leave", icon: Home, tone: "bg-blue-500/10 text-blue-600 dark:text-blue-400" },
};

export function ManagerLifecycleAndCalendarRow({
  lifecycleDomain,
  calendarDomain,
  leavesData,
  activeReviewIds,
  onApproveExit,
  onCompleteKT,
  onRetry,
  isRetrying,
}: ManagerLifecycleAndCalendarRowProps) {
  const [lifecycleTab, setLifecycleTab] = useState<"onboarding" | "offboarding">(
    isOnboardingFlowEnabled ? "onboarding" : "offboarding",
  );
  const lifecycle = lifecycleDomain.data;

  const combinedEvents = useMemo(() => {
    const leaveEvents: TeamCalendarEventItem[] = (leavesData?.upcomingAndActive ?? [])
      .slice(0, 4)
      .map((l) => ({
        id: `leave-cal-${l.id}`,
        title: `${l.employeeName} — ${l.leaveType}`,
        date: l.startDate,
        category: "leave",
        subtitle: `${l.startDate} to ${l.endDate} (${l.days}d)`,
      }));
    return [...calendarDomain.data, ...leaveEvents]
      .filter((e) => e.date)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 7);
  }, [calendarDomain.data, leavesData]);

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      {/* Left: Employee Lifecycle */}
      <DashboardCard className="lg:col-span-6">
        <DashboardSectionHeader
          title="Employee Lifecycle"
          subtitle={isOnboardingFlowEnabled ? "Team onboarding progress and offboarding KT sign-offs" : "Team offboarding KT sign-offs"}
          action={
            <div className="flex items-center gap-1 rounded-lg border border-border bg-background p-0.5">
              {isOnboardingFlowEnabled && <button
                type="button"
                onClick={() => setLifecycleTab("onboarding")}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  lifecycleTab === "onboarding"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Onboarding ({lifecycle?.newJoiners.length ?? 0})
              </button>}
              <button
                type="button"
                onClick={() => setLifecycleTab("offboarding")}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  lifecycleTab === "offboarding"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Offboarding ({lifecycle?.activeExits.length ?? 0})
              </button>
            </div>
          }
        />

        {lifecycleDomain.status === "loading" || lifecycleDomain.status === "idle" ? (
          <div className="space-y-2.5">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-16 rounded-xl bg-muted" />
            ))}
          </div>
        ) : lifecycleDomain.status === "error" ? (
          <DomainErrorState
            title="Could not load lifecycle tracking"
            message={lifecycleDomain.error}
            onRetry={onRetry}
            isRetrying={isRetrying}
          />
        ) : isOnboardingFlowEnabled && lifecycleTab === "onboarding" ? (
          <div className="space-y-3">
            {!lifecycle || lifecycle.newJoiners.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-8 text-center text-xs text-muted-foreground">
                <UserPlus className="mb-2 h-6 w-6 opacity-50" />
                No recent joiners in your reporting team (last 90 days).
              </div>
            ) : (
              lifecycle.newJoiners.map((j) => (
                <div
                  key={j.employeeId}
                  className="rounded-xl border border-border bg-background/60 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-foreground">
                        {j.name}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {j.designation} · Joined {j.joiningDate ? j.joiningDate.slice(0, 10) : "—"}
                      </div>
                    </div>
                    <Badge variant="outline" className="text-[10px] capitalize">
                      {j.status.replace(/_/g, " ")}
                    </Badge>
                  </div>
                  {j.completionPercentage !== null ? (
                    <div className="mt-2 flex items-center gap-2">
                      <Progress value={j.completionPercentage} className="h-1.5 flex-1" />
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {j.completionPercentage}%
                      </span>
                    </div>
                  ) : null}
                </div>
              ))
            )}
            <Link
              to={"/dashboard/manager/onboarding" as any}
              className="inline-block text-xs font-medium text-primary hover:underline"
            >
              Open Team Onboarding →
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {!lifecycle || lifecycle.activeExits.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-8 text-center text-xs text-muted-foreground">
                <UserMinus className="mb-2 h-6 w-6 opacity-50" />
                No active offboarding or exit cases in your reporting team.
              </div>
            ) : (
              lifecycle.activeExits.slice(0, 4).map((ex) => {
                const busy = activeReviewIds.includes(ex.id);
                const needsSignOff = ex.managerApprovalStatus === "pending";
                return (
                  <div
                    key={ex.id}
                    className="rounded-xl border border-border bg-background/60 p-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-foreground">
                          {ex.employeeName}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          LWD: {ex.lastWorkingDay || "TBD"} · Stage: {ex.stage.replace(/_/g, " ")}
                        </div>
                      </div>
                      <Badge
                        variant="outline"
                        className={`text-[10px] capitalize ${statusBadgeClass(
                          needsSignOff ? "warning" : "approved",
                        )}`}
                      >
                        Mgr: {ex.managerApprovalStatus}
                      </Badge>
                    </div>
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      {needsSignOff ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() =>
                            void onApproveExit({
                              id: ex.id,
                              category: "exit",
                              decision: "APPROVED",
                              remarks: "Approved by reporting manager",
                            })
                          }
                          className="h-7 gap-1 text-xs text-emerald-600"
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          Approve Exit
                        </Button>
                      ) : null}
                      {!ex.ktCompleted ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => void onCompleteKT(ex.id)}
                          className="h-7 gap-1 text-xs"
                        >
                          <UserCheck className="h-3 w-3" />
                          Mark KT Complete
                        </Button>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600">
                          <CheckCircle2 className="h-3 w-3" />
                          Knowledge Transfer Completed
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
            <Link
              to={"/dashboard/manager/offboarding" as any}
              className="inline-block text-xs font-medium text-primary hover:underline"
            >
              Open Team Offboarding →
            </Link>
          </div>
        )}
      </DashboardCard>

      {/* Right: Upcoming Events & Team Calendar */}
      <DashboardCard className="lg:col-span-6">
        <DashboardSectionHeader
          title="Upcoming Events & Team Calendar"
          subtitle="Holidays, meetings, birthdays, anniversaries, and team leaves"
          link="/dashboard/manager/calendar"
          linkLabel="View Calendar"
        />

        {calendarDomain.status === "loading" || calendarDomain.status === "idle" ? (
          <div className="space-y-2.5">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-14 rounded-xl bg-muted" />
            ))}
          </div>
        ) : calendarDomain.status === "error" ? (
          <DomainErrorState
            title="Could not load team calendar"
            message={calendarDomain.error}
            onRetry={onRetry}
            isRetrying={isRetrying}
          />
        ) : combinedEvents.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-10 text-center text-xs text-muted-foreground">
            <Calendar className="mb-2 h-7 w-7 opacity-50" />
            No upcoming team holidays, meetings, or milestones scheduled.
          </div>
        ) : (
          <div className="space-y-2">
            {combinedEvents.map((ev) => {
              const meta = CALENDAR_BADGE_MAP[ev.category] ?? CALENDAR_BADGE_MAP.event;
              const Icon = meta.icon;
              return (
                <div
                  key={ev.id}
                  className="flex items-center gap-3 rounded-xl border border-border bg-background/60 px-3 py-2.5"
                >
                  <span
                    className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${meta.tone}`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-semibold text-foreground">
                      {ev.title}
                    </div>
                    <div className="truncate text-[11px] text-muted-foreground">
                      {ev.subtitle}
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="font-mono text-xs font-medium text-foreground">
                      {ev.date.slice(0, 10)}
                    </div>
                    <div className="text-[10px] text-muted-foreground">{meta.label}</div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </DashboardCard>
    </div>
  );
}
