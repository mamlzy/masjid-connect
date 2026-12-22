import { ORPCError } from "@orpc/server";
import type { Db } from "@workspace/db";
import { users } from "@workspace/db";
import { BADGES } from "@workspace/db/badges";
import { THEMES } from "@workspace/db/cities";
import { eq } from "drizzle-orm";
import { z } from "zod";

import { loadBadges } from "../badge/contributions.ts";
import { BadgeKindSchema } from "../badge/router.ts";
import { CityIdSchema, findCity } from "../city.ts";
import type { User } from "../context.ts";
import { requireLogin, publicProcedure } from "../procedures.ts";

export const MyProfileSchema = z.object({
  id: z.string(),
  email: z.string(),
  displayName: z.string(),
  role: z.enum(["user", "admin"]),
  theme: z.enum(THEMES),
  city: z.string().nullable(),
  createdAt: z.iso.datetime(),
});

export type MyProfile = z.infer<typeof MyProfileSchema>;

export const DisplayNameSchema = z.string().trim().min(1).max(40);

async function readProfile(db: Db, occurrence: User): Promise<MyProfile | null> {
  const [row] = await db.select().from(users).where(eq(users.id, occurrence.id));
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    displayName: row.displayName,
    role: occurrence.role,
    theme: row.theme,
    // An id that a later version of the list dropped counts as not chosen.
    city: row.city && findCity(row.city) ? row.city : null,
    createdAt: row.createdAt.toISOString(),
  };
}

/** The caller's own profile, or null for anonymous visitors. No Google photo. */
const me = publicProcedure
  .output(MyProfileSchema.nullable())
  .handler(({ context }) => (context.user ? readProfile(context.db, context.user) : null));

/** Partially updates the caller's own profile; returns the updated profile. */
const update = requireLogin
  .input(
    z.object({
      displayName: DisplayNameSchema.optional(),
      theme: z.enum(THEMES).optional(),
      city: CityIdSchema.nullable().optional(),
    }),
  )
  .output(MyProfileSchema)
  .handler(async ({ input, context }) => {
    await context.db
      .update(users)
      .set({
        displayName: input.displayName,
        theme: input.theme,
        city: input.city,
        updatedAt: context.clock.now(),
      })
      .where(eq(users.id, context.user.id));
    const profile = await readProfile(context.db, context.user);
    if (!profile) throw new Error(`User ${context.user.id} has a session but no row`);
    return profile;
  });

/** Public profile: display name and earned Badges (the initials avatar is drawn on the web). */
export const PublicProfileSchema = z.object({
  id: z.string(),
  displayName: z.string(),
  badges: z.array(
    z.object({ kind: BadgeKindSchema, name: z.string(), earnedAt: z.iso.datetime() }),
  ),
});

const publicProfile = publicProcedure
  .input(z.object({ id: z.string().min(1) }))
  .output(PublicProfileSchema)
  .handler(async ({ input, context }) => {
    const [row] = await context.db
      .select({ id: users.id, displayName: users.displayName })
      .from(users)
      .where(eq(users.id, input.id));
    if (!row) throw new ORPCError("NOT_FOUND", { message: "Pengguna tidak ditemukan" });
    const earned = (await loadBadges(context.db, [row.id])).get(row.id)!;
    const badges = BADGES.flatMap((badge) => {
      const at = earned.get(badge.kind);
      return at ? [{ kind: badge.kind, name: badge.name, earnedAt: at.toISOString() }] : [];
    });
    return { ...row, badges };
  });

export const profileRouter = { me, update, public: publicProfile };
