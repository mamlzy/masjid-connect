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
    const istiqlal = await tanamTempat(t.db, { name: "Istiqlal" });
    const cutMeutia = await tanamTempat(t.db, { name: "Cut Meutia" });
    const fauzan = await tanamPemateri(t.db, { name: "Ahmad Fauzan" });
    const lain = await tanamPemateri(t.db, { name: "Rizal Maulana" });

    // Di Tempat yang diikuti: semua Sesi-nya ikut.
    await tanamKajian(t.db, {
      tempatId: istiqlal.id,
      title: "Riyadhus Shalihin",
      pattern: { kind: "weekly", days: ["tuesday"] },
      timing: { kind: "after_prayer", prayer: "fajr" },
      pemateri: [lain.id],
    });
    await tanamKajian(t.db, {
      tempatId: istiqlal.id,
      title: "Tafsir Juz 'Amma",
      pattern: { kind: "weekly", days: ["tuesday", "thursday"] },
      timing: { kind: "fixed", time: "19:30" },
    });
    // Pemateri yang diikuti di Tempat lain.
    await tanamKajian(t.db, {
      tempatId: cutMeutia.id,
      title: "Sirah Nabawiyah",
      pattern: { kind: "weekly", days: ["wednesday"] },
      timing: { kind: "after_prayer", prayer: "maghrib" },
      pemateri: [fauzan.id],
    });
    // Tidak diikuti sama sekali.
    await tanamKajian(t.db, {
      tempatId: cutMeutia.id,
      title: "Fiqih Muamalah",
      pattern: { kind: "weekly", days: ["wednesday"] },
      timing: { kind: "after_prayer", prayer: "asr" },
      pemateri: [lain.id],
    });

    const aisyah = t.pengguna();
    await aisyah.ikuti.tambah({ jenis: "tempat", id: istiqlal.id });
    await aisyah.ikuti.tambah({ jenis: "pemateri", id: fauzan.id });

    const pekan = await aisyah.kajianku.pekan({});

    expect(pekan.hariIni).toBe("2026-12-15");
    expect(pekan.hari.map((h) => `${h.hari} ${h.tanggal}`)).toEqual([
      "monday 2026-12-14",
      "tuesday 2026-12-15",
      "wednesday 2026-12-16",
      "thursday 2026-12-17",
      "friday 2026-12-18",
      "saturday 2026-12-19",
      "sunday 2026-12-20",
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
    const istiqlal = await tanamTempat(t.db, { name: "Istiqlal" });
    await tanamKajian(t.db, { tempatId: istiqlal.id });
    await t.pengguna().ikuti.tambah({ jenis: "tempat", id: istiqlal.id });

    const pekan = await t.pengguna().kajianku.pekan({});

    expect(ringkas(pekan)).toEqual({});
  });

  it("Sesi pengganti oleh Pemateri yang diikuti ikut muncul", async () => {
    const tempat = await tanamTempat(t.db, { name: "Al-Azhar" });
    const fauzan = await tanamPemateri(t.db, { name: "Ahmad Fauzan" });
    const lain = await tanamPemateri(t.db, { name: "Rizal Maulana" });
    const kajian = await tanamKajian(t.db, {
      tempatId: tempat.id,
      title: "Tadabbur Al-Kahfi",
      pattern: { kind: "weekly", days: ["friday", "saturday"] },
      timing: { kind: "fixed", time: "09:00" },
      pemateri: [lain.id],
    });
    await tanamPerubahan(t.db, {
      lectureId: kajian.id,
      occurrenceDate: "2026-12-19",
      kind: "speaker_changed",
      speakerIds: [fauzan.id],
    });

    const aisyah = t.pengguna();
    await aisyah.ikuti.tambah({ jenis: "pemateri", id: fauzan.id });
    const pekan = await aisyah.kajianku.pekan({});

    expect(ringkas(pekan)).toEqual({
      "2026-12-19": [["pagi_siang", "Tadabbur Al-Kahfi @ Al-Azhar"]],
    });
  });

  it("pekan lain bisa diminta lewat tanggal", async () => {
    const istiqlal = await tanamTempat(t.db, { name: "Istiqlal" });
    await tanamKajian(t.db, {
      tempatId: istiqlal.id,
      title: "Tabligh Akbar",
      pattern: { kind: "one_off", date: "2026-12-26" },
      timing: { kind: "fixed", time: "08:00" },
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
