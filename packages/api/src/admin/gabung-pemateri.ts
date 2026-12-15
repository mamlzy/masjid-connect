import { ORPCError } from "@orpc/server";
import {
  fotoPemateri,
  ikutiPemateri,
  kajianPemateri,
  pemateri,
  perubahan,
  type Tx,
} from "@workspace/db";
import { and, arrayContains, eq, isNull, sql } from "drizzle-orm";

/** Gabungkan daftar teks tanpa duplikat (abaikan huruf besar/kecil), urutan pertama menang. */
function gabungUnik(daftar: string[], kecuali: string[] = []): string[] {
  const sudah = new Set(kecuali.map((x) => x.toLowerCase()));
  const hasil: string[] = [];
  for (const x of daftar) {
    const kunci = x.toLowerCase();
    if (sudah.has(kunci)) continue;
    sudah.add(kunci);
    hasil.push(x);
  }
  return hasil;
}

async function kunciPemateri(tx: Tx, id: string, peran: "sumber" | "tujuan") {
  const [row] = await tx
    .select()
    .from(pemateri)
    .where(and(eq(pemateri.id, id), isNull(pemateri.digabungKe)))
    .for("update");
  if (!row || (peran === "tujuan" && row.status === "ditolak")) {
    throw new ORPCError("NOT_FOUND", { message: `Pemateri ${peran} tidak ditemukan` });
  }
  return row;
}

/**
 * Gabungkan Pemateri dobel: Kajian (termasuk Perubahan ganti Pemateri), alias, link,
 * pengikut, dan foto pindah ke tujuan. Nama sumber menjadi alias tujuan, jadi pencarian
 * dengan nama lama tetap menemukannya. Sumber ditandai `digabungKe` dan tidak tampil lagi.
 */
export async function gabungPemateri(
  tx: Tx,
  sumberId: string,
  tujuanId: string,
  sekarang: Date,
): Promise<{ buang: string[] }> {
  if (sumberId === tujuanId) {
    throw new ORPCError("BAD_REQUEST", { message: "Pilih dua Pemateri yang berbeda" });
  }
  // Kunci dengan urutan id yang tetap supaya dua penggabungan bersamaan tidak deadlock.
  const [pertama, kedua] = [sumberId, tujuanId].toSorted();
  const terkunci = new Map<string, typeof pemateri.$inferSelect>();
  for (const id of [pertama!, kedua!]) {
    terkunci.set(id, await kunciPemateri(tx, id, id === sumberId ? "sumber" : "tujuan"));
  }
  const sumber = terkunci.get(sumberId)!;
  const tujuan = terkunci.get(tujuanId)!;

  // Kajian: Kajian yang sudah diisi keduanya cukup sekali.
  await tx.execute(sql`
    INSERT INTO ${kajianPemateri} (kajian_id, pemateri_id, urutan)
    SELECT kajian_id, ${tujuanId}, urutan FROM ${kajianPemateri} WHERE pemateri_id = ${sumberId}
    ON CONFLICT DO NOTHING`);
  await tx.delete(kajianPemateri).where(eq(kajianPemateri.pemateriId, sumberId));

  const gantiPemateri = await tx
    .select({ id: perubahan.id, pemateri: perubahan.pemateri })
    .from(perubahan)
    .where(arrayContains(perubahan.pemateri, [sumberId]));
  for (const p of gantiPemateri) {
    const baru = [...new Set(p.pemateri!.map((id) => (id === sumberId ? tujuanId : id)))];
    await tx.update(perubahan).set({ pemateri: baru }).where(eq(perubahan.id, p.id));
  }

  await tx.execute(sql`
    INSERT INTO ${ikutiPemateri} (pengguna_id, pemateri_id, dibuat_pada)
    SELECT pengguna_id, ${tujuanId}, dibuat_pada FROM ${ikutiPemateri} WHERE pemateri_id = ${sumberId}
    ON CONFLICT DO NOTHING`);
  await tx.delete(ikutiPemateri).where(eq(ikutiPemateri.pemateriId, sumberId));

  // Satu foto menunggu per Pengguna per Pemateri: bila pengunggah yang sama juga punya foto
  // menunggu di tujuan, foto di sumber ditolak (berkasnya dibuang pemanggil setelah commit).
  const dobelMenunggu = await tx
    .update(fotoPemateri)
    .set({ status: "ditolak", diputuskanPada: sekarang })
    .where(
      and(
        eq(fotoPemateri.pemateriId, sumberId),
        eq(fotoPemateri.status, "menunggu"),
        sql`EXISTS (SELECT 1 FROM ${fotoPemateri} AS lain
          WHERE lain.pemateri_id = ${tujuanId} AND lain.status = 'menunggu'
            AND lain.pengunggah_id = ${fotoPemateri.pengunggahId})`,
      ),
    )
    .returning({ kunci: fotoPemateri.kunci });
  await tx
    .update(fotoPemateri)
    .set({ pemateriId: tujuanId })
    .where(eq(fotoPemateri.pemateriId, sumberId));

  await tx
    .update(pemateri)
    .set({
      alias: gabungUnik([...tujuan.alias, sumber.nama, ...sumber.alias], [tujuan.nama]),
      link: gabungUnik([...tujuan.link, ...sumber.link]),
      // Sumber Terverifikasi berarti salah satu Kajian-nya Terverifikasi, kini milik tujuan.
      status: sumber.status === "terverifikasi" ? "terverifikasi" : tujuan.status,
    })
    .where(eq(pemateri.id, tujuanId));
  await tx.update(pemateri).set({ digabungKe: tujuanId }).where(eq(pemateri.id, sumberId));
  // Yang dulu digabung ke sumber langsung menunjuk tujuan (tanpa rantai).
  await tx.update(pemateri).set({ digabungKe: tujuanId }).where(eq(pemateri.digabungKe, sumberId));
  return { buang: dobelMenunggu.map((f) => f.kunci) };
}
