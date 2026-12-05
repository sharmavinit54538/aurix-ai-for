import React, { useState, useMemo } from "react";
import { Plus, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCurrentRole } from "@/lib/use-current-role";
import { canViewAllBalances, canViewAllRequests } from "@/lib/roles";
import { toast } from "sonner";
import { motion, AnimatePresence } from "framer-motion";

import type { LeaveBalance, LeaveRequest, LeaveCapabilities } from "../types";
import { isEmployeeProfileNotFound } from "../mappers";
import { BalanceCards } from "../components/BalanceCards";
import { HistoryTable } from "../components/HistoryTable";
import { ApprovalsList } from "../components/ApprovalsList";
import { AllBalancesPanel } from "../components/AllBalancesPanel";
import { AllRequestsPanel } from "../components/AllRequestsPanel";
import { ApplyLeaveDialog } from "../components/ApplyLeaveDialog";
import { RejectDialog } from "../components/RejectDialog";
import { ApproveDialog } from "../components/ApproveDialog";
import { CancelLeaveDialog } from "../components/CancelLeaveDialog";
import { cn } from "@/lib/utils";
import {
  useMyLeaveBalances,
  useMyLeaveHistory,
  usePendingApprovals,
  useApproveLeave,
  useRejectLeave,
  useCancelLeave,
} from "@/hooks/useLeaves";

export function LeavesPage() {
  const currentRole = useCurrentRole();
  const isHrAdmin = currentRole === "hr_admin";
  const isManager = currentRole === "manager";
  const isSuperAdminRole = currentRole === "super_admin";

  // Profile existence state (e.g. 404 Employee profile not found)
  const [noEmployeeProfile, setNoEmployeeProfile] = useState(false);

  // Tab routing: 'my-leaves' | 'approvals' | 'employee-balances' | 'all-requests'
  const [activeTab, setActiveTab] = useState<string>("my-leaves");

  // Dialog states
  const [applyOpen, setApplyOpen] = useState(false);
  const [approveTarget, setApproveTarget] = useState<LeaveRequest | null>(null);
  const [rejectTarget, setRejectTarget] = useState<LeaveRequest | null>(null);
  const [cancelTarget, setCancelTarget] = useState<LeaveRequest | null>(null);

  // TanStack Query hooks
  const { data: balances = [], isLoading: balancesLoading, isError: balancesError, error: balancesFailure, refetch: refetchBalances } = useMyLeaveBalances(!isSuperAdminRole);
  const { data: historyData, isLoading: historyLoading, isError: historyError, refetch: refetchHistory } = useMyLeaveHistory(1, 20, !isSuperAdminRole);
  const history = historyData?.items || [];

  const canReview = isHrAdmin || isManager;
  const { data: approvals = [], isLoading: pendingLoading, refetch: refetchPending } = usePendingApprovals(canReview);

  const approveMutation = useApproveLeave();
  const rejectMutation = useRejectLeave();
  const cancelMutation = useCancelLeave();

  // Derive all role capabilities in a single capabilities object
  const capabilities = useMemo<LeaveCapabilities>(() => {
    const canReviewNow = isHrAdmin || isManager;
    const canViewAllBalancesFlag = !isSuperAdminRole && canViewAllBalances(currentRole);
    const canViewAllRequestsFlag = !isSuperAdminRole && canViewAllRequests(currentRole);
    const canApply = !noEmployeeProfile && !isSuperAdminRole && !balancesError && !balancesLoading && balances.length > 0;

    return {
      canReview: canReviewNow,
      canViewAllBalances: canViewAllBalancesFlag,
      canViewAllRequests: canViewAllRequestsFlag,
      canApply,
    };
  }, [isHrAdmin, isManager, isSuperAdminRole, noEmployeeProfile, currentRole, balancesError, balancesLoading, balances.length]);

  // Reset activeTab to "my-leaves" if the current tab is no longer allowed
  React.useEffect(() => {
    if (activeTab === "approvals" && !capabilities.canReview) {
      setActiveTab("my-leaves");
    } else if (activeTab === "employee-balances" && !capabilities.canViewAllBalances) {
      setActiveTab("my-leaves");
    } else if (activeTab === "all-requests" && !capabilities.canViewAllRequests) {
      setActiveTab("my-leaves");
    }
  }, [activeTab, capabilities.canReview, capabilities.canViewAllBalances, capabilities.canViewAllRequests]);

  // Approve action confirmed
  const handleApproveConfirm = async (id: string) => {
    if (approveMutation.isPending) return;
    await approveMutation.mutateAsync(id);
    setApproveTarget(null);
    refetchPending();
    refetchBalances();
    refetchHistory();
  };

  // Reject action confirmed
  const handleRejectConfirm = async (id: string, reason: string) => {
    if (rejectMutation.isPending) return;
    await rejectMutation.mutateAsync({ leaveId: id, rejectionReason: reason });
    setRejectTarget(null);
    refetchPending();
    refetchBalances();
    refetchHistory();
  };

  // Cancel action confirmed
  const handleCancelConfirm = async (id: string) => {
    if (cancelMutation.isPending) return;
    await cancelMutation.mutateAsync(id);
    setCancelTarget(null);
    refetchBalances();
    refetchHistory();
    refetchPending();
  };

  React.useEffect(() => {
    setNoEmployeeProfile(isEmployeeProfileNotFound(balancesFailure));
  }, [balancesFailure]);

  return (
    <>
      {/* Informational banner when employee profile is not found */}
      {noEmployeeProfile && (
        <div className="mb-6 rounded-xl border border-border bg-muted p-4 text-foreground flex items-start gap-3">
          <Info className="h-5 w-5 shrink-0 mt-0.5 text-muted-foreground" />
          <div>
            <h4 className="font-semibold text-sm text-foreground">Employee Profile Not Found</h4>
            <p className="text-xs text-muted-foreground mt-0.5">
              Your account does not have an active employee profile associated with it. Personal leave filing is unavailable.
            </p>
          </div>
        </div>
      )}

      {/* Top action bar: Apply for Leave uses default Button variant */}
      {capabilities.canApply && (
        <div className="flex justify-end mb-4">
          <Button
            onClick={() => setApplyOpen(true)}
            className="gap-2"
          >
            <Plus className="h-4 w-4" /> Apply for Leave
          </Button>
        </div>
      )}

      {/* Tab controls derived from unified capabilities object */}
      {(capabilities.canReview || capabilities.canViewAllBalances || capabilities.canViewAllRequests) && (
        <div className="mb-6 flex border border-border bg-muted p-1 rounded-xl max-w-xl">
          <button
            onClick={() => setActiveTab("my-leaves")}
            className={cn(
              "flex-1 py-2 px-3 rounded-lg text-sm font-medium transition-all",
              activeTab === "my-leaves"
                ? "bg-background text-foreground shadow"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            My Leaves
          </button>

          {capabilities.canReview && (
            <button
              onClick={() => setActiveTab("approvals")}
              className={cn(
                "flex-1 py-2 px-3 rounded-lg text-sm font-medium transition-all",
                activeTab === "approvals"
                  ? "bg-background text-foreground shadow"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              Review Requests
            </button>
          )}

          {capabilities.canViewAllBalances && (
            <button
              onClick={() => setActiveTab("employee-balances")}
              className={cn(
                "flex-1 py-2 px-3 rounded-lg text-sm font-medium transition-all",
                activeTab === "employee-balances"
                  ? "bg-background text-foreground shadow"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              All Balances
            </button>
          )}

          {capabilities.canViewAllRequests && (
            <button
              onClick={() => setActiveTab("all-requests")}
              className={cn(
                "flex-1 py-2 px-3 rounded-lg text-sm font-medium transition-all whitespace-nowrap",
                activeTab === "all-requests"
                  ? "bg-background text-foreground shadow"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              All Requests
            </button>
          )}
        </div>
      )}

      <AnimatePresence mode="wait">
        {/* Tab 1: My Leaves (Personal balances & history) */}
        {activeTab === "my-leaves" && (
          <motion.div
            key="my-leaves"
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            transition={{ duration: 0.2 }}
            className="space-y-6"
          >
            {isSuperAdminRole ? (
              <div className="rounded-2xl border border-border bg-muted/50 p-8 text-center">
                <p className="text-sm font-medium text-foreground">Super admins don't have personal leave balances</p>
                <p className="text-xs text-muted-foreground mt-1">Tenant leave management is unavailable to platform administrators.</p>
              </div>
            ) : (
              <>
                <BalanceCards
                  balances={balances}
                  loading={balancesLoading}
                  error={balancesError}
                  onRetry={refetchBalances}
                />

                <HistoryTable
                  history={history}
                  loading={historyLoading}
                  error={historyError}
                  onRetry={refetchHistory}
                  onCancelRequest={(leave) => setCancelTarget(leave)}
                  cancellingId={cancelMutation.variables as string | null}
                />
              </>
            )}
          </motion.div>
        )}

        {/* Tab 2: Approvals (Review team requests) */}
        {activeTab === "approvals" && capabilities.canReview && (
          <motion.div
            key="approvals"
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            transition={{ duration: 0.2 }}
            className="space-y-6"
          >
            <ApprovalsList
              approvals={approvals}
              loading={pendingLoading}
              onApproveClick={(leave) => setApproveTarget(leave)}
              onRejectClick={(leave) => setRejectTarget(leave)}
              actionLoadingId={approveMutation.variables as string | rejectMutation.variables as any}
            />
          </motion.div>
        )}

        {/* Tab 3: Organizational Employee Balances (HR Admin only) */}
        {activeTab === "employee-balances" && capabilities.canViewAllBalances && (
          <motion.div
            key="employee-balances"
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            transition={{ duration: 0.2 }}
            className="space-y-6"
          >
            <AllBalancesPanel />
          </motion.div>
        )}

        {/* Tab 4: All Leave Requests (HR Admin only) */}
        {activeTab === "all-requests" && capabilities.canViewAllRequests && (
          <motion.div
            key="all-requests"
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            transition={{ duration: 0.2 }}
            className="space-y-6"
          >
            <AllRequestsPanel />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Apply Leave Modal */}
      <ApplyLeaveDialog
        open={applyOpen}
        onOpenChange={setApplyOpen}
        balances={balances}
        isHrAdmin={isHrAdmin}
        balancesLoading={balancesLoading}
        balancesError={balancesError}
        onSuccess={() => {
          refetchBalances();
          refetchHistory();
        }}
      />

      {/* Approve Confirm Dialog */}
      <ApproveDialog
        open={Boolean(approveTarget)}
        onOpenChange={(open) => {
          if (!open) setApproveTarget(null);
        }}
        targetLeave={approveTarget}
        onConfirm={handleApproveConfirm}
        loading={approveMutation.isPending}
      />

      {/* Reject Reason Dialog */}
      <RejectDialog
        open={Boolean(rejectTarget)}
        onOpenChange={(open) => {
          if (!open) setRejectTarget(null);
        }}
        targetLeave={rejectTarget}
        onConfirm={handleRejectConfirm}
        loading={rejectMutation.isPending}
      />

      {/* Cancel Leave Confirm Dialog */}
      <CancelLeaveDialog
        open={Boolean(cancelTarget)}
        onOpenChange={(open) => {
          if (!open) setCancelTarget(null);
        }}
        targetLeave={cancelTarget}
        onConfirm={handleCancelConfirm}
        loading={cancelMutation.isPending}
      />
    </>
  );
}

export default LeavesPage;