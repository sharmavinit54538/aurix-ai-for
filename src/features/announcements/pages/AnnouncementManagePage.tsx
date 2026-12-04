import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  Archive,
  BarChart3,
  CalendarX2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Edit,
  Eye,
  FolderCog,
  Pin,
  PinOff,
  Plus,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/aurix/DashboardShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  useAnnouncementCategories,
  useAnnouncementEngagement,
  useAnnouncementPermissions,
  useAnnouncements,
  useAnnouncementStats,
  useArchiveAnnouncement,
  useAuthSession,
  useCancelAnnouncementSchedule,
  useDeleteAnnouncement,
  usePinAnnouncement,
  usePublishAnnouncement,
  useRestoreAnnouncement,
  useUnpublishAnnouncement,
} from "@/features/announcements/hooks/useAnnouncements";
import {
  hasAnnouncementPermission,
  hasAnyAnnouncementManagePermission,
  type Announcement,
} from "@/features/announcements/types";
import {
  formatAnnouncementDateTime,
  getPublisherDisplayName,
} from "@/features/announcements/utils/formatting";
import { isSuperAdmin } from "@/lib/roles";
import { parseAnnouncementApiError } from "@/services/announcementsApi";
import { branchesApi } from "@/services/branchesApi";
import { departmentsApi } from "@/services/departmentsApi";
import { AnnouncementCategoryDialog } from "../components/AnnouncementCategoryDialog";
import { AnnouncementFormDialog } from "../components/AnnouncementFormDialog";

const STATUS_BADGE: Record<string, string> = {
  PUBLISHED: "bg-emerald-500/15 text-emerald-700 border-emerald-500/30 dark:text-emerald-400",
  SCHEDULED: "bg-indigo-500/15 text-indigo-700 border-indigo-500/30 dark:text-indigo-400",
  DRAFT: "bg-slate-500/15 text-slate-700 border-slate-500/30 dark:text-slate-300",
  EXPIRED: "bg-amber-500/15 text-amber-700 border-amber-500/30 dark:text-amber-400",
  ARCHIVED: "bg-zinc-500/15 text-zinc-600 border-zinc-500/30 dark:text-zinc-400",
};

function EngagementReportDialog({
  announcement,
  onClose,
}: {
  announcement: Announcement | null;
  onClose: () => void;
}) {
  const reportQuery = useAnnouncementEngagement(announcement?.id ?? "", {
    enabled: Boolean(announcement?.id),
  });

  return (
    <Dialog open={Boolean(announcement)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl max-h-[88vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Engagement & Acknowledgment Report</DialogTitle>
          <DialogDescription>
            {announcement?.title}
          </DialogDescription>
        </DialogHeader>

        {reportQuery.isLoading ? (
          <div className="space-y-2 py-4">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-40 w-full" />
          </div>
        ) : reportQuery.isError ? (
          <p className="text-sm text-destructive py-4">Failed to load engagement report.</p>
        ) : reportQuery.data ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">Eligible Employees</p>
                <p className="text-xl font-bold">{reportQuery.data.eligible_count}</p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">Read Rate</p>
                <p className="text-xl font-bold">
                  {reportQuery.data.read_count} ({reportQuery.data.read_percentage}%)
                </p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">Acknowledged</p>
                <p className="text-xl font-bold">
                  {reportQuery.data.acknowledged_count}
                  {reportQuery.data.require_acknowledgment
                    ? ` (${reportQuery.data.acknowledgment_percentage}%)`
                    : ""}
                </p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">Pending Ack</p>
                <p className="text-xl font-bold">{reportQuery.data.pending_acknowledgment_count}</p>
              </div>
            </div>

            <div className="max-h-72 overflow-y-auto rounded-lg border">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted/50 sticky top-0">
                  <tr>
                    <th className="p-2.5 font-medium">Employee</th>
                    <th className="p-2.5 font-medium">Dept / Branch</th>
                    <th className="p-2.5 font-medium">Read Status</th>
                    <th className="p-2.5 font-medium">Acknowledgment</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {reportQuery.data.recipients.map((row, idx) => (
                    <tr key={row.employee_id || row.user_id || idx}>
                      <td className="p-2.5 font-medium">{row.full_name}</td>
                      <td className="p-2.5 text-muted-foreground">
                        {[row.department, row.branch].filter(Boolean).join(" • ") || "—"}
                      </td>
                      <td className="p-2.5">
                        {row.is_read ? (
                          <Badge variant="outline" className="text-[10px] text-emerald-600 border-emerald-500/40">
                            Read
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-[10px]">Unread</Badge>
                        )}
                      </td>
                      <td className="p-2.5">
                        {!reportQuery.data.require_acknowledgment ? (
                          <span className="text-muted-foreground">Not required</span>
                        ) : row.is_acknowledged ? (
                          <Badge variant="outline" className="text-[10px] text-emerald-600 border-emerald-500/40">
                            Acknowledged
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-[10px] text-rose-600 border-rose-500/40">
                            Pending
                          </Badge>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

export default function AnnouncementManagePage() {
  const navigate = useNavigate();
  const { authReady, user } = useAuthSession();
  const isPlatformAdmin = isSuperAdmin(user?.role);

  const permissionsQuery = useAnnouncementPermissions({ enabled: authReady && !isPlatformAdmin });
  const perms = permissionsQuery.data?.permissions ?? [];
  const canManageAny = hasAnyAnnouncementManagePermission(perms);
  const authorizedForManage = authReady && !isPlatformAdmin && permissionsQuery.isSuccess && canManageAny;

  const [statusTab, setStatusTab] = useState<string>("ALL");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [priorityFilter, setPriorityFilter] = useState("ALL");
  const [departmentFilter, setDepartmentFilter] = useState("ALL");
  const [branchFilter, setBranchFilter] = useState("ALL");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sortBy, setSortBy] = useState("newest");
  const [page, setPage] = useState(1);

  const [departments, setDepartments] = useState<string[]>([]);
  const [branches, setBranches] = useState<string[]>([]);

  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Announcement | null>(null);
  const [duplicateSource, setDuplicateSource] = useState<Announcement | null>(null);
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [engagementTarget, setEngagementTarget] = useState<Announcement | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Announcement | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    if (!authorizedForManage) return;
    const ctrl = new AbortController();
    void Promise.allSettled([
      departmentsApi.getDepartments({ limit: 100 }, { signal: ctrl.signal }).then((res) => {
        if (!ctrl.signal.aborted) setDepartments(res.items.map((d) => d.name));
      }),
      branchesApi.getBranches({ limit: 100 }, { signal: ctrl.signal }).then((res) => {
        if (!ctrl.signal.aborted) setBranches(res.items.map((b) => b.name));
      }),
    ]);
    return () => ctrl.abort();
  }, [authorizedForManage]);

  const statsQuery = useAnnouncementStats(true, { enabled: authorizedForManage });
  const categoriesQuery = useAnnouncementCategories(false, { enabled: authorizedForManage });
  const listQuery = useAnnouncements(
    {
      manage_mode: true,
      active: false,
      status: statusTab !== "ALL" ? statusTab : undefined,
      include_archived: statusTab === "ARCHIVED",
      search: debouncedSearch || undefined,
      category: categoryFilter !== "ALL" ? categoryFilter : undefined,
      priority: priorityFilter !== "ALL" ? priorityFilter : undefined,
      department: departmentFilter !== "ALL" ? departmentFilter : undefined,
      branch: branchFilter !== "ALL" ? branchFilter : undefined,
      date_from: dateFrom || undefined,
      date_to: dateTo || undefined,
      sort_by: sortBy,
      page,
      limit: 15,
    },
    { enabled: authorizedForManage },
  );

  const publishMutation = usePublishAnnouncement();
  const unpublishMutation = useUnpublishAnnouncement();
  const cancelScheduleMutation = useCancelAnnouncementSchedule();
  const pinMutation = usePinAnnouncement();
  const archiveMutation = useArchiveAnnouncement();
  const restoreMutation = useRestoreAnnouncement();
  const deleteMutation = useDeleteAnnouncement();

  if (authReady && isPlatformAdmin) {
    return (
      <Card className="max-w-lg mx-auto mt-12 border-destructive/30">
        <CardContent className="p-6 text-center space-y-3">
          <ShieldAlert className="mx-auto h-10 w-10 text-destructive" />
          <h2 className="text-lg font-semibold">Access Restricted</h2>
          <p className="text-sm text-muted-foreground">
            Super Admin does not have tenant announcement management permissions.
          </p>
          <Button asChild>
            <Link to="/dashboard/super-admin">Back to Super Admin Overview</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (!authReady || permissionsQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-72" />
        <div className="grid grid-cols-3 gap-3">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (!canManageAny) {
    return (
      <Card className="max-w-lg mx-auto mt-12 border-destructive/30">
        <CardContent className="p-6 text-center space-y-3">
          <ShieldAlert className="mx-auto h-10 w-10 text-destructive" />
          <h2 className="text-lg font-semibold">Insufficient Announcement Permissions</h2>
          <p className="text-sm text-muted-foreground">
            Your role does not have announcement management permissions assigned.
          </p>
          <Button asChild variant="outline">
            <Link to="/dashboard/announcements">Go to Announcements Feed</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const canCreate = hasAnnouncementPermission(perms, "announcements.create");
  const canUpdate = hasAnnouncementPermission(perms, "announcements.update");
  const canPublish = hasAnnouncementPermission(perms, "announcements.publish");
  const canSchedule = hasAnnouncementPermission(perms, "announcements.schedule");
  const canPin = hasAnnouncementPermission(perms, "announcements.pin");
  const canArchive = hasAnnouncementPermission(perms, "announcements.archive");
  const canRestore = hasAnnouncementPermission(perms, "announcements.restore");
  const canDelete = hasAnnouncementPermission(perms, "announcements.delete");
  const canAnalytics = hasAnnouncementPermission(perms, "announcements.analytics.read");
  const canManageCategories = hasAnnouncementPermission(perms, "announcements.categories.manage");

  const stats = statsQuery.data;
  const items = listQuery.data?.items ?? [];
  const pagination = listQuery.data?.pagination;
  const orgTz = listQuery.data?.organization_timezone || "Asia/Kolkata";

  const statCards = [
    { label: "Total Active/Tracked", value: stats?.total_count ?? 0 },
    { label: "Published", value: stats?.published_count ?? 0 },
    { label: "Scheduled", value: stats?.scheduled_count ?? 0 },
    { label: "Drafts", value: stats?.draft_count ?? 0 },
    { label: "Expired", value: stats?.expired_count ?? 0 },
    { label: "Archived", value: stats?.archived_count ?? 0 },
    { label: "Pinned", value: stats?.pinned_count ?? 0 },
    { label: "Urgent", value: stats?.urgent_count ?? 0 },
    { label: "Req. Acknowledgment", value: stats?.require_acknowledgment_count ?? 0 },
  ];

  const runAction = async (fn: () => Promise<unknown>, successMsg: string) => {
    try {
      await fn();
      toast.success(successMsg);
    } catch (err) {
      toast.error(parseAnnouncementApiError(err, "Action failed.").message);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Manage Announcements"
        description={`Create, schedule, govern, and track organization communications (${orgTz}).`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link to="/dashboard/announcements">View Feed</Link>
            </Button>
            {canManageCategories && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() => setCategoryModalOpen(true)}
              >
                <FolderCog className="h-4 w-4" />
                Categories
              </Button>
            )}
            {canCreate && (
              <Button
                type="button"
                size="sm"
                className="gap-1.5"
                onClick={() => {
                  setEditingItem(null);
                  setDuplicateSource(null);
                  setFormOpen(true);
                }}
              >
                <Plus className="h-4 w-4" />
                New Announcement
              </Button>
            )}
          </div>
        }
      />

      {/* Real KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-9 gap-2.5">
        {statCards.map((card) => (
          <Card key={card.label} className="border-border/60">
            <CardContent className="p-3">
              <p className="text-[11px] text-muted-foreground truncate">{card.label}</p>
              <p className="text-xl font-bold mt-0.5">{card.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Status Tabs */}
      <Tabs
        value={statusTab}
        onValueChange={(v) => {
          setStatusTab(v);
          setPage(1);
        }}
      >
        <TabsList className="flex flex-wrap h-auto gap-1">
          <TabsTrigger value="ALL">All Active</TabsTrigger>
          <TabsTrigger value="PUBLISHED">Published</TabsTrigger>
          <TabsTrigger value="DRAFT">Drafts</TabsTrigger>
          <TabsTrigger value="SCHEDULED">Scheduled</TabsTrigger>
          <TabsTrigger value="EXPIRED">Expired</TabsTrigger>
          <TabsTrigger value="ARCHIVED">Archived</TabsTrigger>
        </TabsList>
      </Tabs>

      {/* Filters */}
      <Card className="border-border/60">
        <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="relative lg:col-span-2">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search announcements..."
              className="pl-8"
            />
          </div>

          <Select
            value={categoryFilter}
            onValueChange={(v) => {
              setCategoryFilter(v);
              setPage(1);
            }}
          >
            <SelectTrigger>
              <SelectValue placeholder="Category" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Categories</SelectItem>
              {(categoriesQuery.data ?? []).map((c) => (
                <SelectItem key={c.id} value={c.name}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={priorityFilter}
            onValueChange={(v) => {
              setPriorityFilter(v);
              setPage(1);
            }}
          >
            <SelectTrigger>
              <SelectValue placeholder="Priority" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Priorities</SelectItem>
              <SelectItem value="URGENT">Urgent</SelectItem>
              <SelectItem value="HIGH">High</SelectItem>
              <SelectItem value="MEDIUM">Medium</SelectItem>
              <SelectItem value="LOW">Low</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={departmentFilter}
            onValueChange={(v) => {
              setDepartmentFilter(v);
              setPage(1);
            }}
          >
            <SelectTrigger>
              <SelectValue placeholder="Department" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Departments</SelectItem>
              {departments.map((d) => (
                <SelectItem key={d} value={d}>
                  {d}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={branchFilter}
            onValueChange={(v) => {
              setBranchFilter(v);
              setPage(1);
            }}
          >
            <SelectTrigger>
              <SelectValue placeholder="Branch" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Branches</SelectItem>
              {branches.map((b) => (
                <SelectItem key={b} value={b}>
                  {b}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Input
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
            aria-label="Filter from date"
          />
          <Input
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
            aria-label="Filter to date"
          />

          <Select
            value={sortBy}
            onValueChange={(v) => {
              setSortBy(v);
              setPage(1);
            }}
          >
            <SelectTrigger className="sm:col-span-2">
              <SelectValue placeholder="Sort by" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="newest">Newest Created/Published</SelectItem>
              <SelectItem value="pinned_first">Pinned First</SelectItem>
              <SelectItem value="priority">Highest Priority</SelectItem>
              <SelectItem value="oldest">Oldest First</SelectItem>
              <SelectItem value="title">Title (A-Z)</SelectItem>
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      {/* Management Table */}
      <Card className="border-border/60">
        <CardContent className="p-0 overflow-x-auto">
          {listQuery.isLoading ? (
            <div className="p-4 space-y-2">
              {[1, 2, 3, 4].map((i) => (
                <Skeleton key={i} className="h-14 w-full" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="p-10 text-center text-sm text-muted-foreground">
              No announcements match the selected filters.
            </div>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="bg-muted/40 text-xs uppercase text-muted-foreground border-b">
                <tr>
                  <th className="p-3 font-medium">Title & Audience</th>
                  <th className="p-3 font-medium">Status</th>
                  <th className="p-3 font-medium">Category & Priority</th>
                  <th className="p-3 font-medium">Schedule / Published ({orgTz})</th>
                  <th className="p-3 font-medium">Publisher</th>
                  <th className="p-3 font-medium">Engagement</th>
                  <th className="p-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {items.map((ann) => {
                  const st = String(ann.status || "DRAFT").toUpperCase();
                  const stClass = STATUS_BADGE[st] || STATUS_BADGE.DRAFT;
                  const pubName = getPublisherDisplayName(ann);
                  const dateDisplay = formatAnnouncementDateTime(
                    ann.publish_at || ann.published_at || ann.publish_date,
                    ann.organization_timezone,
                  );

                  return (
                    <tr key={ann.id} className="hover:bg-muted/20">
                      <td className="p-3 max-w-xs">
                        <div className="flex items-center gap-1.5 font-medium">
                          {ann.is_pinned && <Pin className="h-3.5 w-3.5 text-amber-500 shrink-0" />}
                          <span className="truncate">{ann.title}</span>
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5 truncate">
                          Scope: {ann.visibility}
                          {ann.department ? ` • ${ann.department}` : ""}
                          {ann.branch ? ` • ${ann.branch}` : ""}
                        </p>
                      </td>
                      <td className="p-3">
                        <Badge variant="outline" className={`text-[11px] ${stClass}`}>
                          {st}
                        </Badge>
                      </td>
                      <td className="p-3 text-xs">
                        <div className="font-medium">{ann.category}</div>
                        <div className="text-muted-foreground">{ann.priority}</div>
                      </td>
                      <td className="p-3 text-xs whitespace-nowrap">{dateDisplay}</td>
                      <td className="p-3 text-xs font-medium">{pubName}</td>
                      <td className="p-3 text-xs">
                        <div>Reads: {ann.read_count}</div>
                        {ann.require_acknowledgment && (
                          <div className="text-muted-foreground">Acks: {ann.acknowledged_count}</div>
                        )}
                      </td>
                      <td className="p-3">
                        <div className="flex items-center justify-end gap-1 flex-wrap">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            title="View Details"
                            onClick={() =>
                              void navigate({ to: "/dashboard/announcements/$id", params: { id: ann.id } })
                            }
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </Button>
                          {canAnalytics && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              title="Engagement Report"
                              onClick={() => setEngagementTarget(ann)}
                            >
                              <BarChart3 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {canUpdate && st !== "ARCHIVED" && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              title="Edit"
                              onClick={() => {
                                setDuplicateSource(null);
                                setEditingItem(ann);
                                setFormOpen(true);
                              }}
                            >
                              <Edit className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {canCreate && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              title="Duplicate"
                              onClick={() => {
                                setEditingItem(null);
                                setDuplicateSource(ann);
                                setFormOpen(true);
                              }}
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {canPublish && (st === "DRAFT" || st === "SCHEDULED") && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-emerald-600"
                              title="Publish Now"
                              onClick={() =>
                                void runAction(
                                  () => publishMutation.mutateAsync(ann.id),
                                  "Announcement published.",
                                )
                              }
                            >
                              <Send className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {canPublish && st === "PUBLISHED" && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              title="Unpublish to Draft"
                              onClick={() =>
                                void runAction(
                                  () => unpublishMutation.mutateAsync(ann.id),
                                  "Announcement moved to drafts.",
                                )
                              }
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {canSchedule && st === "SCHEDULED" && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-amber-600"
                              title="Cancel Schedule"
                              onClick={() =>
                                void runAction(
                                  () => cancelScheduleMutation.mutateAsync(ann.id),
                                  "Schedule cancelled.",
                                )
                              }
                            >
                              <CalendarX2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {canPin && st !== "ARCHIVED" && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              title={ann.is_pinned ? "Unpin" : "Pin"}
                              onClick={() =>
                                void runAction(
                                  () =>
                                    pinMutation.mutateAsync({
                                      id: ann.id,
                                      isPinned: !ann.is_pinned,
                                    }),
                                  ann.is_pinned ? "Unpinned." : "Pinned.",
                                )
                              }
                            >
                              {ann.is_pinned ? (
                                <PinOff className="h-3.5 w-3.5" />
                              ) : (
                                <Pin className="h-3.5 w-3.5" />
                              )}
                            </Button>
                          )}
                          {canArchive && st !== "ARCHIVED" && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              title="Archive"
                              onClick={() =>
                                void runAction(
                                  () => archiveMutation.mutateAsync(ann.id),
                                  "Announcement archived.",
                                )
                              }
                            >
                              <Archive className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {canRestore && (st === "ARCHIVED" || st === "EXPIRED") && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-primary"
                              title="Restore to Drafts"
                              onClick={() =>
                                void runAction(
                                  () => restoreMutation.mutateAsync(ann.id),
                                  "Restored to drafts.",
                                )
                              }
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {canDelete && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-destructive"
                              title="Delete"
                              onClick={() => setDeleteTarget(ann)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      {pagination && pagination.total_pages > 1 && (
        <div className="flex items-center justify-between">
          <p className="text-xs text-muted-foreground">
            Page {pagination.page} of {pagination.total_pages} ({pagination.total} announcements)
          </p>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!pagination.has_prev}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft className="h-4 w-4 mr-1" /> Previous
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!pagination.has_next}
              onClick={() => setPage((p) => p + 1)}
            >
              Next <ChevronRight className="h-4 w-4 ml-1" />
            </Button>
          </div>
        </div>
      )}

      <AnnouncementFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        announcement={editingItem}
        initialDuplicateSource={duplicateSource}
        permissions={perms}
        teamScoped={Boolean(permissionsQuery.data?.team_scoped)}
        orgTimeZone={orgTz}
      />

      <AnnouncementCategoryDialog
        open={categoryModalOpen}
        onOpenChange={setCategoryModalOpen}
      />

      <EngagementReportDialog
        announcement={engagementTarget}
        onClose={() => setEngagementTarget(null)}
      />

      <Dialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Delete Announcement?</DialogTitle>
            <DialogDescription>
              This will permanently remove "{deleteTarget?.title}" from active and management views.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={deleteMutation.isPending}
              onClick={async () => {
                if (!deleteTarget) return;
                await runAction(
                  () => deleteMutation.mutateAsync(deleteTarget.id),
                  "Announcement deleted.",
                );
                setDeleteTarget(null);
              }}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
