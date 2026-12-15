import { useQuery } from "@tanstack/react-query";
import { createFileRoute, notFound } from "@tanstack/react-router";
import { Card, CardContent } from "@workspace/ui/components/card";

import { AvatarInisial } from "@/components/avatar-inisial";
import { MedaliLencana, tanggalDiraih } from "@/components/lencana/lencana";
import { orpc } from "@/lib/orpc";

const profilPublik = (id: string) => orpc.profil.publik.queryOptions({ input: { id } });

export const Route = createFileRoute("/pengguna/$id")({
  loader: async ({ context, params }) => {
    try {
      return await context.queryClient.ensureQueryData(profilPublik(params.id));
    } catch (e) {
      if ((e as { code?: string }).code === "NOT_FOUND") throw notFound();
      throw e;
    }
  },
  head: ({ loaderData }) => ({
    meta: [
      { title: loaderData ? `${loaderData.namaTampilan} · Masjid Connect` : "Masjid Connect" },
    ],
  }),
  component: ProfilPublik,
  notFoundComponent: () => (
    <main className="mx-auto max-w-lg px-4 pt-16">
      <h1 className="text-2xl font-extrabold">Pengguna tidak ditemukan</h1>
    </main>
  ),
});

/** Profil publik: hanya nama tampilan, avatar inisial, dan Lencana. */
function ProfilPublik() {
  const { id } = Route.useParams();
  const { data: profil } = useQuery(profilPublik(id));
  if (!profil) return null;

  return (
    <main className="mx-auto max-w-lg px-4 pt-8 pb-6">
      <header className="grid justify-items-center text-center">
        <AvatarInisial nama={profil.namaTampilan} className="size-20 text-2xl" />
        <h1 className="mt-3 text-[22px] leading-tight font-extrabold tracking-tight">
          {profil.namaTampilan}
        </h1>
      </header>
      <Card className="mt-6">
        <CardContent className="grid gap-4">
          <h2 className="text-[15px] font-extrabold tracking-tight">Lencana</h2>
          {profil.lencana.length ? (
            <ul className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3">
              {profil.lencana.map((l) => (
                <li key={l.jenis} className="grid justify-items-center gap-1 text-center">
                  <MedaliLencana jenis={l.jenis} diraih className="size-14" />
                  <p className="text-sm font-extrabold">{l.nama}</p>
                  <p className="text-muted-foreground text-[11px]">
                    Diraih {tanggalDiraih(l.diraihPada)}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground text-sm">Belum ada Lencana.</p>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
