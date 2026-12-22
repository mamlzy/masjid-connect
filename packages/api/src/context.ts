import type { Db } from "@workspace/db";

/**
 * Everything a procedure may touch from the outside world. The API server builds
 * the real one per request; seam 1 tests build fakes (test/support/seam1.ts).
 * Procedures never read the system clock or env directly.
 */
export interface AppContext {
  db: Db;
  clock: Clock;
  /** Logged-in User, or null for an anonymous visitor. */
  user: User | null;
  photoStorage: PhotoStorage;
  pushSender: PushSender;
}

export interface Clock {
  now(): Date;
}

export type Role = "user" | "admin";

/** The app's own view of a session, independent of the auth library. */
export interface User {
  id: string;
  email: string;
  displayName: string | null;
  role: Role;
  /** On Hold: may log in, but their contributions are hidden from the public. */
  onHold: boolean;
  createdAt: Date;
}

/** An Admin's entries need no quota and no second approval (docs/design-summary.md). */
export function isAdmin(user: Pick<User, "role">): boolean {
  return user.role === "admin";
}

/** Where Community Photo files live (local disk in production, memory in tests). */
export interface PhotoStorage {
  put(key: string, body: Uint8Array, contentType: string): Promise<void>;
  delete(key: string): Promise<void>;
  publicUrl(key: string): string;
}

export interface PushTarget {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export interface PushMessage {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

/** `expired` means the push service rejected the subscription for good. */
export type PushResult = { ok: true } | { ok: false; expired: boolean };

export interface PushSender {
  /** VAPID public key the browser subscribes with; null when push is not configured. */
  readonly vapidPublicKey: string | null;
  send(target: PushTarget, message: PushMessage): Promise<PushResult>;
}
