import { pemateri } from "@workspace/db";
import { and, asc, desc, isNull, sql } from "drizzle-orm";
import { z } from "zod";

import { PemateriRingkasSchema } from "../kajian/schema.ts";
import { ringkasPemateri } from "../kajian/sesi.ts";
import { publik } from "../procedures.ts";

/**
 * Pencarian ringan untuk memilih Pemateri di form Usulan: potongan nama atau alias
 * (tanpa beda huruf besar/kecil), ditambah kemiripan trigram atas nama untuk salah ketik.
 * Pemateri yang sudah digabung Admin tidak ikut.
 */
const cari = publik
  .input(z.object({ q: z.string().trim().min(1).max(80) }))
  .output(z.array(PemateriRingkasSchema.extend({ alias: z.array(z.string()) })))
  .handler(async ({ input, context }) => {
    const pola = `%${input.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const cocokAlias = sql`EXISTS (SELECT 1 FROM unnest(${pemateri.alias}) a WHERE a ILIKE ${pola})`;
    const mirip = sql<number>`word_similarity(${input.q}, ${pemateri.nama})`;
    const rows = await context.db
      .select()
      .from(pemateri)
      .where(
        and(
          isNull(pemateri.digabungKe),
          sql`(${pemateri.nama} ILIKE ${pola} OR ${cocokAlias} OR ${mirip} > 0.5)`,
        ),
      )
      .orderBy(desc(cocokAlias), desc(mirip), asc(pemateri.nama))
      .limit(10);
    return rows.map((p) => ({ ...ringkasPemateri(p), alias: p.alias }));
  });

export const pemateriRouter = { cari };
