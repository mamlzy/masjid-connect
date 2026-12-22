import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { buttonVariants } from "@workspace/ui/components/button";
import { Card, CardContent } from "@workspace/ui/components/card";
import { ChevronLeft, UserRound } from "lucide-react";

import {
  BadgeMedal,
  earnedDate,
  type MyContributions,
  type MyBadge,
} from "@/components/badges/badges";
import { SignInFirst } from "@/components/proposal/sign-in-first";
import { orpc } from "@/lib/orpc";

export const Route = createFileRoute("/profil_/kontribusiku")({
  head: () => ({ meta: [{ title: "Kontribusiku · Masjid Connect" }] }),
  component: MyContributionsPage,
});

function MyContributionsPage() {
  const { data: me, isPending: loadingOccurrences } = useQuery(orpc.profile.me.queryOptions());
  const contributions = useQuery({ ...orpc.myContributions.summary.queryOptions(), enabled: !!me });

  return (
    <main className="mx-auto max-w-lg px-4 pt-6 pb-6">
      <div className="flex items-center gap-3">
        <Link
          to="/profil"
          aria-label="Kembali ke Profil"
          className="bg-card shadow-soft grid size-9 place-items-center rounded-full"
        >
          <ChevronLeft className="size-5" />
        </Link>
        <h1 className="text-2xl font-extrabold tracking-tight">Kontribusiku</h1>
      </div>
      <div className="mt-5 grid gap-4">
        {loadingOccurrences || (me && contributions.isPending) ? (
          <p className="text-muted-foreground">Memuat…</p>
        ) : !me ? (
          <SignInFirst
            message="Masuk untuk melihat kontribusimu."
            returnTo="/profil/kontribusiku"
          />
        ) : contributions.data ? (
          <>
            <Counts count={contributions.data.count} />
            <BadgeList badges={contributions.data.badges} />
            <Link
              to="/pengguna/$id"
              params={{ id: me.id }}
              className={buttonVariants({ variant: "soft" })}
            >
              <UserRound />
              Lihat profil publik
            </Link>
          </>
        ) : (
          <p className="text-destructive text-sm">Gagal memuat kontribusi.</p>
        )}
      </div>
    </main>
  );
}

const COUNT_ROWS = [
  ["lecture", "Kajian"],
  ["place", "Tempat baru"],
  ["exception", "Perubahan"],
  ["editProposal", "Usulan Edit"],
  ["confirmation", "Konfirmasi sejalan"],
  ["photo", "Foto Jamaah"],
] as const satisfies [keyof MyContributions["count"], string][];

function Counts({ count }: { count: MyContributions["count"] }) {
  return (
    <Card>
      <CardContent className="grid gap-3">
        <h2 className="text-[15px] font-extrabold tracking-tight">Terverifikasi</h2>
        <dl className="grid grid-cols-3 gap-2">
          {COUNT_ROWS.map(([key, label]) => (
            <div key={key} className="bg-muted/60 grid rounded-lg px-2.5 py-2">
              <dd className="text-xl font-extrabold tabular-nums">{count[key]}</dd>
              <dt className="text-muted-foreground text-[11px] leading-tight font-semibold">
                {label}
              </dt>
            </div>
          ))}
        </dl>
        <p className="text-muted-foreground text-xs">
          Usulan yang belum terverifikasi, Ditolak, atau Ditarik tidak dihitung.
        </p>
      </CardContent>
    </Card>
  );
}

function BadgeList({ badges }: { badges: MyBadge[] }) {
  return (
    <Card>
      <CardContent className="grid gap-4">
        <h2 className="text-[15px] font-extrabold tracking-tight">Lencana</h2>
        <ul className="grid gap-4">
          {badges.map((badge) => (
            <li key={badge.kind} className="flex items-center gap-3">
              <BadgeMedal kind={badge.kind} earned={badge.earned} />
              <div className="grid min-w-0 flex-1 gap-1">
                <div className="flex items-baseline justify-between gap-2">
                  <p
                    className={badge.earned ? "font-extrabold" : "text-muted-foreground font-bold"}
                  >
                    {badge.name}
                  </p>
                  <span className="text-muted-foreground shrink-0 text-xs font-semibold tabular-nums">
                    {badge.earned && badge.earnedAt
                      ? earnedDate(badge.earnedAt)
                      : `${Math.min(badge.progress, badge.threshold)}/${badge.threshold}`}
                  </span>
                </div>
                <p className="text-muted-foreground text-xs">{badge.requirement}</p>
                {badge.earned ? null : (
                  <progress
                    aria-label={`Progres ${badge.name}`}
                    max={badge.threshold}
                    value={Math.min(badge.progress, badge.threshold)}
                    className="bg-muted [&::-moz-progress-bar]:bg-gold [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:bg-gold h-1.5 w-full appearance-none overflow-hidden rounded-full [&::-moz-progress-bar]:rounded-full [&::-webkit-progress-value]:rounded-full"
                  />
                )}
              </div>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
