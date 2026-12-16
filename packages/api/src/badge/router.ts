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
  /** Current Verified contribution count for this requirement (may exceed the threshold). */
  progress: z.number().int(),
  earned: z.boolean(),
  earnedAt: z.iso.datetime().nullable(),
});

/** My Contributions: Verified contribution counts and all six Badges, in display order. */
const summary = requireLogin
  .output(z.object({ count: CountsSchema, badges: z.array(MyBadgeSchema) }))
  .handler(async ({ context }) => {
    const id = context.user.id;
    const count = (await countContributions(context.db, [id])).get(id)!;
    const earned = (await loadBadges(context.db, [id])).get(id)!;
    return {
      count,
      badges: BADGES.map((badge) => ({
        kind: badge.kind,
        name: badge.name,
        requirement: badge.requirement,
        threshold: badge.threshold,
        progress: badgeProgress(badge.kind, count),
        earned: earned.has(badge.kind),
        earnedAt: earned.get(badge.kind)?.toISOString() ?? null,
      })),
    };
  });

export const myContributionsRouter = { summary };
