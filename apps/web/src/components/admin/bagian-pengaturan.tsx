import { useMutation, useQuery } from "@tanstack/react-query";
import { Button } from "@workspace/ui/components/button";
import { Field, FieldDescription, FieldLabel } from "@workspace/ui/components/field";
import { Input } from "@workspace/ui/components/input";
import { useState } from "react";

import { useSegarkanSetelahAksi } from "@/lib/admin";
import { orpc, type Outputs } from "@/lib/orpc";

type Ambang = Outputs["pengaturan"]["ambang"];

/** Ambang verifikasi (ADR 0005). Usulan yang memenuhi ambang baru langsung berpindah status. */
export function BagianPengaturan() {
  const ambang = useQuery(orpc.pengaturan.ambang.queryOptions());
  if (ambang.isError) return <p className="text-destructive text-sm">Gagal memuat pengaturan.</p>;
  if (ambang.isPending) return <div className="bg-secondary h-56 animate-pulse rounded-xl" />;
  return <FormAmbang awal={ambang.data} />;
}

function FormAmbang({ awal }: { awal: Ambang }) {
  const [konfirmasi, setKonfirmasi] = useState(String(awal.ambangKonfirmasi));
  const [skor, setSkor] = useState(String(awal.ambangSkor));
  const segarkan = useSegarkanSetelahAksi();
  const ubah = useMutation(orpc.pengaturan.ubahAmbang.mutationOptions({ onSuccess: segarkan }));
  const nilai = { ambangKonfirmasi: Number(konfirmasi), ambangSkor: Number(skor) };
  const berubah =
    nilai.ambangKonfirmasi !== awal.ambangKonfirmasi || nilai.ambangSkor !== awal.ambangSkor;

  return (
    <form
      className="bg-card shadow-soft grid gap-5 rounded-xl border p-4"
      onSubmit={(e) => {
        e.preventDefault();
        ubah.mutate(nilai);
      }}
    >
      <div className="grid gap-5 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor="ambang-konfirmasi">Konfirmasi benar minimal</FieldLabel>
          <Input
            id="ambang-konfirmasi"
            type="number"
            inputMode="numeric"
            min={1}
            max={50}
            value={konfirmasi}
            onChange={(e) => setKonfirmasi(e.target.value)}
          />
          <FieldDescription>Dari akun berbeda, untuk menjadi Terverifikasi.</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="ambang-skor">Ambang skor bersih</FieldLabel>
          <Input
            id="ambang-skor"
            type="number"
            inputMode="numeric"
            min={1}
            max={50}
            value={skor}
            onChange={(e) => setSkor(e.target.value)}
          />
          <FieldDescription>
            Terverifikasi pada skor ≥ +{skor || "?"}, Ditolak pada skor ≤ −{skor || "?"}.
          </FieldDescription>
        </Field>
      </div>
      {ubah.isError ? <p className="text-destructive text-sm">{ubah.error.message}</p> : null}
      {ubah.isSuccess && !berubah ? (
        <p className="text-primary-ink text-sm font-semibold">
          Tersimpan. Usulan yang memenuhi ambang baru sudah berpindah status.
        </p>
      ) : null}
      <Button type="submit" className="justify-self-end" disabled={!berubah || ubah.isPending}>
        {ubah.isPending ? "Menyimpan…" : "Simpan ambang"}
      </Button>
    </form>
  );
}
