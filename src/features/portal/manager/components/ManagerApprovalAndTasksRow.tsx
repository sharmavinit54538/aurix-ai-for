import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { CheckCircle2, ClipboardCheck, Loader2, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { statusBadgeClass } from "@/lib/status-styles";
import type {
  ApprovalCategory,
  DomainState,
  ManagerApprovalItem,
} from "@/store/managerDashboard/managerDashboardTypes";
import {
  DashboardCard,
  DashboardSectionHeader,
  DomainErrorState,
  DomainMissingApiState,
} from "./ManagerDashboardShared";

interface ManagerApprovalAndTasksRowProps {
  approvalsDomain: DomainState<{
    items: ManagerApprovalItem[];
    unsupportedCategories: string[];
  }>;
  tasksDomain: DomainState<null>;
  activeReviewIds: string[];
  onReviewApproval: (params: {
    id: string;
    category: ApprovalCategory;
    decision: "APPROVED" | "REJECTED";
    remarks?: string;
  }) => Promise<void>;
  onRetry: () => void;
  isRetrying: boolean;
}

const CATEGORY_LABELS: Record<ApprovalCategory, string> = {
  leave: "Leave",
  timesheet: "Timesheet",
  exit: "Exit / Resignation",
  regularization: "Attendance Reg.",
  travel: "Travel",
};

export function ManagerApprovalAndTasksRow({
  approvalsDomain,
  tasksDomain,
  activeReviewIds,
  onReviewApproval,
  onRetry,
  isRetrying,
}: ManagerApprovalAndTasksRowProps) {
  const [filterCat, setFilterCat] = useState<"all" | ApprovalCategory>("all");
  const [remarkTargetId, setRemarkTargetId] = useState<string | null>(null);
  const [remarksText, setRemarksText] = useState("");

  const items = approvalsDomain.data.items;
  const visibleItems = useMemo(() => {
    const base =
      filterCat === "all" ? items : items.filter((item) => item.category === filterCat);
    return base.slice(0, 6);
  }, [items, filterCat]);

  const handleAction = async (
    item: ManagerApprovalItem,
    decision: "APPROVED" | "REJECTED",
  ) => {
    if (decision === "REJECTED" && remarkTargetId !== item.id) {
      setRemarkTargetId(item.id);
      setRemarksText("");
      return;
    }
    await onReviewApproval({
      id: item.id,
      category: item.category,
      decision,
      remarks: remarkTargetId === item.id ? remarksText.trim() : undefined,
    });
    if (remarkTargetId === item.id) {
      setRemarkTargetId(null);
      setRemarksText("");
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      {/* Left: Approval Center */}
      <DashboardCard className="lg:col-span-7">
        <DashboardSectionHeader
          title="Approval Center"
          subtitle="Centralized queue across supported approval workflows"
          link="/dashboard/manager/approvals"
          linkLabel="Open Approval Center"
        />

        {approvalsDomain.status === "loading" || approvalsDomain.status === "idle" ? (
          <div className="space-y-2.5">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-16 rounded-xl bg-muted" />
            ))}
          </div>
        ) : approvalsDomain.status === "error" ? (
          <DomainErrorState
            title="Could not load pending approvals"
            message={approvalsDomain.error}
            onRetry={onRetry}
            isRetrying={isRetrying}
          />
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(["all", "leave", "timesheet", "exit", "regularization", "travel"] as const).map(
                (cat) => {
                  const count =
                    cat === "all"
                      ? items.length
                      : items.filter((i) => i.category === cat).length;
                  const active = filterCat === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setFilterCat(cat)}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                        active
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border bg-background text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {cat === "all" ? "All" : CATEGORY_LABELS[cat]} ({count})
                    </button>
                  );
                },
              )}
            </div>

            {visibleItems.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-8 text-center text-sm text-muted-foreground">
                <ClipboardCheck className="mb-2 h-7 w-7 opacity-50" />
                No pending requests in this approval queue.
              </div>
            ) : (
              <div className="space-y-2.5">
                {visibleItems.map((item) => {
                  const isBusy = activeReviewIds.includes(item.id);
                  return (
                    <div
                      key={`${item.category}-${item.id}`}
                      className="rounded-xl border border-border bg-background/60 p-3.5"
                    >
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-foreground">
                              {item.employeeName}
                            </span>
                            <Badge variant="outline" className="text-[10px] capitalize">
                              {CATEGORY_LABELS[item.category]}
                            </Badge>
                            {item.pendingDays !== null ? (
                              <span className="text-[11px] text-muted-foreground">
                                {item.pendingDays}d pending
                              </span>
                            ) : null}
                          </div>
                          <div className="text-xs font-medium text-foreground/90">
                            {item.title}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {item.details}
                            {item.requestDate ? ` · Requested ${item.requestDate.slice(0, 10)}` : ""}
                          </div>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                          <Badge
                            variant="outline"
                            className={`text-[10px] capitalize ${statusBadgeClass("warning")}`}
                          >
                            {item.status}
                          </Badge>
                          {item.canApproveReject ? (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={isBusy}
                                onClick={() => void handleAction(item, "APPROVED")}
                                className="h-7 gap-1 border-emerald-500/30 text-xs text-emerald-600 hover:bg-emerald-500/10"
                              >
                                {isBusy ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <CheckCircle2 className="h-3 w-3" />
                                )}
                                Approve
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={isBusy}
                                onClick={() => void handleAction(item, "REJECTED")}
                                className="h-7 gap-1 border-destructive/30 text-xs text-destructive hover:bg-destructive/10"
                              >
                                <XCircle className="h-3 w-3" />
                                Reject
                              </Button>
                            </>
                          ) : (
                            <Link
                              to={item.actionHref as any}
                              className="rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:border-primary/40"
                            >
                              Inspect
                            </Link>
                          )}
                        </div>
                      </div>

                      {remarkTargetId === item.id ? (
                        <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-border pt-2.5">
                          <Input
                            value={remarksText}
                            onChange={(e) => setRemarksText(e.target.value)}
                            placeholder="Add rejection remarks (required or optional)..."
                            aria-label="Rejection remarks"
                            className="h-8 flex-1 text-xs"
                          />
                          <Button
                            type="button"
                            size="sm"
                            variant="destructive"
                            disabled={isBusy}
                            onClick={() => void handleAction(item, "REJECTED")}
                            className="h-8 text-xs"
                          >
                            Confirm Reject
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => setRemarkTargetId(null)}
                            className="h-8 text-xs"
                          >
                            Cancel
                          </Button>
                        </div>
                      ) : null}

                      {item.unsupportedActionNote ? (
                        <p className="mt-1.5 text-[11px] text-muted-foreground">
                          Note: {item.unsupportedActionNote}
                        </p>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}

            {approvalsDomain.data.unsupportedCategories.length > 0 ? (
              <p className="rounded-lg bg-muted/40 px-3 py-2 text-[11px] text-muted-foreground">
                Unavailable in current OpenAPI:{" "}
                {approvalsDomain.data.unsupportedCategories.join(" · ")}
              </p>
            ) : null}
          </div>
        )}
      </DashboardCard>

      {/* Right: Tasks & Assignments */}
      <DashboardCard className="lg:col-span-5">
        <DashboardSectionHeader
          title="Tasks & Assignments"
          subtitle="Team task deadlines, completion, and blockers"
          link="/dashboard/manager/tasks"
          linkLabel="Open Tasks"
        />

        {tasksDomain.missingNotice ? (
          <DomainMissingApiState
            notice={tasksDomain.missingNotice}
            actionHref="/dashboard/manager/tasks"
            actionLabel="View Tasks Module"
          />
        ) : (
          <DomainErrorState title="Tasks data unavailable" onRetry={onRetry} />
        )}
      </DashboardCard>
    </div>
  );
}
