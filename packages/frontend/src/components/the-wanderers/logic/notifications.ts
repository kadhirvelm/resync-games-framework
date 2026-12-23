import type { DiscoveryToast, ToastTarget } from "./gameplayTypes";

/** Maximum number of past notifications retained in the bell history drawer. */
export const MAX_NOTIFICATION_HISTORY = 40;

/** Maximum number of compact live toasts stacked in the top-right corner. */
export const MAX_VISIBLE_TOASTS = 3;

/** Default lifetime (ms) for a live top-right toast card before auto-dismiss. */
export const LIVE_TOAST_DURATION_MS = 4500;

/** Persistent entry stored in the notification history log. */
export interface NotificationRecord {
  accentColor: string;
  body: string;
  createdAt: number;
  id: string;
  read: boolean;
  signature: string;
  target?: ToastTarget;
  title: string;
}

/**
 * Produces a stable signature for a `DiscoveryToast` so identical HUD ticks
 * do not record duplicate notification entries.
 * @param toast - Incoming discovery toast from gameplay state
 * @returns Deduplication signature string
 */
export function buildToastSignature(toast: DiscoveryToast): string {
  return `${toast.id ?? ""}|${toast.title}|${toast.body}`;
}

/**
 * Prepends a new notification record to the history list, skipping consecutive
 * duplicate signatures and trimming to `maxEntries`.
 * @param history - Existing notification records (newest first)
 * @param toast - Newly emitted discovery toast
 * @param now - Current epoch timestamp in milliseconds
 * @param uid - Unique entry identifier
 * @param maxEntries - Maximum retained records
 * @returns Updated history and the newly created record (or null if skipped)
 */
export function appendNotification(
  history: readonly NotificationRecord[],
  toast: DiscoveryToast,
  now: number,
  uid: string,
  maxEntries = MAX_NOTIFICATION_HISTORY,
): {
  history: NotificationRecord[];
  record: NotificationRecord | null;
} {
  const signature = buildToastSignature(toast);
  if (history[0]?.signature === signature) {
    return { history: [...history], record: null };
  }
  const record: NotificationRecord = {
    accentColor: toast.accentColor,
    body: toast.body,
    createdAt: now,
    id: uid,
    read: false,
    signature,
    target: toast.target,
    title: toast.title,
  };
  return {
    history: [record, ...history].slice(0, maxEntries),
    record,
  };
}

/**
 * Adds a notification to the live top-right toast stack, keeping at most
 * `maxVisible` cards (newest on top).
 * @param active - Currently visible live toast records
 * @param record - Newly created notification record
 * @param maxVisible - Maximum simultaneous stacked toasts
 * @returns Updated active toast list
 */
export function pushActiveNotification(
  active: readonly NotificationRecord[],
  record: NotificationRecord,
  maxVisible = MAX_VISIBLE_TOASTS,
): NotificationRecord[] {
  const filtered = active.filter((entry) => entry.id !== record.id);
  return [record, ...filtered].slice(0, maxVisible);
}

/**
 * Marks all entries in the notification history as read.
 * @param history - Existing notification history
 * @returns Updated history with `read: true` on every entry
 */
export function markAllNotificationsRead(
  history: readonly NotificationRecord[],
): NotificationRecord[] {
  let changed = false;
  const next = history.map((entry) => {
    if (entry.read) return entry;
    changed = true;
    return { ...entry, read: true };
  });
  return changed ? next : [...history];
}

/**
 * Counts how many notifications in history are still unread.
 * @param history - Notification history list
 * @returns Unread notification count
 */
export function countUnreadNotifications(
  history: readonly NotificationRecord[],
): number {
  let count = 0;
  for (const entry of history) {
    if (!entry.read) count += 1;
  }
  return count;
}

/**
 * Formats a concise human-readable relative age label for a notification entry.
 * @param createdAt - Entry creation timestamp in milliseconds
 * @param now - Current timestamp in milliseconds
 * @returns Compact age string (e.g. `"Just now"`, `"18s ago"`, `"3m ago"`)
 */
export function formatNotificationAge(createdAt: number, now: number): string {
  const elapsedSeconds = Math.max(0, Math.floor((now - createdAt) / 1000));
  if (elapsedSeconds < 5) return "Just now";
  if (elapsedSeconds < 60) return `${elapsedSeconds}s ago`;
  const minutes = Math.floor(elapsedSeconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ago`;
}

/**
 * Returns a short destination badge label for a clickable notification target.
 * @param target - Optional Journal navigation target
 * @returns Concise tab label or null when non-interactive
 */
export function getNotificationTargetLabel(
  target?: ToastTarget,
): string | null {
  if (!target) return null;
  return target.page;
}
