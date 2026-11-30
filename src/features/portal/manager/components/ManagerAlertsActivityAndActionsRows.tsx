import { Link } from "@tanstack/react-router";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  CalendarClock,
  CalendarOff,
  CheckCircle2,
  CheckSquare,
  Clock,
  Info,
  ListTodo,
  Users,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { formatRelativeTime } from "@/lib/notification-utils";
import { statusBadgeClass } from "@/lib/status-styles";
import type {
  DomainState,
  ManagerNotificationItem,
  SmartAlertItem,
  TeamActivityItem,
} from "@/store/managerDashboard/managerDashboardTypes";
import {
  DashboardCard,
  DashboardSectionHeader,
  DomainErrorState,
} from "./ManagerDashboardShared";

interface ManagerAlertsActivityAndActionsRowsProps {
  alerts: SmartAlertItem[];
  notificationsDomain: DomainState<ManagerNotificationItem[]>;
  activityDomain: DomainState<TeamActivityItem[]>;
  onMarkNotificationRead: (id: string) => void;
  onDismissNotification: (id: string) => void;
  onRetry: () => void;
  isRetrying: boolean;
}

const QUICK_ACTIONS = [
  {
    label: "View My Team",
    href: "/dashboard/manager/team",
    icon: Users,
  },
  {
    label: "Assign Task",
    href: "/dashboard/manager/tasks",
    icon: ListTodo,
  },
  {
    label: "Review Leave Requests",
    href: "/dashboard/manager/leaves",
    icon: CalendarOff,
  },
  {
    label: "Review Pending Approvals",
    href: "/dashboard/manager/approvals",
    icon: CheckSquare,
  },
  {
    label: "View Team Attendance",
    href: "/dashboard/manager/attendance",
    icon: Clock,
  },
  {
    label: "Approve Timesheets",
    href: "/dashboard/manager/timesheets",
    icon: Clock,
  },
  {
    label: "Manage Roster",
    href: "/dashboard/manager/roster",
    icon: CalendarClock,
  },
  {
    label: "View Team Reports",
    href: "/dashboard/manager/reports",
    icon: BarChart3,
  },
] as const;

export function ManagerAlertsActivityAndActionsRows({
  alerts,
  notificationsDomain,
  activityDomain,
  onMarkNotificationRead,
  onDismissNotification,
  onRetry,
  isRetrying,
}: ManagerAlertsActivityAndActionsRowsProps) {
  const notifications = notificationsDomain.data;
  const activities = activityDomain.data;

  return (
    <div className="space-y-4">
      {/* Row 8: Smart Alerts & Notifications + Recent Team Activity */}
      <div className="grid gap-4 lg:grid-cols-12">
        <DashboardCard className="lg:col-span-6">
          <DashboardSectionHeader
            title="Smart Alerts & Notifications"
            subtitle="Priority team signals and unread alerts"
            link="/dashboard/manager/approvals"
            linkLabel="Action Queue"
          />

          {notificationsDomain.status === "loading" ||
          notificationsDomain.status === "idle" ? (
            <div className="space-y-2.5">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-14 rounded-xl bg-muted" />
              ))}
            </div>
          ) : (
            <div className="space-y-3">
              {alerts.length > 0 ? (
                <div className="space-y-2">
                  {alerts.slice(0, 4).map((alert) => (
                    <Link
                      key={alert.id}
                      to={alert.href as any}
                      className={`flex items-start gap-2.5 rounded-xl border p-3 transition-colors hover:bg-accent/20 ${
                        alert.severity === "critical"
                          ? "border-destructive/30 bg-destructive/5"
                          : alert.severity === "warning"
                            ? "border-amber-500/30 bg-amber-500/5"
                            : "border-border bg-background/60"
                      }`}
                    >
                      {alert.severity === "info" ? (
                        <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                      ) : (
                        <AlertTriangle
                          className={`mt-0.5 h-4 w-4 shrink-0 ${
                            alert.severity === "critical"
                              ? "text-destructive"
                              : "text-amber-600 dark:text-amber-400"
                          }`}
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-foreground">
                          {alert.title}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {alert.description}
                        </div>
                      </div>
                    </Link>
                  ))}
                </div>
              ) : null}

              {notificationsDomain.status === "error" ? (
                <DomainErrorState
                  title="Could not sync notifications"
                  message={notificationsDomain.error}
                  onRetry={onRetry}
                  isRetrying={isRetrying}
                />
              ) : notifications.length > 0 ? (
                <div className="space-y-2">
                  {notifications.slice(0, 4).map((n) => (
                    <div
                      key={n.id}
                      className="flex items-start gap-2.5 rounded-xl border border-border bg-background/60 p-3"
                    >
                      <Bell className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-medium text-foreground">
                            {n.title}
                          </span>
                          {!n.read ? (
                            <Badge variant="outline" className={`h-4 px-1.5 text-[9px] ${statusBadgeClass("info")}`}>
                              Unread
                            </Badge>
                          ) : null}
                        </div>
                        {n.body ? (
                          <p className="mt-0.5 text-[11px] text-muted-foreground">
                            {n.body}
                          </p>
                        ) : null}
                        {n.createdAt ? (
                          <span className="text-[10px] text-muted-foreground">
                            {formatRelativeTime(n.createdAt)}
                          </span>
                        ) : null}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {!n.read ? (
                          <button
                            type="button"
                            onClick={() => onMarkNotificationRead(n.id)}
                            aria-label="Mark notification read"
                            className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => onDismissNotification(n.id)}
                          aria-label="Dismiss notification"
                          className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : alerts.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-8 text-center text-xs text-muted-foreground">
                  <CheckCircle2 className="mb-2 h-6 w-6 opacity-50" />
                  All caught up — no pending alerts or unread notifications.
                </div>
              ) : null}
            </div>
          )}
        </DashboardCard>

        <DashboardCard className="lg:col-span-6">
          <DashboardSectionHeader
            title="Recent Team Activity"
            subtitle="Recent team actions, approvals, and workflow updates"
            link="/dashboard/manager/reports"
            linkLabel="Team Reports"
          />

          {activityDomain.status === "loading" || activityDomain.status === "idle" ? (
            <div className="space-y-2.5">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-12 rounded-xl bg-muted" />
              ))}
            </div>
          ) : activityDomain.status === "error" ? (
            <DomainErrorState
              title="Could not load recent activity"
              message={activityDomain.error}
              onRetry={onRetry}
              isRetrying={isRetrying}
            />
          ) : activities.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-10 text-center text-xs text-muted-foreground">
              <Activity className="mb-2 h-7 w-7 opacity-50" />
              No recent team activity logged for your reporting group.
            </div>
          ) : (
            <div className="space-y-2">
              {activities.slice(0, 6).map((act) => (
                <div
                  key={act.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-border bg-background/60 px-3 py-2.5"
                >
                  <div className="flex items-start gap-2.5">
                    <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-primary" />
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-foreground">
                        {act.actor} — {act.action}
                      </div>
                      {act.target ? (
                        <div className="text-[11px] text-muted-foreground">{act.target}</div>
                      ) : null}
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <Badge variant="outline" className="text-[9px] capitalize">
                      {act.category}
                    </Badge>
                    {act.timestamp ? (
                      <div className="mt-0.5 text-[10px] text-muted-foreground">
                        {formatRelativeTime(act.timestamp)}
                      </div>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </DashboardCard>
      </div>

      {/* Row 9: Quick Actions */}
      <DashboardCard>
        <DashboardSectionHeader
          title="Quick Actions"
          subtitle="Direct shortcuts to authorized manager workflows"
        />
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-8">
          {QUICK_ACTIONS.map((action) => {
            const Icon = action.icon;
            return (
              <Link
                key={action.href}
                to={action.href as any}
                className="group flex flex-col items-center justify-center gap-2 rounded-xl border border-border bg-background/60 p-3 text-center transition-colors hover:border-primary/40 hover:bg-accent/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-primary/10 text-primary transition-transform group-hover:scale-105">
                  <Icon className="h-4 w-4" />
                </span>
                <span className="text-xs font-medium leading-tight text-foreground">
                  {action.label}
                </span>
              </Link>
            );
          })}
        </div>
      </DashboardCard>
    </div>
  );
}
