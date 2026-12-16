import { PRAYER_LABEL } from "@workspace/db/label";
import { HARI, namaHari, SHOLAT, type Hari, type NamaSholat } from "@workspace/jadwal";
import {
  FieldDescription,
  FieldError,
  FieldLegend,
  FieldSet,
} from "@workspace/ui/components/field";
import { Input } from "@workspace/ui/components/input";
import { ToggleGroup, ToggleGroupItem } from "@workspace/ui/components/toggle-group";
import type { ReactNode } from "react";

import type { IsianKajian, JenisPola, KesalahanIsian } from "@/lib/usulan-kajian";

const JENIS_POLA: Record<JenisPola, string> = {
  weekly: "Mingguan",
  monthly: "Bulanan",
  one_off: "Sekali",
};

const NAMA_HARI = Object.fromEntries(HARI.map((h) => [h, namaHari(h)])) as Record<Hari, string>;
const NAMA_SHOLAT_OPSI = Object.fromEntries(SHOLAT.map((s) => [s, PRAYER_LABEL[s]])) as Record<
  NamaSholat,
  string
>;

export type IsianJadwalKajian = Pick<
  IsianKajian,
  | "jenisPola"
  | "hariMingguan"
  | "hariBulanan"
  | "pekanKe"
  | "tanggal"
  | "jenisWaktu"
  | "jam"
  | "sholat"
>;

/** Fieldset Jadwal (pola) dan Waktu dari form Kajian, dipakai form Usulan dan Usulan Edit. */
export function IsianJadwal({
  isian,
  kesalahan,
  hariIni,
  ubah,
  tanda,
}: {
  isian: IsianJadwalKajian;
  kesalahan: KesalahanIsian;
  /** Tanggal hari ini di Tempat; tanggal Sekali tidak boleh sebelum ini. */
  hariIni: string;
  ubah: (sebagian: Partial<IsianJadwalKajian>) => void;
  /** Penanda tambahan di judul fieldset (misal "Periksa" dari poster). */
  tanda?: { pola?: ReactNode; waktu?: ReactNode };
}) {
  return (
    <>
      <FieldSet>
        <FieldLegend>
          Jadwal
          {tanda?.pola}
        </FieldLegend>
        <Pilihan
          label="Jenis jadwal"
          nilai={isian.jenisPola}
          opsi={JENIS_POLA}
          onUbah={(jenisPola) => ubah({ jenisPola })}
        />
        {isian.jenisPola === "weekly" ? (
          <PilihanBanyak
            label="Hari"
            nilai={isian.hariMingguan}
            opsi={NAMA_HARI}
            onUbah={(hariMingguan) => ubah({ hariMingguan })}
          />
        ) : isian.jenisPola === "monthly" ? (
          <>
            <Pilihan
              label="Hari"
              nilai={isian.hariBulanan}
              opsi={NAMA_HARI}
              onUbah={(hariBulanan) => ubah({ hariBulanan })}
            />
            <PilihanBanyak
              label="Pekan ke-"
              nilai={isian.pekanKe.map(String)}
              opsi={{ 1: "1", 2: "2", 3: "3", 4: "4", 5: "5" }}
              onUbah={(pekan) => ubah({ pekanKe: pekan.map(Number) })}
            />
            <FieldDescription>Misal Sabtu pekan ke-1 dan ke-3 setiap bulan.</FieldDescription>
          </>
        ) : (
          <Input
            type="date"
            aria-label="Tanggal"
            min={hariIni}
            value={isian.tanggal}
            aria-invalid={kesalahan.pola ? true : undefined}
            onValueChange={(tanggal) => ubah({ tanggal })}
          />
        )}
        <FieldError>{kesalahan.pola}</FieldError>
      </FieldSet>

      <FieldSet>
        <FieldLegend>
          Waktu
          {tanda?.waktu}
        </FieldLegend>
        <Pilihan
          label="Jenis waktu"
          nilai={isian.jenisWaktu}
          opsi={{ fixed: "Jam pasti", after_prayer: "Ba'da sholat" }}
          onUbah={(jenisWaktu) => ubah({ jenisWaktu })}
        />
        {isian.jenisWaktu === "fixed" ? (
          <Input
            type="time"
            aria-label="Jam mulai"
            value={isian.jam}
            aria-invalid={kesalahan.waktu ? true : undefined}
            onValueChange={(jam) => ubah({ jam })}
            className="w-36"
          />
        ) : (
          <Pilihan
            label="Sholat"
            nilai={isian.sholat}
            opsi={NAMA_SHOLAT_OPSI}
            onUbah={(sholat) => ubah({ sholat })}
          />
        )}
        <FieldError>{kesalahan.waktu}</FieldError>
      </FieldSet>
    </>
  );
}

/** Pilih satu dari beberapa chip. */
export function Pilihan<T extends string>({
  label,
  nilai,
  opsi,
  onUbah,
}: {
  label: string;
  nilai: T | null;
  opsi: Record<T, ReactNode>;
  onUbah: (nilai: T) => void;
}) {
  return (
    <ToggleGroup<T>
      aria-label={label}
      deselectable={false}
      value={nilai ? [nilai] : []}
      onValueChange={([v]) => v && onUbah(v)}
    >
      {(Object.keys(opsi) as T[]).map((k) => (
        <ToggleGroupItem key={k} value={k}>
          {opsi[k]}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

/** Pilih nol atau lebih chip. */
export function PilihanBanyak<T extends string>({
  label,
  nilai,
  opsi,
  onUbah,
}: {
  label: string;
  nilai: T[];
  opsi: Record<T, ReactNode>;
  onUbah: (nilai: T[]) => void;
}) {
  return (
    <ToggleGroup<T> aria-label={label} multiple value={nilai} onValueChange={onUbah}>
      {(Object.keys(opsi) as T[]).map((k) => (
        <ToggleGroupItem key={k} value={k}>
          {opsi[k]}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
