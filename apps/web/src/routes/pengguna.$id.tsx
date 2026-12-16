import { useQuery } from "@tanstack/react-query";
import { createFileRoute, notFound } from "@tanstack/react-router";
import { Card, CardContent } from "@workspace/ui/components/card";

import { BadgeMedal, earnedDate } from "@/components/badges/badges";
import { InitialsAvatar } from "@/components/initials-avatar";
import { orpc } from "@/lib/orpc";

const publicProfile = (id: string) => orpc.profile.public.queryOptions({ input: { id } });

export const Route = createFileRoute("/pengguna/$id")({
  loader: async ({ context, params }) => {
    try {
      return await context.queryClient.ensureQueryData(publicProfile(params.id));
    } catch (e) {
      if ((e as { code?: string }).code === "NOT_FOUND") throw notFound();
      throw e;
    }
  },
  head: ({ loaderData }) => ({
    meta: [{ title: loaderData ? `${loaderData.displayName} · Masjid Connect` : "Masjid Connect" }],
  }),
  component: PublicProfile,
  notFoundComponent: () => (
    <main className="mx-auto max-w-lg px-4 pt-16">
      <h1 className="text-2xl font-extrabold">Pengguna tidak ditemukan</h1>
    </main>
  ),
});

/** Public profile: only the display name, initials avatar, and Badges. */
function PublicProfile() {
  const { id } = Route.useParams();
  const { data: profile } = useQuery(publicProfile(id));
  if (!profile) return null;

  return (
    <main className="mx-auto max-w-lg px-4 pt-8 pb-6">
      <header className="grid justify-items-center text-center">
        <InitialsAvatar name={profile.displayName} className="size-20 text-2xl" />
        <h1 className="mt-3 text-[22px] leading-tight font-extrabold tracking-tight">
          {profile.displayName}
        </h1>
      </header>
      <Card className="mt-6">
        <CardContent className="grid gap-4">
          <h2 className="text-[15px] font-extrabold tracking-tight">Lencana</h2>
          {profile.badges.length ? (
            <ul className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3">
              {profile.badges.map((badge) => (
                <li key={badge.kind} className="grid justify-items-center gap-1 text-center">
                  <BadgeMedal kind={badge.kind} earned className="size-14" />
                  <p className="text-sm font-extrabold">{badge.name}</p>
                  <p className="text-muted-foreground text-[11px]">
                    Diraih {earnedDate(badge.earnedAt)}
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
