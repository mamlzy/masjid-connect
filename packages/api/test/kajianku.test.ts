import type { InferRouterOutputs } from "@orpc/server";
import { describe, expect, it } from "vitest";

import type { AppRouter } from "../src/router.ts";
import { useSeam1 } from "./support/seam1.ts";
import { tanamKajian, tanamPemateri, tanamPerubahan, tanamTempat } from "./support/tanam.ts";

// Jam test default: Selasa 2026-12-15 19:00 WIB, pekan Senin 14 s.d. Ahad 20 Des.

type Pekan = InferRouterOutputs<AppRouter>["kajianku"]["pekan"];

/** Ringkasan timeline: tanggal -> [kelompok waktu, judul Kajian @ Tempat]. */
function ringkas(pekan: Pekan) {
  return Object.fromEntries(
    pekan.hari
      .filter((h) => h.kelompok.length)
      .map((h) => [
        h.tanggal,
        h.kelompok.flatMap((k) =>
          k.sesi.map((s) => [k.waktu, `${s.kajian.judul} @ ${s.tempat.nama}`]),
        ),
      ]),
  );
}

describe("kajianku.pekan: Sesi dari Pemateri dan Tempat yang diikuti", () => {
  const t = useSeam1();

  it("hanya berisi Sesi dari yang diikuti, per hari dan waktu sholat", async () => {
    const istiqlal = await tanamTempat(t.db, { nama: "Istiqlal" });
    const cutMeutia = await tanamTempat(t.db, { nama: "Cut Meutia" });
    const fauzan = await tanamPemateri(t.db, { nama: "Ahmad Fauzan" });
    const lain = await tanamPemateri(t.db, { nama: "Rizal Maulana" });

    // Di Tempat yang diikuti: semua Sesi-nya ikut.
    await tanamKajian(t.db, {
      tempatId: istiqlal.id,
      judul: "Riyadhus Shalihin",
      pola: { jenis: "mingguan", hari: ["selasa"] },
      waktu: { jenis: "bada", sholat: "subuh" },
      pemateri: [lain.id],
    });
    await tanamKajian(t.db, {
      tempatId: istiqlal.id,
      judul: "Tafsir Juz 'Amma",
      pola: { jenis: "mingguan", hari: ["selasa", "kamis"] },
      waktu: { jenis: "jam", jam: "19:30" },
    });
    // Pemateri yang diikuti di Tempat lain.
    await tanamKajian(t.db, {
      tempatId: cutMeutia.id,
      judul: "Sirah Nabawiyah",
      pola: { jenis: "mingguan", hari: ["rabu"] },
      waktu: { jenis: "bada", sholat: "maghrib" },
      pemateri: [fauzan.id],
    });
    // Tidak diikuti sama sekali.
    await tanamKajian(t.db, {
      tempatId: cutMeutia.id,
      judul: "Fiqih Muamalah",
      pola: { jenis: "mingguan", hari: ["rabu"] },
      waktu: { jenis: "bada", sholat: "ashar" },
      pemateri: [lain.id],
    });

    const aisyah = t.pengguna();
    await aisyah.ikuti.tambah({ jenis: "tempat", id: istiqlal.id });
    await aisyah.ikuti.tambah({ jenis: "pemateri", id: fauzan.id });

    const pekan = await aisyah.kajianku.pekan({});

    expect(pekan.hariIni).toBe("2026-12-15");
    expect(pekan.hari.map((h) => `${h.hari} ${h.tanggal}`)).toEqual([
      "senin 2026-12-14",
      "selasa 2026-12-15",
      "rabu 2026-12-16",
      "kamis 2026-12-17",
      "jumat 2026-12-18",
      "sabtu 2026-12-19",
      "ahad 2026-12-20",
    ]);
    expect(ringkas(pekan)).toEqual({
      "2026-12-15": [
        ["subuh", "Riyadhus Shalihin @ Istiqlal"],
        ["isya", "Tafsir Juz 'Amma @ Istiqlal"],
      ],
      "2026-12-16": [["maghrib", "Sirah Nabawiyah @ Cut Meutia"]],
      "2026-12-17": [["isya", "Tafsir Juz 'Amma @ Istiqlal"]],
    });
  });

  it("tanpa Ikuti apa pun, Kajianku kosong; Pengguna lain tidak memengaruhi", async () => {
    const istiqlal = await tanamTempat(t.db, { nama: "Istiqlal" });
    await tanamKajian(t.db, { tempatId: istiqlal.id });
    await t.pengguna().ikuti.tambah({ jenis: "tempat", id: istiqlal.id });

    const pekan = await t.pengguna().kajianku.pekan({});

    expect(ringkas(pekan)).toEqual({});
  });

  it("Sesi pengganti oleh Pemateri yang diikuti ikut muncul", async () => {
    const tempat = await tanamTempat(t.db, { nama: "Al-Azhar" });
    const fauzan = await tanamPemateri(t.db, { nama: "Ahmad Fauzan" });
    const lain = await tanamPemateri(t.db, { nama: "Rizal Maulana" });
    const kajian = await tanamKajian(t.db, {
      tempatId: tempat.id,
      judul: "Tadabbur Al-Kahfi",
      pola: { jenis: "mingguan", hari: ["jumat", "sabtu"] },
      waktu: { jenis: "jam", jam: "09:00" },
      pemateri: [lain.id],
    });
    await tanamPerubahan(t.db, {
      kajianId: kajian.id,
      tanggal: "2026-12-19",
      jenis: "ganti_pemateri",
      pemateri: [fauzan.id],
    });

    const aisyah = t.pengguna();
    await aisyah.ikuti.tambah({ jenis: "pemateri", id: fauzan.id });
    const pekan = await aisyah.kajianku.pekan({});

    expect(ringkas(pekan)).toEqual({
      "2026-12-19": [["pagi_siang", "Tadabbur Al-Kahfi @ Al-Azhar"]],
    });
  });

  it("pekan lain bisa diminta lewat tanggal", async () => {
    const istiqlal = await tanamTempat(t.db, { nama: "Istiqlal" });
    await tanamKajian(t.db, {
      tempatId: istiqlal.id,
      judul: "Tabligh Akbar",
      pola: { jenis: "sekali", tanggal: "2026-12-26" },
      waktu: { jenis: "jam", jam: "08:00" },
    });
    const aisyah = t.pengguna();
    await aisyah.ikuti.tambah({ jenis: "tempat", id: istiqlal.id });

    expect(ringkas(await aisyah.kajianku.pekan({}))).toEqual({});
    expect(ringkas(await aisyah.kajianku.pekan({ tanggal: "2026-12-22" }))).toEqual({
      "2026-12-26": [["pagi_siang", "Tabligh Akbar @ Istiqlal"]],
    });
  });

  it("butuh login", async () => {
    await expect(t.anonim().kajianku.pekan({})).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});
