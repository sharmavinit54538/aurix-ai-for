import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  FileText,
  CheckCircle2,
  AlertTriangle,
  Users,
  TrendingUp,
  CalendarRange,
  AlertCircle,
  RefreshCw,
  Send,
  Loader2,
  ShieldCheck,
  Calendar,
  Sparkles,
  Check,
  X,
} from "lucide-react";
import {
  AIModulePage,
  SectionTitle,
  type AIChart,
  type AIKpi,
  type AIFeature,
} from "@/components/aurix/AIModule";
import { useAppDispatch, useAppSelector } from "@/redux/hooks";
import {
  analyzeLeaveRequestThunk,
  applyLeaveFromAssistantThunk,
  askLeaveAssistantThunk,
  checkLeaveEligibilityThunk,
  fetchLeaveAssistantDashboard,
  reviewLeaveFromAssistantThunk,
} from "@/store/leaveAssistant/leaveAssistantThunk";
import {
  selectAnalyzingLeaveRequestId,
  selectCheckingLeaveEligibility,
  selectLeaveActionError,
  selectLeaveActionSubmitting,
  selectLeaveAssistantBalances,
  selectLeaveAssistantChatHistory,
  selectLeaveAssistantConflicts,
  selectLeaveAssistantData,
  selectLeaveAssistantDistribution,
  selectLeaveAssistantError,
  selectLeaveAssistantForecast,
  selectLeaveAssistantKPIs,
  selectLeaveAssistantLoading,
  selectLeaveAssistantPendingSuggestions,
  selectLeaveAssistantPolicies,
  selectLeaveAssistantSettings,
  selectLeaveAssistantSummary,
  selectLeaveAssistantTeamAvailability,
  selectLeaveAssistantUpcomingHolidays,
  selectLeaveAssistantUpcomingLeaves,
  selectLeaveChatAsking,
  selectLeaveChatError,
  selectLeaveEligibilityError,
  selectLeaveEligibilityResult,
} from "@/store/leaveAssistant/leaveAssistantSelectors";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";

export const Route = createFileRoute("/ai/leave-assistant")({
  head: () => ({ meta: [{ title: "AI Leave Assistant — OFC360" }] }),
  component: Page,
});

const ICON_MAP: Record<string, typeof FileText> = {
  FileText,
  CheckCircle2,
  AlertTriangle,
  Users,
  TrendingUp,
  CalendarRange,
};

function Page() {
  const dispatch = useAppDispatch();
  const loading = useAppSelector(selectLeaveAssistantLoading);
  const error = useAppSelector(selectLeaveAssistantError);
  const workspace = useAppSelector(selectLeaveAssistantData);
  const backendKpis = useAppSelector(selectLeaveAssistantKPIs);
  const summary = useAppSelector(selectLeaveAssistantSummary);
  const leaveForecast = useAppSelector(selectLeaveAssistantForecast);
  const leaveDistribution = useAppSelector(selectLeaveAssistantDistribution);
  const balances = useAppSelector(selectLeaveAssistantBalances);
  const policies = useAppSelector(selectLeaveAssistantPolicies);
  const settings = useAppSelector(selectLeaveAssistantSettings);
  const upcomingLeaves = useAppSelector(selectLeaveAssistantUpcomingLeaves);
  const upcomingHolidays = useAppSelector(selectLeaveAssistantUpcomingHolidays);
  const pendingSuggestions = useAppSelector(selectLeaveAssistantPendingSuggestions);
  const conflicts = useAppSelector(selectLeaveAssistantConflicts);
  const teamAvailability = useAppSelector(selectLeaveAssistantTeamAvailability);
  const chatHistory = useAppSelector(selectLeaveAssistantChatHistory);

  const checkingEligibility = useAppSelector(selectCheckingLeaveEligibility);
  const eligibilityResult = useAppSelector(selectLeaveEligibilityResult);
  const eligibilityError = useAppSelector(selectLeaveEligibilityError);
  const askingChat = useAppSelector(selectLeaveChatAsking);
  const chatError = useAppSelector(selectLeaveChatError);
  const submittingAction = useAppSelector(selectLeaveActionSubmitting);
  const actionError = useAppSelector(selectLeaveActionError);
  const analyzingRequestId = useAppSelector(selectAnalyzingLeaveRequestId);

  const [leaveType, setLeaveType] = useState("Casual Leave");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [reason, setReason] = useState("");
  const [isHalfDay, setIsHalfDay] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  useEffect(() => {
    dispatch(fetchLeaveAssistantDashboard());
  }, [dispatch]);

  const leaveTypeOptions = useMemo(() => {
    const names = new Set<string>();
    balances.forEach((b) => names.add(b.leave_type));
    policies.forEach((p) => names.add(p.leave_type));
    if (names.size === 0) {
      return ["Casual Leave", "Sick Leave", "Vacation Leave", "Bereavement Leave"];
    }
    return Array.from(names);
  }, [balances, policies]);

  useEffect(() => {
    if (leaveTypeOptions.length > 0 && !leaveTypeOptions.includes(leaveType)) {
      setLeaveType(leaveTypeOptions[0]);
    }
  }, [leaveTypeOptions, leaveType]);

  const kpis: AIKpi[] = useMemo(() => {
    if (backendKpis && backendKpis.length > 0) {
      return backendKpis.map((k) => ({
        label: k.label,
        value: k.score != null ? `${k.score}` : "—",
        trend: k.trend ?? undefined,
        hint: k.hint,
        icon: (k.icon && ICON_MAP[k.icon]) || FileText,
        invert: k.invert,
      }));
    }

    if (summary) {
      return [
        {
          label: "Pending Requests",
          value: summary.pendingRequests != null ? `${summary.pendingRequests}` : "—",
          icon: FileText,
          invert: true,
        },
        {
          label: "Approval Suggestions",
          value: summary.approvalSuggestions != null ? `${summary.approvalSuggestions}` : "—",
          icon: CheckCircle2,
        },
        {
          label: "Conflicts Detected",
          value: summary.conflictsDetected != null ? `${summary.conflictsDetected}` : "—",
          icon: AlertTriangle,
          invert: true,
        },
        {
          label: "Team Availability",
          value:
            summary.teamAvailability != null
              ? typeof summary.teamAvailability === "number"
                ? `${summary.teamAvailability}%`
                : `${summary.teamAvailability}`
              : "—",
          icon: Users,
        },
      ];
    }

    return [
      { label: "Pending Requests", value: "—", icon: FileText, invert: true },
      { label: "Approval Suggestions", value: "—", icon: CheckCircle2 },
      { label: "Conflicts Detected", value: "—", icon: AlertTriangle, invert: true },
      { label: "Team Availability", value: "—", icon: Users },
    ];
  }, [backendKpis, summary]);

  const charts: AIChart[] = useMemo(() => {
    const list: AIChart[] = [];

    if (leaveForecast && leaveForecast.length > 0) {
      list.push({
        type: "area",
        title: "Leave Forecast (next 12 weeks)",
        xKey: "w",
        series: [{ key: "leaves", label: "Forecasted days" }],
        data: leaveForecast as unknown as Record<string, string | number>[],
      });
    }

    if (leaveDistribution && leaveDistribution.length > 0) {
      list.push({
        type: "bar",
        title: "Leave Type Distribution",
        xKey: "t",
        series: [{ key: "days", label: "Days" }],
        data: leaveDistribution as unknown as Record<string, string | number>[],
      });
    }

    return list;
  }, [leaveForecast, leaveDistribution]);

  const features: AIFeature[] = useMemo(
    () => [
      {
        title: "Leave Approval Suggestions",
        description: "Policy, balance & team-coverage grounded review signals.",
        icon: CheckCircle2,
        metric: workspace?.can_approve ? `${pendingSuggestions.length}` : undefined,
        tone: "ok",
      },
      {
        title: "Leave Conflict Detection",
        description: "Flag department overlaps, manager absence & holiday clashes.",
        icon: AlertTriangle,
        metric: workspace?.can_view_team
          ? `${conflicts.length}`
          : undefined,
        tone: "warn",
      },
      {
        title: "Team Availability Analysis",
        description: "Live active headcount minus approved leaves by team and shift.",
        icon: Users,
        metric:
          teamAvailability?.availability_percentage != null
            ? `${teamAvailability.availability_percentage}%`
            : undefined,
        tone: "info",
      },
      {
        title: "Policy Eligibility Check",
        description: "Validate balances, notice, joining date, weekly offs & holidays.",
        icon: ShieldCheck,
        metric: `${policies.length} rules`,
        tone: "info",
      },
      {
        title: "Holiday & Schedule Calendar",
        description: "Respects configured working days and company holidays.",
        icon: CalendarRange,
        metric: `${upcomingHolidays.length}`,
        tone: "info",
      },
      {
        title: "AI Leave Policy Assistant",
        description: "Ask leave & balance questions grounded in real HR records.",
        icon: Sparkles,
        tone: workspace?.ai_provider_available ? "ok" : "warn",
      },
    ],
    [workspace, pendingSuggestions.length, conflicts.length, teamAvailability, policies.length, upcomingHolidays.length],
  );

  async function handleCheckEligibility() {
    setActionNotice(null);
    if (!startDate || !endDate) return;
    await dispatch(
      checkLeaveEligibilityThunk({
        leave_type: leaveType,
        start_date: startDate,
        end_date: endDate,
        is_half_day: isHalfDay,
      }),
    );
  }

  async function handleApplyLeave(e: React.FormEvent) {
    e.preventDefault();
    setActionNotice(null);
    if (!startDate || !endDate || reason.trim().length < 5) return;
    const action = await dispatch(
      applyLeaveFromAssistantThunk({
        leave_type: leaveType,
        start_date: startDate,
        end_date: endDate,
        reason: reason.trim(),
      }),
    );
    if (applyLeaveFromAssistantThunk.fulfilled.match(action)) {
      setReason("");
      setActionNotice("Leave application submitted (PENDING approval).");
    }
  }

  async function handleAskChat(e: React.FormEvent) {
    e.preventDefault();
    const q = chatInput.trim();
    if (!q || askingChat) return;
    const res = await dispatch(askLeaveAssistantThunk(q));
    if (askLeaveAssistantThunk.fulfilled.match(res)) {
      setChatInput("");
    }
  }

  async function handleApprove(leaveId: string) {
    setActionNotice(null);
    const res = await dispatch(
      reviewLeaveFromAssistantThunk({ leaveId, status: "APPROVED" }),
    );
    if (reviewLeaveFromAssistantThunk.fulfilled.match(res)) {
      setActionNotice("Leave request approved.");
    }
  }

  async function handleRejectSubmit(leaveId: string) {
    if (rejectReason.trim().length < 3) return;
    setActionNotice(null);
    const res = await dispatch(
      reviewLeaveFromAssistantThunk({
        leaveId,
        status: "REJECTED",
        rejection_reason: rejectReason.trim(),
      }),
    );
    if (reviewLeaveFromAssistantThunk.fulfilled.match(res)) {
      setRejectingId(null);
      setRejectReason("");
      setActionNotice("Leave request rejected.");
    }
  }

  if (loading && !workspace) {
    return (
      <div className="space-y-6 p-6">
        <Skeleton className="h-36 w-full rounded-3xl" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Skeleton className="h-28 rounded-2xl" />
          <Skeleton className="h-28 rounded-2xl" />
          <Skeleton className="h-28 rounded-2xl" />
          <Skeleton className="h-28 rounded-2xl" />
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Skeleton className="h-72 rounded-2xl" />
          <Skeleton className="h-72 rounded-2xl" />
        </div>
      </div>
    );
  }

  return (
    <AIModulePage
      icon={FileText}
      eyebrow="AI Leave Assistant"
      title="Approve smarter, forecast availability"
      description="Policy-grounded leave eligibility, real balance tracking, conflict detection, and team availability insights."
      lastAnalysis={summary?.lastAnalysis || "Not available"}
      kpis={kpis}
      charts={charts}
      features={features}
    >
      {error ? (
        <div className="mt-4 flex items-center justify-between rounded-xl border border-destructive/20 bg-destructive/10 p-4 text-xs text-destructive">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => dispatch(fetchLeaveAssistantDashboard())}
            className="gap-1.5"
          >
            <RefreshCw className="h-3 w-3" /> Retry
          </Button>
        </div>
      ) : null}

      {actionError ? (
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-destructive/20 bg-destructive/10 p-3 text-xs text-destructive">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      ) : null}

      {actionNotice ? (
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{actionNotice}</span>
        </div>
      ) : null}

      {!loading && charts.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-border bg-card/60 p-5 text-xs text-muted-foreground backdrop-blur-xl">
          No leave requests or historical leave distributions recorded yet for this scope. Charts will appear automatically once leave records exist.
        </div>
      ) : null}

      {/* Employee / Self-Service: Balances & Eligibility Checker + Leave Request */}
      <SectionTitle
        title="Leave Balances & Eligibility"
        description="Real-time policy balances, weekly off & holiday checks, and compliant leave submission."
      />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-border bg-card/60 p-5 backdrop-blur-xl">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-display text-base font-semibold tracking-tight">
              Your Leave Balances
            </h3>
            {workspace && workspace.comp_off_available_days > 0 ? (
              <Badge variant="secondary">
                Comp-Off: {workspace.comp_off_available_days}d
              </Badge>
            ) : null}
          </div>
          {balances.length > 0 ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {balances.map((b) => (
                <div
                  key={b.leave_type}
                  className="rounded-xl border border-border/60 bg-background/40 p-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-foreground">
                      {b.leave_type}
                    </span>
                    <Badge variant={b.remaining_days > 0 ? "outline" : "destructive"}>
                      {b.remaining_days}d left
                    </Badge>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-muted-foreground">
                    <span>Allocated: {b.allocated_days}d</span>
                    {b.carried_forward_days > 0 ? (
                      <span>CF: {b.carried_forward_days}d</span>
                    ) : null}
                    <span>Used: {b.used_days}d</span>
                    <span>Pending: {b.pending_days}d</span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              No leave balance allocations found in your company policy records.
            </p>
          )}

          {settings ? (
            <div className="mt-4 rounded-xl border border-border/50 bg-accent/30 p-3 text-[11px] text-muted-foreground">
              <div>
                Working Days:{" "}
                {settings.working_days.length > 0
                  ? settings.working_days.join(", ")
                  : "Not configured"}
                {settings.weekly_offs.length > 0
                  ? ` • Weekly Offs: ${settings.weekly_offs.join(", ")}`
                  : ""}
              </div>
              <div className="mt-1">
                Half-day: {settings.allow_half_day_leave ? "Allowed" : "Disabled"} • Carry-Forward:{" "}
                {settings.carry_forward_enabled
                  ? `Up to ${settings.carry_forward_limit}d`
                  : "Disabled"}{" "}
                • Max Consecutive: {settings.max_consecutive_leave_days}d
              </div>
            </div>
          ) : null}
        </div>

        <div className="rounded-2xl border border-border bg-card/60 p-5 backdrop-blur-xl">
          <h3 className="mb-3 font-display text-base font-semibold tracking-tight">
            Check Eligibility & Request Leave
          </h3>
          <form onSubmit={handleApplyLeave} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                  Leave Type
                </label>
                <select
                  value={leaveType}
                  onChange={(e) => setLeaveType(e.target.value)}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                >
                  {leaveTypeOptions.map((lt) => (
                    <option key={lt} value={lt}>
                      {lt}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                  Start Date
                </label>
                <Input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                  End Date
                </label>
                <Input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <input
                id="half-day-toggle"
                type="checkbox"
                checked={isHalfDay}
                onChange={(e) => setIsHalfDay(e.target.checked)}
              />
              <label htmlFor="half-day-toggle" className="text-muted-foreground">
                Request half-day leave (requires matching start/end date)
              </label>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                Reason (min 5 characters to apply)
              </label>
              <Input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Reason for leave request..."
                className="h-9 text-xs"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!startDate || !endDate || checkingEligibility}
                onClick={handleCheckEligibility}
                className="gap-1.5"
              >
                {checkingEligibility ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ShieldCheck className="h-3.5 w-3.5" />
                )}
                Verify Eligibility
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={
                  !startDate ||
                  !endDate ||
                  reason.trim().length < 5 ||
                  submittingAction ||
                  (eligibilityResult != null && !eligibilityResult.eligible)
                }
                className="gap-1.5"
              >
                {submittingAction ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                Submit Leave Request
              </Button>
            </div>
          </form>

          {eligibilityError ? (
            <p className="mt-3 text-xs text-destructive">{eligibilityError}</p>
          ) : null}

          {eligibilityResult ? (
            <div
              className={`mt-3 rounded-xl border p-3 text-xs ${
                eligibilityResult.eligible
                  ? "border-emerald-500/30 bg-emerald-500/10"
                  : "border-destructive/30 bg-destructive/10"
              }`}
            >
              <div className="flex items-center justify-between font-medium">
                <span>
                  {eligibilityResult.eligible
                    ? "Eligible to Apply"
                    : "Policy / Balance Violation"}
                </span>
                <span>
                  {eligibilityResult.working_days_count} working day(s) • Balance:{" "}
                  {eligibilityResult.available_balance}d →{" "}
                  {eligibilityResult.remaining_after_request}d
                </span>
              </div>
              {eligibilityResult.violations.map((v, idx) => (
                <p key={idx} className="mt-1 text-destructive">
                  • {v}
                </p>
              ))}
              {eligibilityResult.warnings.map((w, idx) => (
                <p key={idx} className="mt-1 text-amber-600 dark:text-amber-400">
                  • {w}
                </p>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      {/* Policies, Upcoming Leaves, Holidays */}
      <SectionTitle
        title="Policies, Upcoming Leaves & Holidays"
        description="Company-configured leave rules, upcoming roster absences, and holidays."
      />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-border bg-card/60 p-5 backdrop-blur-xl">
          <h3 className="mb-3 font-display text-sm font-semibold">
            Configured Leave Policies
          </h3>
          {policies.length > 0 ? (
            <div className="space-y-2">
              {policies.map((p, idx) => (
                <div
                  key={p.id || idx}
                  className="rounded-xl border border-border/50 bg-background/40 p-2.5 text-xs"
                >
                  <div className="flex items-center justify-between font-medium">
                    <span>{p.name}</span>
                    <Badge variant="outline">{p.days_allowed}d/yr</Badge>
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Notice: {p.min_advance_notice_days}d • Sandwich:{" "}
                    {p.sandwich_rule_enabled ? "On" : "Off"} • Max Team Absent:{" "}
                    {p.max_team_absent_pct}%
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              No active custom leave policies configured.
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-border bg-card/60 p-5 backdrop-blur-xl">
          <h3 className="mb-3 font-display text-sm font-semibold">
            Upcoming Leaves
          </h3>
          {upcomingLeaves.length > 0 ? (
            <div className="space-y-2">
              {upcomingLeaves.slice(0, 6).map((lv) => (
                <div
                  key={lv.id}
                  className="rounded-xl border border-border/50 bg-background/40 p-2.5 text-xs"
                >
                  <div className="flex items-center justify-between font-medium">
                    <span>{lv.employee_name}</span>
                    <Badge variant="secondary">{lv.status}</Badge>
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {lv.leave_type} • {lv.start_date} → {lv.end_date} ({lv.total_days}d)
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              No upcoming leaves scheduled.
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-border bg-card/60 p-5 backdrop-blur-xl">
          <h3 className="mb-3 flex items-center gap-1.5 font-display text-sm font-semibold">
            <Calendar className="h-4 w-4" /> Company Holidays
          </h3>
          {upcomingHolidays.length > 0 ? (
            <div className="space-y-2">
              {upcomingHolidays.slice(0, 6).map((h, idx) => (
                <div
                  key={h.id || idx}
                  className="flex items-center justify-between rounded-xl border border-border/50 bg-background/40 p-2.5 text-xs"
                >
                  <div>
                    <div className="font-medium">{h.name}</div>
                    <div className="text-[11px] text-muted-foreground">
                      {h.day_of_week}
                    </div>
                  </div>
                  <Badge variant="outline">{h.holiday_date}</Badge>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              No upcoming company holidays configured.
            </p>
          )}
        </div>
      </div>

      {/* Manager / HR Admin: Approval Recommendations, Conflicts & Team Availability */}
      {workspace?.can_view_team ? (
        <>
          <SectionTitle
            title="Approvals, Conflicts & Team Availability"
            description="Pending team leave requests with policy/balance verification and overlap alerts."
          />
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-border bg-card/60 p-5 backdrop-blur-xl">
              <h3 className="mb-3 font-display text-base font-semibold">
                Pending Leave Approval Queue
              </h3>
              {pendingSuggestions.length > 0 ? (
                <div className="space-y-3">
                  {pendingSuggestions.map((req) => (
                    <div
                      key={req.leave_request_id}
                      className="rounded-xl border border-border/60 bg-background/40 p-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-semibold">{req.employee_name}</span>{" "}
                          <span className="text-muted-foreground">
                            ({req.department})
                          </span>
                        </div>
                        <Badge
                          variant={
                            req.recommendation === "APPROVE"
                              ? "default"
                              : req.recommendation === "REJECT"
                                ? "destructive"
                                : "secondary"
                          }
                        >
                          {req.recommendation}
                          {req.confidence_score != null
                            ? ` (${Math.round(req.confidence_score)}%)`
                            : ""}
                        </Badge>
                      </div>
                      <p className="mt-1 text-muted-foreground">
                        {req.leave_type} • {req.start_date} → {req.end_date} (
                        {req.total_days}d)
                        {req.leave_balance_remaining != null
                          ? ` • Rem: ${req.leave_balance_remaining}d`
                          : ""}
                      </p>
                      <p className="mt-1.5 text-[11px]">{req.reason}</p>

                      {rejectingId === req.leave_request_id ? (
                        <div className="mt-2 flex gap-2">
                          <Input
                            value={rejectReason}
                            onChange={(e) => setRejectReason(e.target.value)}
                            placeholder="Rejection reason (min 3 chars)..."
                            className="h-8 text-xs"
                          />
                          <Button
                            size="sm"
                            variant="destructive"
                            disabled={rejectReason.trim().length < 3 || submittingAction}
                            onClick={() => handleRejectSubmit(req.leave_request_id)}
                          >
                            Confirm
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setRejectingId(null);
                              setRejectReason("");
                            }}
                          >
                            Cancel
                          </Button>
                        </div>
                      ) : (
                        <div className="mt-2.5 flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={submittingAction}
                            onClick={() => handleApprove(req.leave_request_id)}
                            className="h-7 gap-1 text-xs"
                          >
                            <Check className="h-3 w-3" /> Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={submittingAction}
                            onClick={() => setRejectingId(req.leave_request_id)}
                            className="h-7 gap-1 text-xs text-destructive"
                          >
                            <X className="h-3 w-3" /> Reject
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={analyzingRequestId === req.leave_request_id}
                            onClick={() =>
                              dispatch(analyzeLeaveRequestThunk(req.leave_request_id))
                            }
                            className="h-7 gap-1 text-xs"
                          >
                            {analyzingRequestId === req.leave_request_id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Sparkles className="h-3 w-3" />
                            )}
                            AI Re-evaluate
                          </Button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  No pending leave applications in your queue.
                </p>
              )}
            </div>

            <div className="space-y-4">
              <div className="rounded-2xl border border-border bg-card/60 p-5 backdrop-blur-xl">
                <h3 className="mb-3 font-display text-base font-semibold">
                  Detected Leave Conflicts
                </h3>
                {conflicts.length > 0 ? (
                  <div className="space-y-2.5">
                    {conflicts.map((c, idx) => (
                      <div
                        key={`${c.id}-${idx}`}
                        className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs"
                      >
                        <div className="flex items-center justify-between font-medium">
                          <span>{c.conflict_type.replaceAll("_", " ")}</span>
                          <Badge variant="outline">{c.severity}</Badge>
                        </div>
                        <p className="mt-1 text-muted-foreground">{c.description}</p>
                        <p className="mt-1 text-[11px]">{c.suggested_resolution}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    No active leave conflicts detected.
                  </p>
                )}
              </div>

              <div className="rounded-2xl border border-border bg-card/60 p-5 backdrop-blur-xl">
                <h3 className="mb-3 font-display text-base font-semibold">
                  Team & Department Availability
                </h3>
                {teamAvailability &&
                teamAvailability.department_breakdown.length > 0 ? (
                  <div className="space-y-2">
                    {teamAvailability.department_breakdown.map((d) => (
                      <div
                        key={d.department}
                        className="flex items-center justify-between rounded-xl border border-border/50 bg-background/40 px-3 py-2 text-xs"
                      >
                        <div>
                          <span className="font-medium">{d.department}</span>
                          <span className="ml-2 text-muted-foreground">
                            ({d.headcount - (d.on_leave ?? 0)}/{d.headcount} present)
                          </span>
                        </div>
                        <Badge variant="outline">{d.available_pct}%</Badge>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    No department availability records available.
                  </p>
                )}
              </div>
            </div>
          </div>
        </>
      ) : null}

      {/* Grounded AI Leave Policy Q&A + Persisted History */}
      <SectionTitle
        title="Ask Leave Assistant"
        description="Ask policy, accrual, carry-forward, holiday, or balance questions backed by PostgreSQL records."
      />
      <div className="rounded-2xl border border-border bg-card/60 p-5 backdrop-blur-xl">
        <form onSubmit={handleAskChat} className="flex gap-2">
          <Input
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            placeholder="Ask e.g. 'How many Casual Leave days do I have left?' or 'What holidays fall next month?'"
            disabled={askingChat}
          />
          <Button type="submit" disabled={!chatInput.trim() || askingChat} className="gap-1.5">
            {askingChat ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            Ask
          </Button>
        </form>

        {chatError ? (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-destructive/20 bg-destructive/10 p-3 text-xs text-destructive">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{chatError}</span>
          </div>
        ) : null}

        <div className="mt-4 space-y-3">
          {chatHistory.length > 0 ? (
            chatHistory.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-border/50 bg-background/40 p-3 text-xs"
              >
                <div className="font-medium text-foreground">Q: {item.prompt}</div>
                <p className="mt-1.5 whitespace-pre-wrap text-muted-foreground">
                  {item.response}
                </p>
              </div>
            ))
          ) : (
            <p className="text-xs text-muted-foreground">
              No previous Leave Assistant conversation history.
            </p>
          )}
        </div>
      </div>
    </AIModulePage>
  );
}
