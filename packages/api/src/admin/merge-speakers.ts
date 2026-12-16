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
function mergeUnique(list: string[], except: string[] = []): string[] {
  const seen = new Set(except.map((x) => x.toLowerCase()));
  const result: string[] = [];
  for (const x of list) {
    const key = x.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(x);
  }
  return result;
}

async function speakerKey(tx: Tx, id: string, role: "source" | "target") {
  const [row] = await tx
    .select()
    .from(speakers)
    .where(and(eq(speakers.id, id), isNull(speakers.mergedIntoId)))
    .for("update");
  if (!row || (role === "target" && row.status === "rejected")) {
    throw new ORPCError("NOT_FOUND", {
      message: `Pemateri ${role === "source" ? "sumber" : "tujuan"} tidak ditemukan`,
    });
  }
  return row;
}

/**
 * Gabungkan Pemateri dobel: Kajian (termasuk Perubahan ganti Pemateri), alias, link,
 * pengikut, dan foto pindah ke tujuan. Nama sumber menjadi alias tujuan, jadi pencarian
 * dengan nama lama tetap menemukannya. Sumber ditandai `digabungKe` dan tidak tampil lagi.
 */
export async function mergeSpeakers(
  tx: Tx,
  sourceId: string,
  targetId: string,
  now: Date,
): Promise<{ drop: string[] }> {
  if (sourceId === targetId) {
    throw new ORPCError("BAD_REQUEST", { message: "Pilih dua Pemateri yang berbeda" });
  }
  // Kunci dengan urutan id yang tetap supaya dua penggabungan bersamaan tidak deadlock.
  const [first, second] = [sourceId, targetId].toSorted();
  const locked = new Map<string, typeof speakers.$inferSelect>();
  for (const id of [first!, second!]) {
    locked.set(id, await speakerKey(tx, id, id === sourceId ? "source" : "target"));
  }
  const source = locked.get(sourceId)!;
  const target = locked.get(targetId)!;

  // Kajian: Kajian yang sudah diisi keduanya cukup sekali.
  await tx.execute(sql`
    INSERT INTO ${lectureSpeakers} (lecture_id, speaker_id, position)
    SELECT lecture_id, ${targetId}, position FROM ${lectureSpeakers} WHERE speaker_id = ${sourceId}
    ON CONFLICT DO NOTHING`);
  await tx.delete(lectureSpeakers).where(eq(lectureSpeakers.speakerId, sourceId));

  const speakerChanged = await tx
    .select({ id: exceptions.id, speakers: exceptions.speakerIds })
    .from(exceptions)
    .where(arrayContains(exceptions.speakerIds, [sourceId]));
  for (const p of speakerChanged) {
    const merged = [...new Set(p.speakers!.map((id) => (id === sourceId ? targetId : id)))];
    await tx.update(exceptions).set({ speakerIds: merged }).where(eq(exceptions.id, p.id));
  }

  await tx.execute(sql`
    INSERT INTO ${speakerFollows} (user_id, speaker_id, created_at)
    SELECT user_id, ${targetId}, created_at FROM ${speakerFollows} WHERE speaker_id = ${sourceId}
    ON CONFLICT DO NOTHING`);
  await tx.delete(speakerFollows).where(eq(speakerFollows.speakerId, sourceId));

  // Satu foto menunggu per Pengguna per Pemateri: bila pengunggah yang sama juga punya foto
  // menunggu di tujuan, foto di sumber ditolak (berkasnya dibuang pemanggil setelah commit).
  const duplicatePending = await tx
    .update(speakerPhotos)
    .set({ status: "rejected", decidedAt: now })
    .where(
      and(
        eq(speakerPhotos.speakerId, sourceId),
        eq(speakerPhotos.status, "pending"),
        sql`EXISTS (SELECT 1 FROM ${speakerPhotos} AS other
          WHERE other.speaker_id = ${targetId} AND other.status = 'pending'
            AND other.uploader_id = ${speakerPhotos.uploaderId})`,
      ),
    )
    .returning({ key: speakerPhotos.storageKey });
  await tx
    .update(speakerPhotos)
    .set({ speakerId: targetId })
    .where(eq(speakerPhotos.speakerId, sourceId));

  await tx
    .update(speakers)
    .set({
      aliases: mergeUnique([...target.aliases, source.name, ...source.aliases], [target.name]),
      links: mergeUnique([...target.links, ...source.links]),
      // Sumber Terverifikasi berarti salah satu Kajian-nya Terverifikasi, kini milik tujuan.
      status: source.status === "verified" ? "verified" : target.status,
    })
    .where(eq(speakers.id, targetId));
  await tx.update(speakers).set({ mergedIntoId: targetId }).where(eq(speakers.id, sourceId));
  // Yang dulu digabung ke sumber langsung menunjuk tujuan (tanpa rantai).
  await tx
    .update(speakers)
    .set({ mergedIntoId: targetId })
    .where(eq(speakers.mergedIntoId, sourceId));
  return { drop: duplicatePending.map((f) => f.key) };
}
