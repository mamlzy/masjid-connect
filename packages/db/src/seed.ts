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
  fotoArsip,
  kajian,
  kajianPemateri,
  pemateri,
  perubahan,
  sinkronFotoArsip,
  tempat,
} from "./schema/index.ts";

/** Idempotent: menanam data contoh untuk pengembangan lokal. */
export async function seedContoh(db: Db, sekarang = new Date()) {
  await db
    .insert(tempat)
    .values([{ ...TEMPAT_CONTOH, fasilitas: [...FASILITAS_CONTOH] }, ...TEMPAT_CONTOH_PETA])
    .onConflictDoNothing();
  await db
    .insert(fotoArsip)
    .values(FOTO_ARSIP_CONTOH.map((f, urutan) => ({ ...f, tempatId: TEMPAT_CONTOH.id, urutan })))
    .onConflictDoNothing();
  await db
    .insert(sinkronFotoArsip)
    .values({
      tempatId: TEMPAT_CONTOH.id,
      referensi: TEMPAT_CONTOH.referensiCommons,
      disinkronPada: sekarang,
    })
    .onConflictDoNothing();
  await db
    .insert(pemateri)
    .values(
      PEMATERI_CONTOH.map((p) => ({
        ...p,
        alias: "alias" in p ? [...p.alias] : [],
        link: "link" in p ? [...p.link] : [],
      })),
    )
    .onConflictDoNothing();
  await db
    .insert(kajian)
    .values(
      KAJIAN_CONTOH.map((k) => ({
        id: k.id,
        tempatId: k.tempatId,
        jenis: k.jenis,
        pola: k.pola,
        waktu: k.waktu,
        judul: k.judul,
        tema: k.tema,
        audiens: k.audiens,
        linkLive: k.linkLive,
        catatan: k.catatan,
        status: k.status,
      })),
    )
    .onConflictDoNothing();
  await db
    .insert(kajianPemateri)
    .values(
      KAJIAN_CONTOH.flatMap((k) =>
        k.pemateri.map((pemateriId, urutan) => ({ kajianId: k.id, pemateriId, urutan })),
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
      kajianId: tafsir.id,
      tanggal: pekan.rabu,
      jenis: "ganti_pemateri" as const,
      pemateri: [PEMATERI_CONTOH[3].id],
      jam: null,
      status: "usulan" as const,
    },
    {
      id: "9e4f0a2b-3c5d-4e6f-8a7b-000000000002",
      kajianId: muslimah.id,
      tanggal: pekan.kamis,
      jenis: "libur" as const,
      pemateri: null,
      jam: null,
      status: "terverifikasi" as const,
    },
  ];
  for (const p of contoh) {
    await db
      .insert(perubahan)
      .values(p)
      .onConflictDoUpdate({ target: perubahan.id, set: { tanggal: p.tanggal } });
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
