import {
  CheckCircle2,
  Eye,
  Paperclip,
  Pin,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { Announcement } from "@/features/announcements/types";
import {
  formatAnnouncementDateTime,
  getPublisherDisplayName,
} from "@/features/announcements/utils/formatting";
import { stripHtmlToPlainText } from "./SanitizedRichText";

const PRIORITY_STYLES: Record<string, { label: string; className: string }> = {
  URGENT: { label: "Urgent", className: "bg-red-500/15 text-red-600 border-red-500/30 dark:text-red-400" },
  HIGH: { label: "High", className: "bg-orange-500/15 text-orange-600 border-orange-500/30 dark:text-orange-400" },
  MEDIUM: { label: "Medium", className: "bg-blue-500/15 text-blue-600 border-blue-500/30 dark:text-blue-400" },
  LOW: { label: "Low", className: "bg-slate-500/15 text-slate-600 border-slate-500/30 dark:text-slate-400" },
};

interface AnnouncementCardProps {
  announcement: Announcement;
  onView: (announcement: Announcement) => void;
  onToggleRead?: (announcement: Announcement) => void;
  onAcknowledge?: (announcement: Announcement) => void;
  isBusy?: boolean;
}

export function AnnouncementCard({
  announcement,
  onView,
  onToggleRead,
  onAcknowledge,
  isBusy = false,
}: AnnouncementCardProps) {
  const isRead = announcement.is_read === true;
  const prio =
    PRIORITY_STYLES[String(announcement.priority || "MEDIUM").toUpperCase()] ||
    PRIORITY_STYLES.MEDIUM;
  const publisherName = getPublisherDisplayName(announcement);
  const previewText =
    announcement.summary?.trim() ||
    announcement.plain_description?.trim() ||
    stripHtmlToPlainText(announcement.description);
  const publishedDisplay = formatAnnouncementDateTime(
    announcement.published_at || announcement.publish_at || announcement.publish_date,
    announcement.organization_timezone,
  );
  const attachmentsCount = announcement.attachments?.length ?? 0;

  return (
    <Card
      className={`group transition-all hover:shadow-sm cursor-pointer ${
        !isRead
          ? "border-primary/40 bg-primary/[0.025]"
          : "border-border/60 bg-card/80"
      }`}
      onClick={() => onView(announcement)}
    >
      <CardContent className="p-4 sm:p-5">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {!isRead && (
                <span
                  className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-semibold text-primary"
                  aria-label="Unread announcement"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                  Unread
                </span>
              )}
              {announcement.is_pinned && (
                <Badge
                  variant="secondary"
                  className="bg-amber-500/15 text-amber-700 border-amber-500/30 dark:text-amber-400 text-[11px] gap-1"
                >
                  <Pin className="h-3 w-3" />
                  Pinned
                </Badge>
              )}
              <Badge variant="outline" className="text-[11px] font-medium">
                {announcement.category}
              </Badge>
              <Badge variant="outline" className={`text-[11px] font-semibold ${prio.className}`}>
                {prio.label}
              </Badge>
              {announcement.require_acknowledgment && (
                announcement.is_acknowledged ? (
                  <Badge className="bg-emerald-500/15 text-emerald-700 border-emerald-500/30 dark:text-emerald-400 text-[11px] gap-1" variant="outline">
                    <ShieldCheck className="h-3 w-3" />
                    Acknowledged
                  </Badge>
                ) : (
                  <Badge className="bg-rose-500/15 text-rose-700 border-rose-500/30 dark:text-rose-400 text-[11px] gap-1" variant="outline">
                    <UserCheck className="h-3 w-3" />
                    Action Required
                  </Badge>
                )
              )}
            </div>

            <span className="text-xs text-muted-foreground whitespace-nowrap">
              {publishedDisplay}
            </span>
          </div>

          <div className="space-y-1.5">
            <h3 className={`text-base font-semibold leading-snug group-hover:text-primary transition-colors ${!isRead ? "text-foreground" : "text-foreground/90"}`}>
              {announcement.title}
            </h3>
            <p className="text-sm text-muted-foreground line-clamp-2 leading-relaxed">
              {previewText}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/50 text-xs text-muted-foreground">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-medium text-foreground/85">{publisherName}</span>
              {announcement.publisher?.designation && (
                <span className="text-muted-foreground">• {announcement.publisher.designation}</span>
              )}
              {attachmentsCount > 0 && (
                <span className="inline-flex items-center gap-1 text-muted-foreground">
                  <Paperclip className="h-3.5 w-3.5" />
                  {attachmentsCount} {attachmentsCount === 1 ? "file" : "files"}
                </span>
              )}
            </div>

            <div
              className="flex flex-wrap items-center gap-1.5"
              onClick={(e) => e.stopPropagation()}
            >
              {onToggleRead && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={isBusy}
                  className="h-7 px-2 text-xs gap-1"
                  onClick={() => onToggleRead(announcement)}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {isRead ? "Mark Unread" : "Mark as Read"}
                </Button>
              )}
              {announcement.require_acknowledgment &&
                !announcement.is_acknowledged &&
                onAcknowledge && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={isBusy}
                    className="h-7 px-2.5 text-xs gap-1"
                    onClick={() => onAcknowledge(announcement)}
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Acknowledge
                  </Button>
                )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 px-2.5 text-xs gap-1"
                onClick={() => onView(announcement)}
              >
                <Eye className="h-3.5 w-3.5" />
                View Details
              </Button>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
