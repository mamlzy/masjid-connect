import { useQuery } from "@tanstack/react-query";
import { genderDariGelar, GELAR_UMUM, type Gender } from "@workspace/db/gelar";
import { Badge } from "@workspace/ui/components/badge";
import { Button } from "@workspace/ui/components/button";
import { Field, FieldError, FieldLabel } from "@workspace/ui/components/field";
import { Input } from "@workspace/ui/components/input";
import { ToggleGroup, ToggleGroupItem } from "@workspace/ui/components/toggle-group";
import { Plus, Search, X } from "lucide-react";
import { useDeferredValue, useId, useState } from "react";

import { AvatarPemateri } from "@/components/avatar-pemateri";
import { orpc } from "@/lib/orpc";
import { namaPemateri } from "@/lib/tempat";
import type { KesalahanIsian, PemateriIsian } from "@/lib/usulan-kajian";

type PemateriBaru = Extract<PemateriIsian, { jenis: "baru" }>;

/**
 * Pemateri sebuah Kajian (nol sampai banyak): dipilih dari daftar lewat pencarian nama
 * atau alias, atau diusulkan baru. Gender hanya ditanyakan bila gelarnya netral.
 */
export function PilihPemateri({
  nilai,
  onUbah,
  kesalahan,
}: {
  nilai: PemateriIsian[];
  onUbah: (pemateri: PemateriIsian[]) => void;
  kesalahan: KesalahanIsian;
}) {
  const [cari, setCari] = useState("");
  const q = useDeferredValue(cari.trim());
  const hasil = useQuery({
    ...orpc.pemateri.cari.queryOptions({ input: { q } }),
    enabled: q.length >= 2,
    staleTime: 30_000,
  });
  const idTerpilih = new Set(nilai.flatMap((p) => (p.jenis === "ada" ? [p.id] : [])));
  const pilihan = (hasil.data ?? []).filter((p) => !idTerpilih.has(p.id));
  const ubahBaru = (kunci: string, ubah: Partial<PemateriBaru>) =>
    onUbah(nilai.map((p) => (p.jenis === "baru" && p.kunci === kunci ? { ...p, ...ubah } : p)));

  return (
    <div className="grid gap-2.5">
      {nilai.length ? (
        <ul className="grid gap-2">
          {nilai.map((p) => {
            const kunci = p.jenis === "ada" ? p.id : p.kunci;
            const hapus = () =>
              onUbah(nilai.filter((x) => (x.jenis === "ada" ? x.id : x.kunci) !== kunci));
            return p.jenis === "ada" ? (
              <li
                key={kunci}
                className="bg-card flex items-center gap-2.5 rounded-xl border px-3 py-2"
              >
                <AvatarPemateri gender={p.gender} className="size-8" />
                <span className="flex-1 text-sm font-bold">{namaPemateri(p)}</span>
                <TombolHapus onClick={hapus} nama={p.nama} />
              </li>
            ) : (
              <PemateriBaruIsian
                key={kunci}
                pemateri={p}
                onUbah={(ubah) => ubahBaru(p.kunci, ubah)}
                onHapus={hapus}
                kesalahan={kesalahan}
              />
            );
          })}
        </ul>
      ) : null}

      <div className="relative">
        <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
        <Input
          type="search"
          aria-label="Cari Pemateri"
          placeholder="Cari nama atau alias, misal UAH"
          value={cari}
          onValueChange={(v) => setCari(v)}
          className="pl-9"
        />
      </div>
      {q.length >= 2 ? (
        <ul className="bg-card divide-border divide-y overflow-hidden rounded-xl border">
          {pilihan.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                className="hover:bg-secondary flex w-full items-center gap-2.5 px-3 py-2 text-left"
                onClick={() => {
                  onUbah([
                    ...nilai,
                    { jenis: "ada", id: p.id, nama: p.nama, gelar: p.gelar, gender: p.gender },
                  ]);
                  setCari("");
                }}
              >
                <AvatarPemateri gender={p.gender} className="size-8" />
                <span className="grid flex-1">
                  <span className="text-sm font-bold">{namaPemateri(p)}</span>
                  {p.alias.length ? (
                    <span className="text-muted-foreground text-xs">{p.alias.join(", ")}</span>
                  ) : null}
                </span>
                {p.status === "proposed" ? <Badge variant="usulan">Usulan</Badge> : null}
              </button>
            </li>
          ))}
          <li>
            <button
              type="button"
              className="text-primary-ink hover:bg-secondary flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm font-bold"
              onClick={() => {
                onUbah([...nilai, pemateriBaru(cari.trim())]);
                setCari("");
              }}
            >
              <Plus className="size-4" />
              {hasil.isFetching && !pilihan.length
                ? "Mencari…"
                : `Usulkan Pemateri baru "${cari.trim()}"`}
            </button>
          </li>
        </ul>
      ) : (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="justify-self-start"
          onClick={() => onUbah([...nilai, pemateriBaru("")])}
        >
          <Plus />
          Pemateri baru
        </Button>
      )}
    </div>
  );
}

let urutBaru = 0;
function pemateriBaru(nama: string): PemateriBaru {
  urutBaru += 1;
  return { jenis: "baru", kunci: `baru-${urutBaru}`, nama, gelar: "", alias: "", gender: null };
}

function PemateriBaruIsian({
  pemateri,
  onUbah,
  onHapus,
  kesalahan,
}: {
  pemateri: PemateriBaru;
  onUbah: (ubah: Partial<PemateriBaru>) => void;
  onHapus: () => void;
  kesalahan: KesalahanIsian;
}) {
  const id = useId();
  const dariGelar = genderDariGelar(pemateri.gelar);
  const salahNama = kesalahan[`pemateri.${pemateri.kunci}.nama`];
  const salahGender = kesalahan[`pemateri.${pemateri.kunci}.gender`];

  return (
    <li className="bg-card grid gap-3 rounded-xl border border-dashed p-3">
      <div className="flex items-center gap-2">
        <AvatarPemateri gender={dariGelar ?? pemateri.gender ?? "male"} className="size-8" />
        <span className="flex-1 text-sm font-bold">Pemateri baru</span>
        <Badge variant="usulan">Usulan</Badge>
        <TombolHapus onClick={onHapus} nama={pemateri.nama || "Pemateri baru"} />
      </div>
      <div className="grid grid-cols-[7rem_1fr] gap-2">
        <Field>
          <FieldLabel htmlFor={`${id}-gelar`}>Gelar</FieldLabel>
          <Input
            id={`${id}-gelar`}
            list={`${id}-daftar-gelar`}
            placeholder="Ustadz"
            value={pemateri.gelar}
            onValueChange={(gelar) => onUbah({ gelar })}
          />
          <datalist id={`${id}-daftar-gelar`}>
            {GELAR_UMUM.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </datalist>
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-nama`}>Nama</FieldLabel>
          <Input
            id={`${id}-nama`}
            placeholder="Nama tanpa gelar"
            value={pemateri.nama}
            aria-invalid={salahNama ? true : undefined}
            onValueChange={(nama) => onUbah({ nama })}
          />
          <FieldError>{salahNama}</FieldError>
        </Field>
      </div>
      <Field>
        <FieldLabel htmlFor={`${id}-alias`}>Alias (opsional)</FieldLabel>
        <Input
          id={`${id}-alias`}
          placeholder="Pisahkan dengan koma, misal UAH, Adi Hidayat"
          value={pemateri.alias}
          onValueChange={(alias) => onUbah({ alias })}
        />
      </Field>
      {dariGelar ? null : (
        <Field>
          <FieldLabel id={`${id}-gender`}>Gender</FieldLabel>
          <ToggleGroup<Gender>
            aria-labelledby={`${id}-gender`}
            value={pemateri.gender ? [pemateri.gender] : []}
            onValueChange={([gender]) => onUbah({ gender: gender ?? null })}
          >
            <ToggleGroupItem value="male">Pria</ToggleGroupItem>
            <ToggleGroupItem value="female">Wanita</ToggleGroupItem>
          </ToggleGroup>
          <FieldError>{salahGender}</FieldError>
        </Field>
      )}
    </li>
  );
}

function TombolHapus({ onClick, nama }: { onClick: () => void; nama: string }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={`Hapus ${nama}`}
      onClick={onClick}
    >
      <X />
    </Button>
  );
}
