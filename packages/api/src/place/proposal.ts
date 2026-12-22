import { ORPCError } from "@orpc/server";
import { placeKind, places } from "@workspace/db";
import { eq } from "drizzle-orm";
import { z } from "zod";

import { clearConfirmations } from "../confirmation/verification.ts";
import { requireLogin } from "../procedures.ts";
import { verifyAdminEntry } from "../proposal/admin-entry.ts";
import { lockForCorrection, unchanged } from "../proposal/correct.ts";
import { useProposalQuota } from "../proposal/quota.ts";
import { timeZoneFromCoordinates } from "../time-zone.ts";
import { findSimilarPlaces, SimilarPlaceSchema } from "./duplicates.ts";

const LocationSchema = z.object({
  lat: z.number().min(-90, "Lokasi tidak valid").max(90, "Lokasi tidak valid"),
  lng: z.number().min(-180, "Lokasi tidak valid").max(180, "Lokasi tidak valid"),
});

export const PlaceProposalSchema = z.object({
  kind: z.enum(placeKind.enumValues, { error: "Pilih jenis Tempat" }),
  name: z.string().trim().min(1, "Nama wajib diisi").max(120, "Nama terlalu panjang"),
  /** Address or landmark ("belakang pos ronda"); stored as `address`. */
  landmark: z.string().trim().max(200, "Patokan terlalu panjang").optional(),
  location: LocationSchema,
  /** The User has seen the similar Places and says this is a different Place. */
  notDuplicate: z.boolean().optional(),
});

/** Checks for duplicates while the form is filled in (before pressing Kirim). */
const checkDuplicates = requireLogin
  .input(
    PlaceProposalSchema.pick({ name: true, location: true }).extend({
      /** The Place being corrected, which is not a duplicate of itself. */
      exceptId: z.uuid().optional(),
    }),
  )
  .output(z.array(SimilarPlaceSchema))
  .handler(({ input, context }) => findSimilarPlaces(context.db, input, input.exceptId));

const propose = requireLogin
  .input(PlaceProposalSchema)
  .output(
    z.discriminatedUnion("result", [
      z.object({ result: z.literal("created"), place: z.object({ id: z.uuid() }) }),
      /** Nothing was saved; offer these Places (and Confirming them) instead. */
      z.object({ result: z.literal("duplicate"), duplicates: z.array(SimilarPlaceSchema) }),
    ]),
  )
  .handler(async ({ input, context }) => {
    const now = context.clock.now();
    const columns = placeColumns(input);

    return context.db.transaction(async (tx) => {
      if (!input.notDuplicate) {
        const duplicates = await findSimilarPlaces(tx, input);
        if (duplicates.length) return { result: "duplicate" as const, duplicates };
      }
      await useProposalQuota(tx, context.user, now, 1);
      const [row] = await tx
        .insert(places)
        .values({
          ...columns,
          status: "proposed",
          proposerId: context.user.id,
          createdAt: now,
        })
        .returning({ id: places.id });
      await verifyAdminEntry(tx, context.user, "place", row!.id);
      return { result: "created" as const, place: { id: row!.id } };
    });
  });

/**
 * Corrects the User's own Place while it is still Proposed. The change applies right away and
 * Confirmations start again from zero, because they were about the old data. Uses no daily quota.
 */
const updateProposed = requireLogin
  .input(PlaceProposalSchema.extend({ id: z.uuid() }))
  .output(
    z.discriminatedUnion("result", [
      z.object({ result: z.literal("updated"), place: z.object({ id: z.uuid() }) }),
      /** Nothing is saved; the corrected data resembles these Places. */
      z.object({ result: z.literal("duplicate"), duplicates: z.array(SimilarPlaceSchema) }),
    ]),
  )
  .handler(async ({ input, context }) => {
    const { id } = input;
    const columns = placeColumns(input);

    return context.db.transaction(async (tx) => {
      await lockForCorrection(tx, { kind: "place", id, userId: context.user.id });
      const [row] = await tx.select().from(places).where(eq(places.id, id));
      const place = row!;
      if (
        columns.kind === place.kind &&
        columns.name === place.name &&
        columns.address === place.address &&
        !isMoved(place.location, input.location)
      ) {
        throw unchanged();
      }
      if (!input.notDuplicate) {
        const duplicates = await findSimilarPlaces(tx, input, id);
        if (duplicates.length) return { result: "duplicate" as const, duplicates };
      }
      await tx.update(places).set(columns).where(eq(places.id, id));
      await clearConfirmations(tx, "place", id);
      return { result: "updated" as const, place: { id } };
    });
  });

/** The `places` columns for the fields a User fills in; BAD_REQUEST outside Indonesia. */
function placeColumns(input: z.infer<typeof PlaceProposalSchema>) {
  const { lat, lng } = input.location;
  const timeZone = timeZoneFromCoordinates(lat, lng);
  if (!timeZone) {
    throw new ORPCError("BAD_REQUEST", { message: "Titik ini di luar wilayah Indonesia" });
  }
  return {
    kind: input.kind,
    name: input.name,
    address: input.landmark || null,
    location: { x: lng, y: lat },
    timeZone,
  } satisfies Partial<typeof places.$inferInsert>;
}

/** Whether `next` is another point than the saved position, beyond rounding (about 1 cm). */
export function isMoved(
  saved: { x: number; y: number },
  next: { lat: number; lng: number },
): boolean {
  return Math.abs(next.lat - saved.y) > 1e-7 || Math.abs(next.lng - saved.x) > 1e-7;
}

/** Procedures for proposing a new Place (drop pin) and correcting it, merged into `placeRouter`. */
export const placeProposalRouter = { propose, checkDuplicates, updateProposed };
