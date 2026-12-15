import { kajian, kajianPemateri, pemateri, perubahan, tempat } from "@workspace/db";
import { hitungSesi, waktuLokalKeInstan } from "@workspace/jadwal";
import { and, eq, inArray, ne } from "drizzle-orm";

import { formatTanggalPanjang, namaPemateri } from "../bagikan/teks.ts";
import type { Tx } from "../konfirmasi/target.ts";
import { antrekan } from "../notifikasi/antrean.ts";
import { pengikutDari } from "../notifikasi/pengikut.ts";
import { bukanUsulanDitahan, KAJIAN_DAN_TEMPAT_TAMPIL, PEMATERI_TAMPIL } from "../tampil.ts";

/**
 * Peristiwa Perubahan yang perlu dikabarkan ke pengikut Kajian/Pemateri/Tempat-nya.
 * - `dicatat`: Pengguna baru mencatat Perubahan (langsung tampil sebagai info jamaah).
 * - `terverifikasi`: Perubahan menjadi Terverifikasi (lewat Konfirmasi atau Admin).
 */
export type PeristiwaPerubahan = { jenis: "dicatat" | "terverifikasi"; perubahanId: string };

const NAMA_JENIS = { libur: "Libur", ganti_pemateri: "Ganti Pemateri", ganti_jam: "Ganti jam" };

/**
 * Antrekan notifikasi Perubahan untuk pengikut Tempat, Pemateri tetap Kajian, dan Pemateri
 * pengganti; pencatatnya sendiri tidak. Dipanggil di dalam transaksi yang menyimpan
 * Perubahan; penjadwal mengirimnya setelah commit. Satu Perubahan dikabarkan sekali saja,
 * jadi saat menjadi Terverifikasi hanya yang belum menerimanya yang dikabari.
 */
export async function kabarkanPerubahan(tx: Tx, peristiwa: PeristiwaPerubahan): Promise<void> {
  const [baris] = await tx
    .select({
      perubahan,
      kajian: { judul: kajian.judul, pola: kajian.pola, waktu: kajian.waktu },
      tempat: { id: tempat.id, nama: tempat.nama, lokasi: tempat.lokasi, zona: tempat.zonaWaktu },
    })
    .from(perubahan)
    .innerJoin(kajian, eq(perubahan.kajianId, kajian.id))
    .innerJoin(tempat, eq(kajian.tempatId, tempat.id))
    .where(
      and(
        eq(perubahan.id, peristiwa.perubahanId),
        ne(perubahan.status, "ditolak"),
        bukanUsulanDitahan(perubahan),
        KAJIAN_DAN_TEMPAT_TAMPIL,
      ),
    );
  if (!baris) return;
  const { perubahan: p, kajian: k, tempat: t } = baris;

  const [sesi] = hitungSesi({
    kajian: { pola: k.pola, waktu: k.waktu, pemateri: [] },
    tempat: { lng: t.lokasi.x, lat: t.lokasi.y, zonaWaktu: t.zona },
    rentang: { dari: p.tanggal, sampai: p.tanggal },
  });
  if (!sesi) return;
  const jamSemula = `${sesi.perkiraan ? "~" : ""}${sesi.jamMulai} ${t.zona}`;

  const tetap = (
    await tx
      .select({ id: kajianPemateri.pemateriId })
      .from(kajianPemateri)
      .where(eq(kajianPemateri.kajianId, p.kajianId))
  ).map((r) => r.id);
  const pengganti = p.pemateri?.length
    ? await tx
        .select()
        .from(pemateri)
        .where(and(inArray(pemateri.id, p.pemateri), PEMATERI_TAMPIL))
    : [];

  const awal = `Sesi ${formatTanggalPanjang(p.tanggal)}`;
  let isi: string;
  let berlakuSampai = sesi.mulai;
  switch (p.jenis) {
    case "libur":
      isi = `${awal} (${jamSemula}) di ${t.nama} libur.`;
      break;
    case "ganti_pemateri": {
      const nama = (p.pemateri ?? []).flatMap((id) => {
        const x = pengganti.find((q) => q.id === id);
        return x ? [namaPemateri(x)] : [];
      });
      isi = `${awal} (${jamSemula}) di ${t.nama} diisi ${nama.join(", ")}.`;
      break;
    }
    case "ganti_jam": {
      isi = `${awal} di ${t.nama} pindah ke ${p.jam} ${t.zona} (semula ${jamSemula}).`;
      const baru = waktuLokalKeInstan(p.tanggal, p.jam!, t.zona);
      if (baru > berlakuSampai) berlakuSampai = baru;
      break;
    }
  }
  if (p.status === "usulan") isi += " Info jamaah, belum terverifikasi.";

  const penerima = await pengikutDari(tx, {
    tempat: [t.id],
    pemateri: [...tetap, ...pengganti.map((q) => q.id)],
  });
  await antrekan(
    tx,
    penerima
      .filter((id) => id !== p.pengusulId)
      .map((penggunaId) => ({
        penggunaId,
        jenis: "perubahan" as const,
        kunci: `perubahan:${p.id}`,
        judul: `${NAMA_JENIS[p.jenis]}: ${k.judul}`,
        isi,
        url: `/kajian/${p.kajianId}`,
        berlakuSampai,
      })),
  );
}
