import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { BadgeKind } from "@workspace/db/badges";
import { Card, CardContent } from "@workspace/ui/components/card";
import { cn } from "@workspace/ui/lib/utils";
import {
  Camera,
  ChevronRight,
  Eye,
  Footprints,
  Megaphone,
  NotebookPen,
  Signpost,
  type LucideIcon,
} from "lucide-react";

import { orpc, type Outputs } from "@/lib/orpc";

export type MyContributions = Outputs["myContributions"]["summary"];
export type MyBadge = MyContributions["badges"][number];

export const BADGE_ICONS: Record<BadgeKind, LucideIcon> = {
  first_step: Footprints,
  pathfinder: Signpost,
  watchful_eye: Eye,
  scribe: NotebookPen,
  photographer: Camera,
  news_keeper: Megaphone,
};

/** One Badge's medal: gold when earned (the only use of gold besides Verified). */
export function BadgeMedal({
  kind,
  earned,
  className,
}: {
  kind: BadgeKind;
  earned: boolean;
  className?: string;
}) {
  const Icon = BADGE_ICONS[kind];
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-12 shrink-0 place-items-center rounded-full",
        earned ? "bg-gold-soft text-gold ring-gold/40 ring-1" : "bg-muted text-muted-foreground/50",
        className,
      )}
    >
      <Icon className="size-[45%]" strokeWidth={2.2} />
    </span>
  );
}

const formatDate = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Jakarta",
});

export const earnedDate = (iso: string) => formatDate.format(new Date(iso));

/** Compact card on Profile: all six medals and a link to My Contributions. */
export function ContributionSummary() {
  const { data } = useQuery(orpc.myContributions.summary.queryOptions());
  const earned = data?.badges.filter((badge) => badge.earned).length ?? 0;

  return (
    <Card className="py-0">
      <CardContent className="px-0">
        <Link to="/profil/kontribusiku" className="hover:bg-muted/40 grid gap-3 p-4">
          <div className="flex items-baseline justify-between">
            <h2 className="text-[15px] font-extrabold tracking-tight">Kontribusiku</h2>
            <span className="text-muted-foreground flex items-center gap-0.5 text-xs font-semibold">
              {data ? `${earned} dari ${data.badges.length} Lencana` : "Memuat…"}
              <ChevronRight className="size-4" />
            </span>
          </div>
          <div className="flex justify-between gap-1.5">
            {(data?.badges ?? []).map((badge) => (
              <BadgeMedal
                key={badge.kind}
                kind={badge.kind}
                earned={badge.earned}
                className="size-10"
              />
            ))}
          </div>
        </Link>
      </CardContent>
    </Card>
  );
}
