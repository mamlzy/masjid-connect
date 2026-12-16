import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { KOTA } from "@workspace/db/kota";
import { THEME_LABEL } from "@workspace/db/label";
import { Badge } from "@workspace/ui/components/badge";
import { Button, buttonVariants } from "@workspace/ui/components/button";
import { Card, CardContent } from "@workspace/ui/components/card";
import { LogOut, Monitor, Moon, ShieldCheck, Sun } from "lucide-react";
import { useState, type ReactNode } from "react";

import { AvatarInisial } from "@/components/avatar-inisial";
import { RingkasanKontribusi } from "@/components/lencana/lencana";
import { PengaturanNotifikasi } from "@/components/notifikasi/pengaturan-notifikasi";
import { RiwayatKehadiran } from "@/components/riwayat-kehadiran";
import { authClient, masukDenganGoogle } from "@/lib/auth-client";
import { hapusDataPengguna } from "@/lib/offline-store";
import { orpc } from "@/lib/orpc";
import { simpanTema, type ProfilSaya, type Tema } from "@/lib/tema";

export const Route = createFileRoute("/profil")({
  // ?gagal=1 is where better-auth sends us back when Google login fails.
  validateSearch: (search: Record<string, unknown>): { gagal?: true } =>
    search.gagal ? { gagal: true } : {},
  component: Profil,
});

const sesiSaya = orpc.profil.saya.queryOptions();

function Profil() {
  const { data: saya, isPending } = useQuery(sesiSaya);

  return (
    <main className="mx-auto max-w-lg px-4 pt-6">
      <h1 className="text-2xl font-extrabold tracking-tight">Profil</h1>
      <div className="mt-5 grid gap-4">
        {isPending ? (
          <p className="text-muted-foreground">Memuat…</p>
        ) : saya ? (
          <ProfilPengguna saya={saya} />
        ) : (
          <Masuk />
        )}
      </div>
    </main>
  );
}

function Masuk() {
  const { gagal } = Route.useSearch();
  const [sedang, setSedang] = useState(false);

  return (
    <Card>
      <CardContent className="grid gap-3">
        <p className="font-bold">Masuk untuk mengusulkan kajian dan mengikuti Pemateri.</p>
        {gagal ? <p className="text-destructive text-sm">Gagal masuk. Coba lagi.</p> : null}
        <Button
          size="lg"
          disabled={sedang}
          onClick={() => {
            setSedang(true);
            void masukDenganGoogle().finally(() => setSedang(false));
          }}
        >
          Masuk dengan Google
        </Button>
        <p className="text-muted-foreground text-xs">
          Foto Google-mu tidak pernah ditampilkan. Nama tampilan bisa diubah.
        </p>
      </CardContent>
    </Card>
  );
}

function ProfilPengguna({ saya }: { saya: ProfilSaya }) {
  const queryClient = useQueryClient();
  const ubah = useMutation(
    orpc.profil.ubah.mutationOptions({
      onSuccess: (profil) => queryClient.setQueryData(sesiSaya.queryKey, profil),
    }),
  );
  const keluar = useMutation({
    mutationFn: () => authClient.signOut(),
    onSuccess: async () => {
      // Offline Kajianku data belongs to this Pengguna only.
      await hapusDataPengguna(null);
      simpanTema(null);
      queryClient.setQueryData(sesiSaya.queryKey, null);
      await queryClient.invalidateQueries();
    },
  });

  return (
    <>
      <Card>
        <CardContent className="flex items-center gap-3">
          <AvatarInisial nama={saya.namaTampilan} className="size-14 text-lg" />
          <div className="min-w-0">
            <p className="truncate text-lg font-extrabold">{saya.namaTampilan}</p>
            <p className="text-muted-foreground truncate text-sm">{saya.email}</p>
          </div>
          {saya.peran === "admin" ? <Badge className="ml-auto">Admin</Badge> : null}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="grid gap-5">
          <NamaTampilan
            key={saya.namaTampilan}
            awal={saya.namaTampilan}
            menyimpan={ubah.isPending}
            simpan={(namaTampilan) => ubah.mutate({ namaTampilan })}
          />
          <PilihTema tema={saya.tema} pilih={(tema) => ubah.mutate({ tema })} />
          <label className="grid gap-1.5">
            <span className="text-sm font-bold">Kota pilihan</span>
            <select
              className="border-border bg-card h-10 rounded-lg border px-3"
              value={saya.kota ?? ""}
              onChange={(e) =>
                ubah.mutate({ kota: KOTA.find((k) => k.id === e.target.value)?.id ?? null })
              }
            >
              <option value="">Belum dipilih</option>
              {KOTA.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.nama}
                </option>
              ))}
            </select>
          </label>
          {ubah.isError ? <p className="text-destructive text-sm">Gagal menyimpan.</p> : null}
        </CardContent>
      </Card>

      <PengaturanNotifikasi />

      {saya.peran === "admin" ? (
        <Link to="/admin" className={buttonVariants({ variant: "soft" })}>
          <ShieldCheck />
          Buka Panel Admin
        </Link>
      ) : null}

      <RingkasanKontribusi />

      <RiwayatKehadiran />

      <Button variant="destructive" disabled={keluar.isPending} onClick={() => keluar.mutate()}>
        <LogOut />
        Keluar
      </Button>
    </>
  );
}

function NamaTampilan(props: { awal: string; menyimpan: boolean; simpan: (v: string) => void }) {
  const [nama, setNama] = useState(props.awal);
  const bersih = nama.trim();
  const berubah = bersih !== props.awal && bersih.length > 0 && bersih.length <= 40;

  return (
    <form
      className="grid gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        if (berubah) props.simpan(bersih);
      }}
    >
      <label htmlFor="nama-tampilan" className="text-sm font-bold">
        Nama tampilan
      </label>
      <div className="flex gap-2">
        <input
          id="nama-tampilan"
          className="border-border bg-card h-10 min-w-0 flex-1 rounded-lg border px-3"
          value={nama}
          maxLength={40}
          onChange={(e) => setNama(e.target.value)}
        />
        <Button type="submit" variant="soft" disabled={!berubah || props.menyimpan}>
          Simpan
        </Button>
      </div>
      <p className="text-muted-foreground text-xs">Tampil di kontribusimu.</p>
    </form>
  );
}

const PILIHAN_TEMA = [
  { tema: "light", label: THEME_LABEL.light, icon: <Sun /> },
  { tema: "dark", label: THEME_LABEL.dark, icon: <Moon /> },
  { tema: "system", label: THEME_LABEL.system, icon: <Monitor /> },
] as const satisfies { tema: Tema; label: string; icon: ReactNode }[];

function PilihTema({ tema, pilih }: { tema: Tema; pilih: (t: Tema) => void }) {
  return (
    <fieldset className="grid gap-1.5">
      <legend className="mb-1.5 text-sm font-bold">Tema</legend>
      <div className="grid grid-cols-3 gap-2">
        {PILIHAN_TEMA.map((p) => (
          <Button
            key={p.tema}
            variant={p.tema === tema ? "soft" : "outline"}
            aria-pressed={p.tema === tema}
            onClick={() => pilih(p.tema)}
          >
            {p.icon}
            {p.label}
          </Button>
        ))}
      </div>
    </fieldset>
  );
}
