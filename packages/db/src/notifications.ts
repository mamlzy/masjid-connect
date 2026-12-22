/**
 * Push notification kinds, in priority order (first is most important) for when the daily
 * limit is reached. Constants only (no imports) so web can use them.
 */
export const NOTIFICATION_KINDS = [
  "exception",
  "schedule_change",
  "reminder",
  "verified",
  "new_lecture",
] as const;

export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];
