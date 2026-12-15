import { keepPreviousData, queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "@workspace/ui/lib/utils";
import { LoaderCircle, MapPin, Search, X } from "lucide-react";
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import {
  barisKeduaTempat,
  DEBOUNCE_MS,
  gabungHasil,
  kueriCari,
  type HasilCariPeta,
  type HasilTempatCari,
} from "@/lib/cari-peta";
import { orpc } from "@/lib/orpc";
import { GEOCODER_URL } from "@/lib/peta/config";
import type { Titik } from "@/lib/peta/fokus";
import { cariAlamat, type HasilAlamat } from "@/lib/photon";
import { jarakMeter } from "@/lib/tempat";
import { useDebounce } from "@/lib/use-debounce";

type Kueri = NonNullable<ReturnType<typeof kueriCari>>;

/** Hasil untuk teks dan tengah yang sama dipakai ulang selama ini. */
const SIMPAN_MS = 60 * 60_000;

const opsiTempat = (kueri: Kueri) =>
  orpc.cari.tempat.queryOptions({ input: kueri, staleTime: SIMPAN_MS, retry: 1 });

/** Pencarian alamat mati bila `VITE_GEOCODER_URL` dikosongkan. */
const ALAMAT_AKTIF = GEOCODER_URL.trim() !== "";

// Photon dipanggil langsung dari browser (ADR 0001). Tanpa retry: error atau 429 langsung
// ditampilkan, supaya Photon publik yang sedang membatasi tidak dibanjiri ulangan.
const opsiAlamat = (kueri: Kueri) =>
  queryOptions({
    queryKey: ["photon", GEOCODER_URL, kueri],
    queryFn: ({ signal }) => cariAlamat(GEOCODER_URL, kueri, signal),
    staleTime: SIMPAN_MS,
    retry: false,
  });

const tanpaHasil = () => [];

const samaKueri = (a: Kueri | null, b: Kueri | null) =>
  a !== null &&
  b !== null &&
  a.q === b.q &&
  a.tengah.lat === b.tengah.lat &&
  a.tengah.lng === b.tengah.lng;

const namaHasil = (h: HasilCariPeta) => (h.jenis === "tempat" ? h.tempat.nama : h.alamat.nama);
const kunciHasil = (h: HasilCariPeta) => {
  if (h.jenis === "tempat") return `tempat-${h.tempat.id}`;
  const { osm, titik } = h.alamat;
  return osm ? `osm-${osm.tipe}-${osm.id}` : `titik-${titik.lat},${titik.lng}`;
};

interface Props {
  /** Tengah peta yang sedang dilihat: hasil di dekatnya didahulukan. */
  tengah: Titik;
  /** Dipanggil saat Pengguna memilih hasil. Halaman yang menjalankan aksinya (terbang, pilih). */
  onPilih: (hasil: HasilCariPeta) => void;
  /** Label kanan hasil Tempat. Default "Sudah ada di peta" (Usulkan Tempat). */
  labelTempat?: (tempat: HasilTempatCari) => ReactNode;
  className?: string;
}

/**
 * Kotak pencarian Tempat dan alamat yang melayang di atas peta (combobox + listbox). Bukan `<form>`:
 * Enter memilih hasil yang disorot dan tidak pernah mengirim formulir di sekitarnya.
 */
export function KotakCariPeta({ tengah, onPilih, labelTempat, className }: Props) {
  const queryClient = useQueryClient();
  const idDaftar = useId();
  const input = useRef<HTMLInputElement>(null);
  const [teks, setTeks] = useState("");
  const [terbuka, setTerbuka] = useState(false);
  const [sorot, setSorot] = useState(0);
  // Enter yang menunggu hasil; dibatalkan bila teks berubah lagi.
  const enterTertunda = useRef(0);

  const tertunda = useDebounce(teks, DEBOUNCE_MS);
  const kueri = kueriCari(tertunda, tengah);
  // Tempat dan alamat dicari paralel; masing-masing punya cache dan error sendiri.
  const tempat = useQuery({
    ...opsiTempat(kueri ?? { q: "", tengah }),
    enabled: terbuka && kueri !== null,
    placeholderData: keepPreviousData,
  });
  const alamat = useQuery({
    ...opsiAlamat(kueri ?? { q: "", tengah }),
    enabled: ALAMAT_AKTIF && terbuka && kueri !== null,
    placeholderData: keepPreviousData,
  });

  const siap = kueriCari(teks, tengah) !== null;
  const daftar = siap && kueri ? gabungHasil(tempat.data ?? [], alamat.data ?? []) : [];
  const indeks = Math.min(sorot, daftar.length - 1);
  const memuat = terbuka && siap && (tempat.isFetching || alamat.isFetching || tertunda !== teks);
  const tampilDaftar = terbuka && siap && (daftar.length > 0 || !memuat);

  const ubahTeks = (baru: string) => {
    enterTertunda.current++;
    setTeks(baru);
    setSorot(0);
    setTerbuka(true);
  };

  const pilih = (hasil: HasilCariPeta) => {
    enterTertunda.current++;
    setTeks(namaHasil(hasil));
    setTerbuka(false);
    setSorot(0);
    input.current?.blur();
    onPilih(hasil);
  };

  const enter = async () => {
    const sekarang = kueriCari(teks, tengah);
    if (!sekarang) return;
    // Hasil di layar sudah untuk teks ini (bukan sisa teks sebelumnya): pilih yang disorot.
    const hasilDiLayar = daftar[Math.max(indeks, 0)];
    const terkini =
      samaKueri(kueri, sekarang) &&
      tempat.isSuccess &&
      !tempat.isPlaceholderData &&
      !alamat.isPlaceholderData;
    if (terkini && hasilDiLayar) {
      pilih(hasilDiLayar);
      return;
    }
    // Debounce belum selesai (atau hasil belum lengkap): cari sekarang, lalu pilih yang teratas.
    // Tempat selalu di atas alamat, jadi Photon hanya ditunggu bila tidak ada Tempat yang cocok.
    const id = ++enterTertunda.current;
    const janjiAlamat: Promise<HasilAlamat[]> = ALAMAT_AKTIF
      ? queryClient.fetchQuery(opsiAlamat(sekarang)).catch(tanpaHasil)
      : Promise.resolve([]);
    const hasilTempat = await queryClient.fetchQuery(opsiTempat(sekarang)).catch(tanpaHasil);
    const teratas = gabungHasil(hasilTempat, hasilTempat.length ? [] : await janjiAlamat)[0];
    if (id === enterTertunda.current && teratas) pilih(teratas);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    switch (e.key) {
      case "Enter":
        // Jangan pernah mengirim formulir di sekitarnya (Usulkan Tempat).
        e.preventDefault();
        void enter();
        break;
      case "ArrowDown":
      case "ArrowUp": {
        e.preventDefault();
        if (!terbuka) return setTerbuka(true);
        if (!daftar.length) return;
        const langkah = e.key === "ArrowDown" ? 1 : -1;
        setSorot((Math.max(indeks, 0) + langkah + daftar.length) % daftar.length);
        break;
      }
      case "Escape":
        if (terbuka) {
          e.preventDefault();
          setTerbuka(false);
        }
        break;
    }
  };

  const idOpsi = (i: number) => `${idDaftar}-${i}`;

  return (
    <search className={cn("relative", className)}>
      <div className="bg-card shadow-soft focus-within:ring-primary/40 flex items-center gap-2 rounded-full border pr-1 pl-3.5 focus-within:ring-2">
        {memuat ? (
          <LoaderCircle
            aria-hidden
            className="text-muted-foreground size-4.5 shrink-0 animate-spin"
          />
        ) : (
          <Search aria-hidden className="text-muted-foreground size-4.5 shrink-0" />
        )}
        <input
          ref={input}
          type="text"
          role="combobox"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          aria-label="Cari Tempat atau alamat di peta"
          aria-autocomplete="list"
          aria-expanded={tampilDaftar}
          aria-controls={idDaftar}
          aria-activedescendant={tampilDaftar && indeks >= 0 ? idOpsi(indeks) : undefined}
          placeholder="Cari masjid, jalan, atau perumahan…"
          value={teks}
          onChange={(e) => ubahTeks(e.target.value)}
          onFocus={() => setTerbuka(true)}
          onBlur={() => setTerbuka(false)}
          onKeyDown={onKeyDown}
          className="placeholder:text-muted-foreground min-w-0 flex-1 bg-transparent py-2.5 text-[15px] font-medium outline-none"
        />
        {teks ? (
          <button
            type="button"
            aria-label="Kosongkan pencarian"
            onClick={() => {
              ubahTeks("");
              input.current?.focus();
            }}
            className="text-muted-foreground grid size-8 shrink-0 place-items-center rounded-full"
          >
            <X className="size-4" />
          </button>
        ) : null}
      </div>

      <ul
        id={idDaftar}
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-to-interactive-role, jsx-a11y/prefer-tag-over-role -- pola combobox ARIA, <datalist> tidak bisa ditata
        role="listbox"
        aria-label="Hasil pencarian"
        hidden={!tampilDaftar}
        // Ketukan pada daftar tidak boleh memindah fokus (blur menutup daftar).
        onMouseDown={(e) => e.preventDefault()}
        className={cn(
          "bg-card shadow-soft absolute inset-x-0 top-full z-30 mt-1.5 max-h-[min(22rem,60svh)] overflow-y-auto rounded-2xl border py-1 transition-opacity",
          memuat && "opacity-70",
        )}
      >
        {daftar.length === 0 ? (
          <li role="presentation" className="text-muted-foreground px-4 py-3 text-sm">
            {tempat.isError
              ? "Pencarian gagal. Coba lagi."
              : ALAMAT_AKTIF && !alamat.isError
                ? "Tidak ada hasil yang cocok."
                : "Tidak ada Tempat yang cocok."}
          </li>
        ) : (
          daftar.map((hasil, i) => (
            // Pola combobox ARIA: keyboard ditangani input (aria-activedescendant), jadi opsi
            // cukup <li role="option"> yang bisa diketuk.
            // oxlint-disable-next-line jsx-a11y/click-events-have-key-events
            <li
              key={kunciHasil(hasil)}
              id={idOpsi(i)}
              // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-to-interactive-role, jsx-a11y/prefer-tag-over-role
              role="option"
              aria-selected={i === indeks}
              onClick={() => pilih(hasil)}
              onMouseMove={() => i !== indeks && setSorot(i)}
              className={cn(
                "flex cursor-pointer items-center gap-3 px-3.5 py-2.5",
                i === indeks && "bg-muted",
              )}
            >
              {hasil.jenis === "tempat" ? (
                <BarisTempat
                  tempat={hasil.tempat}
                  jarak={jarakMeter(tengah, hasil.tempat.lokasi)}
                  label={labelTempat ? labelTempat(hasil.tempat) : <LabelSudahAda />}
                />
              ) : (
                <BarisAlamat alamat={hasil.alamat} />
              )}
            </li>
          ))
        )}
        {ALAMAT_AKTIF && alamat.isError ? (
          <li role="presentation" className="text-muted-foreground px-4 py-2 text-xs">
            Pencarian alamat sedang tidak tersedia
          </li>
        ) : null}
      </ul>
    </search>
  );
}

function BarisTempat({
  tempat,
  jarak,
  label,
}: {
  tempat: HasilTempatCari;
  jarak: number;
  label: ReactNode;
}) {
  return (
    <>
      <MapPin aria-hidden className="text-primary fill-primary-soft size-5 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-bold">{tempat.nama}</span>
        <span className="text-muted-foreground block truncate text-xs">
          {barisKeduaTempat(tempat, jarak)}
        </span>
      </span>
      {label}
    </>
  );
}

function BarisAlamat({ alamat }: { alamat: HasilAlamat }) {
  return (
    <>
      <MapPin aria-hidden className="text-muted-foreground size-5 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-bold">{alamat.nama}</span>
        {alamat.alamat ? (
          <span className="text-muted-foreground block truncate text-xs">{alamat.alamat}</span>
        ) : null}
      </span>
    </>
  );
}

function LabelSudahAda() {
  return (
    <span className="bg-primary-soft text-primary-ink shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold">
      Sudah ada di peta
    </span>
  );
}
