import type { Pola, WaktuKajian } from "@workspace/jadwal";
import { describe, expect, it } from "vitest";

import { fakePengguna } from "./support/fakes.ts";
import { useSeam1 } from "./support/seam1.ts";
import { tanamKajian, tanamPemateri, tanamTempat } from "./support/tanam.ts";
import { createTestUser } from "./support/test-user.ts";

// Jam test default: Selasa 2026-12-15 19:00 WIB. Isya Jakarta hari itu ~19:05, jadi
// "ba'da Isya" diperkirakan ~19:20.

type Kasus = [
  string,
  { pola: Pola; waktu: WaktuKajian },
  { pola: Pola; waktu: WaktuKajian },
  boolean,
];

const selasa1930: { pola: Pola; waktu: WaktuKajian } = {
  pola: { jenis: "mingguan", hari: ["selasa"] },
  waktu: { jenis: "jam", jam: "19:30" },
};

const kasus: Kasus[] = [
  [
    "hari beririsan, jam selisih 15 menit",
    selasa1930,
    {
      pola: { jenis: "mingguan", hari: ["senin", "selasa"] },
      waktu: { jenis: "jam", jam: "19:45" },
    },
    true,
  ],
  [
    "jam selisih tepat 30 menit",
    selasa1930,
    { ...selasa1930, waktu: { jenis: "jam", jam: "20:00" } },
    true,
  ],
  [
    "jam selisih 31 menit",
    selasa1930,
    { ...selasa1930, waktu: { jenis: "jam", jam: "20:01" } },
    false,
  ],
  [
    "hari tidak beririsan",
    selasa1930,
    { ...selasa1930, pola: { jenis: "mingguan", hari: ["rabu"] } },
    false,
  ],
  [
    "ba'da sholat yang sama",
    { ...selasa1930, waktu: { jenis: "bada", sholat: "maghrib" } },
    { ...selasa1930, waktu: { jenis: "bada", sholat: "maghrib" } },
    true,
  ],
  [
    "ba'da sholat berbeda",
    { ...selasa1930, waktu: { jenis: "bada", sholat: "maghrib" } },
    { ...selasa1930, waktu: { jenis: "bada", sholat: "isya" } },
    false,
  ],
  [
    "jam pasti dekat perkiraan ba'da Isya",
    { ...selasa1930, waktu: { jenis: "bada", sholat: "isya" } },
    selasa1930,
    true,
  ],
  [
    "jam pasti jauh dari perkiraan ba'da Maghrib",
    { ...selasa1930, waktu: { jenis: "bada", sholat: "maghrib" } },
    { ...selasa1930, waktu: { jenis: "jam", jam: "20:00" } },
    false,
  ],
  [
    "bulanan di hari yang diisi mingguan",
    selasa1930,
    { ...selasa1930, pola: { jenis: "bulanan", hari: "selasa", pekanKe: [2] } },
    true,
  ],
  [
    "bulanan dengan pekan ke-N beririsan",
    { ...selasa1930, pola: { jenis: "bulanan", hari: "sabtu", pekanKe: [1, 3] } },
    { ...selasa1930, pola: { jenis: "bulanan", hari: "sabtu", pekanKe: [3] } },
    true,
  ],
  [
    "bulanan dengan pekan ke-N berbeda",
    { ...selasa1930, pola: { jenis: "bulanan", hari: "sabtu", pekanKe: [1, 3] } },
    { ...selasa1930, pola: { jenis: "bulanan", hari: "sabtu", pekanKe: [2, 4] } },
    false,
  ],
  [
    "Sekali pada hari Kajian Rutin",
    selasa1930,
    { ...selasa1930, pola: { jenis: "sekali", tanggal: "2026-12-22" } },
    true,
  ],
  [
    "Sekali pada pekan ke-N Kajian bulanan",
    { ...selasa1930, pola: { jenis: "bulanan", hari: "sabtu", pekanKe: [3] } },
    { ...selasa1930, pola: { jenis: "sekali", tanggal: "2026-12-19" } },
    true,
  ],
  [
    "Sekali di luar pekan ke-N Kajian bulanan",
    { ...selasa1930, pola: { jenis: "bulanan", hari: "sabtu", pekanKe: [1] } },
    { ...selasa1930, pola: { jenis: "sekali", tanggal: "2026-12-19" } },
    false,
  ],
  [
    "Sekali pada tanggal yang sama",
    { ...selasa1930, pola: { jenis: "sekali", tanggal: "2026-12-27" } },
    { ...selasa1930, pola: { jenis: "sekali", tanggal: "2026-12-27" } },
    true,
  ],
  [
    "Sekali pada tanggal berbeda",
    { ...selasa1930, pola: { jenis: "sekali", tanggal: "2026-12-27" } },
    { ...selasa1930, pola: { jenis: "sekali", tanggal: "2027-01-03" } },
    false,
  ],
];

describe("kajian.cekDuplikat", () => {
  const t = useSeam1();

  it.each(kasus)("%s", async (_, ada, usulan, duplikat) => {
    const tempat = await tanamTempat(t.db);
    const lama = await tanamKajian(t.db, { tempatId: tempat.id, status: "usulan", ...ada });

    const hasil = await t.pengguna().kajian.cekDuplikat({ tempatId: tempat.id, ...usulan });

    expect(hasil.map((k) => k.id)).toEqual(duplikat ? [lama.id] : []);
  });

  it("hanya membandingkan Kajian di Tempat yang sama dan yang masih tampil", async () => {
    const tempat = await tanamTempat(t.db);
    const lain = await tanamTempat(t.db, { nama: "Masjid Lain" });
    await tanamKajian(t.db, { tempatId: lain.id, ...selasa1930 });
    await tanamKajian(t.db, { tempatId: tempat.id, status: "ditolak", ...selasa1930 });
    await tanamKajian(t.db, { tempatId: tempat.id, status: "berhenti", ...selasa1930 });

    expect(await t.pengguna().kajian.cekDuplikat({ tempatId: tempat.id, ...selasa1930 })).toEqual(
      [],
    );
  });

  it("Usulan dari akun Ditahan tidak dianggap duplikat", async () => {
    const tempat = await tanamTempat(t.db);
    const ditahan = fakePengguna({ ditahan: true });
    await createTestUser(t.db, ditahan);
    await tanamKajian(t.db, {
      tempatId: tempat.id,
      status: "usulan",
      pengusulId: ditahan.id,
      ...selasa1930,
    });

    expect(await t.pengguna().kajian.cekDuplikat({ tempatId: tempat.id, ...selasa1930 })).toEqual(
      [],
    );
  });

  it("mengembalikan ringkasan Kajian yang mirip untuk ditawari Konfirmasi", async () => {
    const tempat = await tanamTempat(t.db);
    const ustadz = await tanamPemateri(t.db, { nama: "Ahmad Fauzan", gelar: "Ustadz" });
    const lama = await tanamKajian(t.db, {
      tempatId: tempat.id,
      judul: "Tafsir Juz 'Amma",
      status: "usulan",
      pemateri: [ustadz.id],
      ...selasa1930,
    });

    expect(await t.pengguna().kajian.cekDuplikat({ tempatId: tempat.id, ...selasa1930 })).toEqual([
      {
        id: lama.id,
        jenis: "rutin",
        judul: "Tafsir Juz 'Amma",
        status: "usulan",
        pola: selasa1930.pola,
        waktu: selasa1930.waktu,
        pemateri: [
          {
            id: ustadz.id,
            nama: "Ahmad Fauzan",
            gelar: "Ustadz",
            gender: "pria",
            status: "usulan",
          },
        ],
      },
    ]);
  });
});

describe("kajian.usulkan: duplikat", () => {
  const t = useSeam1();

  it("tidak membuat entri baru bila ada Kajian mirip, kecuali Pengguna menyatakan berbeda", async () => {
    const tempat = await tanamTempat(t.db);
    const lama = await tanamKajian(t.db, { tempatId: tempat.id, status: "usulan", ...selasa1930 });
    const pengguna = t.pengguna();
    const usulan = { tempatId: tempat.id, judul: "Kajian Selasa", pemateri: [], ...selasa1930 };

    const pertama = await pengguna.kajian.usulkan(usulan);
    expect(pertama).toMatchObject({ hasil: "duplikat", duplikat: [{ id: lama.id }] });
    expect((await t.anonim().tempat.detail({ id: tempat.id })).kajian).toHaveLength(1);

    const kedua = await pengguna.kajian.usulkan({ ...usulan, bukanDuplikat: true });
    expect(kedua.hasil).toBe("dibuat");
    expect((await t.anonim().tempat.detail({ id: tempat.id })).kajian).toHaveLength(2);
  });
});
