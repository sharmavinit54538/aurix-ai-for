import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  Megaphone,
  Pin,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useAcknowledgeAnnouncement,
  useAnnouncementDashboard,
  useMarkAnnouncementRead,
} from "@/features/announcements/hooks/useAnnouncements";
import type { Announcement } from "@/features/announcements/types";
import {
  formatAnnouncementDateTime,
  getPublisherDisplayName,
} from "@/features/announcements/utils/formatting";
import { useCurrentRole } from "@/lib/use-current-role";
import { isSuperAdmin } from "@/lib/roles";
import { toast } from "sonner";
import { stripHtmlToPlainText } from "./SanitizedRichText";

interface LatestAnnouncementsWidgetProps {
  /** Optional preloaded items (e.g. ExecutiveDashboard); live query still merges real-time sync */
  announcements?: Announcement[];
  maxItems?: number;
}

const PRIORITY_BADGE: Record<string, string> = {
  URGENT: "bg-red-500/15 text-red-600 border-red-500/30 dark:text-red-400",
  HIGH: "bg-orange-500/15 text-orange-600 border-orange-500/30 dark:text-orange-400",
  MEDIUM: "bg-blue-500/15 text-blue-600 border-blue-500/30 dark:text-blue-400",
  LOW: "bg-slate-500/15 text-slate-600 border-slate-500/30 dark:text-slate-400",
};

function isActiveDisplayableAnnouncement(ann: Announcement): boolean {
  const status = String(ann.status || "").toUpperCase();
  if (status !== "PUBLISHED") return false;
  const nowMs = Date.now();
  if (ann.publish_at) {
    const pubMs = new Date(ann.publish_at).getTime();
    if (!Number.isNaN(pubMs) && pubMs > nowMs) return false;
  }
  if (ann.expires_at) {
    const expMs = new Date(ann.expires_at).getTime();
    if (!Number.isNaN(expMs) && expMs <= nowMs) return false;
  }
  return true;
}

export function LatestAnnouncementsWidget({
  announcements: propAnnouncements,
  maxItems = 5,
}: LatestAnnouncementsWidgetProps) {
  const currentRole = useCurrentRole();
  const isPlatformAdmin = isSuperAdmin(currentRole);

  const dashboardQuery = useAnnouncementDashboard({
    enabled: !isPlatformAdmin,
  });
  const markReadMutation = useMarkAnnouncementRead();
  const ackMutation = useAcknowledgeAnnouncement();

  // Super Admin has zero access to tenant-level announcements
  if (isPlatformAdmin) {
    return null;
  }

  const livePinned = dashboardQuery.data?.pinned_announcements ?? [];
  const liveRecent = dashboardQuery.data?.recent_announcements ?? [];

  const mergedRaw: Announcement[] =
    livePinned.length > 0 || liveRecent.length > 0
      ? [...livePinned, ...liveRecent]
      : (propAnnouncements ?? []);

  // Deduplicate by id, enforce active-only display rules, and place pinned first
  const seen = new Set<string>();
  const activeItems = mergedRaw.filter((item) => {
    if (!item?.id || seen.has(item.id)) return false;
    seen.add(item.id);
    return isActiveDisplayableAnnouncement(item);
  });

  activeItems.sort((a, b) => {
    if (Boolean(a.is_pinned) !== Boolean(b.is_pinned)) {
      return a.is_pinned ? -1 : 1;
    }
    const aTime = new Date(a.published_at || a.publish_at || a.publish_date).getTime() || 0;
    const bTime = new Date(b.published_at || b.publish_at || b.publish_date).getTime() || 0;
    return bTime - aTime;
  });

  const visibleItems = activeItems.slice(0, maxItems);
  const unreadTotal =
    dashboardQuery.data?.unread_announcements_count ??
    activeItems.filter((item) => item.is_read === false).length;

  const handleMarkRead = async (ann: Announcement) => {
    try {
      await markReadMutation.mutateAsync(ann.id);
      toast.success("Announcement marked as read.");
    } catch {
      toast.error("Could not update read status.");
    }
  };

  const handleAcknowledge = async (ann: Announcement) => {
    try {
      await ackMutation.mutateAsync({ id: ann.id });
      toast.success("Announcement acknowledged.");
    } catch {
      toast.error("Could not acknowledge announcement.");
    }
  };

  return (
    <Card className="border-border/60 shadow-sm">
      <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Megaphone className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <span className="truncate">Latest Announcements</span>
              {unreadTotal > 0 && (
                <Badge className="h-5 px-1.5 text-[11px] font-semibold">
                  {unreadTotal} unread
                </Badge>
              )}
            </CardTitle>
          </div>
        </div>

        <Button variant="ghost" size="sm" asChild className="shrink-0 text-xs gap-1">
          <Link to="/dashboard/announcements">
            View All Announcements
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </Button>
      </CardHeader>

      <CardContent className="pt-0">
        {dashboardQuery.isLoading && !propAnnouncements ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="rounded-lg border border-border/50 p-3 space-y-2">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-1/2" />
              </div>
            ))}
          </div>
        ) : dashboardQuery.isError && visibleItems.length === 0 ? (
          <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-center space-y-2">
            <p className="text-xs text-destructive">Failed to load announcements.</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 text-xs"
              onClick={() => void dashboardQuery.refetch()}
            >
              Retry
            </Button>
          </div>
        ) : visibleItems.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border/70 p-6 text-center">
            <p className="text-sm text-muted-foreground">
              No active announcements for your workspace right now.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {visibleItems.map((ann) => {
              const isRead = ann.is_read === true;
              const prioClass =
                PRIORITY_BADGE[String(ann.priority || "MEDIUM").toUpperCase()] ||
                PRIORITY_BADGE.MEDIUM;
              const preview =
                ann.summary?.trim() ||
                ann.plain_description?.trim() ||
                stripHtmlToPlainText(ann.description);
              const pubName = getPublisherDisplayName(ann);
              const pubDate = formatAnnouncementDateTime(
                ann.published_at || ann.publish_at || ann.publish_date,
                ann.organization_timezone,
              );

              return (
                <div
                  key={ann.id}
                  className={`rounded-lg border p-3.5 transition-colors ${
                    !isRead
                      ? "border-primary/40 bg-primary/[0.03]"
                      : "border-border/60 bg-background/60"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {!isRead && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                          <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                          Unread
                        </span>
                      )}
                      {ann.is_pinned && (
                        <Badge
                          variant="secondary"
                          className="h-5 px-1.5 text-[10px] gap-1 bg-amber-500/15 text-amber-700 dark:text-amber-400"
                        >
                          <Pin className="h-2.5 w-2.5" />
                          Pinned
                        </Badge>
                      )}
                      <Badge variant="outline" className="h-5 px-1.5 text-[10px]">
                        {ann.category}
                      </Badge>
                      <Badge variant="outline" className={`h-5 px-1.5 text-[10px] ${prioClass}`}>
                        {ann.priority}
                      </Badge>
                      {ann.require_acknowledgment && !ann.is_acknowledged && (
                        <Badge
                          variant="outline"
                          className="h-5 px-1.5 text-[10px] gap-1 bg-rose-500/10 text-rose-700 border-rose-500/30 dark:text-rose-400"
                        >
                          <UserCheck className="h-2.5 w-2.5" />
                          Acknowledge Required
                        </Badge>
                      )}
                      {ann.require_acknowledgment && ann.is_acknowledged && (
                        <Badge
                          variant="outline"
                          className="h-5 px-1.5 text-[10px] gap-1 bg-emerald-500/10 text-emerald-700 border-emerald-500/30 dark:text-emerald-400"
                        >
                          <ShieldCheck className="h-2.5 w-2.5" />
                          Acknowledged
                        </Badge>
                      )}
                    </div>
                    <span className="text-[11px] text-muted-foreground whitespace-nowrap">
                      {pubDate}
                    </span>
                  </div>

                  <div className="mt-2 space-y-1">
                    <Link
                      to="/dashboard/announcements/$id"
                      params={{ id: ann.id }}
                      className="block text-sm font-semibold hover:text-primary transition-colors line-clamp-1"
                    >
                      {ann.title}
                    </Link>
                    <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                      {preview}
                    </p>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/40">
                    <span className="text-[11px] font-medium text-muted-foreground">
                      By {pubName}
                    </span>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {!isRead && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={markReadMutation.isPending}
                          className="h-6 px-2 text-[11px] gap-1"
                          onClick={() => void handleMarkRead(ann)}
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          Mark as Read
                        </Button>
                      )}
                      {ann.require_acknowledgment && !ann.is_acknowledged && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={ackMutation.isPending}
                          className="h-6 px-2 text-[11px] gap-1"
                          onClick={() => void handleAcknowledge(ann)}
                        >
                          <ShieldCheck className="h-3 w-3" />
                          Acknowledge
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        asChild
                        className="h-6 px-2 text-[11px] gap-1"
                      >
                        <Link to="/dashboard/announcements/$id" params={{ id: ann.id }}>
                          <Eye className="h-3 w-3" />
                          View Details
                        </Link>
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
export default LatestAnnouncementsWidget;
