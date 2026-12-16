import { susunKajianku } from "@workspace/jadwal";
import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";
import { tanamKajian, tanamPemateri, tanamPerubahan, tanamTempat } from "./support/tanam.ts";

// Jam test default: Selasa 2026-12-15 19:00 WIB, pekan Senin 14 s.d. Ahad 20 Des.

describe("kajianku.offline: data untuk menyusun Kajianku di klien saat offline", () => {
  const t = useSeam1();

  async function tanamContoh() {
    const istiqlal = await tanamTempat(t.db, { name: "Istiqlal" });
    const cutMeutia = await tanamTempat(t.db, {
      name: "Cut Meutia",
      location: { x: 106.8335, y: -6.1867 },
    });
    const fauzan = await tanamPemateri(t.db, { name: "Ahmad Fauzan" });
    const rizal = await tanamPemateri(t.db, { name: "Rizal Maulana" });
    const subuh = await tanamKajian(t.db, {
      tempatId: istiqlal.id,
      title: "Riyadhus Shalihin",
      pattern: { kind: "weekly", days: ["tuesday", "friday"] },
      timing: { kind: "after_prayer", prayer: "fajr" },
      pemateri: [rizal.id],
    });
    const tafsir = await tanamKajian(t.db, {
      tempatId: istiqlal.id,
      title: "Tafsir Juz 'Amma",
      pattern: { kind: "weekly", days: ["thursday"] },
      timing: { kind: "fixed", time: "19:30" },
    });
    await tanamKajian(t.db, {
      tempatId: cutMeutia.id,
      title: "Sirah Nabawiyah",
      pattern: { kind: "monthly", day: "wednesday", weeksOfMonth: [3, 4] },
      timing: { kind: "after_prayer", prayer: "maghrib" },
      pemateri: [fauzan.id],
    });
    const kahfi = await tanamKajian(t.db, {
      tempatId: cutMeutia.id,
      title: "Tadabbur Al-Kahfi",
      pattern: { kind: "weekly", days: ["saturday"] },
      timing: { kind: "fixed", time: "09:00" },
      pemateri: [rizal.id],
    });
    await tanamPerubahan(t.db, {
      lectureId: tafsir.id,
      occurrenceDate: "2026-12-17",
      kind: "cancelled",
    });
    await tanamPerubahan(t.db, {
      lectureId: tafsir.id,
      occurrenceDate: "2026-12-24",
      kind: "time_changed",
      time: "20:00",
      status: "verified",
    });
    await tanamPerubahan(t.db, {
      lectureId: kahfi.id,
      occurrenceDate: "2026-12-26",
      kind: "speaker_changed",
      speakerIds: [fauzan.id],
    });
    await tanamPerubahan(t.db, {
      lectureId: kahfi.id,
      occurrenceDate: "2026-12-19",
      kind: "cancelled",
      status: "rejected",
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
