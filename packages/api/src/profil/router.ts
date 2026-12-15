import { ORPCError } from "@orpc/server";
import type { Db } from "@workspace/db";
import { pengguna } from "@workspace/db";
import { KOTA_IDS, TEMA } from "@workspace/db/kota";
import { LENCANA } from "@workspace/db/lencana";
import { eq } from "drizzle-orm";
import { z } from "zod";

import type { Pengguna } from "../context.ts";
import { muatLencana } from "../lencana/kontribusi.ts";
import { JenisLencanaSchema } from "../lencana/router.ts";
import { butuhLogin, publik } from "../procedures.ts";

export const ProfilSayaSchema = z.object({
  id: z.string(),
  email: z.string(),
  namaTampilan: z.string(),
  peran: z.enum(["pengguna", "admin"]),
  tema: z.enum(TEMA),
  kota: z.enum(KOTA_IDS).nullable(),
  dibuatPada: z.iso.datetime(),
});

export type ProfilSaya = z.infer<typeof ProfilSayaSchema>;

export const NamaTampilanSchema = z.string().trim().min(1).max(40);

async function bacaProfil(db: Db, sesi: Pengguna): Promise<ProfilSaya | null> {
  const [row] = await db.select().from(pengguna).where(eq(pengguna.id, sesi.id));
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    namaTampilan: row.namaTampilan,
    peran: sesi.peran,
    tema: row.tema,
    kota: row.kota,
    dibuatPada: row.dibuatPada.toISOString(),
  };
}

/** Profil milik sendiri, atau null untuk pengunjung anonim. Tanpa foto Google. */
const saya = publik
  .output(ProfilSayaSchema.nullable())
  .handler(({ context }) => (context.pengguna ? bacaProfil(context.db, context.pengguna) : null));

/** Ubah sebagian profil sendiri; mengembalikan profil terbaru. */
const ubah = butuhLogin
  .input(
    z.object({
      namaTampilan: NamaTampilanSchema.optional(),
      tema: z.enum(TEMA).optional(),
      kota: z.enum(KOTA_IDS).nullable().optional(),
    }),
  )
  .output(ProfilSayaSchema)
  .handler(async ({ input, context }) => {
    await context.db
      .update(pengguna)
      .set({ ...input, diubahPada: context.clock.now() })
      .where(eq(pengguna.id, context.pengguna.id));
    const profil = await bacaProfil(context.db, context.pengguna);
    if (!profil) throw new Error(`Pengguna ${context.pengguna.id} has a session but no row`);
    return profil;
  });

/** Profil publik: nama tampilan dan Lencana yang diraih (avatar inisial dibuat di web). */
export const ProfilPublikSchema = z.object({
  id: z.string(),
  namaTampilan: z.string(),
  lencana: z.array(
    z.object({ jenis: JenisLencanaSchema, nama: z.string(), diraihPada: z.iso.datetime() }),
  ),
});

const publikProfil = publik
  .input(z.object({ id: z.string().min(1) }))
  .output(ProfilPublikSchema)
  .handler(async ({ input, context }) => {
    const [row] = await context.db
      .select({ id: pengguna.id, namaTampilan: pengguna.namaTampilan })
      .from(pengguna)
      .where(eq(pengguna.id, input.id));
    if (!row) throw new ORPCError("NOT_FOUND", { message: "Pengguna tidak ditemukan" });
    const diraih = (await muatLencana(context.db, [row.id])).get(row.id)!;
    const lencana = LENCANA.flatMap((l) => {
      const pada = diraih.get(l.jenis);
      return pada ? [{ jenis: l.jenis, nama: l.nama, diraihPada: pada.toISOString() }] : [];
    });
    return { ...row, lencana };
  });

export const profilRouter = { saya, ubah, publik: publikProfil };
