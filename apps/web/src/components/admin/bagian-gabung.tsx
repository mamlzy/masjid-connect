import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { ArrowDown, Merge, Search, X } from "lucide-react";
import { useId, useState } from "react";

import { AvatarPemateri } from "@/components/avatar-pemateri";
import { useSegarkanSetelahAksi } from "@/lib/admin";
import { orpc, type Outputs } from "@/lib/orpc";
import { namaLengkap } from "@/lib/pemateri";
import { useDebounce } from "@/lib/use-debounce";

type PemateriPilihan = Outputs["pemateri"]["cari"][number];

/** Gabungkan dua Pemateri dobel: Kajian, alias, dan pengikut sumber pindah ke tujuan. */
export function BagianGabung() {
  const [sumber, setSumber] = useState<PemateriPilihan | null>(null);
  const [tujuan, setTujuan] = useState<PemateriPilihan | null>(null);
  const [yakin, setYakin] = useState(false);
  const [selesai, setSelesai] = useState<{ sumber: string; tujuan: PemateriPilihan } | null>(null);
  const segarkan = useSegarkanSetelahAksi();
  const gabung = useMutation(
    orpc.admin.pemateri.gabung.mutationOptions({
      onSuccess: async () => {
        setSelesai({ sumber: namaLengkap(sumber!), tujuan: tujuan! });
        setSumber(null);
        setTujuan(null);
        setYakin(false);
        await segarkan();
      },
    }),
  );
  const sama = !!sumber && sumber.id === tujuan?.id;

  return (
    <section className="grid max-w-xl gap-4" aria-label="Gabung Pemateri">
      <p className="text-muted-foreground text-sm">
        Untuk Pemateri yang tercatat dua kali (misal “UAH” dan “Adi Hidayat”). Nama sumber menjadi
        alias tujuan, jadi pencarian dengan nama lama tetap menemukannya.
      </p>

      {selesai ? (
        <output className="bg-primary-soft text-primary-ink block rounded-lg px-3 py-2 text-sm">
          {selesai.sumber} digabung ke{" "}
          <Link
            to="/pemateri/$id"
            params={{ id: selesai.tujuan.id }}
            className="font-bold underline"
          >
            {namaLengkap(selesai.tujuan)}
          </Link>
          .
        </output>
      ) : null}

      <PilihPemateri
        label="Sumber (dihapus dari pencarian)"
        terpilih={sumber}
        onPilih={(p) => {
          setSumber(p);
          setYakin(false);
          setSelesai(null);
        }}
      />
      <ArrowDown className="text-muted-foreground size-5 justify-self-center" />
      <PilihPemateri
        label="Tujuan (yang dipertahankan)"
        terpilih={tujuan}
        onPilih={(p) => {
          setTujuan(p);
          setYakin(false);
          setSelesai(null);
        }}
      />

      {sama ? <p className="text-destructive text-sm">Pilih dua Pemateri yang berbeda.</p> : null}
      {gabung.error ? <p className="text-destructive text-sm">{gabung.error.message}</p> : null}

      {sumber && tujuan && !sama ? (
        yakin ? (
          <div className="bg-card grid gap-2 rounded-xl border p-3">
            <p className="text-sm">
              Gabungkan <b>{namaLengkap(sumber)}</b> ke <b>{namaLengkap(tujuan)}</b>? Ini tidak bisa
              dibatalkan.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" disabled={gabung.isPending} onClick={() => setYakin(false)}>
                Batal
              </Button>
              <Button
                variant="destructive"
                disabled={gabung.isPending}
                onClick={() => gabung.mutate({ sumberId: sumber.id, tujuanId: tujuan.id })}
              >
                {gabung.isPending ? "Menggabungkan…" : "Ya, gabungkan"}
              </Button>
            </div>
          </div>
        ) : (
          <Button onClick={() => setYakin(true)}>
            <Merge />
            Gabungkan
          </Button>
        )
      ) : null}
    </section>
  );
}

function PilihPemateri({
  label,
  terpilih,
  onPilih,
}: {
  label: string;
  terpilih: PemateriPilihan | null;
  onPilih: (p: PemateriPilihan | null) => void;
}) {
  const id = useId();
  const [q, setQ] = useState("");
  const kata = useDebounce(q.trim(), 300);
  const hasil = useQuery({
    ...orpc.pemateri.cari.queryOptions({ input: { q: kata } }),
    enabled: !terpilih && kata.length >= 2,
    placeholderData: keepPreviousData,
  });

  if (terpilih) {
    return (
      <div className="grid gap-1.5">
        <p className="text-xs font-bold">{label}</p>
        <div className="bg-card flex items-center gap-3 rounded-xl border p-3">
          <AvatarPemateri gender={terpilih.gender} className="size-9" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-extrabold">{namaLengkap(terpilih)}</p>
            {terpilih.alias.length ? (
              <p className="text-muted-foreground truncate text-xs">{terpilih.alias.join(", ")}</p>
            ) : null}
          </div>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Ganti ${label.toLowerCase()}`}
            onClick={() => onPilih(null)}
          >
            <X />
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-xs font-bold">
        {label}
      </label>
      <div className="relative">
        <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
        <Input
          id={id}
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Nama atau alias Pemateri"
          className="pl-9"
        />
      </div>
      {kata.length < 2 ? null : hasil.isError ? (
        <p className="text-destructive text-sm">Gagal mencari.</p>
      ) : !hasil.data ? (
        <div className="bg-secondary h-12 animate-pulse rounded-xl" />
      ) : hasil.data.length ? (
        <ul className="divide-border bg-card grid divide-y rounded-xl border">
          {hasil.data.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                className="hover:bg-secondary flex w-full items-center gap-3 px-3 py-2 text-left"
                onClick={() => {
                  onPilih(p);
                  setQ("");
                }}
              >
                <AvatarPemateri gender={p.gender} className="size-8" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold">{namaLengkap(p)}</span>
                  {p.alias.length ? (
                    <span className="text-muted-foreground block truncate text-xs">
                      {p.alias.join(", ")}
                    </span>
                  ) : null}
                </span>
                <span className="text-muted-foreground text-xs">
                  {p.status === "proposed" ? "Usulan" : "Terverifikasi"}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground text-sm">Tidak ada Pemateri yang cocok.</p>
      )}
    </div>
  );
}
