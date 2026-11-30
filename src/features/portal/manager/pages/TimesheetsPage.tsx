import { useState, useCallback } from "react";
import { motion } from "framer-motion";
import {
  Filter,
  Download,
  Eye,
  CheckCircle2,
  X,
  Clock,
  AlertTriangle,
  MoreVertical,
  RefreshCw,
} from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api";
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
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useTimesheets, useApproveTimesheet, useRejectTimesheet } from "@/hooks/useManagerApi";
import { useTeamMembers } from "@/hooks/useManagerApi";
import { formatDateStr } from "@/features/leaves/mappers";
import { statusBadgeClass } from "@/lib/status-styles";
import { cn } from "@/lib/utils";
import { SimplePagination } from "@/components/ui/pagination";

const STATUS_CONFIG = {
  draft: { label: "Draft", class: statusBadgeClass("info") },
  submitted: { label: "Submitted", class: statusBadgeClass("warning") },
  approved: { label: "Approved", class: statusBadgeClass("approved") },
  rejected: { label: "Rejected", class: statusBadgeClass("critical") },
};

export function TimesheetsPage() {
  const [page, setPage] = useState(1);
  const [limit] = useState(20);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [employeeFilter, setEmployeeFilter] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [selectedTimesheet, setSelectedTimesheet] = useState<any>(null);

  const { data: teamMembers } = useTeamMembers({ limit: 500 });
  const employees = teamMembers?.items || [];

  const { data: timesheetsData, isLoading } = useTimesheets({ page, limit, startDate, endDate, employeeId: employeeFilter, status: statusFilter });
  const approveTimesheet = useApproveTimesheet();
  const rejectTimesheet = useRejectTimesheet();

  const handleReview = async (timesheetId: string, status: "approve" | "reject", reason?: string) => {
    try {
      if (status === "approve") {
        await approveTimesheet.mutateAsync(timesheetId);
      } else {
        await rejectTimesheet.mutateAsync({ timesheetId, reason: reason || "" });
      }
      toast.success(status === "approve" ? "Timesheet approved" : "Timesheet rejected");
      setSelectedTimesheet(null);
    } catch (err: any) {
      toast.error(err?.message || "Failed to review timesheet");
    }
  };

  if (isLoading && !timesheetsData) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="font-display text-2xl font-semibold">Timesheets</h1>
            <p className="text-muted-foreground">Review and approve team timesheets</p>
          </div>
          <Button variant="outline" onClick={() => {}} disabled>
            <RefreshCw className="h-4 w-4 animate-spin" />
          </Button>
        </div>
        <Card>
          <CardContent className="pt-0 p-6">
            <div className="space-y-3">
              {[...Array(5)].map((_, i) => (
                <div key={i} className="h-12 bg-muted rounded animate-pulse" />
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
          <h1 className="font-display text-2xl font-semibold">Timesheets</h1>
          <p className="text-muted-foreground">Review and approve team timesheets</p>
        </div>
        <Button variant="outline" className="gap-2" onClick={() => {}}>
          <RefreshCw className="h-4 w-4" />
          Refresh
        </Button>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search timesheets..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10"
              />
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-[140px]">
                  <SelectValue placeholder="All Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">All Status</SelectItem>
                  <SelectItem value="draft">Draft</SelectItem>
                  <SelectItem value="submitted">Submitted</SelectItem>
                  <SelectItem value="approved">Approved</SelectItem>
                  <SelectItem value="rejected">Rejected</SelectItem>
                </SelectContent>
              </Select>
              <Select value={employeeFilter} onValueChange={setEmployeeFilter}>
                <SelectTrigger className="w-[200px]">
                  <SelectValue placeholder="All Employees" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">All Employees</SelectItem>
                  {employees.map((emp) => (
                    <SelectItem key={emp.id} value={emp.id}>
                      {emp.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                type="date"
                placeholder="From"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-[140px]"
              />
              <span className="text-muted-foreground">to</span>
              <Input
                type="date"
                placeholder="To"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-[140px]"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Employee</TableHead>
                  <TableHead>Period</TableHead>
                  <TableHead>Total Hours</TableHead>
                  <TableHead>Overtime</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Submitted</TableHead>
                  <TableHead className="w-40">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {timesheetsData?.items && timesheetsData.items.length > 0 ? (
                  timesheetsData.items.map((ts) => {
                    const statusCfg = STATUS_CONFIG[ts.status as keyof typeof STATUS_CONFIG] || STATUS_CONFIG.draft;
                    return (
                      <TableRow key={ts.id}>
                        <TableCell className="font-medium">{ts.employee_name || "—"}</TableCell>
                        <TableCell>
                          {ts.period_start && ts.period_end
                            ? `${formatDateStr(ts.period_start)} - ${formatDateStr(ts.period_end)}`
                            : "—"}
                        </TableCell>
                        <TableCell>{ts.total_hours || 0}h</TableCell>
                        <TableCell>{ts.overtime_hours || 0}h</TableCell>
                        <TableCell>
                          <Badge variant="outline" className={statusCfg.class}>{statusCfg.label}</Badge>
                        </TableCell>
                        <TableCell className="text-muted-foreground">{ts.submitted_at ? formatDateStr(ts.submitted_at) : "—"}</TableCell>
                        <TableCell>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" className="h-8 w-8">
                                <MoreVertical className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onClick={() => setSelectedTimesheet(ts)}>
                                <Eye className="mr-2 h-4 w-4" /> View Details
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              {ts.status === "submitted" && (
                                <>
                                  <DropdownMenuItem onClick={() => handleReview(ts.id, "approve")}>
                                    <CheckCircle2 className="mr-2 h-4 w-4" /> Approve
                                  </DropdownMenuItem>
                                  <DropdownMenuItem onClick={() => {
                                    const reason = prompt("Rejection reason (required):");
                                    if (reason) handleReview(ts.id, "reject", reason);
                                  }}>
                                    <X className="mr-2 h-4 w-4" /> Reject
                                  </DropdownMenuItem>
                                </>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    );
                  })
                ) : (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                      No timesheets found.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          {timesheetsData && (
            <div className="flex items-center justify-between mt-4 pt-4 border-t">
              <SimplePagination currentPage={page} totalPages={timesheetsData.meta.pages} onPageChange={setPage} />
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!selectedTimesheet} onOpenChange={(open) => !open && setSelectedTimesheet(null)}>
        <DialogContent className="max-w-3xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Timesheet Details</DialogTitle>
            <DialogDescription>{selectedTimesheet?.employee_name} - {selectedTimesheet?.period_start} to {selectedTimesheet?.period_end}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            {selectedTimesheet && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4 p-4 bg-muted/50 rounded-lg">
                  <div><p className="text-sm text-muted-foreground">Employee</p><p className="font-medium">{selectedTimesheet.employee_name}</p></div>
                  <div><p className="text-sm text-muted-foreground">Period</p><p>{formatDateStr(selectedTimesheet.period_start)} - {formatDateStr(selectedTimesheet.period_end)}</p></div>
                  <div><p className="text-sm text-muted-foreground">Total Hours</p><p className="font-medium">{selectedTimesheet.total_hours || 0}h</p></div>
                  <div><p className="text-sm text-muted-foreground">Overtime</p><p className="font-medium">{selectedTimesheet.overtime_hours || 0}h</p></div>
                  <div><p className="text-sm text-muted-foreground">Status</p><p><Badge variant="outline" className={STATUS_CONFIG[selectedTimesheet.status as keyof typeof STATUS_CONFIG]?.class}>{STATUS_CONFIG[selectedTimesheet.status as keyof typeof STATUS_CONFIG]?.label}</Badge></p></div>
                  <div><p className="text-sm text-muted-foreground">Submitted</p><p>{selectedTimesheet.submitted_at ? formatDateStr(selectedTimesheet.submitted_at) : "—"}</p></div>
                </div>

                {selectedTimesheet.entries && selectedTimesheet.entries.length > 0 && (
                  <div>
                    <h4 className="font-medium mb-3">Daily Entries</h4>
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Date</TableHead>
                            <TableHead>Project/Task</TableHead>
                            <TableHead>Hours</TableHead>
                            <TableHead>Description</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {selectedTimesheet.entries.map((entry: any) => (
                            <TableRow key={entry.id}>
                              <TableCell>{formatDateStr(entry.date)}</TableCell>
                              <TableCell>{entry.project || entry.task || "—"}</TableCell>
                              <TableCell>{entry.hours || 0}h</TableCell>
                              <TableCell className="max-w-xs truncate">{entry.description || "—"}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </div>
                )}

                {selectedTimesheet.status === "submitted" && (
                  <div className="pt-4 border-t flex justify-end gap-2">
                    <Button variant="outline" onClick={() => {
                      const reason = prompt("Rejection reason (required):");
                      if (reason) handleReview(selectedTimesheet.id, "reject", reason);
                    }}>
                      <X className="mr-2 h-4 w-4" /> Reject
                    </Button>
                    <Button onClick={() => handleReview(selectedTimesheet.id, "approve")}>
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

function MoreVertical({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="1" /><circle cx="12" cy="5" r="1" /><circle cx="12" cy="19" r="1" /></svg>;
}

function Pagination({ currentPage, totalPages, onPageChange }: { currentPage: number; totalPages: number; onPageChange: (page: number) => void }) {
  return (
    <div className="flex items-center gap-1">
      <Button variant="outline" size="icon" onClick={() => onPageChange(currentPage - 1)} disabled={currentPage <= 1}>
        <ChevronLeft className="h-4 w-4" />
      </Button>
      {Array.from({ length: Math.min(totalPages, 5) }, (_, i) => {
        let pageNum = i + 1;
        if (totalPages > 5) {
          if (currentPage > 3 && currentPage < totalPages - 2) {
            pageNum = currentPage - 2 + i;
          } else if (currentPage >= totalPages - 2) {
            pageNum = totalPages - 4 + i;
          }
        }
        return (
          <Button
            key={pageNum}
            variant={currentPage === pageNum ? "default" : "outline"}
            size="icon"
            onClick={() => onPageChange(pageNum)}
            className="h-8 w-8"
          >
            {pageNum}
          </Button>
        );
      })}
      <Button variant="outline" size="icon" onClick={() => onPageChange(currentPage + 1)} disabled={currentPage >= totalPages}>
        <ChevronRight className="h-4 w-4" />
      </Button>
    </div>
  );
}

function ChevronLeft({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="15 18 9 12 15 6" /></svg>;
}

function ChevronRight({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="9 18 15 12 9 6" /></svg>;
}