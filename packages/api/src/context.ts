import type { Db } from "@workspace/db";

/**
 * Everything a procedure may touch from the outside world. The API server builds
 * the real one per request; seam 1 tests build fakes (test/support/seam1.ts).
 * Procedures never read the system clock or env directly.
 */
export interface AppContext {
  db: Db;
  clock: Clock;
  /** Logged-in Pengguna, or null for an anonymous visitor. */
  pengguna: Pengguna | null;
  photoStorage: PhotoStorage;
  pushSender: PushSender;
}

export interface Clock {
  now(): Date;
}

export type Peran = "pengguna" | "admin";

/** The app's own view of a session, independent of the auth library. */
export interface Pengguna {
  id: string;
  email: string;
  namaTampilan: string | null;
  peran: Peran;
  /** Ditahan: may log in, but their contributions are hidden from the public. */
  ditahan: boolean;
  dibuatPada: Date;
}

/** Where Foto Jamaah files live (local disk in production, memory in tests). */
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
