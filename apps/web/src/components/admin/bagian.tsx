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

import { QueueSection } from "@/components/admin/bagian-antrean";
import { OnHoldSection } from "@/components/admin/bagian-ditahan";
import { SpeakerPhotoSection } from "@/components/admin/bagian-foto-pemateri";
import { MergeSection } from "@/components/admin/bagian-gabung";
import { LectureSection } from "@/components/admin/bagian-kajian";
import { ReportSection } from "@/components/admin/bagian-laporan";
import { SettingsSection } from "@/components/admin/bagian-pengaturan";

export interface AdminSection {
  /** Nilai `?bagian=` di URL. */
  id: string;
  label: string;
  icon: LucideIcon;
  /** Kalimat pendek di bawah judul bagian. */
  description: string;
  Content: ComponentType;
}

/**
 * Bagian panel Admin, urut seperti di navigasinya. Fitur Admin baru menambah satu entri di sini. Jenis Usulan baru tidak
 * perlu: antreannya otomatis muncul di bagian Antrean.
 */
export const ADMIN_SECTIONS = [
  {
    id: "antrean",
    label: "Antrean",
    icon: Inbox,
    description: "Setujui atau tolak Usulan secara langsung.",
    Content: QueueSection,
  },
  {
    id: "laporan",
    label: "Laporan",
    icon: Flag,
    description: "Foto Jamaah yang dilaporkan tidak pantas atau spam.",
    Content: ReportSection,
  },
  {
    id: "foto-pemateri",
    label: "Foto Pemateri",
    icon: ImageUp,
    description: "Foto usulan Pengguna, tampil setelah disetujui.",
    Content: SpeakerPhotoSection,
  },
  {
    id: "ditahan",
    label: "Akun Ditahan",
    icon: ShieldAlert,
    description: "Tinjau akun yang isiannya disembunyikan.",
    Content: OnHoldSection,
  },
  {
    id: "kajian",
    label: "Kajian Berhenti",
    icon: CircleStop,
    description: "Hentikan Kajian yang sudah tidak diadakan.",
    Content: LectureSection,
  },
  {
    id: "gabung",
    label: "Gabung Pemateri",
    icon: Merge,
    description: "Satukan Pemateri yang tercatat dua kali.",
    Content: MergeSection,
  },
  {
    id: "pengaturan",
    label: "Pengaturan",
    icon: SlidersHorizontal,
    description: "Ambang verifikasi komunitas.",
    Content: SettingsSection,
  },
] as const satisfies readonly AdminSection[];

export type AdminSectionId = (typeof ADMIN_SECTIONS)[number]["id"];
