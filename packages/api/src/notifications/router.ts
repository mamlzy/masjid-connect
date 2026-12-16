import { pushSubscriptions, users, type Db } from "@workspace/db";
import { NOTIFICATION_KINDS, type NotificationKind } from "@workspace/db/notifications";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";

import type { AppContext } from "../context.ts";
import { requireLogin } from "../procedures.ts";

const EndpointSchema = z.url().max(2048);

export const NotificationStatusSchema = z.object({
  /** Kunci publik VAPID untuk `pushManager.subscribe`; null bila server belum mengaturnya. */
  publicKey: z.string().nullable(),
  /** Perangkat dengan `endpoint` yang ditanyakan sudah berlangganan atas nama Pengguna ini. */
  thisDevice: z.boolean(),
  /** Nyala/mati per jenis; defaultnya semua nyala. */
  preferences: z.object(
    Object.fromEntries(NOTIFICATION_KINDS.map((j) => [j, z.boolean()])) as Record<
      NotificationKind,
      z.ZodBoolean
    >,
  ),
});

type NotificationStatus = z.infer<typeof NotificationStatusSchema>;

async function readStatus(
  context: AppContext & { user: { id: string } },
  endpoint: string | undefined,
): Promise<NotificationStatus> {
  const { db, user: me } = context;
  const [row] = await db
    .select({ muted: users.mutedNotificationKinds })
    .from(users)
    .where(eq(users.id, me.id));
  const muted = new Set(row?.muted ?? []);
  return {
    publicKey: context.pushSender.vapidPublicKey,
    thisDevice: endpoint ? await registered(db, me.id, endpoint) : false,
    preferences: Object.fromEntries(
      NOTIFICATION_KINDS.map((j) => [j, !muted.has(j)]),
    ) as NotificationStatus["preferences"],
  };
}

async function registered(db: Db, userId: string, endpoint: string) {
  const [row] = await db
    .select({ endpoint: pushSubscriptions.endpoint })
    .from(pushSubscriptions)
    .where(and(eq(pushSubscriptions.endpoint, endpoint), eq(pushSubscriptions.userId, userId)));
  return Boolean(row);
}

/** Status notifikasi Pengguna; `endpoint` = langganan push perangkat ini, bila ada. */
const status = requireLogin
  .input(z.object({ endpoint: EndpointSchema.optional() }))
  .output(NotificationStatusSchema)
  .handler(({ input, context }) => readStatus(context, input.endpoint));

/**
 * Simpan langganan push perangkat ini (hasil `PushSubscription.toJSON()`). Satu baris per
 * perangkat; perangkat yang dipakai akun lain berpindah ke Pengguna ini.
 */
const subscription = requireLogin
  .input(
    z.object({
      endpoint: EndpointSchema,
      keys: z.object({ p256dh: z.string().min(1).max(256), auth: z.string().min(1).max(256) }),
    }),
  )
  .output(NotificationStatusSchema)
  .handler(async ({ input, context }) => {
    const value = {
      userId: context.user.id,
      p256dh: input.keys.p256dh,
      auth: input.keys.auth,
    };
    await context.db
      .insert(pushSubscriptions)
      .values({ endpoint: input.endpoint, ...value, createdAt: context.clock.now() })
      .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: value });
    return readStatus(context, input.endpoint);
  });

/** Hentikan langganan push perangkat ini. */
const discontinue = requireLogin
  .input(z.object({ endpoint: EndpointSchema }))
  .output(NotificationStatusSchema)
  .handler(async ({ input, context }) => {
    await context.db
      .delete(pushSubscriptions)
      .where(
        and(
          eq(pushSubscriptions.endpoint, input.endpoint),
          eq(pushSubscriptions.userId, context.user.id),
        ),
      );
    return readStatus(context, input.endpoint);
  });

/** Nyalakan atau matikan satu jenis notifikasi. */
const updatePreferences = requireLogin
  .input(
    z.object({
      kind: z.enum(NOTIFICATION_KINDS),
      on: z.boolean(),
      endpoint: EndpointSchema.optional(),
    }),
  )
  .output(NotificationStatusSchema)
  .handler(async ({ input, context }) => {
    const without = sql`array_remove(${users.mutedNotificationKinds}, ${input.kind})`;
    await context.db
      .update(users)
      .set({
        mutedNotificationKinds: input.on ? without : sql`array_append(${without}, ${input.kind})`,
      })
      .where(eq(users.id, context.user.id));
    return readStatus(context, input.endpoint);
  });

export const notificationRouter = { status, subscription, discontinue, updatePreferences };
