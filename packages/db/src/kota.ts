/**
 * Kota pilihan untuk pengunjung yang menolak izin lokasi. Hanya konstanta (tanpa
 * import) supaya web boleh memakainya. `pusat` = titik tengah kota (x = bujur, y = lintang).
 */
export const KOTA = [
  { id: "jakarta", nama: "Jakarta", pusat: { x: 106.8272, y: -6.1754 } },
  { id: "bogor", nama: "Bogor", pusat: { x: 106.7972, y: -6.5971 } },
  { id: "depok", nama: "Depok", pusat: { x: 106.8186, y: -6.4025 } },
  { id: "tangerang", nama: "Tangerang", pusat: { x: 106.6403, y: -6.1783 } },
  { id: "bekasi", nama: "Bekasi", pusat: { x: 106.9896, y: -6.2383 } },
  { id: "bandung", nama: "Bandung", pusat: { x: 107.6191, y: -6.9175 } },
] as const;

export type KotaId = (typeof KOTA)[number]["id"];

export const KOTA_IDS = KOTA.map((k) => k.id) as [KotaId, ...KotaId[]];

export const TEMA = ["sistem", "terang", "gelap"] as const;

export type Tema = (typeof TEMA)[number];
