import { CircleStop, Inbox, ShieldAlert, SlidersHorizontal, type LucideIcon } from "lucide-react";
import type { ComponentType } from "react";

import { BagianAntrean } from "@/components/admin/bagian-antrean";
import { BagianDitahan } from "@/components/admin/bagian-ditahan";
import { BagianKajian } from "@/components/admin/bagian-kajian";
import { BagianPengaturan } from "@/components/admin/bagian-pengaturan";

export interface BagianAdmin {
  /** Nilai `?bagian=` di URL. */
  id: string;
  label: string;
  ikon: LucideIcon;
  /** Kalimat pendek di bawah judul bagian. */
  keterangan: string;
  Isi: ComponentType;
}

/**
 * Bagian panel Admin, urut seperti di navigasinya. Fitur Admin baru (Laporan foto, foto
 * Pemateri, penggabungan Pemateri) menambah satu entri di sini. Jenis Usulan baru tidak
 * perlu: antreannya otomatis muncul di bagian Antrean.
 */
export const BAGIAN_ADMIN = [
  {
    id: "antrean",
    label: "Antrean",
    ikon: Inbox,
    keterangan: "Setujui atau tolak Usulan secara langsung.",
    Isi: BagianAntrean,
  },
  {
    id: "ditahan",
    label: "Akun Ditahan",
    ikon: ShieldAlert,
    keterangan: "Tinjau akun yang isiannya disembunyikan.",
    Isi: BagianDitahan,
  },
  {
    id: "kajian",
    label: "Kajian Berhenti",
    ikon: CircleStop,
    keterangan: "Hentikan Kajian yang sudah tidak diadakan.",
    Isi: BagianKajian,
  },
  {
    id: "pengaturan",
    label: "Pengaturan",
    ikon: SlidersHorizontal,
    keterangan: "Ambang verifikasi komunitas.",
    Isi: BagianPengaturan,
  },
] as const satisfies readonly BagianAdmin[];

export type IdBagianAdmin = (typeof BAGIAN_ADMIN)[number]["id"];
