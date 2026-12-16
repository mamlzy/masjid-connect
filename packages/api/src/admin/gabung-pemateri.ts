import { ORPCError } from "@orpc/server";
import {
  speakerPhotos,
  speakerFollows,
  lectureSpeakers,
  speakers,
  exceptions,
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
    .from(speakers)
    .where(and(eq(speakers.id, id), isNull(speakers.mergedIntoId)))
    .for("update");
  if (!row || (peran === "tujuan" && row.status === "rejected")) {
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
  const terkunci = new Map<string, typeof speakers.$inferSelect>();
  for (const id of [pertama!, kedua!]) {
    terkunci.set(id, await kunciPemateri(tx, id, id === sumberId ? "sumber" : "tujuan"));
  }
  const sumber = terkunci.get(sumberId)!;
  const tujuan = terkunci.get(tujuanId)!;

  // Kajian: Kajian yang sudah diisi keduanya cukup sekali.
  await tx.execute(sql`
    INSERT INTO ${lectureSpeakers} (lecture_id, speaker_id, position)
    SELECT lecture_id, ${tujuanId}, position FROM ${lectureSpeakers} WHERE speaker_id = ${sumberId}
    ON CONFLICT DO NOTHING`);
  await tx.delete(lectureSpeakers).where(eq(lectureSpeakers.speakerId, sumberId));

  const gantiPemateri = await tx
    .select({ id: exceptions.id, pemateri: exceptions.speakerIds })
    .from(exceptions)
    .where(arrayContains(exceptions.speakerIds, [sumberId]));
  for (const p of gantiPemateri) {
    const baru = [...new Set(p.pemateri!.map((id) => (id === sumberId ? tujuanId : id)))];
    await tx.update(exceptions).set({ speakerIds: baru }).where(eq(exceptions.id, p.id));
  }

  await tx.execute(sql`
    INSERT INTO ${speakerFollows} (user_id, speaker_id, created_at)
    SELECT user_id, ${tujuanId}, created_at FROM ${speakerFollows} WHERE speaker_id = ${sumberId}
    ON CONFLICT DO NOTHING`);
  await tx.delete(speakerFollows).where(eq(speakerFollows.speakerId, sumberId));

  // Satu foto menunggu per Pengguna per Pemateri: bila pengunggah yang sama juga punya foto
  // menunggu di tujuan, foto di sumber ditolak (berkasnya dibuang pemanggil setelah commit).
  const dobelMenunggu = await tx
    .update(speakerPhotos)
    .set({ status: "rejected", decidedAt: sekarang })
    .where(
      and(
        eq(speakerPhotos.speakerId, sumberId),
        eq(speakerPhotos.status, "pending"),
        sql`EXISTS (SELECT 1 FROM ${speakerPhotos} AS lain
          WHERE lain.speaker_id = ${tujuanId} AND lain.status = 'pending'
            AND lain.uploader_id = ${speakerPhotos.uploaderId})`,
      ),
    )
    .returning({ kunci: speakerPhotos.storageKey });
  await tx
    .update(speakerPhotos)
    .set({ speakerId: tujuanId })
    .where(eq(speakerPhotos.speakerId, sumberId));

  await tx
    .update(speakers)
    .set({
      aliases: gabungUnik([...tujuan.aliases, sumber.name, ...sumber.aliases], [tujuan.name]),
      links: gabungUnik([...tujuan.links, ...sumber.links]),
      // Sumber Terverifikasi berarti salah satu Kajian-nya Terverifikasi, kini milik tujuan.
      status: sumber.status === "verified" ? "verified" : tujuan.status,
    })
    .where(eq(speakers.id, tujuanId));
  await tx.update(speakers).set({ mergedIntoId: tujuanId }).where(eq(speakers.id, sumberId));
  // Yang dulu digabung ke sumber langsung menunjuk tujuan (tanpa rantai).
  await tx
    .update(speakers)
    .set({ mergedIntoId: tujuanId })
    .where(eq(speakers.mergedIntoId, sumberId));
  return { buang: dobelMenunggu.map((f) => f.kunci) };
}
