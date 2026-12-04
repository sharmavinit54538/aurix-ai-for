import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Megaphone,
  Search,
  Settings,
  ShieldAlert,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/aurix/DashboardShell";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
  useAcknowledgeAnnouncement,
  useAnnouncementCategories,
  useAnnouncementPermissions,
  useAnnouncements,
  useAuthSession,
  useMarkAllAnnouncementsRead,
  useMarkAnnouncementRead,
  useMarkAnnouncementUnread,
} from "@/features/announcements/hooks/useAnnouncements";
import {
  hasAnyAnnouncementManagePermission,
  type Announcement,
} from "@/features/announcements/types";
import { isSuperAdmin } from "@/lib/roles";
import { branchesApi } from "@/services/branchesApi";
import { departmentsApi } from "@/services/departmentsApi";
import { parseAnnouncementApiError } from "@/services/announcementsApi";
import { AnnouncementCard } from "../components/AnnouncementCard";

export default function AnnouncementsFeedPage() {
  const navigate = useNavigate();
  const { authReady, user } = useAuthSession();
  const isPlatformAdmin = isSuperAdmin(user?.role);

  const [tab, setTab] = useState<"all" | "pinned" | "important" | "unread" | "pending_ack">("all");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [category, setCategory] = useState("ALL");
  const [priority, setPriority] = useState("ALL");
  const [department, setDepartment] = useState("ALL");
  const [branch, setBranch] = useState("ALL");
  const [sortBy, setSortBy] = useState("pinned_first");
  const [page, setPage] = useState(1);

  const [departments, setDepartments] = useState<string[]>([]);
  const [branches, setBranches] = useState<string[]>([]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    if (!authReady || isPlatformAdmin) return;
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
  }, [authReady, isPlatformAdmin]);

  const permissionsQuery = useAnnouncementPermissions({ enabled: !isPlatformAdmin });
  const categoriesQuery = useAnnouncementCategories(false, { enabled: !isPlatformAdmin });

  const effectivePriority =
    priority !== "ALL"
      ? priority
      : tab === "important"
        ? "HIGH"
        : undefined;

  const listQuery = useAnnouncements(
    {
      active: true,
      manage_mode: false,
      search: debouncedSearch || undefined,
      category: category !== "ALL" ? category : undefined,
      priority: effectivePriority,
      department: department !== "ALL" ? department : undefined,
      branch: branch !== "ALL" ? branch : undefined,
      is_pinned: tab === "pinned" ? true : undefined,
      read_status: tab === "unread" ? "unread" : undefined,
      pending_acknowledgment: tab === "pending_ack" ? true : undefined,
      sort_by: sortBy,
      page,
      limit: 12,
    },
    { enabled: !isPlatformAdmin },
  );

  const markReadMutation = useMarkAnnouncementRead();
  const markUnreadMutation = useMarkAnnouncementUnread();
  const markAllReadMutation = useMarkAllAnnouncementsRead();
  const ackMutation = useAcknowledgeAnnouncement();

  if (authReady && isPlatformAdmin) {
    return (
      <Card className="max-w-lg mx-auto mt-12 border-destructive/30">
        <CardContent className="p-6 text-center space-y-3">
          <ShieldAlert className="mx-auto h-10 w-10 text-destructive" />
          <h2 className="text-lg font-semibold">Tenant Announcements Restricted</h2>
          <p className="text-sm text-muted-foreground">
            Super Admin accounts do not access tenant-level internal announcements.
          </p>
          <Button asChild>
            <Link to="/dashboard/super-admin">Go to Super Admin Overview</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const canManage = hasAnyAnnouncementManagePermission(permissionsQuery.data?.permissions);
  const data = listQuery.data;
  const items = data?.items ?? [];
  const pagination = data?.pagination;
  const unreadCount = data?.unread_count ?? 0;

  const handleToggleRead = async (ann: Announcement) => {
    try {
      if (ann.is_read) {
        await markUnreadMutation.mutateAsync(ann.id);
        toast.success("Marked as unread.");
      } else {
        await markReadMutation.mutateAsync(ann.id);
        toast.success("Marked as read.");
      }
    } catch (err) {
      toast.error(parseAnnouncementApiError(err, "Failed to update read status.").message);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await markAllReadMutation.mutateAsync();
      toast.success("All eligible announcements marked as read.");
    } catch (err) {
      toast.error(parseAnnouncementApiError(err, "Failed to mark all as read.").message);
    }
  };

  const handleAcknowledge = async (ann: Announcement) => {
    try {
      await ackMutation.mutateAsync({ id: ann.id });
      toast.success("Announcement acknowledged.");
    } catch (err) {
      toast.error(parseAnnouncementApiError(err, "Failed to acknowledge announcement.").message);
    }
  };

  const handleView = (ann: Announcement) => {
    void navigate({ to: "/dashboard/announcements/$id", params: { id: ann.id } });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Company Announcements"
        description={`Official company updates and notices (${data?.organization_timezone || "Asia/Kolkata"}).`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {unreadCount > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={markAllReadMutation.isPending}
                onClick={() => void handleMarkAllRead()}
                className="gap-1.5"
              >
                <CheckCheck className="h-4 w-4" />
                Mark All as Read ({unreadCount})
              </Button>
            )}
            {canManage && (
              <Button asChild size="sm" className="gap-1.5">
                <Link to="/dashboard/announcements/manage">
                  <Settings className="h-4 w-4" />
                  Manage Announcements
                </Link>
              </Button>
            )}
          </div>
        }
      />

      <Tabs
        value={tab}
        onValueChange={(v) => {
          setTab(v as typeof tab);
          setPage(1);
        }}
      >
        <TabsList className="flex flex-wrap h-auto gap-1">
          <TabsTrigger value="all">All</TabsTrigger>
          <TabsTrigger value="pinned">Pinned</TabsTrigger>
          <TabsTrigger value="important">Important</TabsTrigger>
          <TabsTrigger value="unread">
            Unread{unreadCount > 0 ? ` (${unreadCount})` : ""}
          </TabsTrigger>
          <TabsTrigger value="pending_ack">
            Pending Acknowledgments
            {(data?.pending_acknowledgment_count ?? 0) > 0
              ? ` (${data?.pending_acknowledgment_count})`
              : ""}
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {/* Server-side Search & Filters */}
      <Card className="border-border/60">
        <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="relative lg:col-span-2">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search titles and messages..."
              className="pl-8"
              aria-label="Search announcements"
            />
          </div>

          <Select
            value={category}
            onValueChange={(v) => {
              setCategory(v);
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
            value={priority}
            onValueChange={(v) => {
              setPriority(v);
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
            value={department}
            onValueChange={(v) => {
              setDepartment(v);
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
            value={branch}
            onValueChange={(v) => {
              setBranch(v);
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

          <Select
            value={sortBy}
            onValueChange={(v) => {
              setSortBy(v);
              setPage(1);
            }}
          >
            <SelectTrigger className="sm:col-span-2 lg:col-span-2">
              <SelectValue placeholder="Sort by" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="pinned_first">Pinned First (Newest)</SelectItem>
              <SelectItem value="newest">Newest Published</SelectItem>
              <SelectItem value="priority">Highest Priority</SelectItem>
              <SelectItem value="oldest">Oldest First</SelectItem>
              <SelectItem value="title">Title (A-Z)</SelectItem>
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      {listQuery.isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-36 w-full rounded-lg" />
          ))}
        </div>
      ) : listQuery.isError ? (
        <Card className="border-destructive/30">
          <CardContent className="p-8 text-center space-y-3">
            <p className="text-sm text-destructive">Failed to load announcements.</p>
            <Button variant="outline" size="sm" onClick={() => void listQuery.refetch()}>
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : items.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="p-12 text-center space-y-2">
            <Megaphone className="mx-auto h-10 w-10 text-muted-foreground/50" />
            <h3 className="text-base font-medium">No announcements found</h3>
            <p className="text-sm text-muted-foreground">
              Try adjusting your search or filter selections.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {items.map((ann) => (
            <AnnouncementCard
              key={ann.id}
              announcement={ann}
              onView={handleView}
              onToggleRead={(item) => void handleToggleRead(item)}
              onAcknowledge={(item) => void handleAcknowledge(item)}
              isBusy={
                markReadMutation.isPending ||
                markUnreadMutation.isPending ||
                ackMutation.isPending
              }
            />
          ))}
        </div>
      )}

      {pagination && pagination.total_pages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          <p className="text-xs text-muted-foreground">
            Page {pagination.page} of {pagination.total_pages} ({pagination.total} announcements)
          </p>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!pagination.has_prev || listQuery.isFetching}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft className="h-4 w-4 mr-1" /> Previous
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!pagination.has_next || listQuery.isFetching}
              onClick={() => setPage((p) => p + 1)}
            >
              Next <ChevronRight className="h-4 w-4 ml-1" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
