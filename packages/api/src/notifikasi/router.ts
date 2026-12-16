import { pushSubscriptions, users, type Db } from "@workspace/db";
import { JENIS_NOTIFIKASI, type JenisNotifikasi } from "@workspace/db/notifikasi";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";

import type { AppContext } from "../context.ts";
import { butuhLogin } from "../procedures.ts";

const EndpointSchema = z.url().max(2048);

export const StatusNotifikasiSchema = z.object({
  /** Kunci publik VAPID untuk `pushManager.subscribe`; null bila server belum mengaturnya. */
  kunciPublik: z.string().nullable(),
  /** Perangkat dengan `endpoint` yang ditanyakan sudah berlangganan atas nama Pengguna ini. */
  perangkatIni: z.boolean(),
  /** Nyala/mati per jenis; defaultnya semua nyala. */
  preferensi: z.object(
    Object.fromEntries(JENIS_NOTIFIKASI.map((j) => [j, z.boolean()])) as Record<
      JenisNotifikasi,
      z.ZodBoolean
    >,
  ),
});

type StatusNotifikasi = z.infer<typeof StatusNotifikasiSchema>;

async function bacaStatus(
  context: AppContext & { pengguna: { id: string } },
  endpoint: string | undefined,
): Promise<StatusNotifikasi> {
  const { db, pengguna: saya } = context;
  const [row] = await db
    .select({ mati: users.mutedNotificationKinds })
    .from(users)
    .where(eq(users.id, saya.id));
  const mati = new Set(row?.mati ?? []);
  return {
    kunciPublik: context.pushSender.vapidPublicKey,
    perangkatIni: endpoint ? await terdaftar(db, saya.id, endpoint) : false,
    preferensi: Object.fromEntries(
      JENIS_NOTIFIKASI.map((j) => [j, !mati.has(j)]),
    ) as StatusNotifikasi["preferensi"],
  };
}

async function terdaftar(db: Db, penggunaId: string, endpoint: string) {
  const [row] = await db
    .select({ endpoint: pushSubscriptions.endpoint })
    .from(pushSubscriptions)
    .where(and(eq(pushSubscriptions.endpoint, endpoint), eq(pushSubscriptions.userId, penggunaId)));
  return Boolean(row);
}

/** Status notifikasi Pengguna; `endpoint` = langganan push perangkat ini, bila ada. */
const status = butuhLogin
  .input(z.object({ endpoint: EndpointSchema.optional() }))
  .output(StatusNotifikasiSchema)
  .handler(({ input, context }) => bacaStatus(context, input.endpoint));

/**
 * Simpan langganan push perangkat ini (hasil `PushSubscription.toJSON()`). Satu baris per
 * perangkat; perangkat yang dipakai akun lain berpindah ke Pengguna ini.
 */
const langganan = butuhLogin
  .input(
    z.object({
      endpoint: EndpointSchema,
      keys: z.object({ p256dh: z.string().min(1).max(256), auth: z.string().min(1).max(256) }),
    }),
  )
  .output(StatusNotifikasiSchema)
  .handler(async ({ input, context }) => {
    const nilai = {
      userId: context.pengguna.id,
      p256dh: input.keys.p256dh,
      auth: input.keys.auth,
    };
    await context.db
      .insert(pushSubscriptions)
      .values({ endpoint: input.endpoint, ...nilai, createdAt: context.clock.now() })
      .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: nilai });
    return bacaStatus(context, input.endpoint);
  });

/** Hentikan langganan push perangkat ini. */
const berhenti = butuhLogin
  .input(z.object({ endpoint: EndpointSchema }))
  .output(StatusNotifikasiSchema)
  .handler(async ({ input, context }) => {
    await context.db
      .delete(pushSubscriptions)
      .where(
        and(
          eq(pushSubscriptions.endpoint, input.endpoint),
          eq(pushSubscriptions.userId, context.pengguna.id),
        ),
      );
    return bacaStatus(context, input.endpoint);
  });

/** Nyalakan atau matikan satu jenis notifikasi. */
const ubahPreferensi = butuhLogin
  .input(
    z.object({
      jenis: z.enum(JENIS_NOTIFIKASI),
      nyala: z.boolean(),
      endpoint: EndpointSchema.optional(),
    }),
  )
  .output(StatusNotifikasiSchema)
  .handler(async ({ input, context }) => {
    const tanpa = sql`array_remove(${users.mutedNotificationKinds}, ${input.jenis})`;
    await context.db
      .update(users)
      .set({
        mutedNotificationKinds: input.nyala ? tanpa : sql`array_append(${tanpa}, ${input.jenis})`,
      })
      .where(eq(users.id, context.pengguna.id));
    return bacaStatus(context, input.endpoint);
  });

export const notifikasiRouter = { status, langganan, berhenti, ubahPreferensi };
