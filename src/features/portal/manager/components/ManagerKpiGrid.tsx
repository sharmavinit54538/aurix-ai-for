import { Link } from "@tanstack/react-router";
import {
  AlertCircle,
  ArrowUpRight,
  CalendarOff,
  CheckSquare,
  Clock,
  ListTodo,
  TrendingDown,
  TrendingUp,
  UserCheck,
  UserX,
  Users,
  type LucideIcon,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { statusBadgeClass } from "@/lib/status-styles";
import type { ManagerPrimaryKpiCardModel } from "@/store/managerDashboard/managerDashboardSelectors";

const KPI_ICON_MAP: Record<ManagerPrimaryKpiCardModel["id"], LucideIcon> = {
  total_team: Users,
  present_today: UserCheck,
  absent_today: UserX,
  on_leave: CalendarOff,
  late_check_ins: Clock,
  pending_approvals: CheckSquare,
  open_tasks: ListTodo,
  overdue_tasks: AlertCircle,
};

const TONE_CLASSES: Record<ManagerPrimaryKpiCardModel["tone"], string> = {
  primary: "bg-primary/10 text-primary",
  success: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  danger: "bg-destructive/10 text-destructive",
  warning: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  info: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
};

interface ManagerKpiGridProps {
  cards: ManagerPrimaryKpiCardModel[];
  loading: boolean;
}

export function ManagerKpiGrid({ cards, loading }: ManagerKpiGridProps) {
  if (loading) {
    return (
      <section aria-label="Primary team KPIs">
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className="flex min-h-[144px] flex-col justify-between rounded-xl border border-border bg-card p-4 shadow-xs"
            >
              <div className="flex items-center justify-between">
                <Skeleton className="h-8 w-8 rounded-lg bg-muted" />
                <Skeleton className="h-4 w-14 rounded bg-muted" />
              </div>
              <div className="space-y-2 pt-3">
                <Skeleton className="h-4 w-28 rounded bg-muted" />
                <Skeleton className="h-7 w-16 rounded bg-muted" />
                <Skeleton className="h-3.5 w-36 rounded bg-muted" />
              </div>
            </div>
          ))}
        </div>
      </section>
    );
  }

  return (
    <section aria-label="Primary team KPIs">
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => {
          const Icon = KPI_ICON_MAP[card.id];
          const isError = card.status === "error";
          const isUnavailable = card.status === "unavailable";

          return (
            <Link
              key={card.id}
              to={card.href as any}
              className="group flex min-h-[144px] flex-col justify-between rounded-xl border border-border bg-card p-4 shadow-xs transition-colors hover:border-primary/40 hover:bg-accent/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`inline-flex h-8 w-8 items-center justify-center rounded-lg ${TONE_CLASSES[card.tone]}`}
                >
                  <Icon className="h-4 w-4" />
                </span>

                {card.trendText ? (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${statusBadgeClass(
                      card.trendDirection === "up"
                        ? "positive"
                        : card.trendDirection === "down"
                          ? "critical"
                          : "default",
                    )}`}
                  >
                    {card.trendDirection === "up" ? (
                      <TrendingUp className="h-3 w-3" />
                    ) : card.trendDirection === "down" ? (
                      <TrendingDown className="h-3 w-3" />
                    ) : null}
                    {card.trendText}
                  </span>
                ) : isUnavailable ? (
                  <span className="rounded-full border border-border bg-muted/60 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                    Missing API
                  </span>
                ) : isError ? (
                  <span className="rounded-full border border-destructive/30 bg-destructive/10 px-2 py-0.5 text-[11px] font-medium text-destructive">
                    Sync Error
                  </span>
                ) : (
                  <ArrowUpRight className="h-4 w-4 text-muted-foreground transition-colors group-hover:text-primary" />
                )}
              </div>

              <div className="mt-3">
                <div className="text-[13px] font-medium text-muted-foreground">
                  {card.title}
                </div>
                <div className="mt-1 font-display text-2xl font-semibold tracking-tight text-foreground tabular-nums">
                  {isError ? "Unavailable" : card.valueText}
                </div>
                <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">
                  {isError && card.errorMessage ? card.errorMessage : card.description}
                </p>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
