/**
 * Speaker honorifics and the gender derived from them. Constants and pure functions only
 * (no imports) so web can use them to decide when the form asks for gender.
 */

export type Gender = "male" | "female";

/** Honorific suggestions in the form. The honorific stays free text. */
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
 * Gender from the honorific: Ustadz/Syaikh/Kyai/Habib → male, Ustadzah/Syaikhah/Nyai → female.
 * `null` when the honorific is neutral ("Dr.", no honorific) or contradictory; then the
 * User must fill in the gender.
 */
export function genderFromHonorific(honorific: string | null | undefined): Gender | null {
  const words = (honorific ?? "")
    .toLowerCase()
    .split(/[\s.,]+/)
    .filter(Boolean);
  const male = words.some((word) => MALE.has(word));
  const female = words.some((word) => FEMALE.has(word));
  if (male === female) return null;
  return male ? "male" : "female";
}
