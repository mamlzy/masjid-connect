import {
  CircleStop,
  Flag,
  ImageUp,
  Inbox,
  Merge,
  ShieldAlert,
  SlidersHorizontal,
  type LucideIcon,
} from "lucide-react";
import type { ComponentType } from "react";

import { BagianAntrean } from "@/components/admin/bagian-antrean";
import { BagianDitahan } from "@/components/admin/bagian-ditahan";
import { BagianFotoPemateri } from "@/components/admin/bagian-foto-pemateri";
import { BagianGabung } from "@/components/admin/bagian-gabung";
import { BagianKajian } from "@/components/admin/bagian-kajian";
import { BagianLaporan } from "@/components/admin/bagian-laporan";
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
 * Bagian panel Admin, urut seperti di navigasinya. Fitur Admin baru menambah satu entri di sini. Jenis Usulan baru tidak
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
    id: "laporan",
    label: "Laporan",
    ikon: Flag,
    keterangan: "Foto Jamaah yang dilaporkan tidak pantas atau spam.",
    Isi: BagianLaporan,
  },
  {
    id: "foto-pemateri",
    label: "Foto Pemateri",
    ikon: ImageUp,
    keterangan: "Foto usulan Pengguna, tampil setelah disetujui.",
    Isi: BagianFotoPemateri,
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
    id: "gabung",
    label: "Gabung Pemateri",
    ikon: Merge,
    keterangan: "Satukan Pemateri yang tercatat dua kali.",
    Isi: BagianGabung,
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
