import type { Tx } from "../konfirmasi/target.ts";

/**
 * Peristiwa Perubahan yang perlu dikabarkan ke pengikut Kajian/Pemateri/Tempat-nya
 * (push, tiket #22).
 * - `dicatat`: Pengguna baru mencatat Perubahan (langsung tampil sebagai info jamaah).
 * - `terverifikasi`: Perubahan menjadi Terverifikasi (lewat Konfirmasi atau Admin).
 */
export type PeristiwaPerubahan = { jenis: "dicatat" | "terverifikasi"; perubahanId: string };

/**
 * Titik kait untuk #22. Dipanggil di dalam transaksi yang menyimpan Perubahan, setelah
 * barisnya ditulis, sehingga ikut batal bila transaksinya batal. Belum melakukan apa pun:
 * #22 bisa menulis antrean kirim (outbox) di sini lewat `tx`, lalu mengirim push di luar
 * transaksi. Jangan mengirim jaringan langsung dari sini.
 */
export async function kabarkanPerubahan(_tx: Tx, _peristiwa: PeristiwaPerubahan): Promise<void> {}
