import type {
  Clock,
  Pengguna,
  PhotoStorage,
  PushMessage,
  PushResult,
  PushSender,
  PushTarget,
} from "../../src/context.ts";

export const DEFAULT_NOW = "2026-12-15T19:00:00+07:00";

/** A clock that only moves when the test says so. */
export class FakeClock implements Clock {
  #now: Date;
  constructor(initial: Date | string = DEFAULT_NOW) {
    this.#now = new Date(initial);
  }
  now(): Date {
    return new Date(this.#now);
  }
  set(to: Date | string): void {
    this.#now = new Date(to);
  }
  advance(ms: number): void {
    this.#now = new Date(this.#now.getTime() + ms);
  }
}

export class FakePhotoStorage implements PhotoStorage {
  readonly files = new Map<string, { body: Uint8Array; contentType: string }>();
  async put(key: string, body: Uint8Array, contentType: string) {
    this.files.set(key, { body, contentType });
  }
  async delete(key: string) {
    this.files.delete(key);
  }
  publicUrl(key: string) {
    return `https://foto.test/${key}`;
  }
}

/** Records every push. Mark an endpoint expired to simulate a dead subscription. */
export class FakePushSender implements PushSender {
  readonly vapidPublicKey = "kunci-publik-test";
  readonly sent: { target: PushTarget; message: PushMessage }[] = [];
  readonly expiredEndpoints = new Set<string>();
  async send(target: PushTarget, message: PushMessage): Promise<PushResult> {
    if (this.expiredEndpoints.has(target.endpoint)) return { ok: false, expired: true };
    this.sent.push({ target, message });
    return { ok: true };
  }
}

let seq = 0;

/** A Pengguna session. Defaults: plain Pengguna, account a year old, not Ditahan. */
export function fakePengguna(overrides: Partial<Pengguna> = {}): Pengguna {
  seq += 1;
  return {
    id: `pengguna-${seq}`,
    email: `pengguna${seq}@contoh.test`,
    namaTampilan: `Pengguna ${seq}`,
    peran: "pengguna",
    ditahan: false,
    dibuatPada: new Date("2025-12-15T00:00:00+07:00"),
    ...overrides,
  };
}

export const fakeAdmin = (overrides: Partial<Pengguna> = {}) =>
  fakePengguna({ peran: "admin", ...overrides });
