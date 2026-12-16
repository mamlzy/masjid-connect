import { BADGES, BADGE_KINDS } from "@workspace/db/badges";
import { z } from "zod";

import { requireLogin } from "../procedures.ts";
import { countContributions, loadBadges, badgeProgress } from "./contributions.ts";

export const BadgeKindSchema = z.enum(BADGE_KINDS);

const CountsSchema = z.object({
  lecture: z.number().int(),
  place: z.number().int(),
  exception: z.number().int(),
  editProposal: z.number().int(),
  confirmation: z.number().int(),
  photo: z.number().int(),
});

export const MyBadgeSchema = z.object({
  kind: BadgeKindSchema,
  name: z.string(),
  requirement: z.string(),
  threshold: z.number().int(),
  /** Jumlah kontribusi Terverifikasi saat ini untuk syarat ini (bisa melebihi ambang). */
  progress: z.number().int(),
  earned: z.boolean(),
  earnedAt: z.iso.datetime().nullable(),
});

/** Kontribusiku: jumlah kontribusi Terverifikasi dan keenam Lencana, urut tampil. */
const me = requireLogin
  .output(z.object({ count: CountsSchema, badges: z.array(MyBadgeSchema) }))
  .handler(async ({ context }) => {
    const id = context.user.id;
    const count = (await countContributions(context.db, [id])).get(id)!;
    const earned = (await loadBadges(context.db, [id])).get(id)!;
    return {
      count,
      badges: BADGES.map((l) => ({
        kind: l.kind,
        name: l.name,
        requirement: l.requirement,
        threshold: l.threshold,
        progress: badgeProgress(l.kind, count),
        earned: earned.has(l.kind),
        earnedAt: earned.get(l.kind)?.toISOString() ?? null,
      })),
    };
  });

export const contributionRouter = { me };
