/**
 * Gelar Pemateri dan gender yang diturunkan darinya. Hanya konstanta dan fungsi murni
 * (tanpa import) supaya web boleh memakainya untuk memutuskan kapan form menanyakan gender.
 */

export type Gender = "male" | "female";

/** Saran gelar di form. Gelar tetap teks bebas. */
export const GELAR_UMUM = [
  "Ustadz",
  "Ustadzah",
  "Syaikh",
  "Syaikhah",
  "Kyai",
  "Nyai",
  "Habib",
  "Dr.",
  "Prof.",
] as const;

const PRIA = new Set([
  "ustadz",
  "ustad",
  "ustaz",
  "ust",
  "syaikh",
  "syekh",
  "syeikh",
  "syeh",
  "kyai",
  "kiai",
  "kh",
  "habib",
]);

const WANITA = new Set([
  "ustadzah",
  "ustadah",
  "ustazah",
  "ustdzh",
  "syaikhah",
  "syekhah",
  "nyai",
  "syarifah",
]);

/**
 * Gender dari gelar: Ustadz/Syaikh/Kyai/Habib → male, Ustadzah/Syaikhah/Nyai → female.
 * `null` bila gelarnya netral ("Dr.", tanpa gelar) atau saling bertentangan; saat itu
 * gender harus diisi Pengguna.
 */
export function genderDariGelar(gelar: string | null | undefined): Gender | null {
  const kata = (gelar ?? "")
    .toLowerCase()
    .split(/[\s.,]+/)
    .filter(Boolean);
  const pria = kata.some((k) => PRIA.has(k));
  const wanita = kata.some((k) => WANITA.has(k));
  if (pria === wanita) return null;
  return pria ? "male" : "female";
}
