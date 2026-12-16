import type { RouterClient } from "@orpc/server";
import { describe, expect, it } from "vitest";

import { jalankanPenjadwal } from "../src/notifikasi/penjadwal.ts";
import type { AppRouter } from "../src/router.ts";
import { useSeam1 } from "./support/seam1.ts";
import { tanamKajian, tanamPemateri, tanamPerubahan, tanamTempat } from "./support/tanam.ts";

type Klien = RouterClient<AppRouter>;

// Jam test default: Selasa 2026-12-15 19:00 WIB.
const RABU = "2026-12-16";

const perangkat = (nama: string) => ({
  endpoint: `https://push.test/${nama}`,
  keys: { p256dh: `p256dh-${nama}`, auth: `auth-${nama}` },
});

async function usulkanKajian(klien: Klien, tempatId: string, judul = "Tafsir Juz 'Amma") {
  const hasil = await klien.kajian.usulkan({
    tempatId,
    judul,
    pola: { kind: "weekly", days: ["saturday"] },
    waktu: { kind: "fixed", time: "08:00" },
    pemateri: [],
    bukanDuplikat: true,
  });
  if (hasil.hasil !== "dibuat") throw new Error("duplikat");
  return hasil.kajian.id;
}

describe("notifikasi push", () => {
  const t = useSeam1();
  /** Satu putaran penjadwal (dijalankan API tiap menit). */
  const putaran = () => jalankanPenjadwal(t.context(null));
  const terkirim = () => t.pushSender.sent.map((s) => ({ ke: s.target.endpoint, ...s.message }));

  describe("Usulanmu Terverifikasi", () => {
    it("dikirim ke setiap perangkat pengusul, setelah commit, sekali saja", async () => {
      const tempat = await tanamTempat(t.db);
      const pengusul = t.pengguna();
      await pengusul.notifikasi.langganan(perangkat("hp"));
      await pengusul.notifikasi.langganan(perangkat("laptop"));
      const kajianId = await usulkanKajian(pengusul, tempat.id);

      await t
        .admin()
        .admin.antrean.putuskan({ jenis: "kajian", id: kajianId, keputusan: "setujui" });
      expect(terkirim()).toEqual([]);

      await putaran();
      await putaran();
      const pesan = {
        title: "Usulanmu Terverifikasi",
        body: "Kajian “Tafsir Juz 'Amma” kini Terverifikasi. Terima kasih atas kontribusimu!",
        url: `/kajian/${kajianId}`,
      };
      expect(terkirim()).toEqual([
        expect.objectContaining({ ke: "https://push.test/hp", ...pesan }),
        expect.objectContaining({ ke: "https://push.test/laptop", ...pesan }),
      ]);
      expect(t.pushSender.sent[0]!.target.keys).toEqual({ p256dh: "p256dh-hp", auth: "auth-hp" });
    });

    it("juga untuk Tempat yang Terverifikasi lewat Konfirmasi jamaah", async () => {
      const pengusul = t.pengguna();
      await pengusul.notifikasi.langganan(perangkat("hp"));
      const hasil = await pengusul.tempat.usulkan({
        jenis: "building",
        nama: "Aula RW 05",
        lokasi: { lng: 106.8, lat: -6.2 },
      });
      if (hasil.hasil !== "dibuat") throw new Error("duplikat");
      for (let i = 0; i < 3; i++) {
        await t
          .pengguna()
          .konfirmasi.beri({ jenis: "place", id: hasil.tempat.id, nilai: "correct" });
      }
      await putaran();
      expect(terkirim()).toEqual([
        expect.objectContaining({
          title: "Usulanmu Terverifikasi",
          body: "Tempat “Aula RW 05” kini Terverifikasi. Terima kasih atas kontribusimu!",
          url: `/tempat/${hasil.tempat.id}`,
        }),
      ]);
    });

    it("juga untuk Usulan Edit yang Terverifikasi", async () => {
      const tempat = await tanamTempat(t.db, { name: "Masjid Al Ikhlas" });
      const kajian = await tanamKajian(t.db, { tempatId: tempat.id, title: "Tafsir Juz 'Amma" });
      const pengusul = t.pengguna();
      await pengusul.notifikasi.langganan(perangkat("hp"));
      const { usulanEdit } = await pengusul.usulanEdit.usulkanKajian({
        kajianId: kajian.id,
        judul: "Tafsir Al-Mulk",
      });
      await t
        .admin()
        .admin.antrean.putuskan({ jenis: "usulan_edit", id: usulanEdit.id, keputusan: "setujui" });

      await putaran();
      expect(terkirim()).toEqual([
        expect.objectContaining({
          title: "Usulanmu Terverifikasi",
          body: "Usulan Edit Kajian “Tafsir Al-Mulk” kini Terverifikasi. Terima kasih atas kontribusimu!",
          url: `/kajian/${kajian.id}`,
        }),
      ]);
    });
  });

  /** Pengusul yang Kajian-nya disetujui Admin: memicu satu "Usulanmu Terverifikasi". */
  async function setujuiUsulanDari(klien: Klien) {
    const tempat = await tanamTempat(t.db, { name: "Masjid Al Ikhlas" });
    const kajianId = await usulkanKajian(klien, tempat.id);
    await t.admin().admin.antrean.putuskan({ jenis: "kajian", id: kajianId, keputusan: "setujui" });
  }

  describe("langganan push", () => {
    it("tersimpan per perangkat dan bisa dihentikan", async () => {
      const saya = t.pengguna();
      expect(await saya.notifikasi.status({ endpoint: perangkat("hp").endpoint })).toEqual({
        kunciPublik: "kunci-publik-test",
        perangkatIni: false,
        preferensi: { exception: true, reminder: true, verified: true, new_lecture: true },
      });
      await saya.notifikasi.langganan(perangkat("hp"));
      await saya.notifikasi.langganan(perangkat("hp"));
      await saya.notifikasi.langganan(perangkat("laptop"));
      expect(await saya.notifikasi.status({ endpoint: perangkat("hp").endpoint })).toMatchObject({
        perangkatIni: true,
      });

      const status = await saya.notifikasi.berhenti({ endpoint: perangkat("laptop").endpoint });
      expect(status.perangkatIni).toBe(false);
      await setujuiUsulanDari(saya);
      await putaran();
      expect(terkirim().map((p) => p.ke)).toEqual(["https://push.test/hp"]);
    });

    it("perangkat yang dipakai akun lain berpindah ke akun yang terakhir berlangganan", async () => {
      const ani = t.pengguna();
      const budi = t.pengguna();
      await ani.notifikasi.langganan(perangkat("hp"));
      await budi.notifikasi.langganan(perangkat("hp"));
      expect(
        (await ani.notifikasi.status({ endpoint: perangkat("hp").endpoint })).perangkatIni,
      ).toBe(false);

      await setujuiUsulanDari(ani);
      await putaran();
      expect(terkirim()).toEqual([]);
    });

    it("langganan yang ditolak layanan push dihapus", async () => {
      const saya = t.pengguna();
      await saya.notifikasi.langganan(perangkat("hp"));
      await saya.notifikasi.langganan(perangkat("lama"));
      t.pushSender.expiredEndpoints.add(perangkat("lama").endpoint);

      await setujuiUsulanDari(saya);
      await putaran();
      expect(terkirim().map((p) => p.ke)).toEqual(["https://push.test/hp"]);
      expect(
        (await saya.notifikasi.status({ endpoint: perangkat("lama").endpoint })).perangkatIni,
      ).toBe(false);
    });

    it("hanya untuk Pengguna yang masuk", async () => {
      await expect(t.anonim().notifikasi.langganan(perangkat("hp"))).rejects.toMatchObject({
        code: "UNAUTHORIZED",
      });
    });
  });

  describe("preferensi per jenis", () => {
    it("jenis yang dimatikan tidak dikirim, termasuk yang sudah mengantre", async () => {
      const saya = t.pengguna();
      await saya.notifikasi.langganan(perangkat("hp"));
      const status = await saya.notifikasi.ubahPreferensi({ jenis: "verified", nyala: false });
      expect(status.preferensi).toEqual({
        exception: true,
        reminder: true,
        verified: false,
        new_lecture: true,
      });
      await setujuiUsulanDari(saya);
      await putaran();
      expect(terkirim()).toEqual([]);

      // Dinyalakan lagi, lalu dimatikan saat notifikasinya sudah mengantre.
      await saya.notifikasi.ubahPreferensi({ jenis: "verified", nyala: true });
      await saya.notifikasi.ubahPreferensi({ jenis: "verified", nyala: true });
      const tempat = await tanamTempat(t.db, { name: "Masjid Kedua" });
      const kajianId = await usulkanKajian(saya, tempat.id, "Fiqih Shalat");
      await t
        .admin()
        .admin.antrean.putuskan({ jenis: "kajian", id: kajianId, keputusan: "setujui" });
      await saya.notifikasi.ubahPreferensi({ jenis: "verified", nyala: false });
      await putaran();
      expect(terkirim()).toEqual([]);

      await saya.notifikasi.ubahPreferensi({ jenis: "verified", nyala: true });
      const lagi = await saya.notifikasi.status({});
      expect(lagi.preferensi.verified).toBe(true);
    });
  });

  /** Pengguna dengan satu push aktif, mengikuti Pemateri/Tempat yang diberikan. */
  async function pengikut(ikuti: { jenis: "pemateri" | "tempat"; id: string }[], nama: string) {
    const klien = t.pengguna({ namaTampilan: nama });
    await klien.notifikasi.langganan(perangkat(nama));
    for (const target of ikuti) await klien.ikuti.tambah(target);
    return klien;
  }

  /** Pengguna yang boleh mencatat Perubahan (satu Usulan-nya sudah disetujui). */
  async function penggunaTepercaya(tempatId: string): Promise<Klien> {
    const klien = t.pengguna();
    const kajianId = await usulkanKajian(klien, tempatId, "Kajian Lain");
    await t.admin().admin.antrean.putuskan({ jenis: "kajian", id: kajianId, keputusan: "setujui" });
    return klien;
  }

  /** Tafsir Juz 'Amma, tiap Rabu 19:30 WIB di Masjid Al Ikhlas bersama Ust. Ahmad Fauzan. */
  async function kajianRabu() {
    const tempat = await tanamTempat(t.db, { name: "Masjid Al Ikhlas" });
    const ustadz = await tanamPemateri(t.db, { name: "Ahmad Fauzan", honorific: "Ustadz" });
    const kajian = await tanamKajian(t.db, {
      tempatId: tempat.id,
      title: "Tafsir Juz 'Amma",
      pattern: { kind: "weekly", days: ["wednesday"] },
      pemateri: [ustadz.id],
    });
    return { tempat, ustadz, kajian };
  }

  describe("Perubahan", () => {
    it("dikabarkan ke pengikut Tempat, Pemateri tetap, dan Pemateri pengganti", async () => {
      const { tempat, ustadz, kajian } = await kajianRabu();
      const pengganti = await tanamPemateri(t.db, { name: "Budi Santoso", honorific: "Ustadz" });
      await pengikut([{ jenis: "tempat", id: tempat.id }], "ikut-tempat");
      await pengikut([{ jenis: "pemateri", id: ustadz.id }], "ikut-ustadz");
      await pengikut([{ jenis: "pemateri", id: pengganti.id }], "ikut-pengganti");
      await pengikut([], "tidak-ikut");
      const pencatat = await penggunaTepercaya(tempat.id);
      await pencatat.notifikasi.langganan(perangkat("pencatat"));
      await pencatat.ikuti.tambah({ jenis: "tempat", id: tempat.id });
      await putaran();
      t.pushSender.sent.length = 0;

      await pencatat.perubahan.catat({
        kajianId: kajian.id,
        tanggal: RABU,
        jenis: "speaker_changed",
        pemateri: [{ id: pengganti.id }],
      });
      expect(terkirim()).toEqual([]);
      await putaran();

      const pesan = {
        title: "Ganti Pemateri: Tafsir Juz 'Amma",
        body:
          "Sesi Rabu, 16 Desember 2026 (19:30 WIB) di Masjid Al Ikhlas diisi Ust. Budi Santoso. " +
          "Info jamaah, belum terverifikasi.",
        url: `/kajian/${kajian.id}`,
      };
      expect(terkirim().toSorted((a, b) => a.ke.localeCompare(b.ke))).toEqual([
        expect.objectContaining({ ke: "https://push.test/ikut-pengganti", ...pesan }),
        expect.objectContaining({ ke: "https://push.test/ikut-tempat", ...pesan }),
        expect.objectContaining({ ke: "https://push.test/ikut-ustadz", ...pesan }),
      ]);
    });

    it("isi untuk libur dan ganti jam; tidak dikabarkan lagi saat Terverifikasi", async () => {
      const { tempat, kajian } = await kajianRabu();
      await pengikut([{ jenis: "tempat", id: tempat.id }], "jamaah");
      const pencatat = await penggunaTepercaya(tempat.id);

      await pencatat.perubahan.catat({ kajianId: kajian.id, tanggal: RABU, jenis: "cancelled" });
      const { perubahan } = await pencatat.perubahan.catat({
        kajianId: kajian.id,
        tanggal: "2026-12-23",
        jenis: "time_changed",
        jam: "20:00",
      });
      await putaran();
      expect(terkirim().map(({ title, body }) => ({ title, body }))).toEqual([
        {
          title: "Libur: Tafsir Juz 'Amma",
          body:
            "Sesi Rabu, 16 Desember 2026 (19:30 WIB) di Masjid Al Ikhlas libur. " +
            "Info jamaah, belum terverifikasi.",
        },
        {
          title: "Ganti jam: Tafsir Juz 'Amma",
          body:
            "Sesi Rabu, 23 Desember 2026 di Masjid Al Ikhlas pindah ke 20:00 WIB (semula 19:30 WIB). " +
            "Info jamaah, belum terverifikasi.",
        },
      ]);

      for (let i = 0; i < 3; i++) {
        await t
          .pengguna()
          .konfirmasi.beri({ jenis: "exception", id: perubahan.id, nilai: "correct" });
      }
      await putaran();
      expect(terkirim().filter((p) => p.ke === "https://push.test/jamaah")).toHaveLength(2);
    });

    it("Perubahan yang Terverifikasi tanpa sempat dikabarkan menyebut statusnya", async () => {
      const { tempat, kajian } = await kajianRabu();
      const pencatat = await penggunaTepercaya(tempat.id);
      const { perubahan } = await pencatat.perubahan.catat({
        kajianId: kajian.id,
        tanggal: RABU,
        jenis: "cancelled",
      });
      // Baru berlangganan setelah Perubahan dicatat.
      await pengikut([{ jenis: "tempat", id: tempat.id }], "jamaah");
      await t
        .admin()
        .admin.antrean.putuskan({ jenis: "perubahan", id: perubahan.id, keputusan: "setujui" });
      await putaran();
      expect(terkirim()).toEqual([
        expect.objectContaining({
          ke: "https://push.test/jamaah",
          body: "Sesi Rabu, 16 Desember 2026 (19:30 WIB) di Masjid Al Ikhlas libur.",
        }),
      ]);
    });
  });

  describe("Kajian baru", () => {
    it("dikabarkan saat Kajian Terverifikasi, ke pengikut Pemateri-nya saja, tidak ke pengusulnya", async () => {
      const tempat = await tanamTempat(t.db, { name: "Masjid Al Ikhlas" });
      const ustadz = await tanamPemateri(t.db, { name: "Ahmad Fauzan", honorific: "Ustadz" });
      await pengikut([{ jenis: "pemateri", id: ustadz.id }], "ikut-ustadz");
      await pengikut([{ jenis: "tempat", id: tempat.id }], "ikut-tempat");
      const pengusul = await pengikut([{ jenis: "pemateri", id: ustadz.id }], "pengusul");

      const hasil = await pengusul.kajian.usulkan({
        tempatId: tempat.id,
        judul: "Fiqih Muamalah",
        pola: { kind: "weekly", days: ["saturday"] },
        waktu: { kind: "fixed", time: "08:00" },
        pemateri: [{ id: ustadz.id }],
        bukanDuplikat: true,
      });
      if (hasil.hasil !== "dibuat") throw new Error("duplikat");
      // Masih Usulan: belum dikabarkan, supaya Usulan asal-asalan tidak sampai ke pengikut.
      await putaran();
      expect(terkirim()).toEqual([]);

      await t
        .admin()
        .admin.antrean.putuskan({ jenis: "kajian", id: hasil.kajian.id, keputusan: "setujui" });
      await putaran();

      expect(terkirim().filter((p) => p.title.startsWith("Kajian baru"))).toEqual([
        expect.objectContaining({
          ke: "https://push.test/ikut-ustadz",
          title: "Kajian baru: Ust. Ahmad Fauzan",
          body: "Fiqih Muamalah · Setiap Sabtu · 08:00 WIB · Masjid Al Ikhlas",
          url: `/kajian/${hasil.kajian.id}`,
        }),
      ]);
    });

    it("Kajian yang Ditolak tidak pernah dikabarkan", async () => {
      const tempat = await tanamTempat(t.db);
      const ustadz = await tanamPemateri(t.db);
      await pengikut([{ jenis: "pemateri", id: ustadz.id }], "ikut-ustadz");
      const hasil = await t.pengguna().kajian.usulkan({
        tempatId: tempat.id,
        judul: "Fiqih Muamalah",
        pola: { kind: "weekly", days: ["saturday"] },
        waktu: { kind: "fixed", time: "08:00" },
        pemateri: [{ id: ustadz.id }],
        bukanDuplikat: true,
      });
      if (hasil.hasil !== "dibuat") throw new Error("duplikat");
      await t
        .admin()
        .admin.antrean.putuskan({ jenis: "kajian", id: hasil.kajian.id, keputusan: "tolak" });
      await putaran();
      expect(terkirim()).toEqual([]);
    });

    it("Usulan dari akun Ditahan tidak dikabarkan", async () => {
      const tempat = await tanamTempat(t.db);
      const ustadz = await tanamPemateri(t.db);
      await pengikut([{ jenis: "pemateri", id: ustadz.id }], "ikut-ustadz");
      await t.pengguna({ ditahan: true }).kajian.usulkan({
        tempatId: tempat.id,
        judul: "Fiqih Muamalah",
        pola: { kind: "weekly", days: ["saturday"] },
        waktu: { kind: "fixed", time: "08:00" },
        pemateri: [{ id: ustadz.id }],
        bukanDuplikat: true,
      });
      await putaran();
      expect(terkirim()).toEqual([]);
    });
  });

  describe("pengingat 1 jam sebelum Sesi", () => {
    it("terkirim sekali per Sesi, sekitar 1 jam sebelum mulai, ke yang mengikuti", async () => {
      const { tempat, kajian } = await kajianRabu();
      await pengikut([{ jenis: "tempat", id: tempat.id }], "jamaah");
      await pengikut([], "tidak-ikut");

      t.clock.set(`${RABU}T18:20:00+07:00`);
      await putaran();
      expect(terkirim()).toEqual([]);

      t.clock.set(`${RABU}T18:30:00+07:00`);
      await putaran();
      t.clock.set(`${RABU}T18:31:00+07:00`);
      await putaran();
      t.clock.set(`${RABU}T19:00:00+07:00`);
      await putaran();
      expect(terkirim()).toEqual([
        expect.objectContaining({
          ke: "https://push.test/jamaah",
          title: "1 jam lagi: Tafsir Juz 'Amma",
          body: "19:30 WIB di Masjid Al Ikhlas · Ust. Ahmad Fauzan",
          url: `/kajian/${kajian.id}`,
        }),
      ]);
    });

    it("tidak terkirim untuk Sesi yang libur", async () => {
      const { tempat, kajian } = await kajianRabu();
      await pengikut([{ jenis: "tempat", id: tempat.id }], "jamaah");
      await tanamPerubahan(t.db, {
        lectureId: kajian.id,
        occurrenceDate: RABU,
        kind: "cancelled",
        status: "verified",
      });
      t.clock.set(`${RABU}T18:30:00+07:00`);
      await putaran();
      expect(terkirim()).toEqual([]);
    });

    it("ikut ganti jam dan Pemateri pengganti yang diikuti", async () => {
      const { kajian } = await kajianRabu();
      const pengganti = await tanamPemateri(t.db, { name: "Budi Santoso", honorific: "Ustadz" });
      await pengikut([{ jenis: "pemateri", id: pengganti.id }], "ikut-pengganti");
      await tanamPerubahan(t.db, {
        lectureId: kajian.id,
        occurrenceDate: RABU,
        kind: "speaker_changed",
        speakerIds: [pengganti.id],
        status: "verified",
      });
      await tanamPerubahan(t.db, {
        lectureId: kajian.id,
        occurrenceDate: RABU,
        kind: "time_changed",
        time: "20:15",
        status: "verified",
      });

      t.clock.set(`${RABU}T18:30:00+07:00`);
      await putaran();
      expect(terkirim()).toEqual([]);
      t.clock.set(`${RABU}T19:15:00+07:00`);
      await putaran();
      expect(terkirim()).toEqual([
        expect.objectContaining({
          ke: "https://push.test/ikut-pengganti",
          body: "20:15 WIB di Masjid Al Ikhlas · Ust. Budi Santoso",
        }),
      ]);
    });

    it("Pengguna yang mematikan pengingat tidak menerimanya", async () => {
      const { tempat } = await kajianRabu();
      const jamaah = await pengikut([{ jenis: "tempat", id: tempat.id }], "jamaah");
      await jamaah.notifikasi.ubahPreferensi({ jenis: "reminder", nyala: false });
      t.clock.set(`${RABU}T18:30:00+07:00`);
      await putaran();
      expect(terkirim()).toEqual([]);
    });
  });

  /** Pengguna lain mengusulkan Kajian baru bersama `pemateriId`, lalu Admin menyetujuinya. */
  async function kajianBaruDari(tempatId: string, pemateriId: string, judul: string) {
    const hasil = await t.pengguna().kajian.usulkan({
      tempatId,
      judul,
      pola: { kind: "weekly", days: ["saturday"] },
      waktu: { kind: "fixed", time: "08:00" },
      pemateri: [{ id: pemateriId }],
      bukanDuplikat: true,
    });
    if (hasil.hasil !== "dibuat") throw new Error("duplikat");
    await t
      .admin()
      .admin.antrean.putuskan({ jenis: "kajian", id: hasil.kajian.id, keputusan: "setujui" });
  }

  describe("batas 3 per hari", () => {
    it("Kajian baru dan Usulan Terverifikasi pagi hari tidak menghabiskan jatah Perubahan dan pengingat sore", async () => {
      t.clock.set(`${RABU}T08:00:00+07:00`);
      const { tempat, ustadz, kajian } = await kajianRabu();
      const jamaah = await pengikut(
        [
          { jenis: "tempat", id: tempat.id },
          { jenis: "pemateri", id: ustadz.id },
        ],
        "jamaah",
      );
      const milikku = await usulkanKajian(jamaah, tempat.id, "Usulanku");
      await t
        .admin()
        .admin.antrean.putuskan({ jenis: "kajian", id: milikku, keputusan: "setujui" });
      await kajianBaruDari(tempat.id, ustadz.id, "Kajian Baru Satu");
      await kajianBaruDari(tempat.id, ustadz.id, "Kajian Baru Dua");
      await putaran();
      // Prioritas rendah bersama-sama hanya boleh satu per hari.
      expect(terkirim().map((p) => p.title)).toEqual(["Usulanmu Terverifikasi"]);

      t.clock.set(`${RABU}T12:00:00+07:00`);
      await kajianBaruDari(tempat.id, ustadz.id, "Kajian Baru Tiga");
      await putaran();
      expect(terkirim()).toHaveLength(1);

      t.clock.set(`${RABU}T18:30:00+07:00`);
      const pencatat = await penggunaTepercaya(tempat.id);
      await pencatat.perubahan.catat({
        kajianId: kajian.id,
        tanggal: "2026-12-23",
        jenis: "cancelled",
      });
      await putaran();
      expect(terkirim().map((p) => p.title)).toEqual([
        "Usulanmu Terverifikasi",
        "Libur: Tafsir Juz 'Amma",
        "1 jam lagi: Tafsir Juz 'Amma",
      ]);
    });

    it("mendahulukan Perubahan > pengingat > Usulan Terverifikasi > Kajian baru", async () => {
      t.clock.set(`${RABU}T18:30:00+07:00`);
      const { tempat, ustadz, kajian } = await kajianRabu();
      const jamaah = await pengikut(
        [
          { jenis: "tempat", id: tempat.id },
          { jenis: "pemateri", id: ustadz.id },
        ],
        "jamaah",
      );
      await kajianBaruDari(tempat.id, ustadz.id, "Kajian Baru Satu");
      await kajianBaruDari(tempat.id, ustadz.id, "Kajian Baru Dua");
      const milikku = await usulkanKajian(jamaah, tempat.id, "Usulanku");
      await t
        .admin()
        .admin.antrean.putuskan({ jenis: "kajian", id: milikku, keputusan: "setujui" });
      const pencatat = await penggunaTepercaya(tempat.id);
      await pencatat.perubahan.catat({
        kajianId: kajian.id,
        tanggal: "2026-12-23",
        jenis: "cancelled",
      });

      // Pengingat Sesi 19:30 ikut masuk antrean di putaran yang sama.
      await putaran();
      expect(terkirim().map((p) => p.title)).toEqual([
        "Libur: Tafsir Juz 'Amma",
        "1 jam lagi: Tafsir Juz 'Amma",
        "Usulanmu Terverifikasi",
      ]);

      // Sisa hari itu tidak ada lagi, termasuk Kajian baru yang dilewati tadi.
      await kajianBaruDari(tempat.id, ustadz.id, "Kajian Baru Tiga");
      t.clock.set(`${RABU}T23:59:00+07:00`);
      await putaran();
      expect(terkirim()).toHaveLength(3);

      // Hari berikutnya (WIB) jatahnya kembali.
      t.clock.set("2026-12-17T00:00:00+07:00");
      await kajianBaruDari(tempat.id, ustadz.id, "Kajian Baru Empat");
      await putaran();
      expect(
        terkirim()
          .slice(3)
          .map((p) => p.body),
      ).toEqual(["Kajian Baru Empat · Setiap Sabtu · 08:00 WIB · Masjid Al Ikhlas"]);
    });
  });
});
