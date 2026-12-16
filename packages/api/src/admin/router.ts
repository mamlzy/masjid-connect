import { ORPCError } from "@orpc/server";
import { lectures } from "@workspace/db";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import {
  abaikanLaporan,
  daftarLaporanFoto,
  hapusFotoDilaporkan,
  LaporanFotoSchema,
} from "../foto/laporan.ts";
import {
  daftarFotoPemateri,
  FotoPemateriMenungguSchema,
  putuskanFotoPemateri,
} from "../foto/pemateri.ts";
import { khususAdmin } from "../procedures.ts";
import { ANTREAN, JENIS_ANTREAN } from "./antrean.ts";
import { AkunDitahanSchema, daftarAkunDitahan, pertahankanAkun, pulihkanAkun } from "./ditahan.ts";
import { gabungPemateri } from "./gabung-pemateri.ts";
import { ItemAntreanSchema } from "./item.ts";

/** Batas item per jenis dalam satu daftar antrean. */
const BATAS_DAFTAR = 50;

const JenisAntreanSchema = z.enum(JENIS_ANTREAN);

/** Tab antrean: setiap jenis Usulan dengan jumlah yang menunggu keputusan. */
const ringkasan = khususAdmin
  .output(z.array(z.object({ jenis: JenisAntreanSchema, label: z.string(), jumlah: z.number() })))
  .handler(async ({ context }) =>
    Promise.all(
      JENIS_ANTREAN.map(async (jenis) => ({
        jenis,
        label: ANTREAN[jenis].label,
        jumlah: await ANTREAN[jenis].hitung(context.db),
      })),
    ),
  );

/** Usulan satu jenis yang menunggu keputusan, terlama dulu. */
const daftar = khususAdmin
  .input(z.object({ jenis: JenisAntreanSchema }))
  .output(z.array(ItemAntreanSchema))
  .handler(({ input, context }) => ANTREAN[input.jenis].daftar(context.db, BATAS_DAFTAR));

/** Setujui (→ Terverifikasi) atau tolak (→ Ditolak) satu Usulan secara langsung. */
const putuskan = khususAdmin
  .input(
    z.object({ jenis: JenisAntreanSchema, id: z.uuid(), keputusan: z.enum(["setujui", "tolak"]) }),
  )
  .output(z.object({ status: z.enum(["verified", "rejected"]) }))
  .handler(async ({ input, context }) => {
    await context.db.transaction((tx) =>
      ANTREAN[input.jenis].putuskan(tx, input.id, input.keputusan),
    );
    return { status: input.keputusan === "setujui" ? "verified" : "rejected" };
  });

/**
 * Tetapkan Kajian (Usulan atau Terverifikasi) menjadi Berhenti secara langsung. Kajian
 * Berhenti hilang dari peta dan semua daftar publik (KAJIAN_TAMPIL).
 */
const berhenti = khususAdmin
  .input(z.object({ id: z.uuid() }))
  .output(z.object({ status: z.literal("discontinued") }))
  .handler(async ({ input, context }) => {
    const [row] = await context.db
      .update(lectures)
      .set({ status: "discontinued" })
      .where(and(eq(lectures.id, input.id), inArray(lectures.status, ["proposed", "verified"])))
      .returning({ id: lectures.id });
    if (!row) throw new ORPCError("NOT_FOUND", { message: "Kajian tidak ditemukan" });
    return { status: "discontinued" as const };
  });

/** Akun Ditahan untuk ditinjau: yang belum ditinjau dulu. */
const daftarDitahan = khususAdmin
  .output(z.array(AkunDitahanSchema))
  .handler(({ context }) => daftarAkunDitahan(context.db));

const AkunInput = z.object({ penggunaId: z.string().min(1) });

/** Pulihkan akun Ditahan: Usulan dan Konfirmasinya tampil dan dihitung lagi. */
const pulihkan = khususAdmin
  .input(AkunInput)
  .output(z.object({ ditahan: z.literal(false) }))
  .handler(async ({ input, context }) => {
    await context.db.transaction((tx) => pulihkanAkun(tx, input.penggunaId));
    return { ditahan: false as const };
  });

/** Pertahankan status Ditahan setelah ditinjau. */
const pertahankan = khususAdmin
  .input(AkunInput)
  .output(z.object({ ditahan: z.literal(true) }))
  .handler(async ({ input, context }) => {
    await context.db.transaction((tx) => pertahankanAkun(tx, input.penggunaId));
    return { ditahan: true as const };
  });

/** Foto Jamaah yang dilaporkan dan belum ditinjau. */
const daftarLaporan = khususAdmin
  .output(z.array(LaporanFotoSchema))
  .handler(({ context }) => daftarLaporanFoto(context.db, context.photoStorage, BATAS_DAFTAR));

const FotoInput = z.object({ fotoId: z.uuid() });

/** Hapus foto yang dilaporkan. Pengunggah yang fotonya sering dihapus menjadi Ditahan. */
const hapusFoto = khususAdmin
  .input(FotoInput)
  .output(z.object({ status: z.literal("removed") }))
  .handler(async ({ input, context }) => {
    const { kunci } = await context.db.transaction((tx) =>
      hapusFotoDilaporkan(tx, input.fotoId, context.clock.now()),
    );
    await context.photoStorage.delete(kunci);
    return { status: "removed" as const };
  });

/** Abaikan Laporan sebuah foto: foto tetap tampil. */
const abaikanFoto = khususAdmin
  .input(FotoInput)
  .output(z.object({ status: z.literal("visible") }))
  .handler(async ({ input, context }) => {
    await context.db.transaction((tx) => abaikanLaporan(tx, input.fotoId, context.clock.now()));
    return { status: "visible" as const };
  });

/** Foto Pemateri usulan Pengguna yang menunggu persetujuan, terlama dulu. */
const daftarFotoPemateriMenunggu = khususAdmin
  .output(z.array(FotoPemateriMenungguSchema))
  .handler(({ context }) => daftarFotoPemateri(context.db, context.photoStorage, BATAS_DAFTAR));

/** Setujui (langsung tampil di profil Pemateri) atau tolak foto Pemateri. */
const putuskanFoto = khususAdmin
  .input(z.object({ id: z.uuid(), keputusan: z.enum(["setujui", "tolak"]) }))
  .output(z.object({ status: z.enum(["approved", "rejected"]) }))
  .handler(async ({ input, context }) => {
    const { buang } = await context.db.transaction((tx) =>
      putuskanFotoPemateri(tx, input.id, input.keputusan, context.clock.now()),
    );
    if (buang) await context.photoStorage.delete(buang);
    return { status: input.keputusan === "setujui" ? "approved" : "rejected" };
  });

/**
 * Gabungkan Pemateri dobel (misal "UAH" ke "Adi Hidayat"): Kajian, alias, dan pengikut
 * pindah ke tujuan, dan sumber tidak tampil lagi.
 */
const gabung = khususAdmin
  .input(z.object({ sumberId: z.uuid(), tujuanId: z.uuid() }))
  .output(z.object({ id: z.uuid() }))
  .handler(async ({ input, context }) => {
    const { buang } = await context.db.transaction((tx) =>
      gabungPemateri(tx, input.sumberId, input.tujuanId, context.clock.now()),
    );
    for (const kunci of buang) await context.photoStorage.delete(kunci);
    return { id: input.tujuanId };
  });

export const adminRouter = {
  antrean: { ringkasan, daftar, putuskan },
  kajian: { berhenti },
  pemateri: { gabung },
  ditahan: { daftar: daftarDitahan, pulihkan, pertahankan },
  laporan: { daftar: daftarLaporan, hapus: hapusFoto, abaikan: abaikanFoto },
  fotoPemateri: { daftar: daftarFotoPemateriMenunggu, putuskan: putuskanFoto },
};
