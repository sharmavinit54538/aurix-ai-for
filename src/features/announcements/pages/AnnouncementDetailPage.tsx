import { useEffect, useState } from "react";
import { Link, useParams } from "@tanstack/react-router";
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  ExternalLink,
  History,
  Paperclip,
  Pin,
  ShieldAlert,
  ShieldCheck,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/aurix/DashboardShell";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  useAcknowledgeAnnouncement,
  useAnnouncementAuditLogs,
  useAnnouncementDetail,
  useAnnouncementEngagement,
  useAnnouncementPermissions,
  useAuthSession,
  useMarkAnnouncementRead,
  useMarkAnnouncementUnread,
} from "@/features/announcements/hooks/useAnnouncements";
import { hasAnnouncementPermission } from "@/features/announcements/types";
import {
  formatAnnouncementDateTime,
  formatFileSize,
  getPublisherDisplayName,
} from "@/features/announcements/utils/formatting";
import { isSuperAdmin } from "@/lib/roles";
import announcementsApi, { parseAnnouncementApiError } from "@/services/announcementsApi";
import { SanitizedRichText } from "../components/SanitizedRichText";

export default function AnnouncementDetailPage() {
  const params = useParams({ strict: false }) as { id?: string };
  const id = params.id ?? "";
  const { authReady, user } = useAuthSession();
  const isPlatformAdmin = isSuperAdmin(user?.role);

  const [ackNote, setAckNote] = useState("");
  const [markedInitialRead, setMarkedInitialRead] = useState(false);

  const permissionsQuery = useAnnouncementPermissions({ enabled: authReady && !isPlatformAdmin });
  const canViewAnalytics = hasAnnouncementPermission(
    permissionsQuery.data?.permissions,
    "announcements.analytics.read",
  );

  const detailQuery = useAnnouncementDetail(id, {
    markRead: false,
    enabled: authReady && !isPlatformAdmin && Boolean(id),
  });
  const engagementQuery = useAnnouncementEngagement(id, {
    enabled: authReady && !isPlatformAdmin && canViewAnalytics && Boolean(id),
  });
  const auditLogsQuery = useAnnouncementAuditLogs(id, {
    enabled: authReady && !isPlatformAdmin && canViewAnalytics && Boolean(id),
  });

  const markReadMutation = useMarkAnnouncementRead();
  const markUnreadMutation = useMarkAnnouncementUnread();
  const ackMutation = useAcknowledgeAnnouncement();

  // Persist read receipt cleanly when an authorized user views a published announcement
  useEffect(() => {
    const ann = detailQuery.data;
    if (
      !markedInitialRead &&
      ann &&
      String(ann.status).toUpperCase() === "PUBLISHED" &&
      ann.is_read === false &&
      !markReadMutation.isPending
    ) {
      setMarkedInitialRead(true);
      void markReadMutation.mutateAsync(ann.id).catch(() => {});
    }
  }, [detailQuery.data, markedInitialRead, markReadMutation]);

  if (authReady && isPlatformAdmin) {
    return (
      <Card className="max-w-lg mx-auto mt-12 border-destructive/30">
        <CardContent className="p-6 text-center space-y-3">
          <ShieldAlert className="mx-auto h-10 w-10 text-destructive" />
          <h2 className="text-lg font-semibold">Access Restricted</h2>
          <p className="text-sm text-muted-foreground">
            Super Admin does not have access to tenant announcements.
          </p>
          <Button asChild>
            <Link to="/dashboard/super-admin">Back to Super Admin</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (detailQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-72 w-full rounded-lg" />
      </div>
    );
  }

  if (detailQuery.isError || !detailQuery.data) {
    return (
      <Card className="max-w-lg mx-auto mt-12 border-destructive/30">
        <CardContent className="p-6 text-center space-y-3">
          <ShieldAlert className="mx-auto h-10 w-10 text-destructive" />
          <h2 className="text-lg font-semibold">Announcement Unavailable</h2>
          <p className="text-sm text-muted-foreground">
            {parseAnnouncementApiError(
              detailQuery.error,
              "You do not have permission to view this announcement or it has been removed.",
            ).message}
          </p>
          <Button asChild variant="outline">
            <Link to="/dashboard/announcements">Back to Announcements</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const ann = detailQuery.data;
  const publisherName = getPublisherDisplayName(ann);
  const initials = publisherName
    .split(" ")
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();
  const publishedText = formatAnnouncementDateTime(
    ann.published_at || ann.publish_at || ann.publish_date,
    ann.organization_timezone,
  );
  const expiresText =
    ann.expires_at || ann.expiry_date
      ? formatAnnouncementDateTime(ann.expires_at || ann.expiry_date, ann.organization_timezone)
      : null;

  const handleToggleRead = async () => {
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

  const handleAcknowledge = async () => {
    try {
      await ackMutation.mutateAsync({ id: ann.id, note: ackNote.trim() || undefined });
      toast.success("Acknowledgment recorded.");
      setAckNote("");
    } catch (err) {
      toast.error(parseAnnouncementApiError(err, "Could not acknowledge announcement.").message);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <PageHeader
        title={ann.title}
        description={`Category: ${ann.category} • Priority: ${ann.priority} • Timezone: ${ann.organization_timezone}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link to="/dashboard/announcements">
                <ArrowLeft className="mr-1.5 h-4 w-4" /> Back
              </Link>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={markReadMutation.isPending || markUnreadMutation.isPending}
              onClick={() => void handleToggleRead()}
              className="gap-1.5"
            >
              <CheckCircle2 className="h-4 w-4" />
              {ann.is_read ? "Mark as Unread" : "Mark as Read"}
            </Button>
          </div>
        }
      />

      <Card className="border-border/60">
        <CardContent className="p-6 space-y-5">
          {/* Publisher & Metadata Header */}
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-border/60">
            <div className="flex items-center gap-3">
              <Avatar className="h-10 w-10">
                {ann.publisher?.profile_photo_url && (
                  <AvatarImage src={ann.publisher.profile_photo_url} alt={publisherName} />
                )}
                <AvatarFallback>{initials || "HR"}</AvatarFallback>
              </Avatar>
              <div>
                <p className="text-sm font-semibold">{publisherName}</p>
                <p className="text-xs text-muted-foreground">
                  {ann.publisher?.designation || "Authorized Publisher"} • Published {publishedText}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {ann.is_pinned && (
                <Badge className="bg-amber-500/15 text-amber-700 border-amber-500/30 gap-1" variant="outline">
                  <Pin className="h-3 w-3" /> Pinned
                </Badge>
              )}
              <Badge variant="outline">{ann.status}</Badge>
              {expiresText && <Badge variant="secondary">Expires {expiresText}</Badge>}
            </div>
          </div>

          {/* Sanitized Rich-Text Body */}
          <SanitizedRichText html={ann.description} className="text-foreground" />

          {/* Attachments */}
          {ann.attachments && ann.attachments.length > 0 && (
            <div className="pt-4 border-t border-border/60 space-y-2.5">
              <h3 className="text-sm font-semibold flex items-center gap-1.5">
                <Paperclip className="h-4 w-4" /> Attachments ({ann.attachments.length})
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {ann.attachments.map((att) => {
                  const canPreviewInline =
                    att.mime_type.startsWith("image/") || att.mime_type === "application/pdf";
                  return (
                    <div
                      key={att.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-muted/20 p-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-medium truncate">{att.original_filename}</p>
                        <p className="text-muted-foreground">{formatFileSize(att.file_size)}</p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {canPreviewInline && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs gap-1"
                            onClick={() =>
                              void announcementsApi.downloadAttachment(
                                ann.id,
                                att.id,
                                att.original_filename,
                                true,
                              )
                            }
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            Preview
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 px-2 text-xs gap-1"
                          onClick={() =>
                            void announcementsApi.downloadAttachment(
                              ann.id,
                              att.id,
                              att.original_filename,
                              false,
                            )
                          }
                        >
                          <Download className="h-3.5 w-3.5" />
                          Download
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Mandatory Acknowledgment Card */}
          {ann.require_acknowledgment && (
            <div
              className={`rounded-lg border p-4 space-y-3 ${
                ann.is_acknowledged
                  ? "border-emerald-500/40 bg-emerald-500/5"
                  : "border-rose-500/40 bg-rose-500/5"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold text-sm">
                  <ShieldCheck
                    className={`h-4 w-4 ${ann.is_acknowledged ? "text-emerald-600" : "text-rose-600"}`}
                  />
                  {ann.is_acknowledged
                    ? "You have acknowledged this announcement"
                    : "Mandatory Acknowledgment Required"}
                </div>
                {ann.acknowledged_at && (
                  <span className="text-xs text-muted-foreground">
                    Acknowledged at{" "}
                    {formatAnnouncementDateTime(ann.acknowledged_at, ann.organization_timezone)}
                  </span>
                )}
              </div>

              {!ann.is_acknowledged && String(ann.status).toUpperCase() === "PUBLISHED" && (
                <div className="space-y-2.5">
                  <Textarea
                    value={ackNote}
                    onChange={(e) => setAckNote(e.target.value)}
                    placeholder="Optional confirmation note..."
                    rows={2}
                    disabled={ackMutation.isPending}
                  />
                  <Button
                    type="button"
                    disabled={ackMutation.isPending}
                    onClick={() => void handleAcknowledge()}
                    className="gap-1.5"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    I Acknowledge Reading & Understanding This Notice
                  </Button>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* HR / Manager Analytics & Immutable Audit Trail */}
      {canViewAnalytics && (
        <Tabs defaultValue="engagement">
          <TabsList>
            <TabsTrigger value="engagement" className="gap-1.5">
              <Users className="h-3.5 w-3.5" />
              Engagement Report
            </TabsTrigger>
            <TabsTrigger value="audit" className="gap-1.5">
              <History className="h-3.5 w-3.5" />
              Audit Logs
            </TabsTrigger>
          </TabsList>

          <TabsContent value="engagement">
            <Card className="border-border/60">
              <CardHeader>
                <CardTitle className="text-base">Recipient Read & Acknowledgment Breakdown</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {engagementQuery.data ? (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div className="rounded border p-2.5">
                        Eligible: <strong className="text-sm">{engagementQuery.data.eligible_count}</strong>
                      </div>
                      <div className="rounded border p-2.5">
                        Reads:{" "}
                        <strong className="text-sm">
                          {engagementQuery.data.read_count} ({engagementQuery.data.read_percentage}%)
                        </strong>
                      </div>
                      <div className="rounded border p-2.5">
                        Acknowledged:{" "}
                        <strong className="text-sm">{engagementQuery.data.acknowledged_count}</strong>
                      </div>
                      <div className="rounded border p-2.5">
                        Pending Ack:{" "}
                        <strong className="text-sm">
                          {engagementQuery.data.pending_acknowledgment_count}
                        </strong>
                      </div>
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-muted-foreground">Loading engagement report...</p>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="audit">
            <Card className="border-border/60">
              <CardContent className="p-4 space-y-2 text-xs">
                {(auditLogsQuery.data ?? []).map((log) => (
                  <div key={log.id} className="flex items-center justify-between border-b pb-2 last:border-0">
                    <div>
                      <span className="font-semibold">{log.action}</span>
                      {log.previous_status && log.updated_status && (
                        <span className="text-muted-foreground">
                          {" "}
                          ({log.previous_status} → {log.updated_status})
                        </span>
                      )}
                      <span className="text-muted-foreground">
                        {" "}
                        by {log.actor_name || "System"}
                      </span>
                    </div>
                    <span className="text-muted-foreground">
                      {formatAnnouncementDateTime(log.created_at, ann.organization_timezone)}
                    </span>
                  </div>
                ))}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
