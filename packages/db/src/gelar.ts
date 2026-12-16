/**
 * Gelar Pemateri dan gender yang diturunkan darinya. Hanya konstanta dan fungsi murni
 * (tanpa import) supaya web boleh memakainya untuk memutuskan kapan form menanyakan gender.
 */

export type Gender = "male" | "female";

/** Saran gelar di form. Gelar tetap teks bebas. */
export const COMMON_HONORIFICS = [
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

const MALE = new Set([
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

const FEMALE = new Set([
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
export function genderFromHonorific(honorific: string | null | undefined): Gender | null {
  const words = (honorific ?? "")
    .toLowerCase()
    .split(/[\s.,]+/)
    .filter(Boolean);
  const male = words.some((k) => MALE.has(k));
  const female = words.some((k) => FEMALE.has(k));
  if (male === female) return null;
  return male ? "male" : "female";
}
