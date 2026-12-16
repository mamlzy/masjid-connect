import type { Db } from "./client.ts";
import {
  FASILITAS_CONTOH,
  FOTO_ARSIP_CONTOH,
  KAJIAN_CONTOH,
  PEMATERI_CONTOH,
  TEMPAT_CONTOH,
  TEMPAT_CONTOH_PETA,
} from "./contoh.ts";
import {
  archivePhotos,
  archivePhotoSyncs,
  exceptions,
  lectures,
  lectureSpeakers,
  places,
  speakers,
} from "./schema/index.ts";

/** Idempotent: menanam data contoh untuk pengembangan lokal. */
export async function seedContoh(db: Db, sekarang = new Date()) {
  await db
    .insert(places)
    .values([{ ...TEMPAT_CONTOH, facilities: [...FASILITAS_CONTOH] }, ...TEMPAT_CONTOH_PETA])
    .onConflictDoNothing();
  await db
    .insert(archivePhotos)
    .values(FOTO_ARSIP_CONTOH.map((f, position) => ({ ...f, placeId: TEMPAT_CONTOH.id, position })))
    .onConflictDoNothing();
  await db
    .insert(archivePhotoSyncs)
    .values({
      placeId: TEMPAT_CONTOH.id,
      commonsRef: TEMPAT_CONTOH.commonsRef,
      syncedAt: sekarang,
    })
    .onConflictDoNothing();
  await db
    .insert(speakers)
    .values(
      PEMATERI_CONTOH.map((p) => ({
        ...p,
        aliases: "aliases" in p ? [...p.aliases] : [],
        links: "links" in p ? [...p.links] : [],
      })),
    )
    .onConflictDoNothing();
  await db
    .insert(lectures)
    .values(
      KAJIAN_CONTOH.map((k) => ({
        id: k.id,
        placeId: k.placeId,
        kind: k.kind,
        pattern: k.pattern,
        timing: k.timing,
        title: k.title,
        topic: k.topic,
        audience: k.audience,
        livestreamUrl: k.livestreamUrl,
        notes: k.notes,
        status: k.status,
      })),
    )
    .onConflictDoNothing();
  await db
    .insert(lectureSpeakers)
    .values(
      KAJIAN_CONTOH.flatMap((k) =>
        k.speakerIds.map((speakerId, position) => ({ lectureId: k.id, speakerId, position })),
      ),
    )
    .onConflictDoNothing();

  // Perubahan contoh digeser ke pekan berjalan setiap kali seed jalan, agar libur dan
  // ganti Pemateri selalu terlihat di Detail Tempat.
  const pekan = pekanIniWib(sekarang);
  const [tafsir, muslimah] = KAJIAN_CONTOH as [
    (typeof KAJIAN_CONTOH)[number],
    (typeof KAJIAN_CONTOH)[number],
  ];
  const contoh = [
    {
      id: "9e4f0a2b-3c5d-4e6f-8a7b-000000000001",
      lectureId: tafsir.id,
      occurrenceDate: pekan.rabu,
      kind: "speaker_changed" as const,
      speakerIds: [PEMATERI_CONTOH[3].id],
      time: null,
      status: "proposed" as const,
    },
    {
      id: "9e4f0a2b-3c5d-4e6f-8a7b-000000000002",
      lectureId: muslimah.id,
      occurrenceDate: pekan.kamis,
      kind: "cancelled" as const,
      speakerIds: null,
      time: null,
      status: "verified" as const,
    },
  ];
  for (const p of contoh) {
    await db
      .insert(exceptions)
      .values(p)
      .onConflictDoUpdate({ target: exceptions.id, set: { occurrenceDate: p.occurrenceDate } });
  }
}

/** Tanggal Rabu dan Kamis pekan ini (Senin-Ahad) menurut WIB. */
function pekanIniWib(sekarang: Date) {
  const wib = new Date(sekarang.getTime() + 7 * 3_600_000);
  const senin = new Date(wib.getTime() - ((wib.getUTCDay() + 6) % 7) * 86_400_000);
  const tanggal = (n: number) =>
    new Date(senin.getTime() + n * 86_400_000).toISOString().slice(0, 10);
  return { rabu: tanggal(2), kamis: tanggal(3) };
}
