import { susunKajianku } from "@workspace/jadwal";
import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";
import { tanamKajian, tanamPemateri, tanamPerubahan, tanamTempat } from "./support/tanam.ts";

// Jam test default: Selasa 2026-12-15 19:00 WIB, pekan Senin 14 s.d. Ahad 20 Des.

describe("kajianku.offline: data untuk menyusun Kajianku di klien saat offline", () => {
  const t = useSeam1();

  async function tanamContoh() {
    const istiqlal = await tanamTempat(t.db, { nama: "Istiqlal" });
    const cutMeutia = await tanamTempat(t.db, {
      nama: "Cut Meutia",
      lokasi: { x: 106.8335, y: -6.1867 },
    });
    const fauzan = await tanamPemateri(t.db, { nama: "Ahmad Fauzan" });
    const rizal = await tanamPemateri(t.db, { nama: "Rizal Maulana" });
    const subuh = await tanamKajian(t.db, {
      tempatId: istiqlal.id,
      judul: "Riyadhus Shalihin",
      pola: { jenis: "mingguan", hari: ["selasa", "jumat"] },
      waktu: { jenis: "bada", sholat: "subuh" },
      pemateri: [rizal.id],
    });
    const tafsir = await tanamKajian(t.db, {
      tempatId: istiqlal.id,
      judul: "Tafsir Juz 'Amma",
      pola: { jenis: "mingguan", hari: ["kamis"] },
      waktu: { jenis: "jam", jam: "19:30" },
    });
    await tanamKajian(t.db, {
      tempatId: cutMeutia.id,
      judul: "Sirah Nabawiyah",
      pola: { jenis: "bulanan", hari: "rabu", pekanKe: [3, 4] },
      waktu: { jenis: "bada", sholat: "maghrib" },
      pemateri: [fauzan.id],
    });
    const kahfi = await tanamKajian(t.db, {
      tempatId: cutMeutia.id,
      judul: "Tadabbur Al-Kahfi",
      pola: { jenis: "mingguan", hari: ["sabtu"] },
      waktu: { jenis: "jam", jam: "09:00" },
      pemateri: [rizal.id],
    });
    await tanamPerubahan(t.db, { kajianId: tafsir.id, tanggal: "2026-12-17", jenis: "libur" });
    await tanamPerubahan(t.db, {
      kajianId: tafsir.id,
      tanggal: "2026-12-24",
      jenis: "ganti_jam",
      jam: "20:00",
      status: "terverifikasi",
    });
    await tanamPerubahan(t.db, {
      kajianId: kahfi.id,
      tanggal: "2026-12-26",
      jenis: "ganti_pemateri",
      pemateri: [fauzan.id],
    });
    await tanamPerubahan(t.db, {
      kajianId: kahfi.id,
      tanggal: "2026-12-19",
      jenis: "libur",
      status: "ditolak",
    });
    return { istiqlal, fauzan, subuh };
  }

  it("disusun ulang dengan modul jadwal, hasilnya sama dengan kajianku.pekan", async () => {
    const { istiqlal, fauzan, subuh } = await tanamContoh();
    const aisyah = t.pengguna();
    await aisyah.ikuti.tambah({ jenis: "tempat", id: istiqlal.id });
    await aisyah.ikuti.tambah({ jenis: "pemateri", id: fauzan.id });
    await aisyah.kehadiran.catat({ kajianId: subuh.id, tanggal: "2026-12-15" });

    const data = await aisyah.kajianku.offline();

    for (const tanggal of [undefined, "2026-12-22", "2026-12-29", "2027-01-05"]) {
      expect(susunKajianku(data, { sekarang: t.clock.now(), tanggal })).toEqual(
        await aisyah.kajianku.pekan(tanggal ? { tanggal } : {}),
      );
    }
  });

  it("memuat empat pekan mulai Senin pekan ini, milik Pengguna itu saja", async () => {
    const { istiqlal, subuh } = await tanamContoh();
    const aisyah = t.pengguna();
    await aisyah.ikuti.tambah({ jenis: "tempat", id: istiqlal.id });
    const lain = t.pengguna();
    await lain.kehadiran.catat({ kajianId: subuh.id, tanggal: "2026-12-15" });

    const data = await aisyah.kajianku.offline();

    expect(data.penggunaId).toBe((await aisyah.profil.saya())!.id);
    expect(data.rentang).toEqual({ dari: "2026-12-14", sampai: "2027-01-10" });
    expect(data.dibuatPada).toBe("2026-12-15T12:00:00.000Z");
    expect(data.tempatDiikuti).toEqual([istiqlal.id]);
    expect(data.pemateriDiikuti).toEqual([]);
    expect(data.hadir).toEqual([]);
    expect(data.kajian.map((k) => k.kajian.judul).toSorted()).toEqual([
      "Riyadhus Shalihin",
      "Tafsir Juz 'Amma",
    ]);
  });

  it("butuh login", async () => {
    await expect(t.anonim().kajianku.offline()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});
