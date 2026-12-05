import { useState, useCallback, useMemo } from "react";
import { motion } from "framer-motion";
import {
  Calendar,
  Filter,
  Download,
  Eye,
  CheckCircle2,
  X,
  AlertTriangle,
  FileText,
  Briefcase,
  Plane,
  Clock,
  Home,
  CreditCard,
  RefreshCw,
  MoreVertical,
} from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api";
import { reviewLeave } from "@/services/leavesApi";
import { triggerAuthenticatedFileAction } from "@/api/authenticatedFile";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { usePendingApprovals } from "@/hooks/useManagerApi";
import { formatDateStr } from "@/features/leaves/mappers";
import { statusBadgeClass } from "@/lib/status-styles";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";

const APPROVAL_TYPE_CONFIG: Record<string, { label: string; icon: React.ReactNode; color: string }> = {
  leave: { label: "Leave", icon: <Calendar className="h-4 w-4" />, color: "text-blue-600" },
  attendance: { label: "Attendance", icon: <Clock className="h-4 w-4" />, color: "text-amber-600" },
  expense: { label: "Expense", icon: <CreditCard className="h-4 w-4" />, color: "text-green-600" },
  travel: { label: "Travel", icon: <Plane className="h-4 w-4" />, color: "text-purple-600" },
  timesheet: { label: "Timesheet", icon: <FileText className="h-4 w-4" />, color: "text-indigo-600" },
  wfh: { label: "WFH", icon: <Home className="h-4 w-4" />, color: "text-blue-600" },
  shift_change: { label: "Shift Change", icon: <Briefcase className="h-4 w-4" />, color: "text-orange-600" },
};

const STATUS_CONFIG = {
  pending: { label: "Pending", class: statusBadgeClass("warning") },
  approved: { label: "Approved", class: statusBadgeClass("approved") },
  rejected: { label: "Rejected", class: statusBadgeClass("critical") },
  "in_review": { label: "In Review", class: statusBadgeClass("info") },
};

export function ApprovalsCenterPage() {
  const queryClient = useQueryClient();
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [selectedRequest, setSelectedRequest] = useState<any>(null);

  const { data: approvalsData, isLoading, refetch } = usePendingApprovals();

  const allApprovals = useMemo(() => {
    if (!approvalsData) return [];
    return [
      ...(approvalsData.leaveRequests || []).map((r: any) => ({ ...r, type: "leave" })),
      ...(approvalsData.attendanceRegularizations || []).map((r: any) => ({ ...r, type: "attendance" })),
      ...(approvalsData.expenseRequests || []).map((r: any) => ({ ...r, type: "expense" })),
      ...(approvalsData.travelRequests || []).map((r: any) => ({ ...r, type: "travel" })),
      ...(approvalsData.timesheets || []).map((r: any) => ({ ...r, type: "timesheet" })),
      ...(approvalsData.wfhRequests || []).map((r: any) => ({ ...r, type: "wfh" })),
      ...(approvalsData.shiftChanges || []).map((r: any) => ({ ...r, type: "shift_change" })),
    ];
  }, [approvalsData]);

  const filteredApprovals = useMemo(() => {
    return allApprovals.filter((req) => {
      const matchesSearch = !searchQuery ||
        req.employee_name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        req.id?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        req.type?.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesStatus = !statusFilter || req.status === statusFilter;
      const matchesTab = activeTab === "all" || req.type === activeTab;
      return matchesSearch && matchesStatus && matchesTab;
    });
  }, [allApprovals, searchQuery, statusFilter, activeTab]);

  const pendingCount = allApprovals.filter((r) => r.status === "pending").length;

  const handleReview = async (request: any, status: "APPROVED" | "REJECTED", rejectionReason?: string) => {
    if (reviewingId) return;
    if (status === "REJECTED" && (rejectionReason?.trim().length ?? 0) < 3) {
      toast.error("Rejection reason must be at least 3 characters.");
      return;
    }
    setReviewingId(request.id);
    try {
      switch (request.type) {
        case "leave":
          await reviewLeave(request.id, { status, rejection_reason: rejectionReason });
          break;
        case "attendance":
          if (status === "APPROVED") await api.post(`/manager/attendance/regularization/${request.id}/approve`);
          else await api.post(`/manager/attendance/regularization/${request.id}/reject`, { reason: rejectionReason });
          break;
        case "expense":
          await api.post(`/expenses/${request.id}/review`, { status, rejection_reason: rejectionReason });
          break;
        case "travel":
          await api.post(`/travel/${request.id}/review`, { status, rejection_reason: rejectionReason });
          break;
        case "timesheet":
          if (status === "APPROVED") await api.post(`/manager/timesheets/${request.id}/approve`);
          else await api.post(`/manager/timesheets/${request.id}/reject`, { reason: rejectionReason });
          break;
        case "wfh":
          await api.post(`/wfh/${request.id}/review`, { status, rejection_reason: rejectionReason });
          break;
        case "shift_change":
          if (status === "APPROVED") await api.post(`/manager/shifts/change-requests/${request.id}/approve`);
          else await api.post(`/manager/shifts/change-requests/${request.id}/reject`, { reason: rejectionReason });
          break;
      }
      toast.success(status === "APPROVED" ? "Request approved" : "Request rejected");
      refetch();
      if (request.type === "leave") {
        queryClient.invalidateQueries({ queryKey: ["leaves"] });
        queryClient.invalidateQueries({ queryKey: ["manager"] });
        queryClient.invalidateQueries({ queryKey: ["attendance"] });
        queryClient.invalidateQueries({ queryKey: ["payroll"] });
      }
      setSelectedRequest(null);
    } catch (err: any) {
      toast.error(err?.message || "Failed to review request");
    } finally {
      setReviewingId(null);
    }
  };

  if (isLoading && !approvalsData) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="font-display text-2xl font-semibold">Approvals Center</h1>
            <p className="text-muted-foreground">Review and manage all pending approvals</p>
          </div>
          <Badge variant="outline" className="ml-2">Loading...</Badge>
        </div>
        <Card>
          <CardContent className="pt-0 p-6">
            <div className="space-y-3">
              {[...Array(5)].map((_, i) => (
                <div key={i} className="h-16 bg-muted rounded animate-pulse" />
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold">Approvals Center</h1>
          <p className="text-muted-foreground">Review and manage all pending approvals</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={pendingCount > 0 ? "destructive" : "default"} className="text-lg px-3 py-1">
            {pendingCount} Pending
          </Badge>
          <Button variant="outline" onClick={() => refetch()} className="gap-2">
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row gap-4 mb-4">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by employee, type, ID..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10"
              />
            </div>
            <div className="flex items-center gap-2">
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-[140px]">
                  <SelectValue placeholder="All Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">All Status</SelectItem>
                  <SelectItem value="pending">Pending</SelectItem>
                  <SelectItem value="approved">Approved</SelectItem>
                  <SelectItem value="rejected">Rejected</SelectItem>
                  <SelectItem value="in_review">In Review</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
            <TabsList className="grid w-full grid-cols-8">
              <TabsTrigger value="all">All ({allApprovals.length})</TabsTrigger>
              <TabsTrigger value="leave">Leave ({(approvalsData?.leaveRequests?.length || 0)})</TabsTrigger>
              <TabsTrigger value="attendance">Attendance ({(approvalsData?.attendanceRegularizations?.length || 0)})</TabsTrigger>
              <TabsTrigger value="expense">Expense ({(approvalsData?.expenseRequests?.length || 0)})</TabsTrigger>
              <TabsTrigger value="travel">Travel ({(approvalsData?.travelRequests?.length || 0)})</TabsTrigger>
              <TabsTrigger value="timesheet">Timesheet ({(approvalsData?.timesheets?.length || 0)})</TabsTrigger>
              <TabsTrigger value="wfh">WFH ({(approvalsData?.wfhRequests?.length || 0)})</TabsTrigger>
              <TabsTrigger value="shift_change">Shift Change ({(approvalsData?.shiftChanges?.length || 0)})</TabsTrigger>
            </TabsList>
          </Tabs>
        </CardHeader>
        <CardContent className="pt-0">
          {filteredApprovals.length === 0 ? (
            <div className="py-12 text-center">
              <FileText className="mx-auto mb-3 h-12 w-12 text-muted-foreground" />
              <h3 className="font-medium text-lg">No approval requests found</h3>
              <p className="text-muted-foreground mt-1">All caught up! No pending requests matching your filters.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredApprovals.map((req) => {
                const typeConfig = APPROVAL_TYPE_CONFIG[req.type] || { label: req.type, icon: <FileText className="h-4 w-4" />, color: "text-muted-foreground" };
                const statusCfg = STATUS_CONFIG[req.status as keyof typeof STATUS_CONFIG] || STATUS_CONFIG.pending;
                return (
                  <motion.div
                    key={req.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="p-4 border border-border rounded-xl bg-card hover:bg-accent/30 transition-colors"
                  >
                    <div className="flex items-start gap-4">
                      <div className={cn("p-2 rounded-lg", typeConfig.color + "/10")}>
                        {typeConfig.icon}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-3 flex-wrap">
                          <span className="font-medium">{req.employee_name || "Unknown Employee"}</span>
                          <Badge variant="outline" className={cn("text-xs", typeConfig.color + "/20", typeConfig.color)}>{typeConfig.label}</Badge>
                          <Badge variant="outline" className={statusCfg.class}>{statusCfg.label}</Badge>
                          <span className="text-sm text-muted-foreground font-mono">{req.id}</span>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-4 text-sm text-muted-foreground">
                          <span>{req.type === "leave" && `${formatDateStr(req.start_date)} → ${formatDateStr(req.end_date)} (${req.total_days} days)`}</span>
                          <span>{req.type === "expense" && `Amount: ${req.amount || req.total_amount || "—"}`}</span>
                          <span>{req.type === "travel" && `${req.destination || "—"} (${req.start_date} - ${req.end_date})`}</span>
                          <span>{req.type === "attendance" && `Date: ${formatDateStr(req.date)}`}</span>
                          <span>{req.type === "shift_change" && `From ${req.current_shift_name} to ${req.requested_shift_name} effective ${formatDateStr(req.effective_date)}`}</span>
                          <span>{req.type === "wfh" && `Date: ${formatDateStr(req.date)}`}</span>
                          <span>{req.type === "timesheet" && `Period: ${req.period_start} - ${req.period_end}`}</span>
                        </div>
                        {req.reason && <div className="mt-1 text-sm text-muted-foreground">Reason: {req.reason}</div>}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {req.status === "pending" && (
                          <div className="flex gap-1">
                            <Button size="sm" variant="default" className="h-8" disabled={reviewingId !== null} onClick={() => handleReview(req, "APPROVED")}>
                              <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Approve
                            </Button>
                            <Button size="sm" variant="outline" className="h-8" disabled={reviewingId !== null} onClick={() => {
                              const reason = prompt("Rejection reason (required):");
                              if (reason && reason.trim().length >= 3) handleReview(req, "REJECTED", reason);
                            }}>
                              <X className="mr-1 h-3.5 w-3.5" /> Reject
                            </Button>
                          </div>
                        )}
                        {req.status !== "pending" && (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" className="h-8 w-8">
                                <MoreVertical className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onClick={() => setSelectedRequest(req)}>
                                <Eye className="mr-2 h-4 w-4" /> View Details
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem>
                                <FileText className="mr-2 h-4 w-4" /> View Documents
                              </DropdownMenuItem>
                              {req.approval_history && req.approval_history.length > 0 && (
                                <>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem>
                                    <Clock className="mr-2 h-4 w-4" /> Approval History
                                  </DropdownMenuItem>
                                </>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        )}
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!selectedRequest} onOpenChange={(open) => !open && setSelectedRequest(null)}>
        <DialogContent className="max-w-3xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Request Details</DialogTitle>
            <DialogDescription>{selectedRequest ? APPROVAL_TYPE_CONFIG[selectedRequest.type]?.label : ""} request from {selectedRequest?.employee_name}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            {selectedRequest && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4 p-4 bg-muted/50 rounded-lg">
                  <div>
                    <p className="text-sm text-muted-foreground">Employee</p>
                    <p className="font-medium">{selectedRequest.employee_name}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Department</p>
                    <p>{selectedRequest.department}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Request Type</p>
                    <p>{APPROVAL_TYPE_CONFIG[selectedRequest.type]?.label}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Status</p>
                    <Badge variant="outline" className={STATUS_CONFIG[selectedRequest.status as keyof typeof STATUS_CONFIG]?.class}>
                      {STATUS_CONFIG[selectedRequest.status as keyof typeof STATUS_CONFIG]?.label}
                    </Badge>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Submitted</p>
                    <p>{formatDateStr(selectedRequest.created_at || selectedRequest.applied_at)}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Request ID</p>
                    <p className="font-mono text-sm">{selectedRequest.id}</p>
                  </div>
                </div>

                <div className="space-y-2">
                  <h4 className="font-medium">Request Details</h4>
                  {selectedRequest.type === "leave" && (
                    <div className="grid grid-cols-2 gap-4 text-sm">
                      <div><span className="text-muted-foreground">Leave Type: </span>{selectedRequest.leave_type}</div>
                      <div><span className="text-muted-foreground">From: </span>{formatDateStr(selectedRequest.start_date)}</div>
                      <div><span className="text-muted-foreground">To: </span>{formatDateStr(selectedRequest.end_date)}</div>
                      <div><span className="text-muted-foreground">Days: </span>{selectedRequest.total_days}</div>
                      <div className="col-span-2"><span className="text-muted-foreground">Reason: </span>{selectedRequest.reason}</div>
                    </div>
                  )}
                  {selectedRequest.type === "attendance" && (
                    <div className="grid grid-cols-2 gap-4 text-sm">
                      <div><span className="text-muted-foreground">Date: </span>{formatDateStr(selectedRequest.date)}</div>
                      <div><span className="text-muted-foreground">Check-in: </span>{selectedRequest.check_in || "—"}</div>
                      <div><span className="text-muted-foreground">Check-out: </span>{selectedRequest.check_out || "—"}</div>
                      <div><span className="text-muted-foreground">Status: </span>{selectedRequest.status}</div>
                      <div className="col-span-2"><span className="text-muted-foreground">Reason: </span>{selectedRequest.reason}</div>
                    </div>
                  )}
                  {selectedRequest.type === "expense" && (
                    <div className="grid grid-cols-2 gap-4 text-sm">
                      <div><span className="text-muted-foreground">Amount: </span>{selectedRequest.amount || selectedRequest.total_amount}</div>
                      <div><span className="text-muted-foreground">Category: </span>{selectedRequest.category}</div>
                      <div><span className="text-muted-foreground">Date: </span>{formatDateStr(selectedRequest.date)}</div>
                      <div className="col-span-2"><span className="text-muted-foreground">Description: </span>{selectedRequest.description}</div>
                    </div>
                  )}
                  {selectedRequest.type === "travel" && (
                    <div className="grid grid-cols-2 gap-4 text-sm">
                      <div><span className="text-muted-foreground">Destination: </span>{selectedRequest.destination}</div>
                      <div><span className="text-muted-foreground">Purpose: </span>{selectedRequest.purpose}</div>
                      <div><span className="text-muted-foreground">From: </span>{formatDateStr(selectedRequest.start_date)}</div>
                      <div><span className="text-muted-foreground">To: </span>{formatDateStr(selectedRequest.end_date)}</div>
                      <div className="col-span-2"><span className="text-muted-foreground">Estimated Cost: </span>{selectedRequest.estimated_cost}</div>
                    </div>
                  )}
                  {selectedRequest.type === "timesheet" && (
                    <div className="grid grid-cols-2 gap-4 text-sm">
                      <div><span className="text-muted-foreground">Period: </span>{formatDateStr(selectedRequest.period_start)} - {formatDateStr(selectedRequest.period_end)}</div>
                      <div><span className="text-muted-foreground">Total Hours: </span>{selectedRequest.total_hours}</div>
                      <div className="col-span-2"><span className="text-muted-foreground">Description: </span>{selectedRequest.description}</div>
                    </div>
                  )}
                  {selectedRequest.type === "shift_change" && (
                    <div className="grid grid-cols-2 gap-4 text-sm">
                      <div><span className="text-muted-foreground">Current Shift: </span>{selectedRequest.current_shift_name}</div>
                      <div><span className="text-muted-foreground">Requested Shift: </span>{selectedRequest.requested_shift_name}</div>
                      <div><span className="text-muted-foreground">Effective Date: </span>{formatDateStr(selectedRequest.effective_date)}</div>
                      <div className="col-span-2"><span className="text-muted-foreground">Reason: </span>{selectedRequest.reason}</div>
                    </div>
                  )}
                  {selectedRequest.type === "wfh" && (
                    <div className="grid grid-cols-2 gap-4 text-sm">
                      <div><span className="text-muted-foreground">Date: </span>{formatDateStr(selectedRequest.date)}</div>
                      <div><span className="text-muted-foreground">Reason: </span>{selectedRequest.reason}</div>
                    </div>
                  )}
                </div>

                {selectedRequest.documents && selectedRequest.documents.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="font-medium">Supporting Documents</h4>
                    <div className="flex flex-wrap gap-2">
                      {selectedRequest.documents.map((doc: any) => (
                        <Button
                          key={doc.id}
                          variant="outline"
                          size="sm"
                          className="gap-1"
                          onClick={() =>
                            triggerAuthenticatedFileAction(doc.url, {
                              mode: "preview",
                              fallbackName: doc.name,
                            })
                          }
                        >
                          <FileText className="h-3.5 w-3.5" />
                          {doc.name}
                        </Button>
                      ))}
                    </div>
                  </div>
                )}

                {selectedRequest.approval_history && selectedRequest.approval_history.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="font-medium">Approval History</h4>
                    <div className="space-y-2">
                      {selectedRequest.approval_history.map((history: any) => (
                        <div key={history.id} className="p-3 bg-muted/50 rounded-lg">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <Badge variant="outline" className={STATUS_CONFIG[history.action?.toLowerCase() as keyof typeof STATUS_CONFIG]?.class}>
                                {history.action}
                              </Badge>
                              <span className="text-sm text-muted-foreground">by {history.approver_name}</span>
                            </div>
                            <span className="text-sm text-muted-foreground">{formatDateStr(history.created_at)}</span>
                          </div>
                          {history.comments && <p className="text-sm text-muted-foreground mt-1">{history.comments}</p>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {selectedRequest.status === "pending" && (
                  <div className="pt-4 border-t flex justify-end gap-2">
                    <Button variant="outline" disabled={reviewingId !== null} onClick={() => {
                      const reason = prompt("Rejection reason (required):");
                      if (reason && reason.trim().length >= 3) handleReview(selectedRequest, "REJECTED", reason);
                    }}>
                      <X className="mr-2 h-4 w-4" /> Reject
                    </Button>
                    <Button disabled={reviewingId !== null} onClick={() => handleReview(selectedRequest, "APPROVED")}>
                      <CheckCircle2 className="mr-2 h-4 w-4" /> Approve
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Search({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8" /><path d="M21 21l-4.35-4.35" /></svg>;
}
