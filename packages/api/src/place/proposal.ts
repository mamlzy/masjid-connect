import { ORPCError } from "@orpc/server";
import { placeKind, places } from "@workspace/db";
import { z } from "zod";

import { requireLogin } from "../procedures.ts";
import { verifyAdminEntry } from "../proposal/admin-entry.ts";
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
  .input(PlaceProposalSchema.pick({ name: true, location: true }))
  .output(z.array(SimilarPlaceSchema))
  .handler(({ input, context }) => findSimilarPlaces(context.db, input));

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
    const timeZone = timeZoneFromCoordinates(input.location.lat, input.location.lng);
    if (!timeZone) {
      throw new ORPCError("BAD_REQUEST", { message: "Titik ini di luar wilayah Indonesia" });
    }

    return context.db.transaction(async (tx) => {
      if (!input.notDuplicate) {
        const duplicates = await findSimilarPlaces(tx, input);
        if (duplicates.length) return { result: "duplicate" as const, duplicates };
      }
      await useProposalQuota(tx, context.user, now, 1);
      const [row] = await tx
        .insert(places)
        .values({
          kind: input.kind,
          name: input.name,
          address: input.landmark || null,
          location: { x: input.location.lng, y: input.location.lat },
          timeZone,
          status: "proposed",
          proposerId: context.user.id,
          createdAt: now,
        })
        .returning({ id: places.id });
      await verifyAdminEntry(tx, context.user, "place", row!.id);
      return { result: "created" as const, place: { id: row!.id } };
    });
  });

/** Procedures for proposing a new Place (drop pin), merged into `placeRouter`. */
export const placeProposalRouter = { propose, checkDuplicates };
