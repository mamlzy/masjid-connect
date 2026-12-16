import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation } from "@tanstack/react-router";
import { EXCEPTION_KIND_LABEL } from "@workspace/db/label";
import { Button } from "@workspace/ui/components/button";
import { Field, FieldError, FieldLabel } from "@workspace/ui/components/field";
import { Input } from "@workspace/ui/components/input";
import { ToggleGroup, ToggleGroupItem } from "@workspace/ui/components/toggle-group";
import { cn } from "@workspace/ui/lib/utils";
import { PencilLine } from "lucide-react";
import { useId, useState } from "react";

import {
  TombolKonfirmasi,
  useRingkasanKonfirmasi,
} from "@/components/konfirmasi/tombol-konfirmasi";
import { PilihPemateri } from "@/components/usulan/pilih-pemateri";
import { masukDenganGoogle } from "@/lib/auth-client";
import { orpc } from "@/lib/orpc";
import {
  keInputPerubahan,
  sesiBisaDicatat,
  validasiPerubahan,
  type IsianPerubahan,
  type JenisPerubahan,
} from "@/lib/perubahan";
import { formatTanggalPendek, type SesiTempat } from "@/lib/tempat";
import { useSekarang } from "@/lib/use-sekarang";

/**
 * Bagian Perubahan di bawah KartuSesi: tombol Konfirmasi untuk Perubahan yang masih
 * info jamaah, dan "Ada perubahan?" untuk mencatat libur, ganti Pemateri, atau ganti jam.
 */
export function PerubahanSesi({
  kajianId,
  sesi,
  hariIni,
}: {
  kajianId: string;
  sesi: SesiTempat;
  /** Tanggal hari ini di zona Tempat. */
  hariIni: string;
}) {
  const sekarang = useSekarang();
  const usulan = sesi.perubahan.filter((p) => p.status === "proposed");
  const ringkasan = useRingkasanKonfirmasi(
    "exception",
    usulan.map((p) => p.id),
  );
  // Sebelum hydration belum ada jam perangkat: tombol baru muncul setelahnya.
  const bisaCatat = sekarang !== null && sesiBisaDicatat(sesi, hariIni, sekarang);

  return (
    <>
      {usulan.map((p) => {
        const r = ringkasan.get(p.id);
        return r ? (
          <TombolKonfirmasi
            key={p.id}
            jenis="exception"
            ringkasan={r}
            judul={`${EXCEPTION_KIND_LABEL[p.jenis]}: info ini benar?`}
            className="mt-1"
          />
        ) : null;
      })}
      {bisaCatat ? <CatatPerubahan kajianId={kajianId} sesi={sesi} /> : null}
    </>
  );
}

function CatatPerubahan({ kajianId, sesi }: { kajianId: string; sesi: SesiTempat }) {
  const [buka, setBuka] = useState(false);
  const { data: saya } = useQuery(orpc.profil.saya.queryOptions());
  const lokasi = useLocation();

  if (!buka) {
    return (
      <Button
        size="sm"
        variant="ghost"
        className="text-muted-foreground justify-self-start"
        onClick={() => (saya ? setBuka(true) : masukDenganGoogle(lokasi.href))}
      >
        <PencilLine />
        Ada perubahan?
      </Button>
    );
  }
  return <FormPerubahan kajianId={kajianId} sesi={sesi} onTutup={() => setBuka(false)} />;
}

const ISIAN_AWAL: IsianPerubahan = { jenis: "cancelled", pemateri: [], jam: "" };

function FormPerubahan({
  kajianId,
  sesi,
  onTutup,
}: {
  kajianId: string;
  sesi: SesiTempat;
  onTutup: () => void;
}) {
  const id = useId();
  const queryClient = useQueryClient();
  const boleh = useQuery(orpc.perubahan.bolehCatat.queryOptions());
  const [isian, setIsian] = useState<IsianPerubahan>(ISIAN_AWAL);
  const [dikirim, setDikirim] = useState(false);
  const [sudahAda, setSudahAda] = useState(false);
  const kesalahan = dikirim ? validasiPerubahan(isian) : {};

  const catat = useMutation(
    orpc.perubahan.catat.mutationOptions({
      onSuccess: async (hasil) => {
        if (hasil.hasil === "sudah_ada") {
          setSudahAda(true);
          return;
        }
        await Promise.all(
          [
            orpc.tempat,
            orpc.sesi,
            orpc.kajianku,
            orpc.pemateri,
            orpc.konfirmasi,
            orpc.usulan,
            orpc.admin,
          ].map((r) => queryClient.invalidateQueries({ queryKey: r.key() })),
        );
        onTutup();
      },
    }),
  );

  const kirim = (e: React.FormEvent) => {
    e.preventDefault();
    setDikirim(true);
    setSudahAda(false);
    if (Object.keys(validasiPerubahan(isian)).length) return;
    if (isian.jenis === "speaker_changed" && !isian.pemateri.length) return;
    catat.mutate(keInputPerubahan(kajianId, sesi.tanggal, isian));
  };

  return (
    <form
      onSubmit={kirim}
      aria-labelledby={`${id}-judul`}
      className="bg-secondary/60 mt-1 grid gap-3 rounded-lg p-3"
    >
      <div className="grid gap-0.5">
        <h5 id={`${id}-judul`} className="text-sm font-extrabold">
          Perubahan {formatTanggalPendek(sesi.tanggal)}
        </h5>
        <p className="text-muted-foreground text-xs">
          Hanya untuk Sesi ini. Langsung tampil sebagai info jamaah sampai dikonfirmasi.
        </p>
      </div>

      {boleh.data && !boleh.data.boleh ? (
        <p className="text-muted-foreground text-sm">{boleh.data.alasan}</p>
      ) : (
        <>
          <ToggleGroup<JenisPerubahan>
            aria-label="Jenis perubahan"
            deselectable={false}
            value={[isian.jenis]}
            onValueChange={([v]) => v && setIsian({ ...isian, jenis: v })}
          >
            {(Object.keys(EXCEPTION_KIND_LABEL) as JenisPerubahan[]).map((k) => (
              <ToggleGroupItem key={k} value={k}>
                {EXCEPTION_KIND_LABEL[k]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>

          {isian.jenis === "speaker_changed" ? (
            <div className="grid gap-1.5">
              <span className="text-sm font-semibold">Pemateri pengganti</span>
              <PilihPemateri
                nilai={isian.pemateri}
                onUbah={(pemateri) => setIsian({ ...isian, pemateri })}
                kesalahan={kesalahan}
              />
              {dikirim && !isian.pemateri.length ? (
                <p role="alert" className="text-destructive text-xs font-semibold">
                  Pilih minimal satu Pemateri pengganti
                </p>
              ) : null}
            </div>
          ) : null}

          {isian.jenis === "time_changed" ? (
            <Field data-invalid={!!kesalahan.jam || undefined}>
              <FieldLabel htmlFor={`${id}-jam`}>Jam baru (waktu setempat)</FieldLabel>
              <Input
                id={`${id}-jam`}
                type="time"
                value={isian.jam}
                aria-invalid={!!kesalahan.jam || undefined}
                onChange={(e) => setIsian({ ...isian, jam: e.target.value })}
                className="w-36"
              />
              {kesalahan.jam ? <FieldError>{kesalahan.jam}</FieldError> : null}
            </Field>
          ) : null}

          {catat.isError || sudahAda ? (
            <p
              role="alert"
              className={cn("text-xs font-semibold", catat.isError && "text-destructive")}
            >
              {catat.isError
                ? catat.error.message
                : "Perubahan yang sama sudah dicatat. Beri Konfirmasi di kartu ini."}
            </p>
          ) : null}
        </>
      )}

      <div className="flex justify-end gap-2">
        <Button type="button" size="sm" variant="ghost" onClick={onTutup}>
          Batal
        </Button>
        {boleh.data?.boleh ? (
          <Button type="submit" size="sm" disabled={catat.isPending}>
            Simpan
          </Button>
        ) : null}
      </div>
    </form>
  );
}
