import type { Colleague, Message, PresenceStatus } from "../types";

const GROUP_TIME_WINDOW_MS = 5 * 60 * 1000;

export function isSameCalendarDay(isoA: string, isoB: string): boolean {
  const dateA = new Date(isoA);
  const dateB = new Date(isoB);
  if (Number.isNaN(dateA.getTime()) || Number.isNaN(dateB.getTime())) {
    return false;
  }
  return (
    dateA.getFullYear() === dateB.getFullYear() &&
    dateA.getMonth() === dateB.getMonth() &&
    dateA.getDate() === dateB.getDate()
  );
}

export function formatDateSeparator(iso: string, now = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";

  if (isSameCalendarDay(date.toISOString(), now.toISOString())) {
    return "Today";
  }

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (isSameCalendarDay(date.toISOString(), yesterday.toISOString())) {
    return "Yesterday";
  }

  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
  });
}

export function shouldGroupWithPrevious(
  prev: Message | undefined,
  curr: Message,
  maxGapMs = GROUP_TIME_WINDOW_MS
): boolean {
  if (!prev) return false;
  if (!prev.senderId || prev.senderId !== curr.senderId) return false;
  if (!isSameCalendarDay(prev.createdAt, curr.createdAt)) return false;

  const prevMs = new Date(prev.createdAt).getTime();
  const currMs = new Date(curr.createdAt).getTime();
  if (Number.isNaN(prevMs) || Number.isNaN(currMs)) return false;

  const diff = currMs - prevMs;
  return diff >= 0 && diff <= maxGapMs;
}

export function getPresenceDotClass(status?: PresenceStatus): string {
  switch (status) {
    case "online":
      return "bg-emerald-500";
    case "away":
      return "bg-amber-500";
    case "offline":
      return "bg-neutral-400";
    default:
      return "";
  }
}

export function getPresenceLabel(status?: PresenceStatus): string {
  switch (status) {
    case "online":
      return "Online";
    case "away":
      return "Away";
    case "offline":
      return "Offline";
    default:
      return "";
  }
}

export function getParticipantDisplayName(participant?: Colleague | null): string {
  if (!participant) return "Direct Message";
  return participant.name || participant.email || "Unnamed user";
}

export function getParticipantRoleText(participant?: Colleague | null): string {
  if (!participant) return "";
  if (participant.designation && participant.department) {
    return `${participant.designation} · ${participant.department}`;
  }
  return participant.designation || participant.department || participant.email || "";
}
