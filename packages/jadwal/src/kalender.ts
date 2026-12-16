import { hitungSesi, type Pola, type WaktuKajian } from "./sesi.ts";
import { tambahHari, type Hari, type Tanggal } from "./tanggal.ts";
import type { Jam, ZonaWaktu } from "./zona.ts";

/**
 * Kalender: berkas .ics (RFC 5545) dan link template Google Calendar untuk Sesi dan
 * Kajian Rutin. Fungsi murni: waktu "sekarang" (DTSTAMP) selalu diberikan pemanggil.
 */

/** Kajian tidak punya jam selesai; acara kalender dibuat sepanjang ini. */
export const DURASI_SESI_MENIT = 90;

const PRODID = "-//Masjid Connect//Jadwal Kajian//ID";

/** Isi sebuah acara kalender. */
export type AcaraKalender = {
  /** Id unik dan stabil, misal `sesi-<kajianId>-<tanggal>@masjid-connect`. */
  uid: string;
  judul: string;
  deskripsi?: string;
  /** Nama dan alamat Tempat. */
  lokasi?: string;
  /** Halaman Kajian. */
  url?: string;
};

export type AcaraSesi = AcaraKalender & {
  /** Waktu mulai absolut Sesi. */
  mulai: Date;
  /** Default `DURASI_SESI_MENIT`. */
  durasiMenit?: number;
};

/** Berkas .ics berisi satu Sesi (satu VEVENT, waktu UTC). */
export function icsSesi(acara: AcaraSesi, dibuat: Date): string {
  const selesai = tambahMenit(acara.mulai, acara.durasiMenit ?? DURASI_SESI_MENIT);
  return kalender([
    ...vevent(acara, dibuat, [`DTSTART:${utc(acara.mulai)}`, `DTEND:${utc(selesai)}`]),
  ]);
}

/** Link "tambah ke Google Calendar" (template) untuk satu Sesi. */
export function linkGoogleCalendar(acara: AcaraSesi): string {
  const selesai = tambahMenit(acara.mulai, acara.durasiMenit ?? DURASI_SESI_MENIT);
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: acara.judul,
    dates: `${utc(acara.mulai)}/${utc(selesai)}`,
  });
  if (acara.deskripsi) params.set("details", acara.deskripsi);
  if (acara.lokasi) params.set("location", acara.lokasi);
  return `https://calendar.google.com/calendar/render?${params}`;
}

export type AcaraBerulang = AcaraKalender & {
  pola: Pola;
  waktu: WaktuKajian;
  zonaWaktu: ZonaWaktu;
  /** Acara dimulai dari kemunculan pertama pada atau setelah tanggal ini (lokal Tempat). */
  mulaiDari: Tanggal;
  durasiMenit?: number;
};

/**
 * Berkas .ics berulang untuk Kajian Rutin berjam pasti: aturan mingguan atau
 * pekan ke-N. Null bila Kajian tidak bisa berulang di kalender (Sekali, atau "ba'da"
 * yang jamnya bergeser; itu hanya ditawarkan per Sesi).
 */
export function icsBerulang(acara: AcaraBerulang, dibuat: Date): string | null {
  const rrule = aturanBerulang(acara.pola, acara.waktu);
  if (!rrule || acara.waktu.kind !== "fixed") return null;
  const jam = acara.waktu.time;

  // Kemunculan pertama pada/setelah `mulaiDari`. Pekan ke-5 bisa berbulan-bulan lagi.
  const [pertama] = hitungSesi({
    kajian: { pola: acara.pola, waktu: acara.waktu, pemateri: [] },
    tempat: { lat: 0, lng: 0, zonaWaktu: acara.zonaWaktu },
    rentang: { dari: acara.mulaiDari, sampai: tambahHari(acara.mulaiDari, 400) },
  });
  if (!pertama) return null;

  const tzid = IANA[acara.zonaWaktu];
  const selesai = tambahJam(jam, acara.durasiMenit ?? DURASI_SESI_MENIT);
  const tanggalSelesai = tambahHari(pertama.tanggal, selesai.hari);
  return kalender([
    ...vtimezone(acara.zonaWaktu),
    ...vevent(acara, dibuat, [
      `DTSTART;TZID=${tzid}:${lokal(pertama.tanggal, jam)}`,
      `DTEND;TZID=${tzid}:${lokal(tanggalSelesai, selesai.jam)}`,
      `RRULE:${rrule}`,
    ]),
  ]);
}

/**
 * Aturan RRULE (RFC 5545) untuk Kajian Rutin berjam pasti, misal
 * `FREQ=WEEKLY;BYDAY=MO,TH` atau `FREQ=MONTHLY;BYDAY=1FR,3FR`. Null bila tidak bisa
 * berulang di kalender.
 */
export function aturanBerulang(pola: Pola, waktu: WaktuKajian): string | null {
  if (waktu.kind !== "fixed") return null;
  switch (pola.kind) {
    case "weekly":
      return pola.days.length
        ? `FREQ=WEEKLY;WKST=MO;BYDAY=${urutHari(pola.days)
            .map((h) => HARI_ICS[h])
            .join(",")}`
        : null;
    case "monthly": {
      const pekan = [...new Set(pola.weeksOfMonth)].toSorted((a, b) => a - b);
      return pekan.length
        ? `FREQ=MONTHLY;BYDAY=${pekan.map((n) => `${n}${HARI_ICS[pola.day]}`).join(",")}`
        : null;
    }
    case "one_off":
      return null;
  }
}

const HARI_ICS: Record<Hari, string> = {
  monday: "MO",
  tuesday: "TU",
  wednesday: "WE",
  thursday: "TH",
  friday: "FR",
  saturday: "SA",
  sunday: "SU",
};

const urutHari = (hari: Hari[]) => {
  const urutan = Object.keys(HARI_ICS);
  return [...new Set(hari)].toSorted((a, b) => urutan.indexOf(a) - urutan.indexOf(b));
};

const IANA: Record<ZonaWaktu, string> = {
  WIB: "Asia/Jakarta",
  WITA: "Asia/Makassar",
  WIT: "Asia/Jayapura",
};

const OFFSET: Record<ZonaWaktu, string> = { WIB: "+0700", WITA: "+0800", WIT: "+0900" };

/** Indonesia tidak memakai DST: satu komponen STANDARD cukup. */
function vtimezone(zona: ZonaWaktu): string[] {
  return [
    "BEGIN:VTIMEZONE",
    `TZID:${IANA[zona]}`,
    "BEGIN:STANDARD",
    "DTSTART:19700101T000000",
    `TZOFFSETFROM:${OFFSET[zona]}`,
    `TZOFFSETTO:${OFFSET[zona]}`,
    `TZNAME:${zona}`,
    "END:STANDARD",
    "END:VTIMEZONE",
  ];
}

/** `20261217T193000` (waktu lokal, dipakai bersama TZID). */
function lokal(tanggal: Tanggal, jam: Jam): string {
  return `${tanggal.replace(/-/g, "")}T${jam.replace(":", "")}00`;
}

function tambahJam(jam: Jam, menit: number): { jam: Jam; hari: number } {
  const total = Number(jam.slice(0, 2)) * 60 + Number(jam.slice(3, 5)) + menit;
  const dalamHari = total % 1440;
  const hh = String(Math.floor(dalamHari / 60)).padStart(2, "0");
  const mm = String(dalamHari % 60).padStart(2, "0");
  return { jam: `${hh}:${mm}`, hari: Math.floor(total / 1440) };
}

function vevent(acara: AcaraKalender, dibuat: Date, waktu: string[]): string[] {
  return [
    "BEGIN:VEVENT",
    `UID:${teks(acara.uid)}`,
    `DTSTAMP:${utc(dibuat)}`,
    ...waktu,
    `SUMMARY:${teks(acara.judul)}`,
    ...(acara.deskripsi ? [`DESCRIPTION:${teks(acara.deskripsi)}`] : []),
    ...(acara.lokasi ? [`LOCATION:${teks(acara.lokasi)}`] : []),
    ...(acara.url ? [`URL:${acara.url}`] : []),
    "END:VEVENT",
  ];
}

function kalender(isi: string[]): string {
  const baris = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:${PRODID}`,
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    ...isi,
    "END:VCALENDAR",
  ];
  return baris.map(lipat).join("\r\n") + "\r\n";
}

function tambahMenit(waktu: Date, menit: number): Date {
  return new Date(waktu.getTime() + menit * 60_000);
}

/** `20261217T123000Z`. */
function utc(waktu: Date): string {
  return waktu
    .toISOString()
    .replace(/\.\d{3}Z$/, "Z")
    .replace(/[-:]/g, "");
}

/** Escape nilai TEXT (RFC 5545 §3.3.11). */
function teks(nilai: string): string {
  return nilai
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

const enkoder = new TextEncoder();

/** Lipat baris > 75 oktet (RFC 5545 §3.1) tanpa memotong karakter UTF-8. */
function lipat(baris: string): string {
  const potongan: string[] = [];
  let sekarang = "";
  let oktet = 0;
  for (const huruf of baris) {
    const ukuran = enkoder.encode(huruf).length;
    // Baris lanjutan diawali satu spasi, yang ikut dihitung.
    const batas = potongan.length ? 74 : 75;
    if (oktet + ukuran > batas) {
      potongan.push(sekarang);
      sekarang = "";
      oktet = 0;
    }
    sekarang += huruf;
    oktet += ukuran;
  }
  potongan.push(sekarang);
  return potongan.join("\r\n ");
}
