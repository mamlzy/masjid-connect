import { langgananPush, notifikasi, pengguna } from "@workspace/db";
import { tanggalLokal, waktuLokalKeInstan } from "@workspace/jadwal";
import { and, asc, count, eq, gte, inArray } from "drizzle-orm";

import type { AppContext } from "../context.ts";

export type DepsNotifikasi = Pick<AppContext, "db" | "clock" | "pushSender">;

/** Paling banyak sekian notifikasi terkirim per Pengguna per hari (WIB). */
export const BATAS_NOTIFIKASI_HARIAN = 3;

/** Jenis berprioritas rendah: bersama-sama hanya boleh memakai sebagian jatah harian. */
const PRIORITAS_RENDAH = new Set(["terverifikasi", "kajian_baru"]);
/**
 * Jatah harian untuk prioritas rendah. Sisanya (2) dicadangkan untuk Perubahan dan
 * pengingat, supaya Kajian baru di pagi hari tidak membuat Perubahan sore hari dilewati.
 */
export const BATAS_PRIORITAS_RENDAH = 1;

/**
 * Kirim semua notifikasi yang mengantre. Per Pengguna, urut prioritas (urutan enum
 * `jenis_notifikasi`: Perubahan > pengingat > Usulan Terverifikasi > Kajian baru), lalu
 * waktu masuk antrean. Batas per hari (WIB): 3 notifikasi, dan dari jumlah itu Usulan
 * Terverifikasi dan Kajian baru bersama-sama paling banyak 1. Yang melewati batas
 * dilewati, tidak ditunda ke esok hari. Langganan yang ditolak layanan push dihapus.
 */
export async function kirimAntrean({ db, clock, pushSender }: DepsNotifikasi): Promise<void> {
  const antre = await db
    .select()
    .from(notifikasi)
    .where(eq(notifikasi.status, "antre"))
    .orderBy(asc(notifikasi.penggunaId), asc(notifikasi.jenis), asc(notifikasi.dibuatPada));
  if (!antre.length) return;

  const sekarang = clock.now();
  const awalHari = waktuLokalKeInstan(tanggalLokal(sekarang, "WIB"), "00:00", "WIB");
  const ids = [...new Set(antre.map((n) => n.penggunaId))];

  const sudah = new Map<string, number>();
  const sudahRendah = new Map<string, number>();
  for (const r of await db
    .select({ id: notifikasi.penggunaId, jenis: notifikasi.jenis, n: count() })
    .from(notifikasi)
    .where(
      and(
        inArray(notifikasi.penggunaId, ids),
        eq(notifikasi.status, "terkirim"),
        gte(notifikasi.diprosesPada, awalHari),
      ),
    )
    .groupBy(notifikasi.penggunaId, notifikasi.jenis)) {
    sudah.set(r.id, (sudah.get(r.id) ?? 0) + r.n);
    if (PRIORITAS_RENDAH.has(r.jenis)) sudahRendah.set(r.id, (sudahRendah.get(r.id) ?? 0) + r.n);
  }
  const mati = new Map(
    (
      await db
        .select({ id: pengguna.id, mati: pengguna.notifikasiMati })
        .from(pengguna)
        .where(inArray(pengguna.id, ids))
    ).map((p) => [p.id, new Set(p.mati)]),
  );
  const perangkat = new Map<string, (typeof langgananPush.$inferSelect)[]>();
  for (const l of await db
    .select()
    .from(langgananPush)
    .where(inArray(langgananPush.penggunaId, ids))) {
    perangkat.set(l.penggunaId, [...(perangkat.get(l.penggunaId) ?? []), l]);
  }

  for (const n of antre) {
    const jumlah = sudah.get(n.penggunaId) ?? 0;
    const rendah = PRIORITAS_RENDAH.has(n.jenis);
    const jumlahRendah = sudahRendah.get(n.penggunaId) ?? 0;
    const lewati =
      (n.berlakuSampai !== null && n.berlakuSampai <= sekarang) ||
      mati.get(n.penggunaId)?.has(n.jenis) !== false ||
      jumlah >= BATAS_NOTIFIKASI_HARIAN ||
      (rendah && jumlahRendah >= BATAS_PRIORITAS_RENDAH);

    let status: "terkirim" | "dilewati" | "gagal" = "dilewati";
    if (!lewati) {
      const target = perangkat.get(n.penggunaId) ?? [];
      const hasil = await Promise.all(
        target.map(async (l) => {
          const r = await pushSender.send(
            { endpoint: l.endpoint, keys: { p256dh: l.p256dh, auth: l.auth } },
            { title: n.judul, body: n.isi, url: n.url, tag: n.kunci },
          );
          if (!r.ok && r.expired) {
            await db.delete(langgananPush).where(eq(langgananPush.endpoint, l.endpoint));
            perangkat.set(
              n.penggunaId,
              (perangkat.get(n.penggunaId) ?? []).filter((x) => x.endpoint !== l.endpoint),
            );
          }
          return r.ok;
        }),
      );
      status = hasil.some(Boolean) ? "terkirim" : "gagal";
      if (status === "terkirim") {
        sudah.set(n.penggunaId, jumlah + 1);
        if (rendah) sudahRendah.set(n.penggunaId, jumlahRendah + 1);
      }
    }
    await db
      .update(notifikasi)
      .set({ status, diprosesPada: sekarang })
      .where(eq(notifikasi.id, n.id));
  }
}
