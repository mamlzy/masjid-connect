import ICAL from "ical.js";
import { describe, expect, it } from "vitest";

import {
  icsBerulang,
  icsSesi,
  linkGoogleCalendar,
  type Pola,
  type WaktuKajian,
} from "../src/index.ts";

const DIBUAT = new Date("2026-12-15T12:00:00Z");

/** Mengurai .ics dengan ical.js (parser RFC 5545) dan mengembalikan VEVENT pertama. */
function urai(ics: string) {
  const kalender = new ICAL.Component(ICAL.parse(ics));
  // Seperti klien kalender: VTIMEZONE di berkas dipakai untuk TZID.
  for (const tz of kalender.getAllSubcomponents("vtimezone")) {
    ICAL.TimezoneService.register(tz);
  }
  const vevent = kalender.getFirstSubcomponent("vevent");
  if (!vevent) throw new Error("tidak ada VEVENT");
  return { kalender, vevent, event: new ICAL.Event(vevent) };
}

describe("icsSesi", () => {
  it("satu Sesi menjadi VEVENT dengan judul, waktu, dan lokasi yang benar", () => {
    const ics = icsSesi(
      {
        uid: "sesi-k1-2026-12-17@masjid-connect",
        judul: "Kajian Tafsir Al-Qur'an",
        deskripsi: "Pemateri: Ust. Ahmad Fauzan",
        lokasi: "Masjid Istiqlal, Jl. Taman Wijaya Kusuma, Jakarta",
        mulai: new Date("2026-12-17T12:30:00Z"),
      },
      DIBUAT,
    );

    const { kalender, event } = urai(ics);
    expect(kalender.getFirstPropertyValue("version")).toBe("2.0");
    expect(kalender.getFirstPropertyValue("prodid")).toBeTruthy();
    expect(event.uid).toBe("sesi-k1-2026-12-17@masjid-connect");
    expect(event.summary).toBe("Kajian Tafsir Al-Qur'an");
    expect(event.description).toBe("Pemateri: Ust. Ahmad Fauzan");
    expect(event.location).toBe("Masjid Istiqlal, Jl. Taman Wijaya Kusuma, Jakarta");
    expect(event.startDate.toJSDate().toISOString()).toBe("2026-12-17T12:30:00.000Z");
    // Kajian tidak punya jam selesai: 90 menit.
    expect(event.endDate.toJSDate().toISOString()).toBe("2026-12-17T14:00:00.000Z");
    expect(event.isRecurring()).toBe(false);
  });

  it("memakai CRLF, melipat baris panjang, dan meng-escape koma, titik koma, dan baris baru", () => {
    const panjang = "Kajian ".repeat(20).trim();
    const ics = icsSesi(
      {
        uid: "u1@masjid-connect",
        judul: panjang,
        deskripsi: "Baris satu\nBaris dua; dengan titik koma, dan koma",
        lokasi: "Aula A, Gedung B",
        mulai: new Date("2026-12-17T12:30:00Z"),
      },
      DIBUAT,
    );

    expect(ics.endsWith("\r\n")).toBe(true);
    expect(ics.split("\r\n").every((baris) => new TextEncoder().encode(baris).length <= 75)).toBe(
      true,
    );
    expect(ics).toContain("Baris satu\\nBaris dua\\; dengan titik koma\\, dan koma");

    const { event } = urai(ics);
    expect(event.summary).toBe(panjang);
    expect(event.description).toBe("Baris satu\nBaris dua; dengan titik koma, dan koma");
    expect(event.location).toBe("Aula A, Gedung B");
  });
});

describe("linkGoogleCalendar", () => {
  it("mengisi judul, waktu UTC, lokasi, dan deskripsi di link template", () => {
    const link = new URL(
      linkGoogleCalendar({
        uid: "u1@masjid-connect",
        judul: "Kajian Tafsir & Hadits",
        deskripsi: "Pemateri: Ust. Ahmad Fauzan\nhttps://masjidconnect.id/kajian/k1",
        lokasi: "Masjid Raya Makassar, Jl. Masjid Raya",
        mulai: new Date("2026-12-17T11:30:00Z"),
      }),
    );

    expect(link.origin + link.pathname).toBe("https://calendar.google.com/calendar/render");
    expect(Object.fromEntries(link.searchParams)).toEqual({
      action: "TEMPLATE",
      text: "Kajian Tafsir & Hadits",
      dates: "20261217T113000Z/20261217T130000Z",
      details: "Pemateri: Ust. Ahmad Fauzan\nhttps://masjidconnect.id/kajian/k1",
      location: "Masjid Raya Makassar, Jl. Masjid Raya",
    });
  });
});

/** Waktu mulai (UTC ISO) dari `n` kemunculan pertama acara berulang. */
function kemunculan(event: ICAL.Event, n: number): string[] {
  const iterator = event.iterator();
  const hasil: string[] = [];
  for (let t = iterator.next(); t && hasil.length < n; t = iterator.next()) {
    hasil.push(t.toJSDate().toISOString());
  }
  return hasil;
}

describe("icsBerulang", () => {
  const acara = {
    uid: "kajian-k1@masjid-connect",
    judul: "Kajian Riyadhus Shalihin",
    lokasi: "Masjid Raya Makassar",
  };

  it("Kajian Rutin mingguan Senin dan Kamis 19:30 WITA berulang tiap pekan mulai kemunculan berikutnya", () => {
    const ics = icsBerulang(
      {
        ...acara,
        pola: { kind: "weekly", days: ["monday", "thursday"] },
        waktu: { kind: "fixed", time: "19:30" },
        zonaWaktu: "WITA",
        // Selasa: kemunculan pertama Kamis 17 Desember.
        mulaiDari: "2026-12-15",
      },
      DIBUAT,
    );

    const { event } = urai(ics!);
    expect(event.summary).toBe("Kajian Riyadhus Shalihin");
    expect(event.isRecurring()).toBe(true);
    expect(event.startDate.zone?.tzid).toBe("Asia/Makassar");
    expect(kemunculan(event, 5)).toEqual([
      "2026-12-17T11:30:00.000Z",
      "2026-12-21T11:30:00.000Z",
      "2026-12-24T11:30:00.000Z",
      "2026-12-28T11:30:00.000Z",
      "2026-12-31T11:30:00.000Z",
    ]);
    expect(event.endDate.toJSDate().toISOString()).toBe("2026-12-17T13:00:00.000Z");
  });

  it("Kajian Rutin bulanan Jumat pekan ke-1 dan ke-3 berulang tiap bulan", () => {
    const ics = icsBerulang(
      {
        ...acara,
        pola: { kind: "monthly", day: "friday", weeksOfMonth: [3, 1] },
        waktu: { kind: "fixed", time: "20:00" },
        zonaWaktu: "WIB",
        mulaiDari: "2026-12-15",
      },
      DIBUAT,
    );

    const { event } = urai(ics!);
    expect(event.startDate.zone?.tzid).toBe("Asia/Jakarta");
    expect(kemunculan(event, 5)).toEqual([
      "2026-12-18T13:00:00.000Z",
      "2027-01-01T13:00:00.000Z",
      "2027-01-15T13:00:00.000Z",
      "2027-02-05T13:00:00.000Z",
      "2027-02-19T13:00:00.000Z",
    ]);
  });

  it("pekan ke-5 hanya muncul di bulan yang memilikinya", () => {
    const ics = icsBerulang(
      {
        ...acara,
        pola: { kind: "monthly", day: "sunday", weeksOfMonth: [5] },
        waktu: { kind: "fixed", time: "08:00" },
        zonaWaktu: "WIT",
        mulaiDari: "2026-12-15",
      },
      DIBUAT,
    );

    const { event } = urai(ics!);
    expect(event.startDate.zone?.tzid).toBe("Asia/Jayapura");
    expect(kemunculan(event, 3)).toEqual([
      "2027-01-30T23:00:00.000Z",
      "2027-05-29T23:00:00.000Z",
      "2027-08-28T23:00:00.000Z",
    ]);
  });

  it.each<{ kasus: string; pola: Pola; waktu: WaktuKajian }>([
    {
      kasus: "ba'da sholat (jamnya bergeser)",
      pola: { kind: "weekly", days: ["thursday"] },
      waktu: { kind: "after_prayer", prayer: "maghrib" },
    },
    {
      kasus: "Kajian Sekali",
      pola: { kind: "one_off", date: "2026-12-20" },
      waktu: { kind: "fixed", time: "09:00" },
    },
  ])("tidak berulang untuk $kasus", ({ pola, waktu }) => {
    expect(
      icsBerulang({ ...acara, pola, waktu, zonaWaktu: "WIB", mulaiDari: "2026-12-15" }, DIBUAT),
    ).toBeNull();
  });
});
