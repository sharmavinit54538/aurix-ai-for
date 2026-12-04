import type { RootState } from "@/redux/store";
import type { SidebarNavItem, SidebarNavSection } from "./sidebarTypes";
import { isSuperAdmin, normalizeRole } from "@/lib/roles";

const DEFAULT_PERMISSIONS: string[] = ["*"];
const EMPTY_SECTIONS: Record<string, boolean> = {};

export const selectUserPermissions = (state: RootState) =>
  state.sidebar?.userPermissions ?? DEFAULT_PERMISSIONS;

export const selectUserRole = (state: RootState) =>
  state.sidebar?.userRole ?? null;

export const selectSidebarOpen = (state: RootState) =>
  state.sidebar?.sidebarOpen ?? true;

export const selectExpandedSections = (state: RootState) =>
  state.sidebar?.expandedSections ?? EMPTY_SECTIONS;

function normalizeNavRole(raw?: string | null): string | null {
  if (!raw || typeof raw !== "string") return null;
  return normalizeRole(raw) ?? raw.toLowerCase().trim();
}

export const hasRoleAccess = (roles?: string[], userRole?: string | null) => {
  if (!roles || roles.length === 0) return true;
  const normalizedUserRole = normalizeNavRole(userRole);
  if (!normalizedUserRole) return false;
  const normalizedAllowed = roles
    .map((r) => normalizeNavRole(r))
    .filter((r): r is string => Boolean(r));
  return normalizedAllowed.includes(normalizedUserRole);
};

export const hasPermission = (perm: string, userPermissions: string[] = []) => {
  if (userPermissions.length === 0 || userPermissions.includes("*")) return true;
  return userPermissions.includes(perm);
};

function isRestrictedSuperAdminAttendanceItem(item: SidebarNavItem): boolean {
  const paths: string[] = [];
  if ("to" in item && item.to) paths.push(item.to);
  if ("href" in item && item.href) paths.push(item.href);
  if ("basePath" in item && item.basePath) paths.push(item.basePath);
  if ("matchPrefixes" in item && Array.isArray(item.matchPrefixes)) {
    paths.push(...item.matchPrefixes);
  }
  if (
    paths.some(
      (p) =>
        p === "/dashboard/attendance" ||
        p.startsWith("/dashboard/attendance/") ||
        p === "/dashboard/manager/attendance" ||
        p.startsWith("/dashboard/manager/attendance-")
    )
  ) {
    return true;
  }

  const perms = [
    ...(item.permission ? [item.permission] : []),
    ...(Array.isArray(item.permissions) ? item.permissions : []),
  ];
  return perms.some((perm) => perm.toLowerCase().includes("attendance"));
}

export const filterNavTree = (
  sections: SidebarNavSection[],
  userRole?: string | null,
  _userPermissions: string[] = []
) => {
  const superAdmin = isSuperAdmin(userRole);

  return sections
    .map((section) => {
      if (!hasRoleAccess(section.roles, userRole)) return null;

      const filteredItems = section.items
        .map((item) => {
          if (superAdmin && isRestrictedSuperAdminAttendanceItem(item)) {
            return null;
          }
          if ("children" in item) {
            const filteredChildren = item.children.filter((child) => {
              if (superAdmin && isRestrictedSuperAdminAttendanceItem(child)) {
                return false;
              }
              return hasRoleAccess(child.roles, userRole);
            });
            if (filteredChildren.length === 0) return null;
            return { ...item, children: filteredChildren };
          } else {
            if (!hasRoleAccess(item.roles, userRole)) return null;
            return item;
          }
        })
        .filter(Boolean) as unknown[];

      if (filteredItems.length === 0) return null;
      return { ...section, items: filteredItems };
    })
    .filter(Boolean) as SidebarNavSection[];
};
