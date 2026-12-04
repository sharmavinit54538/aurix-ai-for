export type AnnouncementPriority = "LOW" | "MEDIUM" | "HIGH" | "URGENT";

export type AnnouncementStatus =
  | "DRAFT"
  | "SCHEDULED"
  | "PUBLISHED"
  | "EXPIRED"
  | "ARCHIVED";

export type AnnouncementVisibility =
  | "ALL_EMPLOYEES"
  | "DEPARTMENT"
  | "BRANCH"
  | "LOCATION"
  | "DESIGNATION"
  | "ROLE"
  | "TEAM"
  | "CUSTOM"
  | "MULTI";

export type AnnouncementPermissionCode =
  | "announcements.read"
  | "announcements.create"
  | "announcements.update"
  | "announcements.publish"
  | "announcements.schedule"
  | "announcements.archive"
  | "announcements.restore"
  | "announcements.delete"
  | "announcements.pin"
  | "announcements.acknowledge"
  | "announcements.analytics.read"
  | "announcements.categories.manage";

export const ANNOUNCEMENT_MANAGEMENT_PERMISSIONS: readonly AnnouncementPermissionCode[] = [
  "announcements.create",
  "announcements.update",
  "announcements.publish",
  "announcements.schedule",
  "announcements.archive",
  "announcements.restore",
  "announcements.delete",
  "announcements.pin",
  "announcements.analytics.read",
  "announcements.categories.manage",
];

export interface AnnouncementPermissionsInfo {
  permissions: string[];
  is_org_admin: boolean;
  team_scoped: boolean;
  raw_role: string;
  operational_role: string;
  employee_id?: string | null;
  department?: string | null;
  branch?: string | null;
}

export interface AnnouncementPublisherInfo {
  id?: string | null;
  name: string;
  designation?: string | null;
  profile_photo_url?: string | null;
}

export interface AnnouncementAttachment {
  id: string;
  announcement_id: string;
  original_filename: string;
  mime_type: string;
  file_size: number;
  scan_status: string;
  download_url?: string | null;
  uploaded_by?: string | null;
  created_at: string;
}

export interface AnnouncementCategory {
  id: string;
  company_id: string;
  name: string;
  slug: string;
  description?: string | null;
  color?: string | null;
  is_system: boolean;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface Announcement {
  id: string;
  company_id?: string | null;
  title: string;
  description: string;
  plain_description?: string | null;
  summary?: string | null;
  category: string;
  category_id?: string | null;
  priority: AnnouncementPriority | string;
  department?: string | null;
  branch?: string | null;
  visibility: AnnouncementVisibility | string;
  target_role?: string | null;
  target_designation?: string | null;
  target_employee_ids?: string[] | null;
  target_departments?: string[] | null;
  target_branches?: string[] | null;
  target_designations?: string[] | null;
  target_roles?: string[] | null;
  target_teams?: string[] | null;
  target_locations?: string[] | null;
  audience_groups?: Record<string, unknown> | Record<string, unknown>[] | null;
  publish_date: string;
  publish_at?: string | null;
  expiry_date?: string | null;
  expires_at?: string | null;
  published_at?: string | null;
  is_pinned: boolean;
  pinned_at?: string | null;
  status: AnnouncementStatus | string;
  require_acknowledgment: boolean;
  send_in_app_notification: boolean;
  notification_dispatched_at?: string | null;
  version: number;
  created_by: string;
  scheduled_by?: string | null;
  published_by?: string | null;
  archived_at?: string | null;
  archived_by?: string | null;
  created_at: string;
  updated_at?: string | null;
  organization_timezone: string;
  author_name?: string | null;
  publisher?: AnnouncementPublisherInfo | null;
  is_read?: boolean | null;
  read_at?: string | null;
  is_acknowledged: boolean;
  acknowledged_at?: string | null;
  pending_acknowledgment: boolean;
  attachments: AnnouncementAttachment[];
  read_count: number;
  acknowledged_count: number;
  eligible_count: number;
}

export interface AnnouncementListParams {
  manage_mode?: boolean;
  active?: boolean;
  status?: string;
  include_archived?: boolean;
  category?: string;
  priority?: string;
  department?: string;
  branch?: string;
  creator_id?: string;
  date_from?: string;
  date_to?: string;
  is_pinned?: boolean;
  search?: string;
  is_read?: boolean;
  read_status?: "read" | "unread";
  pending_acknowledgment?: boolean;
  sort_by?: string;
  sort_order?: "asc" | "desc";
  page?: number;
  limit?: number;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  total_pages: number;
  has_next: boolean;
  has_prev: boolean;
}

export interface PaginatedAnnouncementsResponse {
  items: Announcement[];
  pagination: PaginationMeta;
  unread_count: number;
  pending_acknowledgment_count: number;
  organization_timezone: string;
}

export interface AnnouncementStats {
  total_count: number;
  published_count: number;
  scheduled_count: number;
  draft_count: number;
  expired_count: number;
  archived_count: number;
  pinned_count: number;
  urgent_count: number;
  unread_count: number;
  pending_acknowledgments_count: number;
  require_acknowledgment_count: number;
}

export interface AnnouncementCreateInput {
  title: string;
  description: string;
  summary?: string | null;
  category: string;
  category_id?: string | null;
  priority: AnnouncementPriority | string;
  visibility: AnnouncementVisibility | string;
  department?: string | null;
  branch?: string | null;
  target_role?: string | null;
  target_designation?: string | null;
  target_employee_ids?: string[] | null;
  target_departments?: string[] | null;
  target_branches?: string[] | null;
  target_designations?: string[] | null;
  target_roles?: string[] | null;
  target_teams?: string[] | null;
  target_locations?: string[] | null;
  audience_groups?: Record<string, unknown> | Record<string, unknown>[] | null;
  publish_date?: string | null;
  publish_at?: string | null;
  expiry_date?: string | null;
  expires_at?: string | null;
  is_pinned?: boolean;
  status?: AnnouncementStatus | string;
  require_acknowledgment?: boolean;
  send_in_app_notification?: boolean;
}

export type AnnouncementUpdateInput = Partial<AnnouncementCreateInput>;

export interface AudiencePreviewRequest {
  visibility: AnnouncementVisibility | string;
  department?: string | null;
  branch?: string | null;
  target_role?: string | null;
  target_designation?: string | null;
  target_employee_ids?: string[] | null;
  target_departments?: string[] | null;
  target_branches?: string[] | null;
  target_designations?: string[] | null;
  target_roles?: string[] | null;
  target_teams?: string[] | null;
  target_locations?: string[] | null;
  audience_groups?: Record<string, unknown> | Record<string, unknown>[] | null;
}

export interface AudiencePreviewResponse {
  eligible_count: number;
  sample_employees: Array<{
    id: string;
    employee_code?: string | null;
    name: string;
    department?: string | null;
    branch?: string | null;
    designation?: string | null;
  }>;
  team_scoped: boolean;
}

export interface AnnouncementEngagementEmployeeRow {
  employee_id?: string | null;
  user_id?: string | null;
  employee_code?: string | null;
  full_name: string;
  department?: string | null;
  branch?: string | null;
  designation?: string | null;
  is_read: boolean;
  read_at?: string | null;
  is_acknowledged: boolean;
  acknowledged_at?: string | null;
  acknowledgment_note?: string | null;
}

export interface AnnouncementEngagementReport {
  announcement_id: string;
  version: number;
  require_acknowledgment: boolean;
  eligible_count: number;
  read_count: number;
  unread_count: number;
  read_percentage: number;
  acknowledged_count: number;
  pending_acknowledgment_count: number;
  acknowledgment_percentage: number;
  recipients: AnnouncementEngagementEmployeeRow[];
}

export interface AnnouncementAuditLogEntry {
  id: string;
  announcement_id: string;
  actor_user_id?: string | null;
  actor_name?: string | null;
  action: string;
  previous_status?: string | null;
  updated_status?: string | null;
  changed_fields?: Record<string, unknown> | null;
  request_id?: string | null;
  created_at: string;
}

export interface AnnouncementDashboardView {
  pinned_announcements: Announcement[];
  recent_announcements: Announcement[];
  unread_announcements_count: number;
  pending_acknowledgments_count: number;
  organization_timezone: string;
}

export function hasAnnouncementPermission(
  permissions: readonly string[] | undefined | null,
  permission: AnnouncementPermissionCode | string,
): boolean {
  if (!permissions || permissions.length === 0) return false;
  return permissions.includes(permission) || permissions.includes("announcements.*");
}

export function hasAnyAnnouncementManagePermission(
  permissions: readonly string[] | undefined | null,
): boolean {
  if (!permissions || permissions.length === 0) return false;
  if (permissions.includes("announcements.*")) return true;
  return ANNOUNCEMENT_MANAGEMENT_PERMISSIONS.some((p) => permissions.includes(p));
}
