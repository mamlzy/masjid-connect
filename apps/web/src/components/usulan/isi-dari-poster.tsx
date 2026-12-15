import { useQueryClient } from "@tanstack/react-query";
import { bacaPoster, calonPemateri, type HasilPoster } from "@workspace/poster";
import { Badge } from "@workspace/ui/components/badge";
import { Button } from "@workspace/ui/components/button";
import { Card, CardContent } from "@workspace/ui/components/card";
import { ImageUp, ScanText } from "lucide-react";
import { useRef, useState } from "react";

import { orpc } from "@/lib/orpc";
import { ocrPoster, type PemateriCari, type ProgresOcr } from "@/lib/poster";

type Keadaan =
  | { jenis: "diam" }
  | { jenis: "selesai"; terisi: number; ragu: number }
  | { jenis: "berjalan"; progres: ProgresOcr }
  | { jenis: "gagal"; pesan: string };

const MAKS_CALON = 5;

/**
 * Isi form Usulan dari foto poster: OCR di browser, lalu pembaca teks poster. Hanya mengisi
 * form; Pengguna tetap meninjau dan menekan kirim sendiri.
 */
export function IsiDariPoster({
  hariIni,
  onHasil,
}: {
  hariIni: string;
  /** Mengisi form; mengembalikan jumlah kolom yang terisi dan yang kurang yakin. */
  onHasil: (hasil: HasilPoster<PemateriCari>) => { terisi: number; ragu: number };
}) {
  const queryClient = useQueryClient();
  const masukan = useRef<HTMLInputElement>(null);
  const [keadaan, setKeadaan] = useState<Keadaan>({ jenis: "diam" });

  const baca = async (berkas: File) => {
    try {
      const teks = await ocrPoster(berkas, (progres) => setKeadaan({ jenis: "berjalan", progres }));
      // Cocokkan nama di poster dengan Pemateri yang sudah ada (nama dan alias).
      const hasilCari = await Promise.all(
        calonPemateri(teks)
          .slice(0, MAKS_CALON)
          .map((q) =>
            queryClient
              .fetchQuery(orpc.pemateri.cari.queryOptions({ input: { q } }))
              .catch(() => []),
          ),
      );
      const pemateri = [...new Map(hasilCari.flat().map((p) => [p.id, p])).values()];
      setKeadaan({ jenis: "selesai", ...onHasil(bacaPoster(teks, { hariIni, pemateri })) });
    } catch {
      setKeadaan({ jenis: "gagal", pesan: "Poster gagal dibaca. Coba foto lain atau isi manual." });
    }
  };

  const berjalan = keadaan.jenis === "berjalan";

  return (
    <Card>
      <CardContent className="grid gap-3">
        <div className="flex items-start gap-3">
          <ScanText className="text-primary mt-0.5 size-5 shrink-0" />
          <div className="grid gap-0.5">
            <p className="text-sm font-bold">Punya posternya?</p>
            <p className="text-muted-foreground text-xs">
              Foto atau unggah poster, form terisi otomatis. Dibaca di perangkatmu.
            </p>
          </div>
        </div>
        <input
          ref={masukan}
          type="file"
          accept="image/*"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => {
            const berkas = e.target.files?.[0];
            e.target.value = "";
            if (berkas) void baca(berkas);
          }}
        />
        {berjalan ? (
          <Progres progres={keadaan.progres} />
        ) : (
          <Button type="button" variant="soft" onClick={() => masukan.current?.click()}>
            <ImageUp /> Pilih foto poster
          </Button>
        )}
        {keadaan.jenis === "selesai" ? (
          <output className="text-xs font-semibold">
            {keadaan.terisi === 0
              ? "Tidak ada yang terbaca dari poster ini. Isi manual, ya."
              : keadaan.ragu
                ? `${keadaan.terisi} bagian terisi. Cek yang bertanda Periksa, lalu kirim.`
                : `${keadaan.terisi} bagian terisi. Tinjau dulu, lalu kirim.`}
          </output>
        ) : null}
        {keadaan.jenis === "gagal" ? (
          <p role="alert" className="text-destructive text-xs font-semibold">
            {keadaan.pesan}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

function Progres({ progres }: { progres: ProgresOcr }) {
  const persen = Math.round(progres.progres * 100);
  const membaca = progres.tahap === "membaca";
  return (
    <div className="grid gap-1.5">
      {/* Tanpa `value` saat memuat: bar tak tentu, karena unduhan pustaka tidak berpersen. */}
      <progress
        aria-label="Membaca poster"
        max={100}
        value={membaca ? persen : undefined}
        className="[&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-secondary [&::-webkit-progress-value]:bg-primary h-2 w-full appearance-none overflow-hidden rounded-full [&::-webkit-progress-value]:transition-[width]"
      />
      <p className="text-muted-foreground text-xs" aria-live="polite">
        {membaca ? `Membaca poster… ${persen}%` : "Menyiapkan pembaca…"}
      </p>
    </div>
  );
}

/** Penanda kolom hasil poster yang kurang yakin. */
export function TandaPeriksa({ tampil }: { tampil: boolean }) {
  if (!tampil) return null;
  return (
    <Badge variant="destructive" className="ml-2 align-middle">
      Periksa
    </Badge>
  );
}
